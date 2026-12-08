import { test, expect } from "./fixtures.ts";
import AxeBuilder from "@axe-core/playwright";

test("website news documents recipe updates and is available without signing in", async ({
  page,
}) => {
  await page.goto("/");
  const link = page.getByRole("link", { name: "Neuigkeiten", exact: true });
  await expect(link).toBeVisible();
  await link.click();
  await expect(page).toHaveURL(/\/neuigkeiten$/);
  await expect(
    page.getByRole("heading", { name: "Neuigkeiten", exact: true }),
  ).toBeVisible();
  await expect(page.getByRole("main")).toContainText("Duplikate");
  await expect(page.getByRole("main")).toContainText("PDF");
  await expect(page.getByRole("main")).toContainText("A–Z");
  await expect(page.locator("time").first()).toHaveAttribute(
    "datetime",
    "2026-12-08",
  );
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  await page.screenshot({
    path: "test-results/updates-desktop.png",
    fullPage: true,
  });
  await page.context().clearCookies();
  await page.reload();
  await expect(
    page.getByRole("heading", { name: "Neuigkeiten", exact: true }),
  ).toBeVisible();
  await page.setViewportSize({ width: 390, height: 844 });
  await page.evaluate(() => (document.documentElement.dataset.theme = "dark"));
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await page.screenshot({
    path: "test-results/updates-mobile-dark.png",
    fullPage: true,
  });
  await page
    .getByRole("link", { name: "Zurück zu Foody", exact: true })
    .click();
  await expect(
    page.getByRole("heading", { name: "Dein Platz am Tisch", exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("link", { name: "Neuigkeiten", exact: true }),
  ).toBeVisible();
});
