import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

test("dashboard is responsive and upload is accessible", async ({ page }) => {
  await page.goto("/admin");

  await expect(page.getByRole("heading", { name: "Documents" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Upload PDF" })).toBeVisible();

  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(1);

  const undersizedTargets = await page.evaluate(() => Array.from(document.querySelectorAll("button, input, select, a[href]"))
    .map((element) => {
      const rect = element.getBoundingClientRect();
      return { name: element.getAttribute("aria-label") || element.textContent?.trim(), width: rect.width, height: rect.height };
    })
    .filter((target) => target.width > 0 && target.height > 0 && (target.width < 44 || target.height < 44)));
  expect(undersizedTargets).toEqual([]);

  await page.getByRole("button", { name: "Upload PDF" }).click();
  await expect(page.getByRole("dialog", { name: "Upload a document" })).toBeVisible();
  await expect(page.getByLabel("Document title")).toBeVisible();
  await expect(page.getByLabel("PDF file")).toBeVisible();

  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog", { name: "Upload a document" })).toBeHidden();
});

test("dashboard has no serious accessibility violations", { tag: "@accessibility" }, async ({ page }) => {
  await page.goto("/admin");
  const results = await new AxeBuilder({ page }).analyze();
  const themeToggle = page.locator('button[aria-label^="Switch to "]');
  await expect(themeToggle).toHaveCount(1);
  await themeToggle.click();
  const alternateThemeResults = await new AxeBuilder({ page }).analyze();
  const serious = [...results.violations, ...alternateThemeResults.violations]
    .filter((violation) => ["serious", "critical"].includes(violation.impact ?? ""));
  expect(serious).toEqual([]);
});

test("additive verification endpoints preserve compatible errors", async ({ request }) => {
  const documents = await request.get("/api/documents");
  expect(documents.ok()).toBeTruthy();
  expect(Array.isArray(await documents.json())).toBeTruthy();

  const missingSession = await request.get("/api/sign/not-a-link/verify");
  expect(missingSession.status()).toBe(401);

  const missingLink = await request.post("/api/sign/not-a-link/verify", {
    data: { password: "incorrect" },
  });
  expect(missingLink.status()).toBe(404);
});
