import type { Express, Request } from "express";
import { z } from "zod";
import type { AccountService } from "./accounts.ts";
import { HouseholdError, type HouseholdService } from "./households.ts";
import type { Store } from "./store.ts";
import { createRecipeImageFetcher, ImportError } from "./importer.ts";

const imageRequest = z
  .object({ recipeId: z.string().min(1).max(500), url: z.url().max(2000) })
  .strict();
const householdHeader = z.uuid();

/** A read-only image capability for a current household recipe, not an open proxy. */
export function installRecipeExportImages(
  app: Express,
  accounts: AccountService,
  households: HouseholdService,
  store: Store,
  fetchImage = createRecipeImageFetcher(),
) {
  const buckets = new Map<string, { count: number; until: number }>();
  let active = 0;
  const imageExists = store.db.prepare(`SELECT 1 FROM household_rows
    WHERE householdId=? AND id=? AND kind='recipe' AND
    (json_extract(data,'$.image')=? OR EXISTS
      (SELECT 1 FROM json_each(data,'$.images') WHERE value=?))`);
  function authorize(
    req: Request,
    userId: string,
    householdId: string,
    recipeId: string,
    url: string,
  ) {
    if (accounts.authenticatedUserId(req) !== userId)
      throw new HouseholdError(
        401,
        "signin_required",
        "Bitte erneut anmelden.",
      );
    households.requireMember(userId, householdId);
    const parsed = new URL(url);
    if (
      !["http:", "https:"].includes(parsed.protocol) ||
      parsed.username ||
      parsed.password ||
      !imageExists.get(householdId, recipeId, url, url)
    )
      throw new HouseholdError(
        404,
        "recipe_image_not_found",
        "Rezeptbild nicht gefunden.",
      );
  }
  app.post("/api/recipe-images", async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("X-Content-Type-Options", "nosniff");
    const session = accounts.requireUser(req, res);
    if (!session || !accounts.csrf(req, res)) return;
    const now = Date.now();
    for (const [id, bucket] of buckets)
      if (bucket.until <= now) buckets.delete(id);
    const bucket = buckets.get(session.userId!) ?? {
      count: 0,
      until: now + 60_000,
    };
    if (!buckets.has(session.userId!) && buckets.size >= 5000) {
      res.setHeader("Retry-After", "60");
      res.status(429).json({ error: "Bitte später erneut versuchen." });
      return;
    }
    buckets.set(session.userId!, bucket);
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
      const { recipeId, url } = imageRequest.parse(req.body);
      // Require the explicit household captured by the export, not a mutable session default.
      const householdId = householdHeader.parse(req.get("X-Household-Id"));
      authorize(req, session.userId!, householdId, recipeId, url);
      if (active >= 3) {
        res.setHeader("Retry-After", "1");
        res.status(429).json({
          error: "Gerade werden mehrere Bilder geladen. Bitte kurz warten.",
        });
        return;
      }
      active++;
      fetching = true;
      const image = await fetchImage(url);
      authorize(req, session.userId!, householdId, recipeId, url);
      res.type(image.contentType).send(Buffer.from(image.bytes));
    } catch (error) {
      if (error instanceof HouseholdError)
        res
          .status(error.status)
          .json({ error: error.message, code: error.code });
      else if (error instanceof z.ZodError)
        res.status(400).json({
          error: "Bitte einen Haushalt und ein gültiges Rezeptbild auswählen.",
        });
      else
        res.status(error instanceof ImportError ? 422 : 500).json({
          error: "Das Rezeptbild konnte nicht für den Export geladen werden.",
        });
    } finally {
      if (fetching) active--;
    }
  });
}
