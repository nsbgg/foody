export async function loadRecipeExportImage(
  recipeId: string,
  url: string,
  householdId: string,
  csrfToken: string,
  signal: AbortSignal,
): Promise<Uint8Array | null> {
  try {
    const response = await fetch("/api/recipe-images", {
      method: "POST",
      credentials: "same-origin",
      cache: "no-store",
      referrerPolicy: "no-referrer",
      headers: {
        "Content-Type": "application/json",
        "X-CSRF-Token": csrfToken,
        "X-Household-Id": householdId,
      },
      body: JSON.stringify({ recipeId, url }),
      signal: AbortSignal.any([signal, AbortSignal.timeout(15000)]),
    });
    if (
      !response.ok ||
      !response.headers.get("Content-Type")?.startsWith("image/")
    ) {
      await response.body?.cancel();
      return null;
    }
    const bytes = new Uint8Array(await response.arrayBuffer());
    signal.throwIfAborted();
    return bytes;
  } catch {
    return null;
  }
}
