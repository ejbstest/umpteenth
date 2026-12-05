/** The share card never contains message text or conversation titles. */
import { expect, test } from "@playwright/test";
import { open, seededExport, seededZip, upload } from "./helpers";

test("the share card carries counts, never message text", async ({ page }) => {
  const s = seededExport(160);
  await open(page, "/import");
  await upload(page, "export.zip", seededZip(160));
  await page
    .getByRole("button", { name: /Run the audit/ })
    .click({ timeout: 30_000 });
  // The audit is shown step by step for about 7 s before the report opens (AnalyzingScreen).
  await expect(page).toHaveURL(/\/report$/, { timeout: 20_000 });
  await page.getByRole("link", { name: "Make my AI Wrapped" }).click();
  for (const style of [/AI Wrapped:/, /^Signature:/]) {
    await page.getByLabel(style).check();
    for (const size of ["Portrait, 1080 × 1350", "Wide, 1200 × 630"]) {
      await page.getByLabel(size).check();
      for (const theme of ["Ink", "Mist"]) {
        await page.getByLabel(theme, { exact: true }).check();
        const svg = page.getByTestId("card-preview").locator("svg");
        const text = (await svg.textContent()) ?? "";
        expect(text.length).toBeGreaterThan(50);
        // No user message, assistant reply or title appears on the card.
        const userTexts = Object.keys(s.labels).length
          ? (
              s.chatgpt as {
                mapping: Record<
                  string,
                  { message: { content: { parts?: string[] } } | null }
                >;
                title: string;
              }[]
            ).flatMap((c) => [
              c.title,
              ...Object.values(c.mapping).flatMap(
                (n) => n.message?.content.parts ?? [],
              ),
            ])
          : [];
        for (const t of userTexts.filter(
          (t) => typeof t === "string" && t.length > 12,
        ))
          expect(text, t).not.toContain(t);
        expect(text).toContain("umpteenth.app");
      }
    }
  }
});
