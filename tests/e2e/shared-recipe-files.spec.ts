import { test, expect } from "./fixtures.ts";
import AxeBuilder from "@axe-core/playwright";

test("shared recipes align controls, switch views and export only selected recipes", async ({
  page,
  request,
  account,
}) => {
  const rows = (await (await request.get("/api/state")).json()).rows.filter(
    (row: any) => row.kind === "recipe",
  );
  const response = await request.post(
    `/api/households/${account.householdId}/recipe-shares`,
    {
      data: {
        recipeIds: rows.map((row: any) => row.id),
        target: { kind: "guest" },
        expiresInDays: 7,
      },
    },
  );
  expect(response.status()).toBe(201);
  const { token } = await response.json();
  await page.goto(`/share#${token}`);
  await expect(page.locator(".shared-recipe")).toHaveCount(rows.length);
  const viewButtons = page
    .getByRole("group", { name: "Rezeptansicht" })
    .getByRole("button");
  await expect(viewButtons.first()).toHaveText("");
  const householdControl = page.locator(".share-save-bar .select-control");
  await expect(householdControl).toBeVisible();
  const arrowGap = await householdControl.evaluate((el) => {
    const arrow = el.querySelector("svg")!.getBoundingClientRect();
    return el.getBoundingClientRect().right - arrow.right;
  });
  expect(arrowGap).toBeGreaterThanOrEqual(12);
  await page.screenshot({ path: "test-results/shared-recipes-details.png" });
  const select = await page
    .getByRole("combobox", { name: "Empfangender Haushalt" })
    .boundingBox();
  const accept = await page
    .getByRole("button", { name: "Rezepte übernehmen", exact: true })
    .boundingBox();
  expect(Math.abs(select!.y - accept!.y)).toBeLessThan(2);
  expect(Math.abs(select!.height - accept!.height)).toBeLessThan(2);
  await page
    .getByRole("button", { name: "Kachelansicht", exact: true })
    .click();
  await expect(
    page.locator(".shared-recipe-collection .recipe-grid .recipe-card"),
  ).toHaveCount(rows.length);
  await page.locator(".shared-recipe-collection .title-button").first().click();
  await expect(page.getByRole("dialog")).toContainText("Zubereitung");
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  await page.keyboard.press("Escape");
  await expect(
    page.locator(".shared-recipe-collection .title-button").first(),
  ).toBeFocused();
  await page
    .getByRole("button", { name: "Rezepte auswählen", exact: true })
    .click();
  await page.locator(".recipe-share-selection input").nth(1).check();
  const downloading = page.waitForEvent("download");
  await page
    .getByRole("button", { name: "Als JSON exportieren", exact: true })
    .click();
  const download = await downloading;
  const fs = await import("node:fs/promises");
  const data = JSON.parse(await fs.readFile((await download.path())!, "utf8"));
  expect(data.recipes).toHaveLength(1);
  expect(data.recipes[0].title).toBe(rows[1].data.title);
  const pdfDownload = page.waitForEvent("download");
  await page
    .getByRole("button", { name: "Als PDF exportieren", exact: true })
    .click();
  const pdf = await pdfDownload;
  expect(
    (await fs.readFile((await pdf.path())!)).subarray(0, 5).toString(),
  ).toBe("%PDF-");
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  await page.screenshot({
    path: "test-results/shared-recipes-tiles.png",
    fullPage: true,
  });
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(
    page.getByRole("button", { name: "Als PDF exportieren", exact: true }),
  ).toBeInViewport();
  await page.screenshot({ path: "test-results/shared-recipes-mobile.png" });
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
  await page
    .getByRole("button", { name: "Detailansicht", exact: true })
    .focus();
  await page.keyboard.press("Enter");
  await expect(page.locator(".shared-recipe")).toHaveCount(rows.length);
  await expect(
    page.locator(".recipe-share-selection input").nth(1),
  ).toBeChecked();

  // Both actual downloads reimport into the library with fresh independent IDs.
  for (const [file, count] of [
    [download, 2],
    [pdf, 3],
  ] as const) {
    await page.goto("/");
    await page.locator(".import-button").click();
    await page.getByRole("tab", { name: /^Datei auswählen/ }).click();
    await page.getByLabel("Rezeptdatei (JSON oder PDF)").setInputFiles({
      name: file.suggestedFilename(),
      mimeType: file === pdf ? "application/pdf" : "application/json",
      buffer: await fs.readFile((await file.path())!),
    });
    await page
      .getByRole("checkbox", {
        name: "Identische Rezepte überspringen",
        exact: true,
      })
      .uncheck();
    await expect(
      page.getByText("1 Rezept bereit zum Importieren", { exact: true }),
    ).toBeVisible();
    await page
      .getByRole("button", { name: "1 Rezept importieren", exact: true })
      .click();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect
      .poll(async () => {
        const state = await (await request.get("/api/state")).json();
        return state.rows.filter(
          (row: any) =>
            row.kind === "recipe" && row.data.title === rows[1].data.title,
        ).length;
      })
      .toBe(count);
  }
});

test("invalid file batches show an error without adding any recipe", async ({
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
    name: "broken.json",
    mimeType: "application/json",
    buffer: Buffer.from(
      JSON.stringify({
        format: "foody-recipes",
        version: 1,
        recipes: [rows[0].data, { ...rows[1].data, servings: -1 }],
      }),
    ),
  });
  await expect(
    page.locator(".recipe-file-import").getByRole("alert"),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: /Rezepte importieren/ }),
  ).toHaveCount(0);
  const after = (await (await request.get("/api/state")).json()).rows.filter(
    (row: any) => row.kind === "recipe",
  );
  expect(after).toHaveLength(rows.length);
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
});

test("a recipe file imports its entire batch as independent library recipes", async ({
  page,
  request,
}) => {
  const before = (await (await request.get("/api/state")).json()).rows.filter(
    (row: any) => row.kind === "recipe",
  );
  const recipes = before.slice(0, 2).map((row: any, index: number) => ({
    ...row.data,
    title: `Dateiimport ${index + 1}`,
  }));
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
    page.getByText("2 Rezepte bereit zum Importieren", { exact: true }),
  ).toBeVisible();
  await page.screenshot({ path: "test-results/recipe-file-preview.png" });
  await page
    .getByRole("button", { name: "2 Rezepte importieren", exact: true })
    .click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect
    .poll(async () => {
      const state = await (await request.get("/api/state")).json();
      return state.rows.filter(
        (row: any) =>
          row.kind === "recipe" && row.data.title.startsWith("Dateiimport "),
      ).length;
    })
    .toBe(2);
  const after = (await (await request.get("/api/state")).json()).rows.filter(
    (row: any) => row.kind === "recipe",
  );
  expect(after).toHaveLength(before.length + 2);
  for (const recipe of recipes)
    expect(
      after.find((row: any) => row.data.title === recipe.title).data,
    ).toEqual(recipe);
});

test("URL and file imports cannot race and closed imports cannot reopen the editor", async ({
  page,
  request,
}) => {
  const recipe = (await (await request.get("/api/state")).json()).rows.find(
    (row: any) => row.kind === "recipe",
  ).data;
  await page.addInitScript(() => {
    const text = File.prototype.text;
    File.prototype.text = async function () {
      if (this.name === "slow.json")
        await new Promise<void>((resolve) => {
          (window as any).releaseFileImport = resolve;
        });
      return text.call(this);
    };
  });
  let release!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  let handled!: () => void;
  const responseHandled = new Promise<void>((resolve) => {
    handled = resolve;
  });
  await page.route("**/api/import", async (route) => {
    await gate;
    await route.fulfill({ status: 200, json: { recipe } }).catch(() => {});
    handled();
  });
  await page.goto("/");
  await page.locator(".import-button").click();
  await page.getByRole("tab", { name: /^Datei auswählen/ }).click();
  await page.getByLabel("Rezeptdatei (JSON oder PDF)").setInputFiles({
    name: "slow.json",
    mimeType: "application/json",
    buffer: Buffer.from(
      JSON.stringify({
        format: "foody-recipes",
        version: 1,
        recipes: [recipe],
      }),
    ),
  });
  await expect(
    page.getByRole("button", {
      name: "Rezept übernehmen",
      exact: true,
      includeHidden: true,
    }),
  ).toBeDisabled();
  await expect(
    page.getByRole("tab", { name: /^Link einfügen/ }),
  ).toBeDisabled();
  await page.evaluate(() => (window as any).releaseFileImport());
  await page
    .getByRole("checkbox", {
      name: "Identische Rezepte überspringen",
      exact: true,
    })
    .uncheck();
  await expect(
    page.getByText("1 Rezept bereit zum Importieren", { exact: true }),
  ).toBeVisible();
  await page.getByRole("tab", { name: /^Link einfügen/ }).click();
  await page.getByLabel("Rezeptadresse").fill("https://example.com/recipe");
  const requested = page.waitForRequest("**/api/import");
  await page
    .getByRole("button", { name: "Rezept übernehmen", exact: true })
    .click();
  await requested;
  await expect(
    page.getByRole("tab", { name: /^Datei auswählen/ }),
  ).toBeDisabled();
  await expect(page.getByLabel("Rezeptdatei (JSON oder PDF)")).toBeDisabled();
  await expect(
    page.getByRole("button", {
      name: "1 Rezept importieren",
      exact: true,
      includeHidden: true,
    }),
  ).toBeDisabled();
  const aborted = page.waitForEvent("requestfailed", (request) =>
    request.url().endsWith("/api/import"),
  );
  await page.getByRole("button", { name: "Schließen", exact: true }).click();
  await aborted;
  release();
  await responseHandled;
  await expect(page.getByRole("dialog")).toHaveCount(0);
});
