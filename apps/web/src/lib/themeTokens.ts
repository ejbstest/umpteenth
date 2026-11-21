/**
 * The color tokens as the page resolved them (from tokens.css), for files made in the browser
 * that need the same colors without the app's stylesheet: the HTML report export.
 */
export function themeTokens(): Record<string, string> {
  const names = new Set<string>();
  const visit = (list: CSSRuleList) => {
    for (const rule of Array.from(list)) {
      if (rule instanceof CSSStyleRule && /:root/.test(rule.selectorText)) {
        for (const p of Array.from(rule.style)) if (p.startsWith('--color-')) names.add(p);
      } else if ('cssRules' in rule) visit((rule as CSSGroupingRule).cssRules);
    }
  };
  for (const sheet of Array.from(document.styleSheets)) {
    try {
      visit(sheet.cssRules);
    } catch {
      /* another origin's stylesheet */
    }
  }
  const cs = getComputedStyle(document.documentElement);
  const out: Record<string, string> = {};
  for (const n of names) {
    const v = cs.getPropertyValue(n).trim();
    if (v) out[n] = v;
  }
  return out;
}
