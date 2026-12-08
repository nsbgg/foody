import { test, expect } from "./fixtures.ts";
import AxeBuilder from "@axe-core/playwright";

test("import methods are keyboard accessible and keep the entered link", async ({
  page,
}) => {
  await page.goto("/");
  await page.locator(".import-button").click();
  const dialog = page.getByRole("dialog", { name: "Rezepte importieren" });
  await expect(dialog).toBeVisible();
  await page.getByLabel("Rezeptadresse").fill("https://example.com/pasta");
  const file = page.getByRole("tab", {
    name: /^Datei auswählen/,
  });
  const link = page.getByRole("tab", { name: /^Link einfügen/ });
  await link.focus();
  await page.keyboard.press("ArrowRight");
  await expect(file).toBeFocused();
  await expect(file).toHaveAttribute("aria-selected", "true");
  await page.keyboard.press("Home");
  await expect(link).toBeFocused();
  await page.keyboard.press("End");
  await expect(file).toBeFocused();
  await expect(page.getByLabel("Rezeptadresse")).toBeHidden();
  await expect(page.getByLabel("Rezeptdatei (JSON oder PDF)")).toBeVisible();
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  await page.screenshot({ path: "test-results/import-dialog-file.png" });
  await link.click();
  await expect(page.getByLabel("Rezeptadresse")).toHaveValue(
    "https://example.com/pasta",
  );
  await page.screenshot({ path: "test-results/import-dialog-link.png" });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.screenshot({ path: "test-results/import-dialog-mobile.png" });
  expect(await dialog.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(
    true,
  );
  await page.evaluate(() => (document.documentElement.dataset.theme = "dark"));
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  await page.screenshot({ path: "test-results/import-dialog-dark.png" });
});
