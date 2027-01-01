import fs from "node:fs";
import path from "node:path";
import { type Page, expect } from "@playwright/test";

const SHOTS = path.join("test-results", "core-flow");

export function watchConsole(page: Page): string[] {
  const errors: string[] = [];
  page.on("console", (msg) => {
    if (msg.type() === "error") errors.push(`console.error: ${msg.text()}`);
  });
  page.on("pageerror", (err) => errors.push(`pageerror: ${err.message}`));
  return errors;
}

export async function expectNoHorizontalOverflow(page: Page, name: string): Promise<void> {
  const clipped = await page.evaluate(() => {
    const pageOverflow = document.documentElement.scrollWidth - window.innerWidth;
    const cards = [...document.querySelectorAll<HTMLElement>(".card")]
      .filter(
        (el) => getComputedStyle(el).overflowX === "visible" && el.scrollWidth > el.clientWidth + 1,
      )
      .map((el) => el.querySelector("h2")?.textContent ?? el.tagName);
    return { pageOverflow, cards };
  });
  expect(clipped.pageOverflow, `${name}: page is wider than the viewport`).toBeLessThanOrEqual(0);
  expect(clipped.cards, `${name}: cards clip their content`).toEqual([]);
}

export async function shot(page: Page, name: string): Promise<void> {
  await expectNoHorizontalOverflow(page, name);
  fs.mkdirSync(SHOTS, { recursive: true });
  await page.screenshot({ path: path.join(SHOTS, `${name}.png`), fullPage: true });
}
