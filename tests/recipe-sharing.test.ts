import test, { mock } from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { randomUUID } from "node:crypto";
import { HouseholdService } from "../server/households.ts";
import { Store } from "../server/store.ts";
import {
  RecipeSharingError,
  RecipeSharingService,
} from "../server/recipe-sharing.ts";
import {
  createRecipeShareSchema,
  type RecipeShareTarget,
} from "../shared/recipe-sharing.ts";
import type { Recipe } from "../shared/domain.ts";
import express from "express";
import { once } from "node:events";
import { installPublicRecipeSharing } from "../server/recipe-sharing.ts";
import type { AccountService } from "../server/accounts.ts";

const recipe: Recipe = {
  title: "Pasta",
  description: "Frisch",
  servings: 2,
  minutes: 20,
  ingredients: [{ name: "Pasta", amount: 200, unit: "g" }],
  steps: ["Kochen"],
  image: "",
  source: "https://example.com/pasta",
  category: "Vegetarisch",
  archived: false,
};
function fixture() {
  const db = new DatabaseSync(":memory:");
  db.exec(
    "PRAGMA foreign_keys=ON; CREATE TABLE users(id TEXT PRIMARY KEY,name TEXT,email TEXT); CREATE TABLE sessions(userId TEXT,activeHouseholdId TEXT)",
  );
  for (const id of ["alice", "bob", "eve"])
    db.prepare("INSERT INTO users VALUES (?,?,?)").run(
      id,
      id,
      `${id}@example.com`,
    );
  const households = new HouseholdService(db),
    store = new Store(":memory:");
  const source = households.create("alice", "Private source"),
    destination = households.create("bob", "Other home");
  const service = new RecipeSharingService(db, households, store);
  const ids = ["recipe-a", "recipe-b"];
  ids.forEach((id) =>
    store.apply(
      {
        opId: randomUUID(),
        id,
        kind: "recipe",
        baseRev: 0,
        data: { ...recipe, title: id },
      },
      source.id,
    ),
  );
  const create = (target: RecipeShareTarget = { kind: "guest" }) =>
    service.create("alice", source.id, {
      recipeIds: ids,
      target,
      expiresInDays: 7,
    });
  const close = () => {
    store.db.close();
    db.close();
  };
  return {
    db,
    households,
    store,
    source,
    destination,
    service,
    ids,
    create,
    close,
  };
}
function isUnavailable(error: unknown) {
  return error instanceof RecipeSharingError && error.status === 404;
}

test("large image batches authorize repeated downloads without decoding snapshot payloads", () => {
  const f = fixture();
  try {
    const ids = Array.from(
      { length: 500 },
      (_, index) => `image-recipe-${index}`,
    );
    ids.forEach((id, index) =>
      f.store.apply(
        {
          opId: randomUUID(),
          id,
          kind: "recipe",
          baseRev: 0,
          data: {
            ...recipe,
            title: `__snapshot_payload_marker__ ${index}`,
            image: `https://images.example/${index}.jpg`,
            images: ["data:image/jpeg;base64,/9j/" + "A".repeat(10_000)],
          },
        },
        f.source.id,
      ),
    );
    const { token } = f.service.create("alice", f.source.id, {
      recipeIds: ids,
      target: { kind: "guest" },
      expiresInDays: 7,
    });
    const parse = JSON.parse;
    const guard = mock.method(
      JSON,
      "parse",
      (text: string, reviver?: Parameters<typeof JSON.parse>[1]) => {
        assert.ok(
          !text.includes("__snapshot_payload_marker__"),
          "image authorization must not decode recipe payloads",
        );
        return parse(text, reviver);
      },
    );
    try {
      for (let index = 0; index < 500; index++) {
        const url = `https://images.example/${index}.jpg`;
        assert.equal(f.service.imageURL(token, null, url), url);
        assert.equal(f.service.imageURL(token, null, url), url);
      }
    } finally {
      guard.mock.restore();
    }
  } finally {
    f.close();
  }
});

test("preexisting normalized and legacy shares migrate their image capabilities only once", () => {
  const f = fixture();
  try {
    f.store.apply(
      {
        opId: randomUUID(),
        id: f.ids[0],
        kind: "recipe",
        baseRev: 1,
        data: {
          ...recipe,
          title: "__snapshot_payload_marker__",
          image: "https://images.example/main.jpg",
          images: [
            "https://images.example/extra.webp",
            "data:image/jpeg;base64,/9j/AAAA",
          ],
        },
      },
      f.source.id,
    );
    const legacy = f.create();
    const normalized = f.create();
    const legacyRecipes = f.service.resolve(legacy.token, null).recipes;
    f.db
      .prepare("DELETE FROM recipe_share_items WHERE shareId=?")
      .run(legacy.share.id);
    f.db
      .prepare("UPDATE recipe_shares SET snapshots=? WHERE id=?")
      .run(JSON.stringify(legacyRecipes), legacy.share.id);
    // Model an actual pre-index database before the next service initialization.
    f.db.exec(
      "DROP TABLE recipe_share_images; DROP TABLE recipe_share_image_index;",
    );
    const migrated = new RecipeSharingService(f.db, f.households, f.store);
    for (const share of [legacy, normalized]) {
      assert.equal(
        migrated.imageURL(share.token, null, "https://images.example/main.jpg"),
        "https://images.example/main.jpg",
      );
      assert.equal(
        migrated.imageURL(
          share.token,
          null,
          "https://images.example/extra.webp",
        ),
        "https://images.example/extra.webp",
      );
      assert.throws(
        () =>
          migrated.imageURL(
            share.token,
            null,
            "https://images.example/unshared.jpg",
          ),
        isUnavailable,
      );
      assert.deepEqual(
        migrated.resolve(share.token, null).recipes,
        legacyRecipes,
      );
    }
    const parse = JSON.parse;
    const guard = mock.method(
      JSON,
      "parse",
      (text: string, reviver?: Parameters<typeof JSON.parse>[1]) => {
        assert.ok(
          !text.includes("__snapshot_payload_marker__"),
          "completed image indexes must not rescan payloads after restart",
        );
        return parse(text, reviver);
      },
    );
    try {
      const restarted = new RecipeSharingService(f.db, f.households, f.store);
      assert.equal(
        restarted.imageURL(
          legacy.token,
          null,
          "https://images.example/main.jpg",
        ),
        "https://images.example/main.jpg",
      );
      restarted.revoke("alice", f.source.id, normalized.share.id);
      assert.throws(
        () =>
          restarted.imageURL(
            normalized.token,
            null,
            "https://images.example/main.jpg",
          ),
        isUnavailable,
      );
    } finally {
      guard.mock.restore();
    }
  } finally {
    f.close();
  }
});

test("image export authorizes only exact snapshot image URLs and rechecks share access", () => {
  const f = fixture();
  try {
    f.store.apply(
      {
        opId: randomUUID(),
        id: f.ids[0],
        kind: "recipe",
        baseRev: 1,
        data: {
          ...recipe,
          image: "https://images.example/main.jpg",
          images: ["https://images.example/extra.webp"],
        },
      },
      f.source.id,
    );
    const guest = f.create();
    assert.equal(
      f.service.imageURL(guest.token, null, "https://images.example/main.jpg"),
      "https://images.example/main.jpg",
    );
    assert.equal(
      f.service.imageURL(
        guest.token,
        null,
        "https://images.example/extra.webp",
      ),
      "https://images.example/extra.webp",
    );
    for (const url of [
      recipe.source,
      "https://images.example/other.jpg",
      "https://images.example/main.jpg?private=1",
      "data:image/jpeg;base64,/9j/AAAA",
    ])
      assert.throws(
        () => f.service.imageURL(guest.token, null, url),
        isUnavailable,
      );
    const personal = f.create({ kind: "user", email: "bob@example.com" });
    assert.throws(
      () =>
        f.service.imageURL(
          personal.token,
          null,
          "https://images.example/main.jpg",
        ),
      (error) => error instanceof RecipeSharingError && error.status === 401,
    );
    assert.throws(
      () =>
        f.service.imageURL(
          personal.token,
          "eve",
          "https://images.example/main.jpg",
        ),
      isUnavailable,
    );
    assert.equal(
      f.service.imageURL(
        personal.token,
        "bob",
        "https://images.example/main.jpg",
      ),
      "https://images.example/main.jpg",
    );
    f.service.revoke("alice", f.source.id, guest.share.id);
    assert.throws(
      () =>
        f.service.imageURL(
          guest.token,
          null,
          "https://images.example/main.jpg",
        ),
      isUnavailable,
    );
  } finally {
    f.close();
  }
});

test("the public image route returns only authorized raster bytes without allocating sessions", async () => {
  const f = fixture();
  const app = express();
  app.use(express.json());
  const requested: string[] = [];
  installPublicRecipeSharing(
    app,
    f.service,
    {
      authenticatedUserId(req: express.Request) {
        return req.get("X-Test-User") ?? null;
      },
    } as unknown as AccountService,
    async (url) => {
      requested.push(url);
      return {
        bytes: new Uint8Array([0xff, 0xd8, 0xff]),
        contentType: "image/jpeg",
      };
    },
  );
  const server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = server.address();
  assert.ok(address && typeof address === "object");
  const endpoint = `http://127.0.0.1:${address.port}/api/recipe-shares/image`;
  const send = (body: unknown, user?: string) =>
    fetch(endpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(user ? { "X-Test-User": user } : {}),
      },
      body: JSON.stringify(body),
    });
  try {
    const url = "https://images.example/main.jpg";
    f.store.apply(
      {
        opId: randomUUID(),
        id: f.ids[0],
        kind: "recipe",
        baseRev: 1,
        data: { ...recipe, image: url },
      },
      f.source.id,
    );
    const guest = f.create();
    const response = await send({ token: guest.token, url });
    assert.equal(response.status, 200);
    assert.equal(response.headers.get("Content-Type"), "image/jpeg");
    assert.equal(response.headers.get("Cache-Control"), "no-store");
    assert.equal(response.headers.get("Set-Cookie"), null);
    assert.deepEqual(
      new Uint8Array(await response.arrayBuffer()),
      new Uint8Array([0xff, 0xd8, 0xff]),
    );
    assert.equal(
      (await send({ token: guest.token, url: "https://other.example/private" }))
        .status,
      404,
    );
    const personal = f.create({ kind: "user", email: "bob@example.com" });
    assert.equal((await send({ token: personal.token, url })).status, 401);
    assert.equal(
      (await send({ token: personal.token, url }, "eve")).status,
      404,
    );
    assert.equal(
      (await send({ token: personal.token, url }, "bob")).status,
      200,
    );
    f.service.revoke("alice", f.source.id, guest.share.id);
    assert.equal((await send({ token: guest.token, url })).status, 404);
    assert.deepEqual(requested, [url, url]);
  } finally {
    server.closeAllConnections();
    await new Promise<void>((resolve) => server.close(() => resolve()));
    f.close();
  }
});

test("image proxy rechecks revocation after fetch and rejects excess concurrent work", async () => {
  const f = fixture();
  const app = express();
  app.use(express.json());
  let release!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  let started = 0;
  installPublicRecipeSharing(
    app,
    f.service,
    { authenticatedUserId: () => null } as unknown as AccountService,
    async () => {
      started++;
      await gate;
      return {
        bytes: new Uint8Array([0xff, 0xd8, 0xff]),
        contentType: "image/jpeg",
      };
    },
  );
  const server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = server.address();
  assert.ok(address && typeof address === "object");
  try {
    const url = "https://images.example/main.jpg";
    f.store.apply(
      {
        opId: randomUUID(),
        id: f.ids[0],
        kind: "recipe",
        baseRev: 1,
        data: { ...recipe, image: url },
      },
      f.source.id,
    );
    const guest = f.create();
    const send = () =>
      fetch(`http://127.0.0.1:${address.port}/api/recipe-shares/image`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token: guest.token, url }),
      });
    const pending = [send(), send(), send()];
    for (let attempt = 0; started < 3 && attempt < 100; attempt++)
      await new Promise((resolve) => setTimeout(resolve, 5));
    assert.equal(started, 3);
    const busy = await send();
    assert.equal(busy.status, 429);
    assert.equal(busy.headers.get("Retry-After"), "1");
    f.service.revoke("alice", f.source.id, guest.share.id);
    release();
    for (const response of await Promise.all(pending))
      assert.equal(response.status, 404);
  } finally {
    release();
    server.closeAllConnections();
    await new Promise<void>((resolve) => server.close(() => resolve()));
    f.close();
  }
});

test("sharing and accepting report processed recipes, with completion after success", () => {
  const f = fixture();
  try {
    const creation: unknown[] = [];
    const { share, token } = f.service.create(
      "alice",
      f.source.id,
      {
        recipeIds: f.ids,
        target: { kind: "guest" },
        expiresInDays: 7,
      },
      (progress) => creation.push(progress),
    );
    assert.deepEqual(creation, [
      { completed: 0, total: 2 },
      { completed: 1, total: 2 },
      { completed: 2, total: 2 },
    ]);
    const acceptance: unknown[] = [];
    f.service.accept("bob", share.id, token, f.destination.id, (progress) =>
      acceptance.push(progress),
    );
    assert.deepEqual(acceptance, creation);
  } finally {
    f.close();
  }
});

test("recipe shares are immutable bulk snapshots and tokens are hashed at rest", () => {
  const f = fixture();
  try {
    const { share, token } = f.create();
    assert.equal(token.length, 43);
    assert.ok(
      !JSON.stringify(
        f.db.prepare("SELECT * FROM recipe_shares").all(),
      ).includes(token),
    );
    f.store.apply(
      {
        opId: randomUUID(),
        id: f.ids[0],
        kind: "recipe",
        baseRev: 1,
        data: { ...recipe, title: "Changed" },
      },
      f.source.id,
    );
    const content = f.service.resolve(token, null);
    assert.equal(content.recipes[0].title, f.ids[0]);
    assert.equal(content.recipeCount, 2);
    assert.deepEqual(
      Object.keys(content).sort(),
      ["id", "recipeCount", "createdAt", "expiresAt", "recipes"].sort(),
    );
    assert.ok(!JSON.stringify(content).includes("Private source"));
    assert.equal(share.recipeCount, 2);
  } finally {
    f.close();
  }
});

test("sharing validates bounded lifetimes, nonempty selection, duplicates and target schema", () => {
  for (const expiresInDays of [0, 31, null, Infinity])
    assert.equal(
      createRecipeShareSchema.safeParse({
        recipeIds: ["a"],
        target: { kind: "guest" },
        expiresInDays,
      }).success,
      false,
    );
  for (const recipeIds of [[], ["a", "a"]])
    assert.equal(
      createRecipeShareSchema.safeParse({
        recipeIds,
        target: { kind: "guest" },
      }).success,
      false,
    );
  assert.equal(
    createRecipeShareSchema.safeParse({
      recipeIds: ["a"],
      target: { kind: "user", email: "invalid" },
    }).success,
    false,
  );
});

test("hundreds of recipes can be shared and imported together", () => {
  const f = fixture();
  try {
    const ids = Array.from({ length: 500 }, () => randomUUID());
    for (const id of ids)
      f.store.apply(
        { opId: randomUUID(), id, kind: "recipe", baseRev: 0, data: recipe },
        f.source.id,
      );
    const { share, token } = f.service.create("alice", f.source.id, {
      recipeIds: ids,
      target: { kind: "guest" },
      expiresInDays: 7,
    });
    assert.equal(share.recipeCount, 500);
    assert.equal(
      f.service.accept("bob", share.id, token, f.destination.id).recipeIds
        .length,
      500,
    );
    assert.equal(f.store.rows(f.destination.id).length, 500);
  } finally {
    f.close();
  }
});

test("fifty recipes with images can be shared and imported beyond eight MiB", () => {
  const f = fixture();
  try {
    const image = "data:image/jpeg;base64,/9j/" + "A".repeat(220_000);
    const ids = Array.from({ length: 50 }, (_, index) => {
      const id = randomUUID();
      f.store.apply(
        {
          opId: randomUUID(),
          id,
          kind: "recipe",
          baseRev: 0,
          data: { ...recipe, title: `Bildrezept ${index + 1}`, image },
        },
        f.source.id,
      );
      return id;
    });
    const { share, token } = f.service.create("alice", f.source.id, {
      recipeIds: ids,
      target: { kind: "guest" },
      expiresInDays: 7,
    });
    assert.equal(share.recipeCount, 50);
    const firstPage = f.service.resolve(token, null, 0);
    assert.equal(firstPage.recipes.length, 20);
    assert.equal(firstPage.nextOffset, 20);
    const secondPage = f.service.resolve(token, null, firstPage.nextOffset);
    assert.equal(secondPage.recipes.length, 20);
    const lastPage = f.service.resolve(token, null, secondPage.nextOffset);
    assert.equal(lastPage.recipes.length, 10);
    assert.equal(lastPage.nextOffset, undefined);
    const content = f.service.resolve(token, null);
    assert.equal(content.recipes.length, 50);
    assert.equal(content.recipes[0].image, image);
    assert.equal(content.recipes[49].title, "Bildrezept 50");
    const accepted = f.service.accept("bob", share.id, token, f.destination.id);
    assert.equal(accepted.recipeIds.length, 50);
    const copies = f.store.rows(f.destination.id);
    assert.equal(copies.length, 50);
    assert.ok(
      copies.every(
        (row) =>
          row.kind === "recipe" &&
          "image" in row.data &&
          row.data.image === image,
      ),
    );
    assert.equal(
      f.service.accept("bob", share.id, token, f.destination.id)
        .alreadyAccepted,
      true,
    );
    assert.equal(f.store.rows(f.destination.id).length, 50);
    f.service.revoke("alice", f.source.id, share.id);
    assert.throws(() => f.service.resolve(token, null, 20), isUnavailable);
  } finally {
    f.close();
  }
});

test("archived recipes can be explicitly shared as active independent copies", () => {
  const f = fixture();
  try {
    f.store.apply(
      {
        opId: randomUUID(),
        id: f.ids[0],
        kind: "recipe",
        baseRev: 1,
        data: { ...recipe, archived: true },
      },
      f.source.id,
    );
    const { token } = f.create();
    assert.equal(f.service.resolve(token, null).recipes[0].archived, false);
    assert.equal((f.store.rows(f.source.id)[0].data as Recipe).archived, true);
  } finally {
    f.close();
  }
});

test("source and household targets require membership and hide inaccessible recipes", () => {
  const f = fixture();
  try {
    assert.throws(() =>
      f.service.create("bob", f.source.id, {
        recipeIds: f.ids,
        target: { kind: "guest" },
        expiresInDays: 7,
      }),
    );
    assert.throws(() =>
      f.create({ kind: "household", householdId: f.destination.id }),
    );
    assert.throws(
      () =>
        f.service.create("alice", f.source.id, {
          recipeIds: ["missing"],
          target: { kind: "guest" },
          expiresInDays: 7,
        }),
      isUnavailable,
    );
    assert.throws(() => f.service.list("eve", f.source.id));
  } finally {
    f.close();
  }
});

test("expired, revoked, random and malformed share capabilities fail closed", () => {
  const f = fixture();
  try {
    const expired = f.create();
    f.db
      .prepare("UPDATE recipe_shares SET expiresAt=? WHERE id=?")
      .run(Date.now() - 1, expired.share.id);
    assert.throws(() => f.service.resolve(expired.token, null), isUnavailable);
    const revoked = f.create();
    f.service.revoke("alice", f.source.id, revoked.share.id);
    assert.throws(() => f.service.resolve(revoked.token, null), isUnavailable);
    assert.throws(() => f.service.resolve("x".repeat(43), null), isUnavailable);
    assert.throws(() => f.service.resolve("bad", null), isUnavailable);
    assert.throws(
      () => f.service.revoke("bob", f.destination.id, revoked.share.id),
      isUnavailable,
    );
  } finally {
    f.close();
  }
});

test("removing and rejoining a creator never reactivates an old link", () => {
  const f = fixture();
  try {
    const { token } = f.create();
    f.db
      .prepare("DELETE FROM household_members WHERE householdId=? AND userId=?")
      .run(f.source.id, "alice");
    assert.throws(() => f.service.resolve(token, null), isUnavailable);
    f.db
      .prepare("INSERT INTO household_members VALUES (?,?,?,?)")
      .run(f.source.id, "alice", "owner", Date.now());
    assert.throws(() => f.service.resolve(token, "alice"), isUnavailable);
  } finally {
    f.close();
  }
});

test("email-bound sharing requires both secret and signed-in matching recipient", () => {
  const f = fixture();
  try {
    const { token, share } = f.create({
      kind: "user",
      email: "bob@example.com",
    });
    assert.throws(
      () => f.service.resolve(token, null),
      (e) => e instanceof RecipeSharingError && e.status === 401,
    );
    assert.throws(() => f.service.resolve(token, "eve"), isUnavailable);
    assert.equal(f.service.resolve(token, "bob").targetHouseholdId, undefined);
    assert.equal(f.service.resolve(token, "bob").recipes.length, 2);
    assert.throws(
      () => f.service.accept("bob", share.id, "x".repeat(43), f.destination.id),
      isUnavailable,
    );
    assert.throws(() => f.service.accept("bob", share.id, token, f.source.id));
  } finally {
    f.close();
  }
});

test("acceptance copies all recipes with fresh IDs and is idempotent per household", () => {
  const f = fixture();
  try {
    const { token, share } = f.create();
    const first = f.service.accept("bob", share.id, token, f.destination.id);
    const again = f.service.accept("bob", share.id, token, f.destination.id);
    assert.equal(first.alreadyAccepted, false);
    assert.equal(again.alreadyAccepted, true);
    assert.deepEqual(first.recipeIds, again.recipeIds);
    assert.ok(first.recipeIds.every((id) => !f.ids.includes(id)));
    assert.equal(f.store.rows(f.destination.id).length, 2);
    assert.equal(f.store.rows(f.source.id).length, 2);
    assert.throws(
      () => f.service.accept("bob", randomUUID(), token, f.destination.id),
      isUnavailable,
    );
    f.service.revoke("alice", f.source.id, share.id);
    assert.equal(f.store.rows(f.destination.id).length, 2);
  } finally {
    f.close();
  }
});

test("household-bound sharing cannot be read or imported by other households", () => {
  const f = fixture();
  try {
    f.db
      .prepare("INSERT INTO household_members VALUES (?,?,?,?)")
      .run(f.destination.id, "alice", "member", Date.now());
    const { token, share } = f.create({
      kind: "household",
      householdId: f.destination.id,
    });
    assert.equal(
      f.service.resolve(token, "bob").targetHouseholdId,
      f.destination.id,
    );
    assert.throws(() => f.service.resolve(token, "eve"), isUnavailable);
    assert.throws(
      () => f.service.accept("alice", share.id, token, f.source.id),
      isUnavailable,
    );
    assert.equal(
      f.service.accept("bob", share.id, token, f.destination.id).recipeIds
        .length,
      2,
    );
  } finally {
    f.close();
  }
});

test("private metadata and unsafe resource protocols never enter shared snapshots", () => {
  const f = fixture();
  try {
    f.store.apply(
      {
        opId: randomUUID(),
        id: f.ids[0],
        kind: "recipe",
        baseRev: 1,
        data: {
          ...recipe,
          image: "javascript:alert(1)",
          images: ["https://user:password@example.com/x", "file:///private"],
          source: "javascript:alert(1)",
          secret: "private",
        } as Recipe,
      },
      f.source.id,
    );
    const { token } = f.create();
    const content = f.service.resolve(token, null);
    assert.equal(content.recipes[0].image, "");
    assert.deepEqual(content.recipes[0].images, []);
    assert.equal(content.recipes[0].source, "");
    assert.ok(!JSON.stringify(content).includes("private"));
  } finally {
    f.close();
  }
});

test("batch copy rollback leaves neither recipes nor receipt on storage failure", () => {
  const f = fixture();
  try {
    const { token, share } = f.create();
    f.store.db.exec(
      "CREATE TRIGGER reject_second BEFORE INSERT ON household_rows WHEN json_extract(NEW.data,'$.title')='recipe-b' BEGIN SELECT RAISE(ABORT,'test failure'); END;",
    );
    const progress: { completed: number; total: number }[] = [];
    assert.throws(() =>
      f.service.accept("bob", share.id, token, f.destination.id, (value) =>
        progress.push(value),
      ),
    );
    assert.deepEqual(progress, [
      { completed: 0, total: 2 },
      { completed: 1, total: 2 },
    ]);
    assert.equal(f.store.rows(f.destination.id).length, 0);
    assert.equal(
      f.store.db
        .prepare("SELECT count(*) AS n FROM recipe_share_receipts")
        .get()!.n,
      0,
    );
  } finally {
    f.close();
  }
});

test("revoking and cleaning old links cannot bypass the persistent creation limit", () => {
  const f = fixture();
  try {
    for (let index = 0; index < 10; index++) {
      const { share } = f.create();
      f.service.revoke("alice", f.source.id, share.id);
    }
    assert.throws(
      () => f.create(),
      (error) => error instanceof RecipeSharingError && error.status === 429,
    );
  } finally {
    f.close();
  }
});

test("large multi-image selections retain every image when shared", () => {
  const f = fixture();
  try {
    const largeImage = "data:image/jpeg;base64,/9j/" + "A".repeat(490_000);
    f.ids.push("recipe-c");
    f.ids.forEach((id, index) =>
      f.store.apply(
        {
          opId: randomUUID(),
          id,
          kind: "recipe",
          baseRev: index === 2 ? 0 : 1,
          data: {
            ...recipe,
            image: largeImage,
            images: Array(7).fill(largeImage),
          },
        },
        f.source.id,
      ),
    );
    const { share, token } = f.create();
    const content = f.service.resolve(token, null);
    assert.equal(content.recipes.length, 3);
    const firstPage = f.service.resolve(token, null, 0);
    assert.equal(firstPage.recipes.length, 1);
    assert.equal(firstPage.nextOffset, 1);
    assert.ok(
      content.recipes.every(
        (item) =>
          item.image === largeImage &&
          item.images?.length === 7 &&
          item.images.every((image) => image === largeImage),
      ),
    );
    assert.equal(
      f.service.accept("bob", share.id, token, f.destination.id).recipeIds
        .length,
      3,
    );
    assert.equal(
      f.db.prepare("SELECT count(*) AS n FROM recipe_shares").get()!.n,
      1,
    );
  } finally {
    f.close();
  }
});

test("preexisting snapshot links remain readable and importable after restart", () => {
  const f = fixture();
  try {
    const { share, token } = f.create();
    const content = f.service.resolve(token, null);
    f.db
      .prepare("DELETE FROM recipe_share_items WHERE shareId=?")
      .run(share.id);
    f.db
      .prepare("UPDATE recipe_shares SET snapshots=? WHERE id=?")
      .run(JSON.stringify(content.recipes), share.id);
    const restarted = new RecipeSharingService(f.db, f.households, f.store);
    assert.equal(restarted.list("alice", f.source.id)[0].recipeCount, 2);
    assert.deepEqual(
      restarted.resolve(token, null, 0).recipes,
      content.recipes,
    );
    assert.equal(
      restarted.accept("bob", share.id, token, f.destination.id).recipeIds
        .length,
      2,
    );
  } finally {
    f.close();
  }
});

test("a missing recipe rolls back an entire new share including earlier snapshots", () => {
  const f = fixture();
  try {
    const progress: { completed: number; total: number }[] = [];
    assert.throws(
      () =>
        f.service.create(
          "alice",
          f.source.id,
          {
            recipeIds: [...f.ids, "missing"],
            target: { kind: "guest" },
            expiresInDays: 7,
          },
          (value) => progress.push(value),
        ),
      (error) =>
        error instanceof RecipeSharingError &&
        error.code === "recipe_not_found",
    );
    assert.deepEqual(progress, [
      { completed: 0, total: 3 },
      { completed: 1, total: 3 },
      { completed: 2, total: 3 },
    ]);
    assert.deepEqual(f.service.list("alice", f.source.id), []);
    assert.equal(f.create().share.recipeCount, 2);
  } finally {
    f.close();
  }
});
