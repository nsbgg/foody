import { useEffect, useId, useRef, useState } from "react";
import { ArrowUpRight, FileUp, Link, LoaderCircle } from "lucide-react";
import type { Recipe } from "../../shared/domain.ts";
import { useAccount } from "../account.ts";
import { RecipeFileImporter } from "./RecipeFileImporter.tsx";
import "./importer.css";

const invalidResponseMessage =
  "Der Importdienst hat keine gültige Antwort gesendet. Bitte versuche es erneut.";

export function Importer({
  onImported,
  onFilesImported,
}: {
  onImported: (r: Recipe) => void;
  onFilesImported: (recipes: Recipe[]) => Promise<boolean>;
}) {
  const account = useAccount();
  const [method, setMethod] = useState<"link" | "file">("link");
  const id = useId();
  const [url, setUrl] = useState(""),
    [busy, setBusy] = useState(false),
    [fileBusy, setFileBusy] = useState(false),
    [error, setError] = useState("");
  const controller = useRef<AbortController | null>(null);
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      controller.current?.abort();
    };
  }, []);
  return (
    <div className="import-dialog">
      <header className="import-heading">
        <h2>Rezepte importieren</h2>
        <p>
          Deine Lieblingsrezepte, an einem Ort. Wie möchtest du sie hinzufügen?
        </p>
      </header>
      <div
        className="import-methods"
        role="tablist"
        aria-label="Importquelle"
        {...{ focusgroup: "tablist nomemory" }}
      >
        {(
          [
            ["link", Link, "Link einfügen"],
            ["file", FileUp, "Datei auswählen"],
          ] as const
        ).map(([value, Icon, title]) => (
          <button
            key={value}
            type="button"
            className="import-method"
            role="tab"
            id={`${id}-${value}-tab`}
            aria-selected={method === value}
            tabIndex={method === value ? 0 : -1}
            {...(method === value ? { focusgroupstart: "" } : {})}
            disabled={busy || fileBusy}
            onClick={() => setMethod(value)}
            onFocus={() => {
              if (!busy && !fileBusy) setMethod(value);
            }}
            onKeyDown={(event) => {
              // Handle keys consistently while native focusgroup implementations differ.
              if (
                !["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)
              )
                return;
              event.preventDefault();
              const next =
                event.key === "Home"
                  ? "link"
                  : event.key === "End"
                    ? "file"
                    : value === "link"
                      ? "file"
                      : "link";
              const tabs = event.currentTarget.parentElement;
              (
                tabs?.querySelector(
                  `[id="${id}-${next}-tab"]`,
                ) as HTMLButtonElement | null
              )?.focus();
            }}
          >
            <Icon size={22} aria-hidden="true" />
            <span>{title}</span>
          </button>
        ))}
      </div>
      <div
        id={`${id}-link`}
        role="tabpanel"
        aria-labelledby={`${id}-link-tab`}
        hidden={method !== "link"}
        className="import-link-panel"
      >
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (busy || fileBusy) return;
            setBusy(true);
            setError("");
            const current = new AbortController();
            controller.current = current;
            try {
              const r = await fetch("/api/import", {
                method: "POST",
                headers: {
                  "Content-Type": "application/json",
                  "X-CSRF-Token": account.csrfToken,
                  "X-Household-Id": account.activeHouseholdId || "",
                },
                body: JSON.stringify({ url }),
                signal: AbortSignal.any([
                  current.signal,
                  AbortSignal.timeout(60000),
                ]),
              });
              const data = await r.json().catch(() => {
                throw new Error(invalidResponseMessage);
              });
              if (!r.ok)
                throw new Error(
                  typeof data?.error === "string" && data.error.trim()
                    ? data.error
                    : "Import fehlgeschlagen. Bitte versuche es erneut.",
                );
              if (!data?.recipe || typeof data.recipe !== "object")
                throw new Error(invalidResponseMessage);
              if (alive.current && !current.signal.aborted)
                onImported(data.recipe);
            } catch (e) {
              if (!alive.current || current.signal.aborted) return;
              setError(
                e instanceof Error
                  ? e.message
                  : "Import fehlgeschlagen. Bitte Verbindung prüfen.",
              );
            } finally {
              if (alive.current) setBusy(false);
            }
          }}
        >
          <h3>Aus dem Internet</h3>
          <p className="import-description" id={`${id}-help`}>
            Füge den Link von Chefkoch oder einer anderen Rezeptseite ein.
          </p>
          <label>
            Rezeptadresse
            <input
              autoFocus
              type="url"
              name="url"
              inputMode="url"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              enterKeyHint="go"
              aria-describedby={`${id}-help`}
              required
              disabled={busy || fileBusy}
              placeholder="https://www.chefkoch.de/rezepte/…"
              value={url}
              onChange={(e) => setUrl(e.target.value)}
            />
          </label>
          {error && (
            <p className="error" role="alert">
              {error}
            </p>
          )}
          <button type="submit" className="primary" disabled={busy || fileBusy}>
            {busy ? "Rezept wird gelesen …" : "Rezept übernehmen"}
            {busy ? (
              <LoaderCircle size={17} aria-hidden="true" />
            ) : (
              <ArrowUpRight size={17} aria-hidden="true" />
            )}
          </button>
          <p className="import-note" role="status">
            {busy
              ? "Die Rezeptseite wird gelesen. Das kann bis zu einer Minute dauern."
              : "Du kannst alle Angaben vor dem Speichern prüfen und ergänzen."}
          </p>
          <p className="import-availability">
            Nicht jede Website unterstützt den automatischen Import.
          </p>
        </form>
      </div>
      <div
        className="import-file-panel"
        id={`${id}-file`}
        role="tabpanel"
        aria-labelledby={`${id}-file-tab`}
        hidden={method !== "file"}
      >
        <RecipeFileImporter
          key={`${account.user?.id}:${account.activeHouseholdId}`}
          onImported={onFilesImported}
          disabled={busy}
          onBusyChange={setFileBusy}
        />
      </div>
    </div>
  );
}
