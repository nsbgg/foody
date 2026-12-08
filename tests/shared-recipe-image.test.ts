import test from "node:test";
import assert from "node:assert/strict";
import { loadSharedRecipeImage } from "../src/shared-recipe-image.ts";

test("shared image loading keeps the capability in the POST body and returns the original image bytes", async () => {
  const request: typeof fetch = async (url, init) => {
    assert.equal(url, "/api/recipe-shares/image");
    assert.equal(init?.method, "POST");
    assert.equal(init?.credentials, "same-origin");
    assert.equal(init?.referrerPolicy, "no-referrer");
    assert.equal(init?.cache, "no-store");
    assert.deepEqual(JSON.parse(String(init?.body)), {
      token: "secret",
      url: "https://example.com/image.jpg",
    });
    return new Response(new Uint8Array([255, 216, 255, 1]), {
      headers: { "Content-Type": "image/jpeg" },
    });
  };
  assert.deepEqual(
    await loadSharedRecipeImage(
      "secret",
      "https://example.com/image.jpg",
      new AbortController().signal,
      request,
    ),
    new Uint8Array([255, 216, 255, 1]),
  );
});

test("temporary image throttling retries without losing the image", async () => {
  let calls = 0;
  const request: typeof fetch = async () =>
    ++calls === 1
      ? new Response(null, { status: 429, headers: { "Retry-After": "0" } })
      : new Response(new Uint8Array([1, 2]), {
          headers: { "Content-Type": "image/png" },
        });
  assert.deepEqual(
    await loadSharedRecipeImage(
      "secret",
      "https://example.com/image.jpg",
      new AbortController().signal,
      request,
    ),
    new Uint8Array([1, 2]),
  );
  assert.equal(calls, 2);
});

test("revoked, unavailable or non-image responses use the placeholder, and an aborted export never starts another request", async () => {
  for (const response of [
    new Response(null, { status: 404 }),
    new Response("html", { headers: { "Content-Type": "text/html" } }),
  ]) {
    assert.equal(
      await loadSharedRecipeImage(
        "secret",
        "https://example.com/image.jpg",
        new AbortController().signal,
        async () => response,
      ),
      null,
    );
  }
  const aborted = new AbortController();
  aborted.abort();
  let called = false;
  assert.equal(
    await loadSharedRecipeImage(
      "secret",
      "https://example.com/image.jpg",
      aborted.signal,
      async () => {
        called = true;
        return new Response();
      },
    ),
    null,
  );
  assert.equal(called, false);
});
