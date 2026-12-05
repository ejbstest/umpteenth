import { useId, useRef, useState } from 'react';
import { btn, cx } from '../lib/ui';

/**
 * Where you drop your export. A real button opens the file picker; dragging files anywhere on the
 * panel works too. This is the one white panel on the landing and import screens.
 */
export function DropZone({ onFiles, title = 'Drop your export here', compact = false }: { onFiles: (files: File[]) => void; title?: string; compact?: boolean }) {
  const input = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const hint = useId();
  return (
    <div
      className={cx('rounded-panel bg-white outline-offset-4', compact ? 'p-6' : 'p-8 sm:p-10', over && 'outline-3 outline-voice outline-dashed')}
      onDragOver={(e) => {
        e.preventDefault();
        setOver(true);
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setOver(false);
        const files = [...e.dataTransfer.files];
        if (files.length) onFiles(files);
      }}
      data-testid="drop-zone"
    >
      <h2 className="m-0 font-display font-normal text-subsection">{title}</h2>
      <p id={hint} className="m-0 mt-2 max-w-lead text-body text-slate">
        A ChatGPT or Claude export zip, a Perplexity or ChatGPT conversations.json, Claude Code or Codex session logs, or a JSONL file. You can add several at once.
      </p>
      <div className="mt-6 flex flex-wrap items-center gap-4">
        <button type="button" className={btn.primary} aria-describedby={hint} onClick={() => input.current?.click()}>
          Choose files
        </button>
        <span className="text-ui text-slate">or drag them here</span>
      </div>
      <input
        ref={input}
        type="file"
        multiple
        accept=".zip,.json,.jsonl,.ndjson,.md,.markdown,.txt"
        className="sr-only"
        tabIndex={-1}
        aria-hidden="true"
        data-testid="file-input"
        onChange={(e) => {
          const files = [...(e.target.files ?? [])];
          e.target.value = '';
          if (files.length) onFiles(files);
        }}
      />
    </div>
  );
}
