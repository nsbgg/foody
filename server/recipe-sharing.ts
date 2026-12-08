import { createHash, randomBytes, randomUUID } from "node:crypto";
import type { DatabaseSync } from "node:sqlite";
import type { Express, Request, Response } from "express";
import { z } from "zod";
import { recipeSchema, type Recipe } from "../shared/domain.ts";
import { isStoredRecipeImage } from "../shared/recipe-image.ts";
import {
  createRecipeShareSchema,
  recipeShareTokenSchema,
  type CreateRecipeShare,
  type RecipeShareContent,
  type RecipeShareTarget,
  type RecipeShareView,
  type RecipeShareProgress,
} from "../shared/recipe-sharing.ts";
import type { AccountService } from "./accounts.ts";
import type { HouseholdService } from "./households.ts";
import type { Store } from "./store.ts";
import { createRecipeImageFetcher, ImportError } from "./importer.ts";

const DAY = 86_400_000;
const digest = (value: string) =>
  createHash("sha256").update(value).digest("hex");
type ShareRow = {
  id: string;
  householdId: string;
  createdBy: string;
  tokenHash: string;
  target: string;
  snapshots: string;
  createdAt: number;
  expiresAt: number;
  revokedAt: number | null;
};
export class RecipeSharingError extends Error {
  status: number;
  code: string;
  constructor(status: number, code: string, message: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}
const unavailable = () =>
  new RecipeSharingError(
    404,
    "share_unavailable",
    "Diese Freigabe ist nicht verfügbar oder abgelaufen.",
  );
function safeURL(value: string) {
  try {
    const url = new URL(value);
    return ["http:", "https:"].includes(url.protocol) &&
      !url.username &&
      !url.password
      ? url.href
      : "";
  } catch {
    return "";
  }
}
function snapshot(value: unknown): Recipe {
  // Zod's object parser deliberately strips every unknown/private property.
  const recipe = recipeSchema.parse(value);
  const image = (value: string) =>
    isStoredRecipeImage(value) ? value : safeURL(value);
  return {
    ...recipe,
    image: image(recipe.image),
    images: recipe.images?.map(image).filter(Boolean),
    source: safeURL(recipe.source),
    archived: false,
  };
}

export class RecipeSharingService {
  db: DatabaseSync;
  households: HouseholdService;
  store: Store;
  constructor(db: DatabaseSync, households: HouseholdService, store: Store) {
    this.db = db;
    this.households = households;
    this.store = store;
    db.exec(`CREATE TABLE IF NOT EXISTS recipe_shares (
      id TEXT PRIMARY KEY, householdId TEXT NOT NULL REFERENCES households(id), createdBy TEXT NOT NULL REFERENCES users(id),
      tokenHash TEXT NOT NULL UNIQUE, target TEXT NOT NULL, snapshots TEXT NOT NULL, createdAt INTEGER NOT NULL,
      expiresAt INTEGER NOT NULL, revokedAt INTEGER);
      CREATE INDEX IF NOT EXISTS recipe_shares_household ON recipe_shares(householdId,createdAt);
      CREATE TABLE IF NOT EXISTS recipe_share_items (
        shareId TEXT NOT NULL REFERENCES recipe_shares(id) ON DELETE CASCADE,
        position INTEGER NOT NULL,title TEXT NOT NULL,data TEXT NOT NULL,
        PRIMARY KEY(shareId,position));
      CREATE TABLE IF NOT EXISTS recipe_share_images (
        shareId TEXT NOT NULL REFERENCES recipe_shares(id) ON DELETE CASCADE,
        url TEXT NOT NULL, PRIMARY KEY(shareId,url));
      CREATE TABLE IF NOT EXISTS recipe_share_image_index (
        shareId TEXT PRIMARY KEY REFERENCES recipe_shares(id) ON DELETE CASCADE);
      CREATE TABLE IF NOT EXISTS recipe_share_limits(userId TEXT PRIMARY KEY,count INTEGER NOT NULL,until INTEGER NOT NULL);
      CREATE TRIGGER IF NOT EXISTS recipe_shares_member_removed AFTER DELETE ON household_members BEGIN
        UPDATE recipe_shares SET revokedAt=CAST(strftime('%s','now') AS INTEGER)*1000
        WHERE householdId=OLD.householdId AND createdBy=OLD.userId AND revokedAt IS NULL;
      END;`);
    // Existing normalized and legacy links are indexed once during upgrade.
    // Iterate one share and one snapshot at a time; large inline images never
    // enter the small URL index or a combined in-memory recipe collection.
    db.exec("BEGIN IMMEDIATE");
    try {
      for (const stored of db
        .prepare(
          `SELECT * FROM recipe_shares
        WHERE NOT EXISTS (SELECT 1 FROM recipe_share_image_index WHERE shareId=recipe_shares.id)`,
        )
        .iterate()) {
        const row = stored as ShareRow;
        for (const data of this.items(row))
          this.indexImages(row.id, JSON.parse(data) as Recipe);
        db.prepare("INSERT INTO recipe_share_image_index VALUES (?)").run(
          row.id,
        );
      }
      db.exec("COMMIT");
    } catch (error) {
      db.exec("ROLLBACK");
      throw error;
    }
    // Receipts live with the copied recipes, so one SQLite transaction commits
    // both the entire batch and its idempotency receipt, even across restarts.
    store.db.exec(`CREATE TABLE IF NOT EXISTS recipe_share_receipts (
      shareId TEXT NOT NULL, householdId TEXT NOT NULL, recipeIds TEXT NOT NULL, PRIMARY KEY(shareId,householdId));`);
  }
  private indexImages(shareId: string, recipe: Recipe) {
    const insert = this.db.prepare(
      "INSERT OR IGNORE INTO recipe_share_images VALUES (?,?)",
    );
    for (const url of new Set([recipe.image, ...(recipe.images ?? [])]))
      if (/^https?:\/\//i.test(url) && safeURL(url) === url)
        insert.run(shareId, url);
  }
  private view(row: ShareRow): RecipeShareView {
    const titles =
      row.snapshots === "[]"
        ? this.db
            .prepare(
              "SELECT title FROM recipe_share_items WHERE shareId=? ORDER BY position",
            )
            .all(row.id)
            .map((item) => String(item.title))
        : (JSON.parse(row.snapshots) as Recipe[]).map((recipe) => recipe.title);
    return {
      id: row.id,
      sourceHouseholdName: String(
        this.db
          .prepare("SELECT name FROM households WHERE id=?")
          .get(row.householdId)?.name || "Haushalt",
      ),
      recipeTitles: titles,
      recipeCount: titles.length,
      createdAt: row.createdAt,
      expiresAt: row.expiresAt,
      revoked: row.revokedAt !== null,
      target: JSON.parse(row.target),
    };
  }
  create(
    userId: string,
    householdId: string,
    input: CreateRecipeShare,
    onProgress?: (progress: RecipeShareProgress) => void,
  ) {
    this.households.requireMember(userId, householdId);
    const parsed = createRecipeShareSchema.parse(input);
    if (parsed.target.kind === "household")
      this.households.requireMember(userId, parsed.target.householdId);
    const now = Date.now();
    // Bound persistent storage and enforce a stricter creation quota than reads.
    this.db
      .prepare(
        "DELETE FROM recipe_shares WHERE expiresAt<=? OR revokedAt IS NOT NULL",
      )
      .run(now);
    const count = Number(
      this.db
        .prepare("SELECT count(*) AS n FROM recipe_shares WHERE householdId=?")
        .get(householdId)!.n,
    );
    this.db.prepare("DELETE FROM recipe_share_limits WHERE until<=?").run(now);
    this.db
      .prepare(
        "INSERT INTO recipe_share_limits VALUES (?,1,?) ON CONFLICT(userId) DO UPDATE SET count=count+1",
      )
      .run(userId, now + 60_000);
    const recent = Number(
      this.db
        .prepare("SELECT count FROM recipe_share_limits WHERE userId=?")
        .get(userId)!.count,
    );
    if (count >= 30 || recent > 10)
      throw new RecipeSharingError(
        429,
        "share_limit",
        "Zu viele Freigaben. Widerrufe alte Links oder warte kurz.",
      );
    onProgress?.({ completed: 0, total: parsed.recipeIds.length });
    const token = randomBytes(32).toString("base64url");
    const row: ShareRow = {
      id: randomUUID(),
      householdId,
      createdBy: userId,
      tokenHash: digest(token),
      target: JSON.stringify(parsed.target),
      snapshots: "[]",
      createdAt: now,
      expiresAt: now + parsed.expiresInDays * DAY,
      revokedAt: null,
    };
    this.db.exec("BEGIN IMMEDIATE");
    try {
      this.db
        .prepare("INSERT INTO recipe_shares VALUES (?,?,?,?,?,?,?,?,?)")
        .run(
          row.id,
          row.householdId,
          row.createdBy,
          row.tokenHash,
          row.target,
          row.snapshots,
          row.createdAt,
          row.expiresAt,
          null,
        );
      const source = this.store.db.prepare(
        "SELECT data FROM household_rows WHERE householdId=? AND id=? AND kind='recipe'",
      );
      const insert = this.db.prepare(
        "INSERT INTO recipe_share_items VALUES (?,?,?,?)",
      );
      parsed.recipeIds.forEach((id, index) => {
        const stored = source.get(householdId, id);
        if (!stored)
          throw new RecipeSharingError(
            404,
            "recipe_not_found",
            "Ein ausgewähltes Rezept ist nicht verfügbar.",
          );
        const recipe = snapshot(JSON.parse(String(stored.data)));
        insert.run(row.id, index, recipe.title, JSON.stringify(recipe));
        this.indexImages(row.id, recipe);
        if (index + 1 < parsed.recipeIds.length)
          onProgress?.({
            completed: index + 1,
            total: parsed.recipeIds.length,
          });
      });
      this.db
        .prepare("INSERT INTO recipe_share_image_index VALUES (?)")
        .run(row.id);
      this.db.exec("COMMIT");
    } catch (error) {
      this.db.exec("ROLLBACK");
      throw error;
    }
    const result = { share: this.view(row), token };
    onProgress?.({
      completed: parsed.recipeIds.length,
      total: parsed.recipeIds.length,
    });
    return result;
  }
  private *items(row: ShareRow, offset = 0): Generator<string> {
    // Legacy links contain one bounded JSON array; retain them unchanged.
    if (row.snapshots !== "[]") {
      for (const recipe of (JSON.parse(row.snapshots) as Recipe[]).slice(
        offset,
      ))
        yield JSON.stringify(recipe);
      return;
    }
    for (const item of this.db
      .prepare(
        "SELECT data FROM recipe_share_items WHERE shareId=? AND position>=? ORDER BY position",
      )
      .iterate(row.id, offset))
      yield String(item.data);
  }
  list(userId: string, householdId: string) {
    this.households.requireMember(userId, householdId);
    return (
      this.db
        .prepare(
          "SELECT * FROM recipe_shares WHERE householdId=? ORDER BY createdAt DESC LIMIT 30",
        )
        .all(householdId) as ShareRow[]
    ).map((row) => this.view(row));
  }
  revoke(userId: string, householdId: string, id: string) {
    this.households.requireMember(userId, householdId);
    const result = this.db
      .prepare(
        "UPDATE recipe_shares SET revokedAt=? WHERE id=? AND householdId=?",
      )
      .run(Date.now(), id, householdId);
    if (!result.changes) throw unavailable();
  }
  private authorize(
    token: string,
    userId: string | null,
    metadataOnly = false,
  ): ShareRow {
    if (!recipeShareTokenSchema.safeParse(token).success) throw unavailable();
    const row = this.db
      .prepare(
        metadataOnly
          ? "SELECT id,householdId,createdBy,tokenHash,target,'[]' AS snapshots,createdAt,expiresAt,revokedAt FROM recipe_shares WHERE tokenHash=?"
          : "SELECT * FROM recipe_shares WHERE tokenHash=?",
      )
      .get(digest(token)) as ShareRow | undefined;
    if (!row || row.revokedAt !== null || row.expiresAt <= Date.now())
      throw unavailable();
    // A removed member cannot leave links granting ongoing access behind.
    if (
      !this.db
        .prepare(
          "SELECT 1 FROM household_members WHERE householdId=? AND userId=?",
        )
        .get(row.householdId, row.createdBy)
    )
      throw unavailable();
    const target = JSON.parse(row.target) as RecipeShareTarget;
    if (target.kind !== "guest" && !userId)
      throw new RecipeSharingError(
        401,
        "share_signin_required",
        "Bitte anmelden, um diese Freigabe zu öffnen.",
      );
    if (target.kind === "user") {
      const user = this.db
        .prepare("SELECT email FROM users WHERE id=?")
        .get(userId!);
      if (!user || String(user.email).toLowerCase() !== target.email)
        throw unavailable();
    } else if (
      target.kind === "household" &&
      !this.db
        .prepare(
          "SELECT 1 FROM household_members WHERE householdId=? AND userId=?",
        )
        .get(target.householdId, userId!)
    )
      throw unavailable();
    return row;
  }
  resolve(
    token: string,
    userId: string | null,
    offset?: number,
  ): RecipeShareContent {
    const row = this.authorize(token, userId);
    const recipeCount =
      row.snapshots === "[]"
        ? Number(
            this.db
              .prepare(
                "SELECT count(*) AS n FROM recipe_share_items WHERE shareId=?",
              )
              .get(row.id)!.n,
          )
        : (JSON.parse(row.snapshots) as Recipe[]).length;
    const recipes: Recipe[] = [];
    let bytes = 0;
    for (const data of this.items(row, offset)) {
      const size = Buffer.byteLength(data);
      if (
        offset !== undefined &&
        recipes.length &&
        (recipes.length >= 20 || bytes + size > 6_000_000)
      )
        break;
      recipes.push(JSON.parse(data) as Recipe);
      bytes += size;
    }
    const target = JSON.parse(row.target) as RecipeShareTarget;
    return {
      id: row.id,
      recipeCount,
      createdAt: row.createdAt,
      expiresAt: row.expiresAt,
      recipes,
      ...(offset !== undefined && offset + recipes.length < recipeCount
        ? { nextOffset: offset + recipes.length }
        : {}),
      ...(target.kind === "household"
        ? { targetHouseholdId: target.householdId }
        : {}),
    };
  }
  imageURL(token: string, userId: string | null, url: string): string {
    const row = this.authorize(token, userId, true);
    // The proxy is a capability of this immutable share, never an arbitrary URL fetcher.
    if (!/^https?:\/\//i.test(url) || safeURL(url) !== url) throw unavailable();
    if (
      this.db
        .prepare("SELECT 1 FROM recipe_share_images WHERE shareId=? AND url=?")
        .get(row.id, url)
    )
      return url;
    throw unavailable();
  }
  accept(
    userId: string,
    id: string,
    token: string,
    householdId: string,
    onProgress?: (progress: RecipeShareProgress) => void,
  ) {
    const row = this.authorize(token, userId);
    if (row.id !== id) throw unavailable();
    this.households.requireMember(userId, householdId);
    const target = JSON.parse(row.target) as RecipeShareTarget;
    if (target.kind === "household" && target.householdId !== householdId)
      throw unavailable();
    const db = this.store.db;
    let committed = false;
    db.exec("BEGIN IMMEDIATE");
    try {
      const prior = db
        .prepare(
          "SELECT recipeIds FROM recipe_share_receipts WHERE shareId=? AND householdId=?",
        )
        .get(id, householdId);
      if (prior) {
        const recipeIds = JSON.parse(String(prior.recipeIds)) as string[];
        db.exec("COMMIT");
        committed = true;
        onProgress?.({ completed: recipeIds.length, total: recipeIds.length });
        return {
          recipeIds,
          alreadyAccepted: true,
        };
      }
      const ids: string[] = [];
      const total =
        row.snapshots === "[]"
          ? Number(
              this.db
                .prepare(
                  "SELECT count(*) AS n FROM recipe_share_items WHERE shareId=?",
                )
                .get(row.id)!.n,
            )
          : (JSON.parse(row.snapshots) as Recipe[]).length;
      onProgress?.({ completed: 0, total });
      const insert = db.prepare(
        "INSERT INTO household_rows (householdId,id,kind,rev,data) VALUES (?,?,'recipe',1,?)",
      );
      for (const data of this.items(row)) {
        const recipe = snapshot(JSON.parse(data));
        const id = randomUUID();
        insert.run(householdId, id, JSON.stringify(recipe));
        ids.push(id);
        if (ids.length < total) onProgress?.({ completed: ids.length, total });
      }
      db.prepare("INSERT INTO recipe_share_receipts VALUES (?,?,?)").run(
        id,
        householdId,
        JSON.stringify(ids),
      );
      db.exec("COMMIT");
      committed = true;
      onProgress?.({ completed: ids.length, total });
      return { recipeIds: ids, alreadyAccepted: false };
    } catch (error) {
      if (!committed) db.exec("ROLLBACK");
      throw error;
    }
  }
}

function respondError(res: Response, error: unknown) {
  if (error instanceof z.ZodError) {
    res.status(400).json({
      error: "Bitte die Angaben zur Freigabe prüfen.",
      code: "validation_error",
    });
    return;
  }
  if (
    error &&
    typeof error === "object" &&
    "status" in error &&
    "code" in error &&
    error instanceof Error
  ) {
    res
      .status(Number(error.status))
      .json({ error: error.message, code: error.code });
    return;
  }
  res
    .status(500)
    .json({ error: "Die Freigabe konnte nicht verarbeitet werden." });
}
export function installPublicRecipeSharing(
  app: Express,
  service: RecipeSharingService,
  accounts: AccountService,
  fetchImage = createRecipeImageFetcher(),
) {
  const imageBuckets = new Map<string, { count: number; until: number }>();
  let activeImageFetches = 0;
  app.post("/api/recipe-shares/image", async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("X-Content-Type-Options", "nosniff");
    const now = Date.now();
    for (const [key, bucket] of imageBuckets)
      if (bucket.until <= now) imageBuckets.delete(key);
    const key = req.ip || req.socket.remoteAddress || "unknown";
    if (!imageBuckets.has(key) && imageBuckets.size >= 5000) {
      res.setHeader("Retry-After", "60");
      res.status(429).json({ error: "Bitte später erneut versuchen." });
      return;
    }
    const bucket = imageBuckets.get(key) || { count: 0, until: now + 60_000 };
    imageBuckets.set(key, bucket);
    // A large authorized PDF batch must not consume the much smaller preview budget.
    if (++bucket.count > 1000) {
      res.setHeader(
        "Retry-After",
        String(Math.max(1, Math.ceil((bucket.until - now) / 1000))),
      );
      res
        .status(429)
        .json({ error: "Zu viele Bildanfragen. Bitte kurz warten." });
      return;
    }
    let fetching = false;
    try {
      const parsed = z
        .object({ token: recipeShareTokenSchema, url: z.url().max(2000) })
        .strict()
        .parse(req.body);
      const url = service.imageURL(
        parsed.token,
        accounts.authenticatedUserId(req),
        parsed.url,
      );
      if (activeImageFetches >= 3) {
        res.setHeader("Retry-After", "1");
        res.status(429).json({
          error: "Gerade werden mehrere Bilder geladen. Bitte kurz warten.",
        });
        return;
      }
      activeImageFetches++;
      fetching = true;
      const image = await fetchImage(url);
      // Do not finish an in-flight image request after revocation or loss of access.
      service.imageURL(
        parsed.token,
        accounts.authenticatedUserId(req),
        parsed.url,
      );
      res.type(image.contentType).send(Buffer.from(image.bytes));
    } catch (error) {
      if (error instanceof ImportError) {
        res.status(422).json({
          error: "Das Rezeptbild konnte nicht für den Export geladen werden.",
        });
      } else respondError(res, error);
    } finally {
      if (fetching) activeImageFetches--;
    }
  });
  const buckets = new Map<string, { count: number; until: number }>();
  app.post("/api/recipe-shares/resolve", (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    const now = Date.now();
    for (const [key, bucket] of buckets)
      if (bucket.until <= now) buckets.delete(key);
    const key = req.ip || req.socket.remoteAddress || "unknown";
    if (!buckets.has(key) && buckets.size >= 5000) {
      res.status(429).json({ error: "Bitte später erneut versuchen." });
      return;
    }
    const bucket = buckets.get(key) || { count: 0, until: now + 60_000 };
    buckets.set(key, bucket);
    if (++bucket.count > 60) {
      res.setHeader("Retry-After", "60");
      res.status(429).json({ error: "Zu viele Anfragen. Bitte kurz warten." });
      return;
    }
    try {
      const parsed = z
        .object({
          token: recipeShareTokenSchema,
          offset: z
            .number()
            .int()
            .min(0)
            .max(Number.MAX_SAFE_INTEGER)
            .optional(),
        })
        .strict()
        .parse(req.body);
      // This endpoint is read-only: no anonymous sessions are allocated and no
      // CSRF exception grants a write capability. Protected targets still need login.
      res.json(
        service.resolve(
          parsed.token,
          accounts.authenticatedUserId(req),
          parsed.offset ?? 0,
        ),
      );
    } catch (error) {
      respondError(res, error);
    }
  });
}
export function installRecipeSharing(
  app: Express,
  service: RecipeSharingService,
  accounts: AccountService,
  _households: HouseholdService,
) {
  function runWithProgress(
    req: Request,
    res: Response,
    status: number,
    work: (report?: (progress: RecipeShareProgress) => void) => unknown,
  ) {
    if (
      !req.accepts("application/x-ndjson") ||
      !req.get("Accept")?.includes("application/x-ndjson")
    ) {
      res.status(status).json(work());
      return;
    }
    let lastPercent = -1;
    let lastWrite = 0;
    const write = (value: unknown) => {
      if (!res.headersSent) {
        res.status(status).type("application/x-ndjson");
        res.setHeader("Cache-Control", "no-store, no-transform");
        res.setHeader("X-Accel-Buffering", "no");
        res.flushHeaders();
      }
      res.write(`${JSON.stringify(value)}\n`);
      // Flush small progress records even while the SQLite transaction runs.
      res.socket?.uncork();
    };
    try {
      const result = work((progress) => {
        if (res.destroyed)
          throw new RecipeSharingError(
            499,
            "share_cancelled",
            "Vorgang abgebrochen.",
          );
        const percent = Math.floor((progress.completed / progress.total) * 100);
        if (percent === lastPercent && Date.now() - lastWrite < 1000) return;
        lastPercent = percent;
        lastWrite = Date.now();
        write({ type: "progress", ...progress });
      });
      write({ type: "result", result });
      res.end();
    } catch (error) {
      if (!res.headersSent) throw error;
      if (!res.destroyed) {
        write({
          type: "error",
          error:
            error instanceof RecipeSharingError
              ? error.message
              : "Die Freigabe konnte nicht verarbeitet werden.",
          code:
            error instanceof RecipeSharingError ? error.code : "share_failed",
        });
        res.end();
      }
    }
  }
  function protectedRoute(
    req: Request,
    res: Response,
    callback: (userId: string) => void,
  ) {
    const session = accounts.requireUser(req, res);
    if (!session || (req.method !== "GET" && !accounts.csrf(req, res))) return;
    res.setHeader("Cache-Control", "no-store");
    try {
      callback(session.userId!);
    } catch (error) {
      respondError(res, error);
    }
  }
  app.post("/api/households/:householdId/recipe-shares", (req, res) =>
    protectedRoute(req, res, (userId) => {
      const input = createRecipeShareSchema.parse(req.body);
      runWithProgress(req, res, 201, (report) =>
        service.create(userId, String(req.params.householdId), input, report),
      );
    }),
  );
  app.get("/api/households/:householdId/recipe-shares", (req, res) =>
    protectedRoute(req, res, (userId) =>
      res.json({
        shares: service.list(userId, String(req.params.householdId)),
      }),
    ),
  );
  app.delete(
    "/api/households/:householdId/recipe-shares/:shareId",
    (req, res) =>
      protectedRoute(req, res, (userId) => {
        service.revoke(
          userId,
          String(req.params.householdId),
          String(req.params.shareId),
        );
        res.status(204).end();
      }),
  );
  app.post("/api/recipe-shares/:shareId/accept", (req, res) =>
    protectedRoute(req, res, (userId) => {
      const input = z
        .object({
          token: recipeShareTokenSchema,
          householdId: z.string().uuid(),
        })
        .strict()
        .parse(req.body);
      runWithProgress(req, res, 200, (report) =>
        service.accept(
          userId,
          String(req.params.shareId),
          input.token,
          input.householdId,
          report,
        ),
      );
    }),
  );
}
