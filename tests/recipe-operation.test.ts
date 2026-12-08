import test from "node:test";
import assert from "node:assert/strict";
import { recipeOperation } from "../src/recipe-operation.ts";

test("recipe operations consume streamed recipe counts and return only the final result", async () => {
  const encoder = new TextEncoder();
  const messages = [
    { type: "progress", completed: 0, total: 4 },
    { type: "progress", completed: 2, total: 4 },
    { type: "progress", completed: 4, total: 4 },
    { type: "result", result: { title: "Gemüse" } },
  ]
    .map((message) => JSON.stringify(message) + "\n")
    .join("");
  const bytes = encoder.encode(messages);
  const request: typeof fetch = async (_url, init) => {
    assert.equal(
      new Headers(init?.headers).get("Accept"),
      "application/x-ndjson",
    );
    return new Response(
      new ReadableStream({
        start(controller) {
          for (let offset = 0; offset < bytes.length; offset += 7)
            controller.enqueue(bytes.slice(offset, offset + 7));
          controller.close();
        },
      }),
      { headers: { "Content-Type": "application/x-ndjson" } },
    );
  };
  const progress: unknown[] = [];
  const result = await recipeOperation(
    "/operation",
    {},
    {
      csrfToken: "csrf",
      householdId: "home",
      signal: new AbortController().signal,
      onProgress: (value) => progress.push(value),
    },
    request,
  );
  assert.deepEqual(result, { title: "Gemüse" });
  assert.deepEqual(progress, [
    { completed: 0, total: 4 },
    { completed: 2, total: 4 },
    { completed: 4, total: 4 },
  ]);
});

const options = () => ({
  csrfToken: "csrf",
  householdId: "home",
  signal: new AbortController().signal,
  onProgress: () => {},
});

test("interrupted operations and server errors cannot become a successful result", async () => {
  for (const lines of [
    [{ type: "progress", completed: 1, total: 2 }],
    [
      { type: "progress", completed: 1, total: 2 },
      { type: "error", error: "Operation failed" },
    ],
  ]) {
    const request: typeof fetch = async () =>
      new Response(lines.map((line) => JSON.stringify(line)).join("\n"), {
        headers: { "Content-Type": "application/x-ndjson" },
      });
    await assert.rejects(recipeOperation("/operation", {}, options(), request));
  }
});

test("invalid and regressing progress is rejected", async () => {
  for (const next of [
    { completed: 0, total: 2 },
    { completed: 3, total: 2 },
    { completed: 1, total: 3 },
    { completed: 1.5, total: 2 },
  ]) {
    const request: typeof fetch = async () =>
      new Response(
        [
          { type: "progress", completed: 1, total: 2 },
          { type: "progress", ...next },
          { type: "result", result: {} },
        ]
          .map((line) => JSON.stringify(line))
          .join("\n"),
        { headers: { "Content-Type": "application/x-ndjson" } },
      );
    await assert.rejects(recipeOperation("/operation", {}, options(), request));
  }
});

test("aborting an operation cancels an open response stream", async () => {
  const controller = new AbortController();
  let cancelled = false;
  const request: typeof fetch = async () =>
    new Response(
      new ReadableStream({
        start(stream) {
          stream.enqueue(
            new TextEncoder().encode(
              '{"type":"progress","completed":0,"total":2}\n',
            ),
          );
        },
        cancel() {
          cancelled = true;
        },
      }),
      { headers: { "Content-Type": "application/x-ndjson" } },
    );
  await assert.rejects(
    recipeOperation(
      "/operation",
      {},
      {
        ...options(),
        signal: controller.signal,
        onProgress: () => controller.abort(),
      },
      request,
    ),
    { name: "AbortError" },
  );
  assert.equal(cancelled, true);
});

test("ordinary JSON authorization errors retain the server message", async () => {
  const request: typeof fetch = async () =>
    Response.json({ error: "Access denied" }, { status: 403 });
  await assert.rejects(
    recipeOperation("/operation", {}, options(), request),
    /Access denied/,
  );
});
