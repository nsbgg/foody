import { test, expect } from "./fixtures.ts";

test("recipe illustrations cover their tiles and popup images have a square upper-right corner", async ({
  page,
}) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Gerichte", exact: true }).click();
  const illustration = page.locator(".recipe-grid .food-art").first();
  const frame = await illustration.boundingBox();
  const background = await illustration.locator("rect").first().boundingBox();
  expect(background!.width).toBeGreaterThanOrEqual(frame!.width - 1);
  expect(background!.height).toBeGreaterThanOrEqual(frame!.height - 1);
  await page.locator(".recipe-grid .title-button").first().click();
  const hero = page.getByRole("dialog").locator(".food-art");
  expect(
    await hero.evaluate((el) => getComputedStyle(el).borderTopRightRadius),
  ).toBe("0px");
  await page.screenshot({
    path: "test-results/recipe-image-layout-desktop.png",
  });
  await page.keyboard.press("Escape");
  await page.setViewportSize({ width: 390, height: 844 });
  await page.locator(".recipe-grid .title-button").first().click();
  expect(
    await hero.evaluate((el) => getComputedStyle(el).borderTopRightRadius),
  ).toBe("0px");
  await page.screenshot({
    path: "test-results/recipe-image-layout-mobile.png",
  });
});
