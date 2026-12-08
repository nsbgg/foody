import { test, expect } from "./fixtures.ts";
import { randomUUID } from "node:crypto";
import AxeBuilder from "@axe-core/playwright";

test.use({ hasTouch: true });

test("popup recipes open directly with mouse and keyboard", async ({
  page,
}) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Gerichte", exact: true }).click();
  const rail = page.getByRole("slider", { name: "Gerichte nach Alphabet" });
  const box = (await rail.boundingBox())!;
  await page.mouse.move(
    box.x + box.width / 2,
    box.y + (box.height * 16.5) / 27,
  );
  const popup = page.locator(".recipe-alphabet-preview");
  await popup.getByRole("button", { name: "Pasta 2", exact: true }).click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await expect(
    page
      .getByRole("dialog")
      .getByRole("heading", { name: "Pasta 2", exact: true }),
  ).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await rail.focus();
  await rail.press("p");
  await rail.press("Tab");
  await expect(popup.getByRole("button").first()).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(popup).toHaveCount(0);
  await expect(rail).toBeFocused();
  await rail.press("p");
  await rail.press("Tab");
  await popup.getByRole("button", { name: "Pasta 1", exact: true }).focus();
  await page.keyboard.press("Enter");
  await expect(
    page
      .getByRole("dialog")
      .getByRole("heading", { name: "Pasta 1", exact: true }),
  ).toBeVisible();
  await page.keyboard.press("Escape");
  await page.setViewportSize({ width: 844, height: 320 });
  await rail.focus();
  await rail.press("p");
  const popupBounds = (await popup.boundingBox())!;
  const header = (await page.locator(".app-header").boundingBox())!;
  expect(popupBounds.y).toBeGreaterThanOrEqual(header.y + header.height);
  expect(popupBounds.y + popupBounds.height).toBeLessThanOrEqual(320);
  await page.screenshot({ path: "test-results/alphabet-popup-landscape.png" });
  await popup.getByRole("button", { name: "Pasta 3", exact: true }).click();
  await expect(
    page
      .getByRole("dialog")
      .getByRole("heading", { name: "Pasta 3", exact: true }),
  ).toBeVisible();
});

test("hover previews the pointed letter without scrolling or selecting it", async ({
  page,
}) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Gerichte", exact: true }).click();
  const rail = page.getByRole("slider", { name: "Gerichte nach Alphabet" });
  const box = (await rail.boundingBox())!;
  const original = await rail.getAttribute("aria-valuetext");
  const scroll = await page.evaluate(() => scrollY);
  await page.mouse.move(
    box.x + box.width / 2,
    box.y + (box.height * 16.5) / 27,
  );
  const preview = page.locator(".recipe-alphabet-preview");
  await expect(preview).toBeVisible();
  await expect(preview.locator("strong")).toHaveText("P");
  expect(
    (await preview.getByRole("button").allTextContents()).every((title) =>
      title.startsWith("P"),
    ),
  ).toBe(true);
  await expect(preview.locator(".is-current")).toHaveText("Pasta 1");
  await expect(rail).toHaveAttribute("aria-valuetext", original!);
  expect(await page.evaluate(() => scrollY)).toBe(scroll);
  const popupBox = (await preview.boundingBox())!;
  await page.mouse.move(
    popupBox.x + popupBox.width / 2,
    popupBox.y + popupBox.height / 2,
    { steps: 8 },
  );
  await expect(preview).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(preview).toHaveCount(0);
  await page.mouse.move(10, 250);
  await page.mouse.move(
    box.x + box.width / 2,
    box.y + (box.height * 16.5) / 27,
  );
  await expect(preview).toBeVisible();
  await page.screenshot({ path: "test-results/alphabet-hover.png" });
  await page.mouse.move(10, 250);
  await expect(preview).toHaveCount(0);
  for (const slot of [1.5, 26.5]) {
    await page.mouse.move(
      box.x + box.width / 2,
      box.y + (box.height * slot) / 27,
    );
    await expect(preview).toBeVisible();
    const names = await preview.getByRole("button").allTextContents();
    expect(names.length).toBeGreaterThan(0);
    expect(
      names.every((title) =>
        slot === 1.5 ? title.startsWith("Ä") : title.startsWith("Z"),
      ),
    ).toBe(true);
    const target = (await preview.boundingBox())!;
    await page.mouse.move(
      target.x + target.width / 2,
      target.y + target.height / 2,
      { steps: 8 },
    );
    await expect(preview).toBeVisible();
    await page.mouse.move(10, 250);
    await expect(preview).toHaveCount(0);
  }
  await page.mouse.move(
    box.x + box.width / 2,
    box.y + (box.height * 16.5) / 27,
  );
  await rail.focus();
  await rail.press("z");
  await expect(preview.locator("strong")).toHaveText("Z");
});

test.beforeEach(async ({ request }) => {
  const { rows } = await (await request.get("/api/state")).json();
  const recipe = rows.find((row: any) => row.kind === "recipe").data;
  const titles = [
    "Äpfel aus dem Ofen",
    "Zwiebelkuchen",
    ...Array.from({ length: 16 }, (_, i) => `Pasta ${i + 1}`),
  ];
  const operations = titles.map((title) => ({
    opId: randomUUID(),
    id: randomUUID(),
    kind: "recipe",
    baseRev: 0,
    data: { ...recipe, title, ingredients: [], archived: false },
  }));
  operations.push({
    opId: randomUUID(),
    id: randomUUID(),
    kind: "recipe",
    baseRev: 0,
    data: {
      ...recipe,
      title: "Archivierte Zitrone",
      ingredients: [],
      archived: true,
    },
  });
  expect((await request.post("/api/sync", { data: { operations } })).ok()).toBe(
    true,
  );
});

test("alphabet navigation supports keyboard, filters, archive and accessible mobile layout", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await page.getByRole("button", { name: "Gerichte", exact: true }).click();
  const rail = page.getByRole("slider", { name: "Gerichte nach Alphabet" });
  for (const width of [320, 390, 1440]) {
    await page.setViewportSize({ width, height: 844 });
    const addButton = (await page
      .getByRole("button", { name: "Neues Gericht", exact: true })
      .boundingBox())!;
    const alphabetBox = (await rail.boundingBox())!;
    expect(addButton.x + addButton.width).toBeLessThanOrEqual(alphabetBox.x);
  }
  await page.setViewportSize({ width: 390, height: 844 });
  await page.screenshot({ path: "test-results/alphabet-mobile-overview.png" });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.getByRole("button", { name: "Dunkelmodus", exact: true }).click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await page.screenshot({ path: "test-results/alphabet-mobile-dark.png" });
  await page.getByRole("button", { name: "Dunkelmodus", exact: true }).click();
  await rail.focus();
  await rail.press("p");
  await expect(rail).toHaveAttribute("aria-valuetext", "P: Pasta 1");
  await rail.press("ArrowDown");
  await expect(rail).toHaveAttribute("aria-valuetext", "P: Pasta 2");
  await rail.press("Enter");
  await expect(
    page.getByRole("button", { name: "Pasta 2", exact: true }),
  ).toBeFocused();
  const header = await page.locator(".app-header").boundingBox();
  const card = await page
    .locator(".recipe-card")
    .filter({ has: page.getByRole("button", { name: "Pasta 2", exact: true }) })
    .boundingBox();
  expect(card!.y).toBeGreaterThanOrEqual(header!.height);
  await rail.focus();
  await rail.press("End");
  await expect(rail).toHaveAttribute("aria-valuetext", /Z: Zwiebelkuchen/);
  await rail.press("Home");
  await expect(rail).toHaveAttribute("aria-valuetext", "A: Äpfel aus dem Ofen");
  const layout = await page.evaluate(() => ({
    viewport: innerWidth,
    content: document.documentElement.scrollWidth,
  }));
  expect(layout.content).toBe(layout.viewport);
  await page.screenshot({
    path: "test-results/alphabet-mobile.png",
    fullPage: false,
  });
  await expect(
    new AxeBuilder({ page })
      .include(".recipe-library")
      .analyze()
      .then((result) => result.violations),
  ).resolves.toEqual([]);
  await page.getByRole("textbox", { name: "Gerichte suchen" }).fill("Pasta");
  await rail.focus();
  await rail.press("Home");
  await expect(rail).toHaveAttribute("aria-valuetext", "P: Pasta 1");
  await page
    .getByRole("textbox", { name: "Gerichte suchen" })
    .fill("KeinTreffer123");
  await expect(rail).toHaveCount(0);
  await page.getByRole("textbox", { name: "Gerichte suchen" }).fill("");
  await page
    .getByRole("button", { name: "Mehr Aktionen", exact: true })
    .click();
  await page.getByRole("button", { name: "Archiv anzeigen" }).click();
  await rail.focus();
  await rail.press("Home");
  await expect(rail).toHaveAttribute(
    "aria-valuetext",
    "A: Archivierte Zitrone",
  );
});

test("slow pointer movement expands the letter for precise selection and release restores the alphabet", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");
  await page.getByRole("button", { name: "Gerichte", exact: true }).click();
  const rail = page.getByRole("slider", { name: "Gerichte nach Alphabet" });
  const rect = (await rail.boundingBox())!;
  await page.screenshot({ path: "test-results/alphabet-desktop-overview.png" });
  const x = rect.x + rect.width / 2;
  const y = rect.y + (rect.height * 16.5) / 27;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await expect(rail).toHaveAttribute("aria-valuetext", "P: Pasta 1");
  for (let step = 1; step <= 12; step++) {
    await page.waitForTimeout(20);
    await page.mouse.move(x, y + step);
    await expect(rail).toHaveAttribute("aria-valuetext", "P: Pasta 1");
  }
  await expect(page.locator(".recipe-alphabet")).toHaveAttribute(
    "data-mode",
    "fine",
  );
  await page.waitForTimeout(250);
  await page.mouse.move(x, y + 44);
  await expect(rail).toHaveAttribute("aria-valuetext", "P: Pasta 2");
  await page.screenshot({ path: "test-results/alphabet-desktop-fine.png" });
  await page.mouse.up();
  await expect(page.locator(".recipe-alphabet")).toHaveAttribute(
    "data-mode",
    "idle",
  );
  await page.mouse.move(x, rect.y + rect.height - 2);
  await page.mouse.down();
  await page.mouse.up();
  await expect(rail).toHaveAttribute(
    "aria-valuetext",
    "Z: Zitronenpasta mit Spinat",
  );
});

test("touch dragging captures the rail, cancellation cleans up and page scrolling still works", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await page.getByRole("button", { name: "Gerichte", exact: true }).click();
  const rail = page.getByRole("slider", { name: "Gerichte nach Alphabet" });
  const rect = (await rail.boundingBox())!;
  const x = rect.x + rect.width / 2;
  const y = rect.y + (rect.height * 16.5) / 27;
  const session = await page.context().newCDPSession(page);
  await session.send("Input.dispatchTouchEvent", {
    type: "touchStart",
    touchPoints: [{ x, y }],
  });
  await expect(rail).toHaveAttribute("aria-valuetext", "P: Pasta 1");
  await page.waitForTimeout(250);
  await session.send("Input.dispatchTouchEvent", {
    type: "touchMove",
    touchPoints: [{ x, y: y + 4 }],
  });
  await expect(page.locator(".recipe-alphabet")).toHaveAttribute(
    "data-mode",
    "fine",
  );
  await page.waitForTimeout(250);
  await session.send("Input.dispatchTouchEvent", {
    type: "touchMove",
    touchPoints: [{ x: x - 70, y: y + 36 }],
  });
  await expect(rail).toHaveAttribute("aria-valuetext", "P: Pasta 2");
  await session.send("Input.dispatchTouchEvent", {
    type: "touchCancel",
    touchPoints: [],
  });
  await expect(page.locator(".recipe-alphabet")).toHaveAttribute(
    "data-mode",
    "idle",
  );
  await expect(page.locator(".recipe-alphabet-preview")).toHaveCount(0);
  const previous = await page.evaluate(() => scrollY);
  await session.send("Input.dispatchTouchEvent", {
    type: "touchStart",
    touchPoints: [{ x: 120, y: 680 }],
  });
  await session.send("Input.dispatchTouchEvent", {
    type: "touchMove",
    touchPoints: [{ x: 120, y: 400 }],
  });
  await session.send("Input.dispatchTouchEvent", {
    type: "touchEnd",
    touchPoints: [],
  });
  await expect
    .poll(() => page.evaluate(() => scrollY))
    .toBeGreaterThan(previous);
  await session.detach();
});
