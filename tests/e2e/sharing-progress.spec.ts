import { test, expect } from "./fixtures.ts";
import { randomUUID } from "node:crypto";
import AxeBuilder from "@axe-core/playwright";

test("sharing, loading and accepting show real recipe counts and percentages", async ({
  page,
  request,
}) => {
  await page.addInitScript(() => {
    const original = window.fetch.bind(window);
    let heldPage = false;
    window.fetch = async (input, init) => {
      const response = await original(input, init);
      const path = String(input);
      if (
        path === "/api/recipe-shares/resolve" &&
        Number(JSON.parse(String(init?.body)).offset) > 0 &&
        !heldPage
      ) {
        heldPage = true;
        await new Promise<void>((resolve) => {
          (window as any).releaseSharePage = resolve;
        });
      }
      if (
        !response.headers
          .get("Content-Type")
          ?.startsWith("application/x-ndjson")
      )
        return response;
      const lines = (await response.text()).trim().split("\n");
      const total = JSON.parse(lines[0]).total;
      const middle = lines.findIndex((line) => {
        const message = JSON.parse(line);
        return message.type === "progress" && message.completed >= total / 2;
      });
      const encoder = new TextEncoder();
      return new Response(
        new ReadableStream({
          start(controller) {
            controller.enqueue(
              encoder.encode(lines.slice(0, middle + 1).join("\n") + "\n"),
            );
            (window as any).releaseShareOperation = () => {
              controller.enqueue(
                encoder.encode(lines.slice(middle + 1).join("\n") + "\n"),
              );
              controller.close();
            };
          },
        }),
        { status: response.status, headers: response.headers },
      );
    };
  });
  const { rows } = await (await request.get("/api/state")).json();
  const recipe = rows.find((row: any) => row.kind === "recipe").data;
  expect(
    (
      await request.post("/api/sync", {
        data: {
          operations: Array.from({ length: 44 }, (_, index) => ({
            opId: randomUUID(),
            id: randomUUID(),
            kind: "recipe",
            baseRev: 0,
            data: { ...recipe, title: `Fortschrittsgericht ${index + 1}` },
          })),
        },
      })
    ).ok(),
  ).toBe(true);
  await page.goto("/");
  await page.getByRole("button", { name: "Gerichte", exact: true }).click();
  await page
    .getByRole("button", { name: "Mehr Aktionen", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Rezepte auswählen", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Alles auswählen", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Auswahl teilen", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Freigabelink erstellen", exact: true })
    .click();
  const creation = page.getByRole("progressbar", {
    name: "Freigabe erstellen",
  });
  await expect(creation).toHaveAttribute("value", "25");
  await expect(creation).toHaveAttribute("max", "50");
  await expect(page.locator(".share-progress")).toContainText("50 %");
  await expect(creation).toBeInViewport();
  await page.screenshot({ path: "test-results/sharing-progress-create.png" });
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  await page.evaluate(() => (window as any).releaseShareOperation());
  const link = page.getByRole("textbox", { name: "Freigabelink", exact: true });
  await expect(link).toBeVisible();
  const url = await link.inputValue();
  const destination = await (
    await request.post("/api/households", {
      data: { name: "Fortschritt Ziel" },
    })
  ).json();
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(url);
  const loading = page.getByRole("progressbar", { name: "Rezepte laden" });
  await expect(loading).toHaveAttribute("value", "20");
  await expect(loading).toHaveAttribute("max", "50");
  await expect(page.locator(".share-progress")).toContainText("40 %");
  await page.screenshot({ path: "test-results/sharing-progress-load.png" });
  await page.evaluate(() => (window as any).releaseSharePage());
  await expect(page.locator(".shared-recipe")).toHaveCount(50);
  await page
    .getByRole("combobox", { name: "Empfangender Haushalt", exact: true })
    .selectOption(destination.household.id);
  await page
    .getByRole("button", { name: "Rezepte übernehmen", exact: true })
    .click();
  const accepting = page.getByRole("progressbar", {
    name: "Rezepte übernehmen",
  });
  await expect(accepting).toHaveAttribute("value", "25");
  await expect(accepting).toHaveAttribute("max", "50");
  await expect(accepting).toBeInViewport();
  await page.screenshot({ path: "test-results/sharing-progress-accept.png" });
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  await page.evaluate(() => (window as any).releaseShareOperation());
  await expect(
    page.getByRole("button", { name: "Rezepte übernommen", exact: true }),
  ).toBeVisible();
  await expect(accepting).toHaveCount(0);
});
