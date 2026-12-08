import { test, expect } from "./fixtures.ts";
import AxeBuilder from "@axe-core/playwright";

test("selected filename stays visible and removing it clears preview, choices and errors", async ({
  page,
  request,
}) => {
  const { rows } = await (await request.get("/api/state")).json();
  const recipe = rows.find((row: any) => row.kind === "recipe").data;
  const name =
    "Meine-Rezeptsammlung-mit-einem-sehr-langen-Dateinamen-für-den-Import.json";
  const file = {
    name,
    mimeType: "application/json",
    buffer: Buffer.from(
      JSON.stringify({
        format: "foody-recipes",
        version: 1,
        recipes: [recipe],
      }),
    ),
  };
  await page.goto("/");
  await page.locator(".import-button").click();
  await page.getByRole("tab", { name: /^Datei auswählen/ }).click();
  const input = page.getByLabel("Rezeptdatei (JSON oder PDF)");
  await input.setInputFiles(file);
  await expect(page.getByText(name, { exact: true })).toBeVisible();
  const skip = page.getByRole("checkbox", {
    name: "Identische Rezepte überspringen",
    exact: true,
  });
  await skip.uncheck();
  await page.setViewportSize({ width: 390, height: 844 });
  await page.screenshot({
    path: "test-results/import-selected-file-mobile.png",
  });
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  const remove = page.getByRole("button", {
    name: "Datei entfernen",
    exact: true,
  });
  await remove.focus();
  await page.keyboard.press("Enter");
  await expect(input).toBeFocused();
  await expect(page.getByText(name, { exact: true })).toHaveCount(0);
  await expect(page.getByLabel("Rezepte in der Datei")).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: /Rezepte? importieren$/ }),
  ).toHaveCount(0);
  expect(await input.evaluate((el: HTMLInputElement) => el.files?.length)).toBe(
    0,
  );
  await input.setInputFiles(file);
  await expect(skip).toBeChecked();
  await remove.click();
  await input.setInputFiles({
    name: "ungueltig.json",
    mimeType: "application/json",
    buffer: Buffer.from("kein JSON"),
  });
  await expect(page.getByRole("alert")).toBeVisible();
  await remove.click();
  await expect(page.getByRole("alert")).toHaveCount(0);
});

test("large duplicate-only imports have one content scroller and visible actions", async ({
  page,
  request,
}) => {
  const { rows } = await (await request.get("/api/state")).json();
  const recipe = rows.find((row: any) => row.kind === "recipe").data;
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await page.locator(".import-button").click();
  await page.getByRole("tab", { name: /^Datei auswählen/ }).click();
  await page.getByLabel("Rezeptdatei (JSON oder PDF)").setInputFiles({
    name: "duplicates.json",
    mimeType: "application/json",
    buffer: Buffer.from(
      JSON.stringify({
        format: "foody-recipes",
        version: 1,
        recipes: Array.from({ length: 50 }, () => recipe),
      }),
    ),
  });
  const button = page.getByRole("button", {
    name: "0 Rezepte importieren",
    exact: true,
  });
  await expect(button).toBeDisabled();
  await expect(button).toBeInViewport();
  await expect(
    page.getByText(/^Alle Rezepte werden übersprungen/),
  ).toBeInViewport();
  const content = page.locator(".recipe-file-content");
  expect(
    await content.evaluate((el) => el.scrollHeight > el.clientHeight),
  ).toBe(true);
  await page.screenshot({
    path: "test-results/import-tabs-duplicates-mobile.png",
  });
  expect(
    await page
      .getByRole("dialog")
      .evaluate((el) => el.scrollHeight <= el.clientHeight + 1),
  ).toBe(true);
  expect(
    await page
      .locator(".recipe-file-preview")
      .evaluate((el) => el.scrollHeight <= el.clientHeight + 1),
  ).toBe(true);
  await page.screenshot({
    path: "test-results/import-tabs-duplicates-mobile.png",
  });
  await page
    .getByRole("checkbox", {
      name: `Überspringen : ${recipe.title}`,
      exact: true,
    })
    .last()
    .uncheck();
  await expect(
    page.getByRole("button", { name: "1 Rezept importieren", exact: true }),
  ).toBeInViewport();
  await expect(page.getByRole("tablist")).toBeInViewport();
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.screenshot({
    path: "test-results/import-tabs-duplicates-desktop.png",
  });
  await page.setViewportSize({ width: 844, height: 320 });
  const action = page.getByRole("button", {
    name: "1 Rezept importieren",
    exact: true,
  });
  await action.scrollIntoViewIfNeeded();
  await expect(action).toBeInViewport();
  expect(
    await content.evaluate((el) => el.scrollHeight <= el.clientHeight + 1),
  ).toBe(true);
  await page.screenshot({
    path: "test-results/import-tabs-duplicates-landscape.png",
  });
  await page
    .getByRole("tab", { name: /^Link einfügen/ })
    .scrollIntoViewIfNeeded();
  await expect(page.getByRole("tablist")).toBeInViewport();
});

test("file import skips only exact household and file duplicates while keeping changed recipes", async ({
  page,
  request,
}) => {
  const before = (await (await request.get("/api/state")).json()).rows.filter(
    (row: any) => row.kind === "recipe",
  );
  const original = before[0].data;
  const fresh = { ...original, title: "Neues Dateigericht" };
  const recipes = [
    original,
    { ...original, minutes: original.minutes + 1 },
    fresh,
    fresh,
  ];
  await page.goto("/");
  await page.locator(".import-button").click();
  await page.getByRole("tab", { name: /^Datei auswählen/ }).click();
  await page.getByLabel("Rezeptdatei (JSON oder PDF)").setInputFiles({
    name: "recipes.json",
    mimeType: "application/json",
    buffer: Buffer.from(
      JSON.stringify({ format: "foody-recipes", version: 1, recipes }),
    ),
  });
  await expect(
    page.getByText("2 identische Rezepte gefunden.", { exact: true }),
  ).toBeVisible();
  const all = page.getByRole("checkbox", {
    name: "Identische Rezepte überspringen",
    exact: true,
  });
  await expect(all).toBeChecked();
  const duplicates = page.locator(".recipe-file-preview input[type=checkbox]");
  await expect(duplicates).toHaveCount(2);
  await expect(
    page.getByRole("button", { name: "2 Rezepte importieren", exact: true }),
  ).toBeEnabled();
  await duplicates.first().focus();
  await page.keyboard.press("Space");
  await expect(
    page.getByRole("button", { name: "3 Rezepte importieren", exact: true }),
  ).toBeEnabled();
  expect(await all.evaluate((el: HTMLInputElement) => el.indeterminate)).toBe(
    true,
  );
  await page.getByRole("tab", { name: /^Link einfügen/ }).click();
  await page.getByRole("tab", { name: /^Datei auswählen/ }).click();
  await expect(
    page.getByRole("button", { name: "3 Rezepte importieren", exact: true }),
  ).toBeEnabled();
  await expect(duplicates.first()).not.toBeChecked();
  await all.check();
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  await page.screenshot({ path: "test-results/import-duplicates-desktop.png" });
  await page.setViewportSize({ width: 390, height: 844 });
  await all.scrollIntoViewIfNeeded();
  await page.screenshot({ path: "test-results/import-duplicates-mobile.png" });
  await page
    .getByRole("button", { name: "2 Rezepte importieren", exact: true })
    .click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect
    .poll(
      async () =>
        (await (await request.get("/api/state")).json()).rows.filter(
          (row: any) => row.kind === "recipe",
        ).length,
    )
    .toBe(before.length + 2);
  const after = (await (await request.get("/api/state")).json()).rows.filter(
    (row: any) => row.kind === "recipe",
  );
  expect(
    after.filter((row: any) => row.data.title === fresh.title),
  ).toHaveLength(1);
  expect(
    after.filter(
      (row: any) =>
        row.data.title === original.title &&
        row.data.minutes === original.minutes,
    ),
  ).toHaveLength(1);
  expect(
    after.filter(
      (row: any) =>
        row.data.title === original.title &&
        row.data.minutes === original.minutes + 1,
    ),
  ).toHaveLength(1);
});

test("an entirely identical file can be skipped or explicitly imported again", async ({
  page,
  request,
}) => {
  const rows = (await (await request.get("/api/state")).json()).rows.filter(
    (row: any) => row.kind === "recipe",
  );
  await page.goto("/");
  await page.locator(".import-button").click();
  await page.getByRole("tab", { name: /^Datei auswählen/ }).click();
  await page.getByLabel("Rezeptdatei (JSON oder PDF)").setInputFiles({
    name: "same.json",
    mimeType: "application/json",
    buffer: Buffer.from(
      JSON.stringify({
        format: "foody-recipes",
        version: 1,
        recipes: [rows[0].data],
      }),
    ),
  });
  await expect(
    page.getByRole("button", { name: "0 Rezepte importieren", exact: true }),
  ).toBeDisabled();
  await page
    .getByRole("checkbox", {
      name: "Identische Rezepte überspringen",
      exact: true,
    })
    .uncheck();
  await page
    .getByRole("button", { name: "1 Rezept importieren", exact: true })
    .click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect
    .poll(
      async () =>
        (await (await request.get("/api/state")).json()).rows.filter(
          (row: any) => row.kind === "recipe",
        ).length,
    )
    .toBe(rows.length + 1);
});
