/**
 * Builds a large synthetic ChatGPT export in memory, chunk by chunk, so tests never write
 * hundreds of megabytes to disk. Deterministic for a given seed. Browser and Node safe.
 */

const WORDS =
  'the a plan draft note team launch date budget table summary voice shorter tone email project context handoff format bullets meeting vendor agenda review release notes copy edit file update section paragraph example detail option decision reason next step owner deadline estimate risk question answer'.split(
    ' ',
  );

function rng(seed: number) {
  let s = seed >>> 0 || 1;
  return () => {
    s = (Math.imul(s, 1103515245) + 12345) >>> 0;
    return s / 4294967296;
  };
}

function sentence(r: () => number, words: number): string {
  const out: string[] = [];
  for (let i = 0; i < words; i++) out.push(WORDS[Math.floor(r() * WORDS.length)]!);
  const s = out.join(' ');
  return s.charAt(0).toUpperCase() + s.slice(1) + '.';
}

export interface LargeExportOptions {
  /** Approximate size of the JSON in bytes. */
  targetBytes: number;
  seed?: number;
  /** Size of each yielded chunk in bytes (approximate). Defaults to 1 MiB. */
  chunkBytes?: number;
}

export class LargeChatGptExport {
  conversations = 0;
  messages = 0;
  bytes = 0;

  constructor(private readonly opts: LargeExportOptions) {}

  /** Yields UTF-8 chunks of one JSON array of ChatGPT conversations. */
  *chunks(): Generator<Uint8Array> {
    const enc = new TextEncoder();
    const r = rng(this.opts.seed ?? 20261121);
    const chunkBytes = this.opts.chunkBytes ?? 1 << 20;
    const start = Date.parse('2026-02-01T00:00:00Z') / 1000;
    const span = Date.parse('2026-11-20T00:00:00Z') / 1000 - start;
    let buf = '[';
    let first = true;
    while (this.bytes + buf.length < this.opts.targetBytes) {
      const n = this.conversations++;
      const created = start + Math.floor((n * 7919) % span) + Math.floor(r() * 3600);
      const turns = 2 + Math.floor(r() * 9);
      const mapping: Record<string, unknown> = { root: { id: 'root', message: null, parent: null, children: ['m0'] } };
      for (let i = 0; i < turns * 2; i++) {
        const id = `m${i}`;
        const role = i % 2 === 0 ? 'user' : 'assistant';
        const text = role === 'user' ? sentence(r, 8 + Math.floor(r() * 30)) : Array.from({ length: 2 + Math.floor(r() * 6) }, () => sentence(r, 12 + Math.floor(r() * 20))).join(' ');
        mapping[id] = {
          id,
          message: {
            id,
            author: { role, name: null, metadata: {} },
            create_time: created + i * 30,
            content: { content_type: 'text', parts: [text] },
            status: 'finished_successfully',
            metadata: role === 'assistant' ? { model_slug: 'gpt-4o' } : {},
            recipient: 'all',
          },
          parent: i === 0 ? 'root' : `m${i - 1}`,
          children: i + 1 < turns * 2 ? [`m${i + 1}`] : [],
        };
        this.messages++;
      }
      const conv = { title: `Synthetic conversation ${n}`, create_time: created, update_time: created + turns * 60, mapping, current_node: `m${turns * 2 - 1}`, conversation_id: `large-${n}`, id: `large-${n}` };
      buf += (first ? '' : ',') + JSON.stringify(conv);
      first = false;
      if (buf.length >= chunkBytes) {
        const bytes = enc.encode(buf);
        this.bytes += bytes.length;
        yield bytes;
        buf = '';
      }
    }
    const bytes = enc.encode(buf + ']');
    this.bytes += bytes.length;
    yield bytes;
  }
}
