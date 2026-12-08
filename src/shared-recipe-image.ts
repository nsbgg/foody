export async function loadSharedRecipeImage(
  token: string,
  url: string,
  signal: AbortSignal,
  request: typeof fetch = fetch,
): Promise<Uint8Array | null> {
  try {
    for (let attempt = 0; attempt < 3; attempt++) {
      signal.throwIfAborted();
      const response = await request("/api/recipe-shares/image", {
        method: "POST",
        credentials: "same-origin",
        cache: "no-store",
        referrerPolicy: "no-referrer",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token, url }),
        signal: AbortSignal.any([signal, AbortSignal.timeout(15000)]),
      });
      if (response.status === 429 && attempt < 2) {
        const delay = Number(response.headers.get("Retry-After") ?? "1");
        await response.body?.cancel();
        if (!Number.isFinite(delay) || delay < 0 || delay > 2) return null;
        await new Promise<void>((resolve, reject) => {
          const abort = () => {
            clearTimeout(timer);
            signal.removeEventListener("abort", abort);
            reject(signal.reason);
          };
          const timer = setTimeout(() => {
            signal.removeEventListener("abort", abort);
            resolve();
          }, delay * 1000);
          signal.addEventListener("abort", abort, { once: true });
          if (signal.aborted) abort();
        });
        continue;
      }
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
    }
    return null;
  } catch {
    return null;
  }
}
