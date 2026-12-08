import { test, expect } from "./fixtures.ts";
import AxeBuilder from "@axe-core/playwright";
import { randomUUID } from "node:crypto";

test("ending a scrolled selection returns visible focus to recipe search", async ({
  page,
  request,
}) => {
  const { rows } = await (await request.get("/api/state")).json();
  const recipe = rows.find((row: any) => row.kind === "recipe").data;
  const response = await request.post("/api/sync", {
    data: {
      operations: Array.from({ length: 25 }, (_, i) => ({
        opId: randomUUID(),
        id: randomUUID(),
        kind: "recipe",
        baseRev: 0,
        data: { ...recipe, title: `Auswahlgericht ${i}` },
      })),
    },
  });
  expect(response.ok()).toBe(true);
  await page.goto("/");
  await page.getByRole("button", { name: "Gerichte", exact: true }).click();
  await page
    .getByRole("button", { name: "Mehr Aktionen", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Rezepte auswählen", exact: true })
    .click();
  await page.evaluate(() => window.scrollTo(0, 900));
  const search = page.getByLabel("Gerichte suchen", { exact: true });
  expect((await search.boundingBox())!.y).toBeLessThan(0);
  await page
    .getByRole("button", { name: "Auswahl beenden", exact: true })
    .click();
  await expect(search).toBeFocused();
  const header = (await page.locator(".app-header").boundingBox())!;
  expect((await search.boundingBox())!.y).toBeGreaterThanOrEqual(
    header.y + header.height,
  );
});

test("recipe search is prominent and can be cleared without losing focus", async ({
  page,
}) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Gerichte", exact: true }).click();
  for (const width of [390, 844, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    await page.screenshot({ path: `test-results/library-tools-${width}.png` });
  }
  const search = page.getByLabel("Gerichte suchen", { exact: true });
  await search.fill("Spinat");
  const clear = page.getByRole("button", { name: "Suche leeren" });
  await expect(clear).toBeVisible();
  await clear.click();
  await expect(search).toHaveValue("");
  await expect(search).toBeFocused();
  await expect(page.locator(".recipe-grid .recipe-card")).toHaveCount(6);
});

test("secondary actions stay accessible in a compact menu at every screen size", async ({
  page,
}) => {
  await page.emulateMedia({ colorScheme: "dark" });
  await page.goto("/");
  await page.getByRole("button", { name: "Gerichte", exact: true }).click();
  const more = page.getByRole("button", { name: "Mehr Aktionen", exact: true });
  const actions = page.getByRole("group", {
    name: "Weitere Aktionen für Gerichte",
  });
  await expect(
    page.getByRole("button", { name: "Geteilte Rezepte", exact: true }),
  ).toHaveCount(0);
  for (const width of [320, 390, 724, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    await more.click();
    await expect(actions).toBeVisible();
    await expect(more).toHaveAttribute("aria-expanded", "true");
    const bounds = (await actions.boundingBox())!;
    expect(bounds.x).toBeGreaterThanOrEqual(0);
    expect(bounds.x + bounds.width).toBeLessThanOrEqual(width);
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBe(width);
    await page.screenshot({
      path: `test-results/library-tools-menu-${width}.png`,
    });
    expect(
      (await new AxeBuilder({ page }).include(".recipe-library").analyze())
        .violations,
    ).toEqual([]);
    await page.keyboard.press("Escape");
    await expect(actions).not.toBeVisible();
    await expect(more).toBeFocused();
  }
  await more.press("Enter");
  await more.press("Tab");
  const select = actions.getByRole("button", {
    name: "Rezepte auswählen",
    exact: true,
  });
  await expect(select).toBeFocused();
  await select.press("Enter");
  await expect(actions).not.toBeVisible();
  await expect(
    page.getByRole("region", { name: "Rezeptauswahl" }),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "Auswahl beenden", exact: true })
    .click();
  await expect(page.locator(".recipe-share-selection input")).toHaveCount(0);
  await expect(
    page.getByLabel("Gerichte suchen", { exact: true }),
  ).toBeFocused();
  await more.click();
  await actions
    .getByRole("button", { name: "Archiv anzeigen", exact: true })
    .click();
  await expect(
    page.getByRole("heading", { name: /Archivierte Gerichte/ }),
  ).toBeVisible();
  await more.click();
  await actions
    .getByRole("button", { name: "Aktive Gerichte", exact: true })
    .click();
  await more.click();
  await actions
    .getByRole("button", { name: "Geteilte Rezepte", exact: true })
    .click();
  await expect(
    page
      .getByRole("dialog")
      .getByRole("heading", { name: "Geteilte Rezepte", exact: true }),
  ).toBeVisible();
  await page.keyboard.press("Escape");
  await page
    .getByRole("button", { name: "Rezept importieren", exact: true })
    .click();
  await expect(
    page.getByRole("dialog").getByLabel("Rezeptadresse"),
  ).toBeVisible();
});

test("More actions has a positioned fallback and dismisses on outside click", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await page.getByRole("button", { name: "Gerichte", exact: true }).click();
  await page.evaluate(() => {
    const original = CSS.supports.bind(CSS);
    CSS.supports = (property: string, value?: string) =>
      property.startsWith("position-area")
        ? false
        : value === undefined
          ? original(property)
          : original(property, value);
  });
  const more = page.getByRole("button", { name: "Mehr Aktionen", exact: true });
  await more.click();
  const actions = page.locator(".library-actions");
  await expect(actions).toHaveAttribute("data-position-fallback", "true");
  const button = (await more.boundingBox())!;
  const panel = (await actions.boundingBox())!;
  expect(panel.y).toBeGreaterThanOrEqual(button.y + button.height);
  expect(panel.x).toBeGreaterThanOrEqual(0);
  expect(panel.x + panel.width).toBeLessThanOrEqual(390);
  await page.getByRole("heading", { name: "Gerichte", exact: true }).click();
  await expect(actions).not.toBeVisible();
  await expect(more).toHaveAttribute("aria-expanded", "false");
});
