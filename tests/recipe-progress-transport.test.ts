import test from "node:test";
import assert from "node:assert/strict";
import { Worker } from "node:worker_threads";
import { once } from "node:events";

test("progress reaches the client while synchronous server work is still running", async () => {
  const completed = new SharedArrayBuffer(4);
  const worker = new Worker(
    `
    const { parentPort, workerData } = require("node:worker_threads");
    (async () => {
      const { default: express } = await import("express");
      const { installRecipeSharing } = await import(workerData.module);
      const app = express();
      app.use(express.json());
      const service = {
        create(_user, _household, _body, report) {
          report({ completed: 0, total: 2 });
          // Model synchronous SQLite work without yielding the server event loop.
          Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 1000);
          Atomics.store(new Int32Array(workerData.completed), 0, 1);
          report({ completed: 2, total: 2 });
          return { share: { id: "share" }, token: "secret" };
        },
      };
      const accounts = {
        requireUser: () => ({ userId: "user" }), csrf: () => true,
      };
      installRecipeSharing(app, service, accounts, {});
      const server = app.listen(0, "127.0.0.1", () => {
        parentPort.postMessage(server.address().port);
      });
    })().catch(error => { throw error; });
  `,
    {
      eval: true,
      workerData: {
        completed,
        module: new URL("../server/recipe-sharing.ts", import.meta.url).href,
      },
    },
  );
  try {
    const [port] = await once(worker, "message");
    const response = await fetch(
      `http://127.0.0.1:${port}/api/households/home/recipe-shares`,
      {
        method: "POST",
        signal: AbortSignal.timeout(5000),
        headers: {
          Accept: "application/x-ndjson",
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          recipeIds: ["a", "b"],
          target: { kind: "guest" },
          expiresInDays: 7,
        }),
      },
    );
    assert.equal(response.status, 201);
    const reader = response.body!.getReader();
    const first = await reader.read();
    const decoder = new TextDecoder();
    const initial = decoder.decode(first.value);
    assert.match(initial, /"completed":0/);
    assert.equal(
      Atomics.load(new Int32Array(completed), 0),
      0,
      "initial progress must arrive before work completes",
    );
    let remaining = "";
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      remaining += decoder.decode(value);
    }
    assert.match(remaining, /"type":"result"/);
    reader.releaseLock();
  } finally {
    await worker.terminate();
  }
});
