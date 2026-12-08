import type {
  RecipeShareContent,
  RecipeShareProgress,
} from "../shared/recipe-sharing.ts";

function waitForRetry(milliseconds: number, signal: AbortSignal) {
  return new Promise<void>((resolve, reject) => {
    const abort = () => {
      clearTimeout(timer);
      signal.removeEventListener("abort", abort);
      reject(signal.reason);
    };
    const timer = setTimeout(() => {
      signal.removeEventListener("abort", abort);
      resolve();
    }, milliseconds);
    signal.addEventListener("abort", abort, { once: true });
    if (signal.aborted) abort();
  });
}

export async function loadSharedRecipes(
  token: string,
  csrfToken: string,
  signal: AbortSignal,
  request: typeof fetch = fetch,
  onProgress?: (progress: RecipeShareProgress) => void,
): Promise<RecipeShareContent> {
  let offset = 0;
  let content: RecipeShareContent | null = null;
  const recipes: RecipeShareContent["recipes"] = [];
  while (true) {
    signal.throwIfAborted();
    const response = await request("/api/recipe-shares/resolve", {
      method: "POST",
      credentials: "same-origin",
      cache: "no-store",
      headers: {
        "Content-Type": "application/json",
        "X-CSRF-Token": csrfToken,
      },
      body: JSON.stringify({ token, offset }),
      signal: AbortSignal.any([signal, AbortSignal.timeout(15000)]),
      referrerPolicy: "no-referrer",
    });
    if (response.status === 429) {
      const delay = Number(response.headers.get("Retry-After") ?? 60);
      await response.body?.cancel();
      await waitForRetry(
        (Number.isFinite(delay) ? Math.max(0, Math.min(60, delay)) : 60) * 1000,
        signal,
      );
      continue;
    }
    const result = await response.json();
    if (!response.ok)
      throw new Error(
        result.error ||
          "Dieser Link ist abgelaufen, wurde widerrufen oder ist für einen anderen Account bestimmt.",
      );
    const page = result as RecipeShareContent;
    if (
      !Array.isArray(page.recipes) ||
      (content &&
        (content.id !== page.id || content.recipeCount !== page.recipeCount))
    )
      throw new Error("Die Freigabe konnte nicht vollständig geladen werden.");
    content ??= page;
    recipes.push(...page.recipes);
    if (page.nextOffset === undefined) {
      if (recipes.length !== content.recipeCount)
        throw new Error(
          "Die Freigabe konnte nicht vollständig geladen werden.",
        );
      onProgress?.({ completed: recipes.length, total: content.recipeCount });
      return { ...content, recipes, nextOffset: undefined };
    }
    if (
      !Number.isSafeInteger(page.nextOffset) ||
      page.nextOffset !== offset + page.recipes.length ||
      page.nextOffset <= offset ||
      page.nextOffset >= page.recipeCount
    )
      throw new Error("Die Freigabe konnte nicht vollständig geladen werden.");
    offset = page.nextOffset;
    onProgress?.({ completed: recipes.length, total: content.recipeCount });
  }
}
