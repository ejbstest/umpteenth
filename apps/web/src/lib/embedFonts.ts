/**
 * Inlines the page's own web fonts as data URLs, so an SVG drawn as an image (the share card PNG)
 * or a downloaded HTML report renders with the same type as the screen and loads nothing.
 *
 * The @font-face rules are read from the page's stylesheets (Fontsource's CSS, bundled by Vite),
 * and only the faces whose unicode-range covers characters in the given text are included.
 */

export interface FaceWanted {
  family: string;
  weight?: number;
  style?: 'normal' | 'italic';
}

interface FaceRule {
  family: string;
  weight: number;
  style: string;
  url: string;
  range: [number, number][];
  rangeText: string;
}

const cache = new Map<string, Promise<string>>();

/** "U+0000-00FF, U+0131, U+02??" → [[0, 255], [305, 305], [512, 767]] */
export function parseUnicodeRange(text: string): [number, number][] {
  if (!text.trim()) return [[0, 0x10ffff]];
  return text.split(',').flatMap((part): [number, number][] => {
    const p = part.trim().replace(/^U\+/i, '');
    if (!p) return [];
    if (p.includes('?')) return [[parseInt(p.replace(/\?/g, '0'), 16), parseInt(p.replace(/\?/g, 'F'), 16)]];
    const [a, b] = p.split('-');
    const lo = parseInt(a!, 16);
    return [[lo, b ? parseInt(b, 16) : lo]];
  });
}

export function coversAny(range: [number, number][], text: string): boolean {
  for (const ch of new Set(text)) {
    const c = ch.codePointAt(0)!;
    if (range.some(([lo, hi]) => c >= lo && c <= hi)) return true;
  }
  return false;
}

function faceRules(): FaceRule[] {
  const out: FaceRule[] = [];
  for (const sheet of Array.from(document.styleSheets)) {
    let rules: CSSRuleList;
    try {
      rules = sheet.cssRules;
    } catch {
      continue; // another origin's stylesheet
    }
    const visit = (list: CSSRuleList) => {
      for (const rule of Array.from(list)) {
        if (rule instanceof CSSFontFaceRule) {
          const s = rule.style;
          const src = s.getPropertyValue('src');
          const m = /url\(["']?([^"')]+\.woff2)["']?\)/.exec(src);
          if (!m) continue;
          const rangeText = s.getPropertyValue('unicode-range');
          out.push({
            family: s.getPropertyValue('font-family').replace(/["']/g, '').trim(),
            weight: Number(s.getPropertyValue('font-weight').split(' ')[0]) || 400,
            style: s.getPropertyValue('font-style') || 'normal',
            url: new URL(m[1]!, sheet.href ?? location.href).href,
            range: parseUnicodeRange(rangeText),
            rangeText,
          });
        } else if ('cssRules' in rule) visit((rule as CSSGroupingRule).cssRules);
      }
    };
    visit(rules);
  }
  return out;
}

function dataUrl(url: string): Promise<string> {
  let p = cache.get(url);
  if (!p) {
    p = fetch(url)
      .then((r) => {
        if (!r.ok) throw new Error(`Font ${url} returned ${r.status}`);
        return r.blob();
      })
      .then(
        (blob) =>
          new Promise<string>((resolve, reject) => {
            const fr = new FileReader();
            fr.onload = () => resolve(String(fr.result).replace(/^data:[^;,]*/, 'data:font/woff2'));
            fr.onerror = () => reject(fr.error ?? new Error('Could not read a font file'));
            fr.readAsDataURL(blob);
          }),
      );
    p.catch(() => cache.delete(url));
    cache.set(url, p);
  }
  return p;
}

/** @font-face rules with the font files inlined, for the faces and characters asked for. */
export async function embeddedFontCss(wanted: FaceWanted[], text: string): Promise<string> {
  const rules = faceRules().filter((r) => wanted.some((w) => w.family === r.family && (w.weight ?? 400) === r.weight && (w.style ?? 'normal') === r.style) && coversAny(r.range, text));
  const blocks = await Promise.all(
    rules.map(
      async (r) =>
        `@font-face{font-family:'${r.family}';font-style:${r.style};font-weight:${r.weight};font-display:block;src:url(${await dataUrl(r.url)}) format('woff2');${r.rangeText ? `unicode-range:${r.rangeText};` : ''}}`,
    ),
  );
  return blocks.join('\n');
}
