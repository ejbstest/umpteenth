import { embeddedFontCss } from './embedFonts';

/**
 * The share card as a PNG. The on-screen card is an SVG at its exact pixel size; here it is copied,
 * its CSS variables are replaced with their values, the fonts it uses are inlined as data URLs, and
 * the browser draws it onto a canvas of the same size. The same engine draws the same SVG, so the
 * PNG's text matches the screen. Nothing is fetched except the app's own font files.
 */

const VAR = /var\((--[\w-]+)(?:\s*,\s*([^()]*))?\)/g;

/** Replaces var(--x, fallback) with the computed value of --x. */
export function resolveVars(value: string, lookup: (name: string) => string): string {
  return value.replace(VAR, (_, name: string, fallback?: string) => lookup(name).trim() || (fallback ?? '').trim());
}

/** A standalone SVG document for the card, with resolved colors and embedded fonts. */
export async function cardSvgString(svg: SVGSVGElement): Promise<string> {
  const clone = svg.cloneNode(true) as SVGSVGElement;
  const cs = getComputedStyle(svg);
  const lookup = (name: string) => cs.getPropertyValue(name);
  for (const el of [clone, ...Array.from(clone.querySelectorAll('*'))]) {
    for (const attr of Array.from(el.attributes)) if (attr.value.includes('var(')) el.setAttribute(attr.name, resolveVars(attr.value, lookup));
  }
  clone.removeAttribute('class');
  clone.removeAttribute('role');
  clone.removeAttribute('aria-labelledby');
  clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
  const text = Array.from(clone.querySelectorAll('text'))
    .map((t) => t.textContent ?? '')
    .join('');
  const css = await embeddedFontCss(
    [
      { family: 'Hedvig Letters Serif', weight: 400 },
      { family: 'Atkinson Hyperlegible Next', weight: 400 },
    ],
    text,
  );
  const style = document.createElementNS('http://www.w3.org/2000/svg', 'style');
  style.textContent = css;
  clone.insertBefore(style, clone.firstChild);
  return new XMLSerializer().serializeToString(clone);
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('The card could not be drawn as an image.'));
    img.src = src;
  });
}

/** Renders the card to a PNG blob of exactly width × height pixels. */
export async function cardPng(svg: SVGSVGElement, width: number, height: number): Promise<Blob> {
  const source = await cardSvgString(svg);
  const img = await loadImage(`data:image/svg+xml;charset=utf-8,${encodeURIComponent(source)}`);
  try {
    await img.decode();
  } catch {
    /* decode() is optional; onload already fired */
  }
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('This browser cannot draw images, so the card cannot be saved.');
  // Some engines (WebKit) apply fonts embedded in an SVG image a frame after it loads; drawing
  // again on the next frame makes sure the second draw has them.
  ctx.drawImage(img, 0, 0, width, height);
  await new Promise((r) => requestAnimationFrame(() => r(undefined)));
  ctx.clearRect(0, 0, width, height);
  ctx.drawImage(img, 0, 0, width, height);
  return new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('The card could not be saved as a PNG.'))), 'image/png'));
}

export type CopyOutcome = 'copied' | 'unsupported' | 'failed';

/**
 * Copies a PNG to the clipboard. The blob is passed as a promise so Safari keeps the click's user
 * activation while the image renders.
 */
export async function copyPng(make: () => Promise<Blob>): Promise<CopyOutcome> {
  if (typeof ClipboardItem === 'undefined' || !navigator.clipboard?.write) return 'unsupported';
  if (typeof ClipboardItem.supports === 'function' && !ClipboardItem.supports('image/png')) return 'unsupported';
  try {
    await navigator.clipboard.write([new ClipboardItem({ 'image/png': make() })]);
    return 'copied';
  } catch {
    return 'failed';
  }
}
