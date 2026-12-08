import test, { mock } from "node:test";
import assert from "node:assert/strict";
import { Agent, Response } from "undici";
import { createRecipeImageFetcher, ImportError } from "../server/importer.ts";

const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 0]);
function fixture(
  options: {
    resolve?: (host: string) => Promise<{ address: string; family: number }[]>;
    response?: (url: string) => Promise<Response>;
    timeoutMs?: number;
  } = {},
) {
  const pins: string[] = [];
  let requests = 0;
  const fetchImage = createRecipeImageFetcher({
    resolve:
      options.resolve ?? (async () => [{ address: "8.8.8.8", family: 4 }]),
    timeoutMs: options.timeoutMs ?? 1000,
    createAgent(settings) {
      const connect = settings.connect as { lookup: Function };
      connect.lookup(
        "rebound.invalid",
        {},
        (_error: unknown, address: string) => pins.push(address),
      );
      const agent = new Agent(settings);
      mock.method(agent, "destroy", async () => {});
      return agent;
    },
    request: async (url, init) => {
      requests++;
      assert.equal(init?.redirect, "manual");
      assert.equal(
        new Headers(init?.headers as HeadersInit).get("Cookie"),
        null,
      );
      return (
        options.response?.(String(url)) ??
        new Response(jpeg, { headers: { "Content-Type": "image/jpeg" } })
      );
    },
  });
  return {
    fetchImage,
    pins,
    get requests() {
      return requests;
    },
  };
}

test("recipe images retain binary bytes and pin their validated public address", async () => {
  const f = fixture();
  const image = await f.fetchImage("https://images.example/food.jpg");
  assert.deepEqual(image.bytes, jpeg);
  assert.equal(image.contentType, "image/jpeg");
  assert.deepEqual(f.pins, ["8.8.8.8"]);
});

test("image fetch rejects private DNS, redirect rebinding, credentials and unexpected ports", async () => {
  for (const address of [
    "127.0.0.1",
    "10.0.0.1",
    "169.254.169.254",
    "::1",
    "::ffff:192.168.1.1",
  ]) {
    const f = fixture({
      resolve: async () => [
        { address: "8.8.8.8", family: 4 },
        { address, family: address.includes(":") ? 6 : 4 },
      ],
    });
    await assert.rejects(
      f.fetchImage("https://images.example/main.jpg"),
      ImportError,
    );
    assert.equal(f.requests, 0);
  }
  for (const url of [
    "file:///etc/passwd",
    "https://name:secret@images.example/a",
    "https://images.example:9000/a",
  ]) {
    const f = fixture();
    await assert.rejects(f.fetchImage(url), ImportError);
    assert.equal(f.requests, 0);
  }
  const f = fixture({
    resolve: async (host) => [
      {
        address: host === "private.example" ? "127.0.0.1" : "8.8.8.8",
        family: 4,
      },
    ],
    response: async () =>
      new Response(null, {
        status: 302,
        headers: { Location: "https://private.example/a.jpg" },
      }),
  });
  await assert.rejects(
    f.fetchImage("https://images.example/main.jpg"),
    ImportError,
  );
  assert.equal(f.requests, 1);
});

test("image fetch rejects active content, oversized payloads and hanging DNS or response bodies", async () => {
  for (const type of [
    "text/html",
    "image/svg+xml",
    "application/octet-stream",
  ]) {
    const f = fixture({
      response: async () =>
        new Response("<svg/>", { headers: { "Content-Type": type } }),
    });
    await assert.rejects(
      f.fetchImage("https://images.example/a"),
      /Rezeptbild/,
    );
  }
  for (const response of [
    new Response(jpeg, {
      headers: { "Content-Type": "image/jpeg", "Content-Length": "5000001" },
    }),
    new Response(new Uint8Array(5_000_001), {
      headers: { "Content-Type": "image/jpeg" },
    }),
  ]) {
    const f = fixture({ response: async () => response });
    await assert.rejects(f.fetchImage("https://images.example/a"), /groß/);
  }
  const dns = fixture({
    resolve: async () => new Promise(() => {}),
    timeoutMs: 20,
  });
  await assert.rejects(dns.fetchImage("https://images.example/a"), ImportError);
  const body = fixture({
    response: async () =>
      new Response(
        new ReadableStream({
          start() {},
          cancel() {
            return new Promise(() => {});
          },
        }),
        { headers: { "Content-Type": "image/jpeg" } },
      ),
    timeoutMs: 20,
  });
  await assert.rejects(
    body.fetchImage("https://images.example/a"),
    ImportError,
  );
});
