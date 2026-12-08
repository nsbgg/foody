import { test, expect } from "./fixtures.ts";
import { readFile } from "node:fs/promises";
import { PDFDocument, PDFName, PDFRawStream } from "pdf-lib";
import AxeBuilder from "@axe-core/playwright";
import { randomUUID } from "node:crypto";

test("library PDF includes the recipe photo through the household image proxy", async ({
  page,
  request,
  account,
}) => {
  const { rows } = await (await request.get("/api/state")).json();
  const recipe = rows.find((row: any) => row.kind === "recipe");
  const image = "https://PHOTOS.example/recipe photo.png";
  await request.post("/api/sync", {
    data: {
      operations: [
        {
          opId: randomUUID(),
          id: recipe.id,
          kind: "recipe",
          baseRev: recipe.rev,
          data: { ...recipe.data, image },
        },
      ],
    },
  });
  const png = await readFile(
    new URL("../../public/icon-192.png", import.meta.url),
  );
  await page.route(new URL(image).href, (route) =>
    route.fulfill({ contentType: "image/png", body: png }),
  );
  let fetched = 0;
  await page.route("**/api/recipe-images", async (route) => {
    fetched++;
    expect(route.request().postDataJSON()).toEqual({
      recipeId: recipe.id,
      url: image,
    });
    expect(route.request().headers()["x-household-id"]).toBe(
      account.householdId,
    );
    expect(route.request().headers()["x-csrf-token"]).toBeTruthy();
    await route.fulfill({ contentType: "image/png", body: png });
  });
  await page.goto("/");
  await page.getByRole("button", { name: "Gerichte", exact: true }).click();
  await page
    .getByLabel("Gerichte suchen", { exact: true })
    .fill(recipe.data.title);
  await page
    .getByRole("button", { name: "Mehr Aktionen", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Rezepte auswählen", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Alles auswählen", exact: true })
    .click();
  const downloading = page.waitForEvent("download");
  await page
    .getByRole("button", { name: "Als PDF exportieren", exact: true })
    .click();
  const download = await downloading;
  await download.saveAs("test-results/library-export-with-photo.pdf");
  const pdf = await PDFDocument.load(await readFile((await download.path())!));
  const xobjects = pdf.getPage(0).node.Resources()?.get(PDFName.of("XObject"));
  expect(xobjects).toBeTruthy();
  expect(
    pdf.context
      .enumerateIndirectObjects()
      .some(
        ([, object]) =>
          object instanceof PDFRawStream &&
          object.dict.get(PDFName.of("Subtype")) === PDFName.of("Image") &&
          object.dict.get(PDFName.of("Width"))?.toString() === "192" &&
          object.dict.get(PDFName.of("Height"))?.toString() === "192",
      ),
  ).toBe(true);
  expect(fetched).toBe(1);
  await page.screenshot({ path: "test-results/library-export-desktop.png" });
});

test("leaving the library cancels a pending PDF and prevents a late download", async ({
  page,
  request,
}) => {
  const { rows } = await (await request.get("/api/state")).json();
  const recipe = rows.find((row: any) => row.kind === "recipe");
  await request.post("/api/sync", {
    data: {
      operations: [
        {
          opId: randomUUID(),
          id: recipe.id,
          kind: "recipe",
          baseRev: recipe.rev,
          data: { ...recipe.data, image: "https://photos.example/pending.png" },
        },
      ],
    },
  });
  await page.route("https://photos.example/**", (route) => route.abort());
  let release!: () => void;
  const gate = new Promise<void>((resolve) => (release = resolve));
  let handled!: () => void;
  const done = new Promise<void>((resolve) => (handled = resolve));
  await page.route("**/api/recipe-images", async (route) => {
    await gate;
    await route
      .fulfill({ status: 422, json: { error: "Unavailable" } })
      .catch(() => {});
    handled();
  });
  await page.goto("/");
  await page.getByRole("button", { name: "Gerichte", exact: true }).click();
  await page
    .getByLabel("Gerichte suchen", { exact: true })
    .fill(recipe.data.title);
  await page
    .getByRole("button", { name: "Mehr Aktionen", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Rezepte auswählen", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Alles auswählen", exact: true })
    .click();
  const started = page.waitForRequest("**/api/recipe-images");
  let downloads = 0;
  page.on("download", () => downloads++);
  const pdf = page.getByRole("button", {
    name: "Als PDF exportieren",
    exact: true,
  });
  await pdf.click();
  await started;
  await expect(pdf).toBeDisabled();
  await expect(
    page.getByRole("button", { name: "Als JSON exportieren", exact: true }),
  ).toBeDisabled();
  const aborted = page.waitForEvent("requestfailed", (request) =>
    request.url().endsWith("/api/recipe-images"),
  );
  await page.getByRole("button", { name: "Wochenplan", exact: true }).click();
  await aborted;
  release();
  await done;
  await page.getByRole("button", { name: "Gerichte", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "Als PDF exportieren", exact: true }),
  ).toBeEnabled();
  expect(downloads).toBe(0);
});

test("library export is visible only in selection mode and exports the selected recipes", async ({
  page,
  request,
}) => {
  const { rows } = await (await request.get("/api/state")).json();
  const recipes = rows.filter(
    (row: any) => row.kind === "recipe" && !row.data.archived,
  );
  await page.goto("/");
  await page.getByRole("button", { name: "Gerichte", exact: true }).click();
  const json = page.getByRole("button", {
    name: "Als JSON exportieren",
    exact: true,
  });
  const pdf = page.getByRole("button", {
    name: "Als PDF exportieren",
    exact: true,
  });
  await expect(json).toHaveCount(0);
  await expect(pdf).toHaveCount(0);
  await page
    .getByRole("button", { name: "Mehr Aktionen", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Rezepte auswählen", exact: true })
    .click();
  await expect(json).toBeDisabled();
  await page
    .getByRole("button", { name: "Alles auswählen", exact: true })
    .click();
  const allDownload = page.waitForEvent("download");
  await json.click();
  const all = JSON.parse(
    await readFile((await (await allDownload).path())!, "utf8"),
  );
  expect(all.recipes.map((recipe: any) => recipe.title).sort()).toEqual(
    recipes.map((row: any) => row.data.title).sort(),
  );
  expect(
    all.recipes.every((recipe: any) => !("id" in recipe) && !("rev" in recipe)),
  ).toBe(true);
  await page
    .getByRole("button", { name: "Alles abwählen", exact: true })
    .click();
  await page
    .getByLabel("Gerichte suchen", { exact: true })
    .fill(recipes[0].data.title);
  await page
    .getByRole("button", { name: "Alles auswählen", exact: true })
    .click();
  const filteredDownload = page.waitForEvent("download");
  await json.click();
  const filtered = JSON.parse(
    await readFile((await (await filteredDownload).path())!, "utf8"),
  );
  expect(filtered.recipes.map((recipe: any) => recipe.title)).toEqual([
    recipes[0].data.title,
  ]);
  await page
    .getByRole("button", { name: "Auswahl beenden", exact: true })
    .click();
  await expect(json).toHaveCount(0);
  await expect(pdf).toHaveCount(0);
  await page.screenshot({ path: "test-results/library-without-export.png" });
  await page
    .getByRole("button", { name: "Mehr Aktionen", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Rezepte auswählen", exact: true })
    .click();
  const selectionBar = page.getByRole("region", {
    name: "Rezeptauswahl",
    exact: true,
  });
  await expect(
    selectionBar.getByRole("button", {
      name: "Als JSON exportieren",
      exact: true,
    }),
  ).toBeVisible();
  await expect(
    selectionBar.getByRole("button", {
      name: "Als PDF exportieren",
      exact: true,
    }),
  ).toBeVisible();
  await expect(json).toBeDisabled();
  await expect(pdf).toBeDisabled();
  await page
    .getByRole("checkbox", {
      name: `${recipes[0].data.title} auswählen`,
      exact: true,
    })
    .check();
  await page
    .getByLabel("Gerichte suchen", { exact: true })
    .fill("kein-rezept-gefunden");
  const selectedDownload = page.waitForEvent("download");
  await json.click();
  const selected = JSON.parse(
    await readFile((await (await selectedDownload).path())!, "utf8"),
  );
  expect(selected.recipes.map((recipe: any) => recipe.title)).toEqual([
    recipes[0].data.title,
  ]);
  const pdfDownload = page.waitForEvent("download");
  await pdf.click();
  const pdfDoc = await PDFDocument.load(
    await readFile((await (await pdfDownload).path())!),
  );
  expect(pdfDoc.getPageCount()).toBe(1);
  expect(
    JSON.parse(pdfDoc.getSubject()!.split("\n").slice(1).join("\n")).recipes[0]
      .title,
  ).toBe(recipes[0].data.title);
  await page.screenshot({ path: "test-results/library-selection-desktop.png" });
  await page.setViewportSize({ width: 390, height: 844 });
  await pdf.scrollIntoViewIfNeeded();
  await expect(pdf).toBeInViewport();
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  await page.screenshot({ path: "test-results/library-export-mobile.png" });
  const jsonBox = await json.boundingBox();
  const shareBox = await selectionBar
    .getByRole("button", { name: "Auswahl teilen", exact: true })
    .boundingBox();
  expect(jsonBox!.x + jsonBox!.width).toBeLessThanOrEqual(shareBox!.x);
  await page.setViewportSize({ width: 320, height: 700 });
  await pdf.scrollIntoViewIfNeeded();
  const narrowJson = await json.boundingBox();
  const narrowShare = await selectionBar
    .getByRole("button", { name: "Auswahl teilen", exact: true })
    .boundingBox();
  expect(narrowJson!.x + narrowJson!.width).toBeLessThanOrEqual(narrowShare!.x);
  await page.screenshot({ path: "test-results/library-selection-320.png" });
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
});
