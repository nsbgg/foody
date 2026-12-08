import type { RecipeShareProgress } from "../shared/recipe-sharing.ts";

export type RecipeOperationOptions = {
  csrfToken: string;
  householdId: string | null;
  signal: AbortSignal;
  onProgress: (progress: RecipeShareProgress) => void;
};

export async function recipeOperation<T>(
  path: string,
  body: unknown,
  options: RecipeOperationOptions,
  request: typeof fetch = fetch,
): Promise<T> {
  const timeout = new AbortController();
  const signal = AbortSignal.any([options.signal, timeout.signal]);
  let timer: ReturnType<typeof setTimeout>;
  const resetTimeout = () => {
    clearTimeout(timer);
    timer = setTimeout(
      () =>
        timeout.abort(
          new DOMException("Die Verbindung braucht zu lange.", "TimeoutError"),
        ),
      15000,
    );
  };
  resetTimeout();
  let reader: ReadableStreamDefaultReader<Uint8Array> | undefined;
  const abort = () => {
    void reader?.cancel(signal.reason).catch(() => {});
  };
  try {
    signal.throwIfAborted();
    const response = await request(path, {
      method: "POST",
      credentials: "same-origin",
      headers: {
        Accept: "application/x-ndjson",
        "Content-Type": "application/json",
        "X-CSRF-Token": options.csrfToken,
        ...(options.householdId
          ? { "X-Household-Id": options.householdId }
          : {}),
      },
      body: JSON.stringify(body),
      signal,
    });
    signal.throwIfAborted();
    resetTimeout();
    if (
      !response.ok ||
      !response.headers.get("Content-Type")?.startsWith("application/x-ndjson")
    ) {
      const result = await response.json();
      if (!response.ok)
        throw new Error(
          result.error || "Der Vorgang konnte nicht abgeschlossen werden.",
        );
      return result as T;
    }
    if (!response.body)
      throw new Error("Der Server hat keine Fortschrittsdaten gesendet.");
    reader = response.body.getReader();
    signal.addEventListener("abort", abort, { once: true });
    const decoder = new TextDecoder();
    let buffer = "";
    let previous: RecipeShareProgress | undefined;
    let result: T | undefined;
    let finished = false;
    const consume = (line: string) => {
      if (!line.trim()) return;
      const message = JSON.parse(line);
      if (finished) throw new Error("Ungültige Fortschrittsantwort.");
      if (message.type === "error")
        throw new Error(
          message.error || "Der Vorgang konnte nicht abgeschlossen werden.",
        );
      if (message.type === "result") {
        result = message.result as T;
        finished = true;
        return;
      }
      if (
        message.type !== "progress" ||
        !Number.isSafeInteger(message.total) ||
        message.total < 1 ||
        !Number.isSafeInteger(message.completed) ||
        message.completed < 0 ||
        message.completed > message.total ||
        (previous &&
          (message.total !== previous.total ||
            message.completed < previous.completed))
      )
        throw new Error("Ungültige Fortschrittsantwort.");
      previous = { completed: message.completed, total: message.total };
      options.onProgress(previous);
    };
    while (true) {
      const chunk = await reader.read();
      signal.throwIfAborted();
      resetTimeout();
      buffer += decoder.decode(chunk.value, { stream: !chunk.done });
      let end: number;
      while ((end = buffer.indexOf("\n")) >= 0) {
        consume(buffer.slice(0, end));
        buffer = buffer.slice(end + 1);
      }
      if (chunk.done) break;
    }
    consume(buffer);
    if (!finished)
      throw new Error(
        "Die Verbindung wurde vor dem Abschluss unterbrochen. Bitte prüfe den Vorgang erneut.",
      );
    return result as T;
  } finally {
    clearTimeout(timer!);
    signal.removeEventListener("abort", abort);
    if (reader) {
      void reader.cancel().catch(() => {});
      reader.releaseLock();
    }
  }
}
