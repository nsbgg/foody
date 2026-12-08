import test from "node:test";
import assert from "node:assert/strict";
import express from "express";
import { once } from "node:events";
import { DatabaseSync } from "node:sqlite";
import { randomUUID } from "node:crypto";
import { Store } from "../server/store.ts";
import { HouseholdService } from "../server/households.ts";
import type { AccountService } from "../server/accounts.ts";
import { installRecipeExportImages } from "../server/recipe-export-images.ts";

const url = "https://images.example/main.jpg";
async function fixture(
  fetchImage = async (_url: string) => ({
    bytes: new Uint8Array([0xff, 0xd8, 0xff]),
    contentType: "image/jpeg",
  }),
) {
  const db = new DatabaseSync(":memory:");
  db.exec(
    "PRAGMA foreign_keys=ON; CREATE TABLE users(id TEXT PRIMARY KEY,name TEXT,email TEXT); CREATE TABLE sessions(userId TEXT,activeHouseholdId TEXT)",
  );
  for (const id of ["alice", "bob"])
    db.prepare("INSERT INTO users VALUES (?,?,?)").run(
      id,
      id,
      `${id}@example.com`,
    );
  const households = new HouseholdService(db);
  const home = households.create("alice", "Home");
  const other = households.create("bob", "Other home");
  const store = new Store(":memory:");
  store.apply(
    {
      opId: randomUUID(),
      id: "recipe-1",
      kind: "recipe",
      baseRev: 0,
      data: {
        title: "Pasta",
        description: "Fresh",
        servings: 2,
        minutes: 20,
        ingredients: [],
        steps: ["Cook"],
        image: url,
        images: ["https://images.example/extra.webp"],
        source: "",
        category: "Pasta",
        archived: false,
      },
    },
    home.id,
  );
  const state = { userId: "alice" as string | null };
  const accounts = {
    requireUser(_req: express.Request, res: express.Response) {
      if (!state.userId) {
        res.status(401).json({ error: "Sign in" });
        return null;
      }
      return { userId: state.userId, activeHouseholdId: home.id };
    },
    authenticatedUserId() {
      return state.userId;
    },
    csrf(req: express.Request, res: express.Response) {
      if (req.get("X-CSRF-Token") !== "csrf") {
        res.status(403).json({ error: "CSRF" });
        return false;
      }
      return true;
    },
  } as unknown as AccountService;
  const app = express();
  app.use(express.json());
  installRecipeExportImages(app, accounts, households, store, fetchImage);
  const server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = server.address();
  assert.ok(address && typeof address === "object");
  const send = (body: unknown, headers: Record<string, string> = {}) =>
    fetch(`http://127.0.0.1:${address.port}/api/recipe-images`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-CSRF-Token": "csrf",
        "X-Household-Id": home.id,
        ...headers,
      },
      body: JSON.stringify(body),
    });
  const close = async () => {
    server.closeAllConnections();
    await new Promise<void>((resolve) => server.close(() => resolve()));
    store.db.close();
    db.close();
  };
  return { send, close, state, home, other, households, db, store };
}

test("household image export serves only current authorized recipe images", async () => {
  const requested: string[] = [];
  const f = await fixture(async (image) => {
    requested.push(image);
    return {
      bytes: new Uint8Array([0xff, 0xd8, 0xff]),
      contentType: "image/jpeg",
    };
  });
  try {
    const response = await f.send({ recipeId: "recipe-1", url });
    assert.equal(response.status, 200);
    assert.equal(response.headers.get("Content-Type"), "image/jpeg");
    assert.equal(response.headers.get("Cache-Control"), "no-store");
    assert.equal(response.headers.get("X-Content-Type-Options"), "nosniff");
    assert.deepEqual(
      new Uint8Array(await response.arrayBuffer()),
      new Uint8Array([0xff, 0xd8, 0xff]),
    );
    assert.equal(
      (
        await f.send({
          recipeId: "recipe-1",
          url: "https://images.example/extra.webp",
        })
      ).status,
      200,
    );
    assert.equal(
      (
        await f.send({
          recipeId: "recipe-1",
          url: "https://images.example/unshared.jpg",
        })
      ).status,
      404,
    );
    assert.equal(
      (
        await f.send(
          { recipeId: "recipe-1", url },
          { "X-Household-Id": f.other.id },
        )
      ).status,
      404,
    );
    assert.equal((await f.send({ recipeId: "missing", url })).status, 404);
    assert.equal(
      (await f.send({ recipeId: "recipe-1", url }, { "X-CSRF-Token": "wrong" }))
        .status,
      403,
    );
    assert.equal(
      (await f.send({ recipeId: "recipe-1", url }, { "X-Household-Id": "" }))
        .status,
      400,
    );
    f.state.userId = null;
    assert.equal((await f.send({ recipeId: "recipe-1", url })).status, 401);
    assert.deepEqual(requested, [url, "https://images.example/extra.webp"]);
  } finally {
    await f.close();
  }
});

test("in-flight household images revalidate logout, membership and changed recipe images", async () => {
  for (const change of ["logout", "membership", "image"]) {
    let release!: () => void;
    let started!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const fetching = new Promise<void>((resolve) => {
      started = resolve;
    });
    const f = await fixture(async () => {
      started();
      await gate;
      return {
        bytes: new Uint8Array([0xff, 0xd8, 0xff]),
        contentType: "image/jpeg",
      };
    });
    try {
      const pending = f.send({ recipeId: "recipe-1", url });
      await fetching;
      if (change === "logout") f.state.userId = null;
      else if (change === "membership")
        f.db
          .prepare(
            "DELETE FROM household_members WHERE userId=? AND householdId=?",
          )
          .run("alice", f.home.id);
      else {
        const row = f.store
          .rows(f.home.id)
          .find((row) => row.id === "recipe-1")!;
        f.store.apply(
          {
            opId: randomUUID(),
            id: row.id,
            kind: "recipe",
            baseRev: row.rev,
            data: { ...row.data, image: "https://images.example/new.jpg" },
          },
          f.home.id,
        );
      }
      release();
      assert.equal((await pending).status, change === "logout" ? 401 : 404);
    } finally {
      release();
      await f.close();
    }
  }
});

test("household image work is bounded and transport failures release their slot", async () => {
  let release!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  let started = 0;
  let fail = false;
  const f = await fixture(async () => {
    if (fail) throw new Error("private transport details");
    started++;
    await gate;
    return {
      bytes: new Uint8Array([0xff, 0xd8, 0xff]),
      contentType: "image/jpeg",
    };
  });
  try {
    const pending = [
      f.send({ recipeId: "recipe-1", url }),
      f.send({ recipeId: "recipe-1", url }),
      f.send({ recipeId: "recipe-1", url }),
    ];
    for (let attempt = 0; started < 3 && attempt < 100; attempt++)
      await new Promise((resolve) => setTimeout(resolve, 5));
    assert.equal(started, 3);
    const busy = await f.send({ recipeId: "recipe-1", url });
    assert.equal(busy.status, 429);
    assert.equal(busy.headers.get("Retry-After"), "1");
    release();
    for (const response of await Promise.all(pending))
      assert.equal(response.status, 200);
    fail = true;
    const failed = await f.send({ recipeId: "recipe-1", url });
    assert.equal(failed.status, 500);
    assert.ok(!(await failed.text()).includes("private transport details"));
    fail = false;
    assert.equal((await f.send({ recipeId: "recipe-1", url })).status, 200);
  } finally {
    release();
    await f.close();
  }
});
