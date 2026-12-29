import { expect, test } from "@playwright/test";

test("renders importer-owned workspace home page", async ({ page }) => {
  await page.goto("/");
  await expect(
    page.getByRole("heading", { name: "CPSC eFiling & TIC Prep Workspace" }),
  ).toBeVisible();
  await expect(page.getByText("16 CFR Part 1110")).toBeVisible();
});
