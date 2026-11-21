/**
 * Incremental splitter for a JSON document whose top level is an array.
 *
 * It scans bytes once, tracking string, escape and nesting state, and hands back each
 * top-level element as its own byte slice, which the caller passes to `JSON.parse`.
 * Peak memory is about one element, not the whole file.
 *
 * Every JSON structural character is ASCII, and UTF-8 never uses bytes below 0x80 inside
 * a multi-byte sequence, so scanning raw bytes is safe.
 */

const QUOTE = 0x22;
const BACKSLASH = 0x5c;
const OPEN_BRACE = 0x7b;
const CLOSE_BRACE = 0x7d;
const OPEN_BRACKET = 0x5b;
const CLOSE_BRACKET = 0x5d;
const COMMA = 0x2c;

function isWhitespace(b: number): boolean {
  return b === 0x20 || b === 0x0a || b === 0x0d || b === 0x09;
}

export class JsonArraySplitter {
  /** 0 = before the opening bracket, 1 = inside the top-level array, >1 = inside an element. */
  private depth = 0;
  private inString = false;
  private escaped = false;
  private started = false;
  private finished = false;
  /** Pieces of the element currently being read, across chunk boundaries. */
  private pending: Uint8Array[] = [];
  private pendingLength = 0;
  /** Whether a primitive (number, true, null…) element is being read at depth 1. */
  private inPrimitive = false;

  constructor(private readonly onElement: (bytes: Uint8Array) => void) {}

  get done(): boolean {
    return this.finished;
  }

  push(chunk: Uint8Array): void {
    if (this.finished) return;
    let elementStart = this.pendingLength > 0 || this.inPrimitive ? 0 : -1;
    const n = chunk.length;
    for (let i = 0; i < n; i++) {
      const b = chunk[i]!;
      if (this.inString) {
        if (this.escaped) this.escaped = false;
        else if (b === BACKSLASH) this.escaped = true;
        else if (b === QUOTE) this.inString = false;
        continue;
      }
      if (!this.started) {
        if (isWhitespace(b) || b === 0xef || b === 0xbb || b === 0xbf) continue; // whitespace or UTF-8 BOM
        if (b !== OPEN_BRACKET) throw new Error('Not a JSON array');
        this.started = true;
        this.depth = 1;
        continue;
      }
      if (this.depth === 1) {
        if (this.inPrimitive) {
          if (b === COMMA || b === CLOSE_BRACKET || isWhitespace(b)) {
            this.emit(chunk, elementStart, i);
            elementStart = -1;
            this.inPrimitive = false;
            if (b === CLOSE_BRACKET) {
              this.finished = true;
              return;
            }
          }
          continue;
        }
        if (isWhitespace(b) || b === COMMA) continue;
        if (b === CLOSE_BRACKET) {
          this.finished = true;
          return;
        }
        elementStart = i;
        if (b === OPEN_BRACE || b === OPEN_BRACKET) this.depth = 2;
        else if (b === QUOTE) {
          // A string element. Track it as a container of depth 2 that closes at the quote.
          this.inString = true;
          this.inPrimitive = true;
        } else this.inPrimitive = true;
        continue;
      }
      // depth >= 2: inside an element
      if (b === QUOTE) this.inString = true;
      else if (b === OPEN_BRACE || b === OPEN_BRACKET) this.depth++;
      else if (b === CLOSE_BRACE || b === CLOSE_BRACKET) {
        this.depth--;
        if (this.depth === 1) {
          this.emit(chunk, elementStart, i + 1);
          elementStart = -1;
        }
      }
    }
    // Keep the unfinished element for the next chunk.
    if (elementStart >= 0) {
      const rest = chunk.subarray(elementStart);
      // Copy, because callers may reuse their chunk buffers.
      this.pending.push(rest.slice());
      this.pendingLength += rest.length;
    }
  }

  end(): void {
    if (this.inPrimitive && this.pendingLength > 0) {
      this.emit(new Uint8Array(0), 0, 0);
      this.inPrimitive = false;
    }
    if (!this.finished && this.started) {
      this.finished = true;
      if (this.pendingLength > 0) throw new Error('Unexpected end of JSON array');
    }
  }

  private emit(chunk: Uint8Array, start: number, end: number): void {
    const tail = chunk.subarray(Math.max(0, start), end);
    if (this.pendingLength === 0) {
      this.onElement(tail);
      return;
    }
    const out = new Uint8Array(this.pendingLength + tail.length);
    let offset = 0;
    for (const p of this.pending) {
      out.set(p, offset);
      offset += p.length;
    }
    out.set(tail, offset);
    this.pending = [];
    this.pendingLength = 0;
    this.onElement(out);
  }
}

/** Splits a byte stream into lines (LF or CRLF). Empty lines are skipped. */
export class LineSplitter {
  private pending: Uint8Array[] = [];
  private pendingLength = 0;

  constructor(private readonly onLine: (bytes: Uint8Array) => void) {}

  push(chunk: Uint8Array): void {
    let start = 0;
    for (;;) {
      const nl = chunk.indexOf(0x0a, start);
      if (nl === -1) break;
      this.emit(chunk.subarray(start, nl));
      start = nl + 1;
    }
    if (start < chunk.length) {
      const rest = chunk.subarray(start).slice();
      this.pending.push(rest);
      this.pendingLength += rest.length;
    }
  }

  end(): void {
    if (this.pendingLength > 0) this.emit(new Uint8Array(0));
  }

  private emit(tail: Uint8Array): void {
    let line = tail;
    if (this.pendingLength > 0) {
      line = new Uint8Array(this.pendingLength + tail.length);
      let o = 0;
      for (const p of this.pending) {
        line.set(p, o);
        o += p.length;
      }
      line.set(tail, o);
      this.pending = [];
      this.pendingLength = 0;
    }
    let end = line.length;
    if (end > 0 && line[end - 1] === 0x0d) end--;
    let s = 0;
    while (s < end && isWhitespace(line[s]!)) s++;
    if (s < end) this.onLine(line.subarray(s, end));
  }
}
