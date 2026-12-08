import { test, expect } from "./fixtures.ts";
import AxeBuilder from "@axe-core/playwright";
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { importRecipesFile } from "../../src/recipe-files.ts";

test("shared recipe dialog has a large image, themed scrollbar and exports every writing system", async ({
  page,
  request,
  account,
}) => {
  const rows = (await (await request.get("/api/state")).json()).rows;
  const original = rows.find((row: any) => row.kind === "recipe").data;
  const recipe = {
    ...original,
    title: "Πίτα 饺子 🥞 — Gemüse‑Lasagne",
    description: "Frisches Gemüse mit Käse und Kräutern.",
    image: "https://images.example.test/lasagne.jpg",
    ingredients: [
      { name: "½ Becher crème fraîche · 豆腐", amount: 1, unit: "Stück" },
    ],
    steps: Array.from({ length: 12 }, (_, i) =>
      `${i + 1}. Gemüse schneiden. ${"Καλή όρεξη · 煮十分钟 · 🥞 ".repeat(12)}`.trim(),
    ),
  };
  await page.route(recipe.image, (route) =>
    route.fulfill({
      contentType: "image/svg+xml",
      body: '<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="750"><rect width="1200" height="750" fill="#d7f2e0"/><ellipse cx="600" cy="380" rx="380" ry="260" fill="#fff"/><ellipse cx="600" cy="380" rx="310" ry="190" fill="#e6c778"/><path d="M380 280h440v220H380z" fill="#b95b38"/><path d="M380 320h440m-440 60h440m-440 60h440" stroke="#f7df97" stroke-width="28"/></svg>',
    }),
  );
  const id = randomUUID();
  expect(
    (
      await request.post("/api/sync", {
        data: {
          operations: [
            {
              opId: randomUUID(),
              id,
              kind: "recipe",
              baseRev: 0,
              data: recipe,
            },
          ],
        },
      })
    ).status(),
  ).toBe(200);
  const share = await (
    await request.post(`/api/households/${account.householdId}/recipe-shares`, {
      data: { recipeIds: [id], target: { kind: "guest" }, expiresInDays: 7 },
    })
  ).json();
  const photo = await page.evaluate(() => {
    const canvas = document.createElement("canvas");
    canvas.width = 600;
    canvas.height = 375;
    const context = canvas.getContext("2d")!;
    context.fillStyle = "#d7f2e0";
    context.fillRect(0, 0, 600, 375);
    context.fillStyle = "#fff";
    context.beginPath();
    context.ellipse(300, 190, 190, 130, 0, 0, Math.PI * 2);
    context.fill();
    context.fillStyle = "#e6c778";
    context.beginPath();
    context.ellipse(300, 190, 155, 95, 0, 0, Math.PI * 2);
    context.fill();
    context.fillStyle = "#b95b38";
    context.fillRect(190, 140, 220, 110);
    context.fillStyle = "#f7df97";
    for (let y = 160; y < 250; y += 30) context.fillRect(190, y, 220, 14);
    return canvas.toDataURL("image/png").split(",")[1];
  });
  let photoRequests = 0;
  await page.route("**/api/recipe-shares/image", async (route) => {
    expect(route.request().postDataJSON()).toEqual({
      token: share.token,
      url: recipe.image,
    });
    photoRequests++;
    await route.fulfill({
      contentType: "image/png",
      body: Buffer.from(photo, "base64"),
    });
  });
  await page.goto(`/share#${share.token}`);
  await page
    .getByRole("button", { name: "Kachelansicht", exact: true })
    .click();
  const tileImage = await page.locator(".recipe-card .food-art").boundingBox();
  await page.getByRole("button", { name: recipe.title, exact: true }).click();
  const dialog = page.getByRole("dialog");
  const picture = dialog.locator(".food-art");
  await expect(picture).toBeVisible();
  const hero = await picture.boundingBox();
  const box = await dialog.boundingBox();
  expect(hero!.height).toBeGreaterThan(tileImage!.height + 100);
  expect(hero!.width).toBeGreaterThan(box!.width - 22);
  expect(
    await dialog.evaluate((el) => getComputedStyle(el).scrollbarColor),
  ).not.toBe("auto");
  // The actual painted scrollbar must stay inside the rounded dialog boundary.
  const cornerStyle = await page.addStyleTag({
    content:
      ".dialog::backdrop { background: rgb(20, 40, 30); } .dialog {scrollbar-color: auto !important;} .dialog::-webkit-scrollbar {width: 16px; background: lime;} .dialog::-webkit-scrollbar-thumb {background: red;}",
  });
  await dialog.hover({ position: { x: box!.width - 6, y: 40 } });
  const screenshot = await dialog.screenshot();
  const corner = await page.evaluate(async (data) => {
    const bytes = Uint8Array.from(atob(data), (character) =>
      character.charCodeAt(0),
    );
    const bitmap = await createImageBitmap(
      new Blob([bytes], { type: "image/png" }),
    );
    const canvas = document.createElement("canvas");
    canvas.width = bitmap.width;
    canvas.height = bitmap.height;
    const context = canvas.getContext("2d")!;
    context.drawImage(bitmap, 0, 0);
    bitmap.close();
    return Array.from(
      context.getImageData(canvas.width - 2, 2, 1, 1).data,
    ).slice(0, 3);
  }, screenshot.toString("base64"));
  expect(corner).toEqual([20, 40, 30]);
  await cornerStyle.evaluate((el) => el.parentNode?.removeChild(el));
  await page.screenshot({
    path: "test-results/share-recipe-dialog-desktop.png",
  });
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  await page.keyboard.press("PageDown");
  await expect
    .poll(() => dialog.evaluate((el) => el.scrollTop))
    .toBeGreaterThan(0);
  await page.keyboard.press("Escape");
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole("button", { name: recipe.title, exact: true }).click();
  await expect(picture).toBeInViewport({ ratio: 0.9 });
  await page.screenshot({
    path: "test-results/share-recipe-dialog-mobile.png",
  });
  expect((await picture.boundingBox())!.height).toBeGreaterThan(190);
  expect(await dialog.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(
    true,
  );
  await page.emulateMedia({ forcedColors: "active" });
  expect(
    await dialog.evaluate((el) => getComputedStyle(el).scrollbarColor),
  ).toBe("auto");
  await page.emulateMedia({ forcedColors: "none" });
  await page.keyboard.press("Escape");
  const downloading = page.waitForEvent("download", { timeout: 10000 });
  await page
    .getByRole("button", { name: "Als PDF exportieren", exact: true })
    .click();
  const download = await downloading;
  await download.saveAs("test-results/unicode-recipes.pdf");
  const bytes = await readFile((await download.path())!);
  const imported = await importRecipesFile(new File([bytes], "recipes.pdf"));
  expect(imported).toEqual([recipe]);
  const { PDFDocument, PDFRawStream, PDFName } = await import("pdf-lib");
  const pdf = await PDFDocument.load(bytes);
  expect(pdf.getPageCount()).toBeGreaterThan(1);
  const images = pdf.context
    .enumerateIndirectObjects()
    .filter(
      ([, obj]) =>
        obj instanceof PDFRawStream &&
        obj.dict.get(PDFName.of("Subtype")) === PDFName.of("Image"),
    );
  expect(images.length).toBeGreaterThan(0);
  expect(photoRequests).toBe(1);
  expect(
    images.some(
      ([, obj]) =>
        obj instanceof PDFRawStream &&
        obj.dict.get(PDFName.of("Width"))?.toString() === "600",
    ),
  ).toBe(true);
  await expect(page.locator(".shared-recipe-collection .error")).toHaveCount(0);
});
