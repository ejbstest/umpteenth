/**
 * A minimal stand-in for the design canvas runtime: runs the artboard's own `renderVals()` and
 * expands its template (`sc-for`, `sc-if`, `{{…}}`) into static HTML. Fonts come from the same
 * self-hosted files the app uses, instead of Google Fonts, so the comparison is like for like.
 *
 *   /reference.html?file=Main      → docs/design/Main.dc.html
 *   /reference.html?file=ShareCard → docs/design/ShareCard.dc.html
 */
import '@fontsource/hedvig-letters-serif/400.css';
import '@fontsource/atkinson-hyperlegible-next/400.css';
import '@fontsource/atkinson-hyperlegible-next/400-italic.css';
import '@fontsource/atkinson-hyperlegible-next/600.css';
import '@fontsource/atkinson-hyperlegible-next/700.css';

type Scope = Record<string, unknown>;

const file = new URLSearchParams(location.search).get('file') ?? 'Main';
const source = await (await fetch(`/@fs${import.meta.env.VITE_DESIGN_DIR}/${file}.dc.html`)).text();
const doc = new DOMParser().parseFromString(source, 'text/html');

// The component class, with a stand-in base class.
class DCLogic {
  props: unknown;
  state: Record<string, unknown> = {};
  constructor(props: unknown) {
    this.props = props;
  }
  setState(s: Record<string, unknown>) {
    Object.assign(this.state, s);
  }
}
const script = doc.querySelector('script[data-dc-script]')!.textContent!;
const Component = new Function('DCLogic', `${script}\nreturn Component;`)(DCLogic) as new (p: unknown) => { renderVals(): Scope };
const vals = new Component({}).renderVals();

function lookup(expr: string, scope: Scope): unknown {
  const e = expr.trim();
  if (e === 'false') return false;
  if (e === 'true') return true;
  return e.split('.').reduce<unknown>((v, k) => (v == null ? undefined : (v as Scope)[k]), scope);
}

function interpolate(text: string, scope: Scope): string {
  return text.replace(/\{\{([^}]+)\}\}/g, (_, e: string) => {
    const v = lookup(e, scope);
    return v == null || typeof v === 'function' ? '' : String(v);
  });
}

function render(node: Node, scope: Scope, out: Node): void {
  if (node.nodeType === Node.TEXT_NODE) {
    out.appendChild(document.createTextNode(interpolate(node.textContent ?? '', scope)));
    return;
  }
  if (node.nodeType !== Node.ELEMENT_NODE) return;
  const el = node as Element;
  const tag = el.tagName.toLowerCase();
  if (tag === 'sc-for') {
    const list = lookup(el.getAttribute('list')!.replace(/^\{\{|\}\}$/g, ''), scope) as unknown[];
    const as = el.getAttribute('as')!;
    for (const item of list ?? []) for (const child of el.childNodes) render(child, { ...scope, [as]: item }, out);
    return;
  }
  if (tag === 'sc-if') {
    if (lookup(el.getAttribute('value')!.replace(/^\{\{|\}\}$/g, ''), scope)) for (const child of el.childNodes) render(child, scope, out);
    return;
  }
  if (tag === 'helmet') return;
  const SVG_NS = 'http://www.w3.org/2000/svg';
  const inSvg = tag === 'svg' || (out as Element).namespaceURI === SVG_NS;
  const copy = inSvg ? document.createElementNS(SVG_NS, el.localName) : document.createElement(tag);
  for (const a of el.attributes) {
    if (/^on/i.test(a.name) || a.name.startsWith('hint-')) continue;
    // The HTML parser already gives SVG attributes their proper case (viewBox).
    copy.setAttribute(a.name, interpolate(a.value, scope));
  }
  for (const child of el.childNodes) render(child, scope, copy);
  out.appendChild(copy);
}

// Styles from <helmet>; the Google Fonts link is dropped (fonts are imported above).
for (const style of doc.querySelectorAll('helmet style')) document.head.appendChild(Object.assign(document.createElement('style'), { textContent: style.textContent }));
const root = doc.querySelector('x-dc')!;
for (const child of root.childNodes) render(child, vals, document.body);
await document.fonts.ready;
document.body.dataset.ready = 'true';
