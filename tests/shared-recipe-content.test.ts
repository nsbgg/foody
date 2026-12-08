import test from "node:test";
import assert from "node:assert/strict";
import { loadSharedRecipes } from "../src/shared-recipe-content.ts";
import { seedRows } from "../shared/seed.ts";

test("shared recipes load all pages and resume the same page after throttling", async () => {
  const recipe = seedRows().find((row) => row.kind === "recipe")!.data;
  const offsets: number[] = [];
  const progress: unknown[] = [];
  const request: typeof fetch = async (url, init) => {
    assert.equal(url, "/api/recipe-shares/resolve");
    const body = JSON.parse(String(init?.body));
    assert.equal(body.token, "private-share-secret");
    offsets.push(body.offset);
    if (offsets.length === 2)
      return Response.json(
        { error: "wait" },
        { status: 429, headers: { "Retry-After": "0" } },
      );
    return Response.json({
      id: "share",
      recipeCount: 25,
      createdAt: 1,
      expiresAt: 2,
      recipes: Array.from({ length: body.offset === 0 ? 20 : 5 }, (_, i) => ({
        ...recipe,
        title: `Gericht ${body.offset + i + 1}`,
      })),
      ...(body.offset === 0 ? { nextOffset: 20 } : {}),
    });
  };
  const result = await loadSharedRecipes(
    "private-share-secret",
    "csrf",
    new AbortController().signal,
    request,
    (value) => progress.push(value),
  );
  assert.equal(result.recipes.length, 25);
  assert.equal(result.recipes[24].title, "Gericht 25");
  assert.deepEqual(offsets, [0, 20, 20]);
  assert.deepEqual(progress, [
    { completed: 20, total: 25 },
    { completed: 25, total: 25 },
  ]);
});

test("a revoked later page rejects the whole preview instead of returning partial recipes", async () => {
  const recipe = seedRows().find((row) => row.kind === "recipe")!.data;
  let calls = 0;
  const request: typeof fetch = async () =>
    ++calls === 1
      ? Response.json({
          id: "share",
          recipeCount: 2,
          recipes: [recipe],
          nextOffset: 1,
        })
      : Response.json({ error: "Freigabe nicht verfügbar" }, { status: 404 });
  await assert.rejects(
    loadSharedRecipes("secret", "csrf", new AbortController().signal, request),
    /nicht verfügbar/,
  );
  assert.equal(calls, 2);
});

test("leaving a preview aborts a rate-limit wait without waiting for the timer", async () => {
  const controller = new AbortController();
  const request: typeof fetch = async () =>
    Response.json({}, { status: 429, headers: { "Retry-After": "60" } });
  const result = loadSharedRecipes(
    "secret",
    "csrf",
    controller.signal,
    request,
  );
  queueMicrotask(() => controller.abort());
  await assert.rejects(result, { name: "AbortError" });
});

test("invalid or missing continuation cannot silently truncate a preview", async () => {
  const recipe = seedRows().find((row) => row.kind === "recipe")!.data;
  for (const nextOffset of [0, 3, undefined]) {
    const request: typeof fetch = async () =>
      Response.json({
        id: "share",
        recipeCount: 2,
        recipes: [recipe],
        nextOffset,
      });
    await assert.rejects(
      loadSharedRecipes(
        "secret",
        "csrf",
        new AbortController().signal,
        request,
      ),
      /nicht vollständig/,
    );
  }
});
