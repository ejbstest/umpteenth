import type { ParseInput } from '../types';

const CHUNK = 1 << 20; // 1 MiB

export interface ChunkSource {
  totalBytes?: number;
  chunks: AsyncIterable<Uint8Array>;
}

const encoder = new TextEncoder();

function* sliceBytes(bytes: Uint8Array): Generator<Uint8Array> {
  for (let i = 0; i < bytes.length; i += CHUNK) yield bytes.subarray(i, Math.min(bytes.length, i + CHUNK));
}

async function* fromSync(bytes: Uint8Array): AsyncGenerator<Uint8Array> {
  yield* sliceBytes(bytes);
}

async function* fromStream(stream: ReadableStream<Uint8Array>): AsyncGenerator<Uint8Array> {
  const reader = stream.getReader();
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) return;
      if (value && value.length > 0) yield* sliceBytes(value);
    }
  } finally {
    reader.releaseLock();
  }
}

async function* fromBlob(blob: Blob): AsyncGenerator<Uint8Array> {
  // Blob.stream() exists in browsers and Node 18+. Slicing keeps memory flat on huge files.
  for (let offset = 0; offset < blob.size; offset += CHUNK * 8) {
    const part = blob.slice(offset, Math.min(blob.size, offset + CHUNK * 8));
    yield* sliceBytes(new Uint8Array(await part.arrayBuffer()));
  }
}

export function toChunkSource(input: ParseInput, totalBytes?: number): ChunkSource {
  if (typeof input === 'string') {
    const bytes = encoder.encode(input);
    return { totalBytes: bytes.length, chunks: fromSync(bytes) };
  }
  if (input instanceof Uint8Array) return { totalBytes: input.length, chunks: fromSync(input) };
  if (input instanceof ArrayBuffer) return { totalBytes: input.byteLength, chunks: fromSync(new Uint8Array(input)) };
  if (typeof Blob !== 'undefined' && input instanceof Blob) return { totalBytes: input.size, chunks: fromBlob(input) };
  if (typeof (input as ReadableStream).getReader === 'function') {
    return { ...(totalBytes === undefined ? {} : { totalBytes }), chunks: fromStream(input as ReadableStream<Uint8Array>) };
  }
  throw new TypeError('Unsupported input: pass a string, Uint8Array, ArrayBuffer, Blob or ReadableStream');
}

export function isZip(head: Uint8Array): boolean {
  return head.length >= 4 && head[0] === 0x50 && head[1] === 0x4b && (head[2] === 0x03 || head[2] === 0x05) && (head[3] === 0x04 || head[3] === 0x06);
}
