import path from "node:path";
import { expect, test } from "@playwright/test";
import { shot, watchConsole } from "./helpers";

const FIXTURES = path.join(process.cwd(), "tests", "fixtures");

test("demo mode upload: PDF becomes a draft with page + quote provenance, approvals gate export", async ({
  page,
}) => {
  const errors = watchConsole(page);

  await test.step("login page explains demo mode when Supabase is not configured", async () => {
    await page.goto("/login?next=/upload");
    await expect(page.getByTestId("demo-login-notice")).toContainText("Demo mode");
    await expect(page.getByTestId("mode-badge")).toHaveText("Demo mode · synthetic fixtures");
    await shot(page, "07-login-demo");
  });

  await test.step("non-PDF upload is rejected cleanly by the magic-byte guard", async () => {
    await page.goto("/upload");
    await expect(page.getByTestId("demo-upload-notice")).toBeVisible();
    await page.getByLabel(/Lab test report/).setInputFiles({
      name: "report.pdf",
      mimeType: "application/pdf",
      buffer: Buffer.from("this is a text file pretending to be a PDF"),
    });
    await page.getByRole("button", { name: "Upload and extract" }).click();
    await expect(page.getByTestId("upload-error")).toContainText('does not start with "%PDF-"');
    await shot(page, "08-upload-rejected");
  });

  await test.step("encrypted PDF is rejected without crashing", async () => {
    await page.getByLabel(/Lab test report/).setInputFiles({
      name: "locked.pdf",
      mimeType: "application/pdf",
      buffer: Buffer.from("%PDF-1.7\ntrailer << /Root 1 0 R /Encrypt 5 0 R >>\n%%EOF"),
    });
    await page.getByRole("button", { name: "Upload and extract" }).click();
    await expect(page.getByTestId("upload-error")).toContainText("encrypted");
  });

  await test.step("a real lab report PDF becomes a draft with verbatim quotes", async () => {
    await page
      .getByLabel(/Lab test report/)
      .setInputFiles(path.join(FIXTURES, "fixture-c-mixed-us-canada-trading-company.pdf"));
    await page.getByRole("button", { name: "Upload and extract" }).click();
    await page.waitForURL(/\/upload\/[0-9a-f-]{36}$/);
    await expect(page.getByRole("heading", { name: /^Hazards/ })).toBeVisible();
    const extracted = page.getByRole("row").filter({ hasText: "productName" }).first();
    await expect(extracted).toContainText(/Page \d+/);
    await expect(extracted.locator(".quote")).not.toBeEmpty();
    await shot(page, "09-uploaded-draft");
  });

  await test.step("importer-entered fields are editable; extracted ones are not; export waits for approval", async () => {
    const exportButton = page.getByRole("button", { name: "Sign off and export CSV V3" });
    await expect(exportButton).toBeDisabled();
    const productRow = page.getByRole("row").filter({ hasText: "productName" }).first();
    await expect(productRow.getByRole("textbox")).toHaveCount(0);
    const cityInput = page.getByLabel("Value for Manufacturer City", { exact: true });
    const cityApprove = page.getByLabel("Approve Manufacturer City", { exact: true });
    await expect(cityInput).toHaveValue("");
    await cityApprove.check();
    await expect(cityApprove).toBeChecked();
    await cityInput.fill("Dongguan");
    await expect(cityInput).toHaveValue("Dongguan");
    await expect(cityApprove).not.toBeChecked();
    await expect(page.getByTestId("approval-count")).toContainText("still need approval");
  });

  await test.step("the draft is listed in the workspace", async () => {
    await page.goto("/upload");
    await expect(
      page.getByRole("link", { name: "fixture-c-mixed-us-canada-trading-company.pdf" }).first(),
    ).toBeVisible();
    await shot(page, "10-upload-list");
  });

  expect(errors).toEqual([]);
});
