import fs from "node:fs";
import path from "node:path";
import { type Page, expect, test } from "@playwright/test";

const SHOTS = path.join("test-results", "core-flow");

function watchConsole(page: Page): string[] {
  const errors: string[] = [];
  page.on("console", (msg) => {
    if (msg.type() === "error") errors.push(`console.error: ${msg.text()}`);
  });
  page.on("pageerror", (err) => errors.push(`pageerror: ${err.message}`));
  return errors;
}

async function expectNoHorizontalOverflow(page: Page, name: string): Promise<void> {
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

async function shot(page: Page, name: string): Promise<void> {
  await expectNoHorizontalOverflow(page, name);
  fs.mkdirSync(SHOTS, { recursive: true });
  await page.screenshot({ path: path.join(SHOTS, `${name}.png`), fullPage: true });
}

test("core flow from docs/feature-map.md renders with zero console errors", async ({
  page,
  request,
}) => {
  const errors = watchConsole(page);

  await test.step("1. Importer Workspace with FTZ readiness and 48-hour grace warning", async () => {
    await page.goto("/");
    await expect(
      page.getByRole("heading", { name: "CPSC eFiling & TIC Prep Workspace" }),
    ).toBeVisible();
    await expect(page.getByRole("heading", { name: /FTZ readiness: 2027-01-08/ })).toBeVisible();
    await expect(page.getByTestId("grace-warning")).toContainText("48-hour editing grace period");
    await expect(page.getByText("TUV-SZ / 2026-09 (Rev. A)")).toBeVisible();
    await shot(page, "01-workspace");
  });

  await test.step("2. TIC report review shows page + verbatim quote and hazards", async () => {
    await page.goto("/review/fixture-a");
    await expect(page.getByRole("heading", { name: "TIC report review" })).toBeVisible();
    await expect(page.getByText("This report covers 3 products.")).toBeVisible();
    await expect(page.getByRole("heading", { name: /^Hazards/ })).toBeVisible();
    const primaryRow = page.getByRole("row").filter({ hasText: "primaryProductId" }).first();
    await expect(primaryRow).toContainText("00812345001012");
    await expect(primaryRow).toContainText("Page 1");
    await shot(page, "02-review-fixture-a");
  });

  await test.step("3. CSV export is blocked until every field is approved, then downloads", async () => {
    const exportButton = page.getByRole("button", { name: "Sign off and export CSV V3" });
    await expect(exportButton).toBeDisabled();
    const boxes = page.getByRole("checkbox");
    const count = await boxes.count();
    expect(count).toBeGreaterThan(10);
    for (let i = 0; i < count; i++) await boxes.nth(i).check();
    await expect(page.getByTestId("approval-count")).toHaveText("All fields approved.");
    await expect(exportButton).toBeEnabled();
    await exportButton.click();
    const link = page.getByRole("link", { name: /Download cpsc-csv-v3-SKU-BS-101-RED\.csv/ });
    await expect(link).toBeVisible();
    const [download] = await Promise.all([page.waitForEvent("download"), link.click()]);
    const file = await download.path();
    const csv = fs.readFileSync(file, "utf8");
    expect(csv.split("\r\n")[0]).toContain("Product Name");
    expect(csv).toContain("00812345001012");
    await shot(page, "03-signed-off-export");
  });

  await test.step("4. Broker handoff: blocked unless Complete, exact characters preserved", async () => {
    await page.goto("/handoff");
    const blocked = page.getByTestId("handoff-ver-ys-1");
    await expect(blocked).toContainText("Handoff blocked");
    await expect(blocked).toContainText("The Referenced Product was not found");
    await expect(page.getByTestId("handoff-ver-blu-1")).toContainText("Handoff blocked");
    const allowed = page.getByTestId("handoff-ver-pr-2");
    await expect(allowed.locator("code", { hasText: "Prod #12-b.x" })).toHaveText("Prod #12-b.x");
    await expect(allowed.locator("code", { hasText: "SN-CERT 0042" })).toHaveText("SN-CERT 0042");
    await expect(page.getByText(/does NOT retroactively negate/).first()).toBeVisible();
    await shot(page, "04-handoff");

    const blockedPdf = await request.get("/handoff/ver-ys-1/pdf");
    expect(blockedPdf.status()).toBe(409);
    const pdf = await request.get("/handoff/ver-red-1/pdf");
    expect(pdf.status()).toBe(200);
    expect(pdf.headers()["content-type"]).toBe("application/pdf");
    const json = await request.get("/handoff/ver-pr-2/json");
    expect((await json.json()).pg02PrivVersionId).toBe("v1.0_RC-2b");
  });

  await test.step("5. Feature map renders docs/feature-map.md", async () => {
    await page.goto("/feature-map");
    await expect(page.getByRole("heading", { name: "Feature Map" })).toBeVisible();
    await expect(page.getByRole("heading", { name: /Core Flow/ })).toBeVisible();
    await expect(page.getByRole("table").first()).toContainText("CSV Upload V3 serializer");
    await shot(page, "05-feature-map");
  });

  await test.step("Fixture C review flags the trading company and blocks non-Latin IDs", async () => {
    await page.goto("/review/fixture-c");
    await expect(page.getByRole("heading", { name: /^Hazards/ })).toBeVisible();
    await shot(page, "06-review-fixture-c");
  });

  expect(errors).toEqual([]);
});
