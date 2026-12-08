import { useEffect, useMemo, useRef, useState } from "react";
import { FileText, FileUp, X } from "lucide-react";
import type { Recipe } from "../../shared/domain.ts";
import { importRecipesFile } from "../recipe-files.ts";
import { useStore } from "../store.ts";
import { findRecipeDuplicates } from "../recipe-duplicates.ts";

export function RecipeFileImporter({
  onImported,
  disabled,
  onBusyChange,
}: {
  onImported: (recipes: Recipe[]) => Promise<boolean>;
  disabled: boolean;
  onBusyChange: (busy: boolean) => void;
}) {
  const [recipes, setRecipes] = useState<Recipe[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [fileName, setFileName] = useState("");
  const fileInput = useRef<HTMLInputElement>(null);
  const store = useStore();
  const [keepCopies, setKeepCopies] = useState<Set<number>>(() => new Set());
  const duplicates = useMemo(
    () =>
      findRecipeDuplicates(
        recipes,
        store.rows
          .filter((row) => row.kind === "recipe")
          .map((row) => row.data as Recipe),
      ),
    [recipes, store.rows],
  );
  const selected = recipes.filter(
    (_, index) => !duplicates.has(index) || keepCopies.has(index),
  );
  const skippedCount = recipes.length - selected.length;
  const allSkip = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (allSkip.current)
      allSkip.current.indeterminate =
        skippedCount > 0 && skippedCount < duplicates.size;
  }, [skippedCount, duplicates]);
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);
  async function read(file: File) {
    if (busy || disabled) return;
    setFileName(file.name);
    setBusy(true);
    onBusyChange(true);
    setError("");
    setRecipes([]);
    setKeepCopies(new Set());
    try {
      const imported = await importRecipesFile(file);
      if (alive.current) setRecipes(imported);
    } catch (cause) {
      if (alive.current)
        setError(
          cause instanceof Error
            ? cause.message
            : "Die Datei konnte nicht gelesen werden.",
        );
    } finally {
      if (alive.current) {
        setBusy(false);
        onBusyChange(false);
      }
    }
  }
  async function save() {
    if (busy || disabled || !store.loaded || !selected.length) return;
    setBusy(true);
    onBusyChange(true);
    setError("");
    try {
      if (!(await onImported(selected)) && alive.current)
        setError(
          "Die Rezepte konnten nicht gespeichert werden. Bitte erneut versuchen.",
        );
    } catch {
      if (alive.current)
        setError(
          "Die Rezepte konnten nicht gespeichert werden. Bitte erneut versuchen.",
        );
    } finally {
      if (alive.current) {
        setBusy(false);
        onBusyChange(false);
      }
    }
  }
  return (
    <section className="recipe-file-import">
      <div className="recipe-file-content">
        <h3>Aus Datei importieren</h3>
        <p>
          Wähle einen Foody-Export als JSON oder PDF. Die PDF muss mit Foody
          exportiert worden sein.
        </p>
        <label>
          Rezeptdatei (JSON oder PDF)
          <input
            ref={fileInput}
            type="file"
            accept=".json,.pdf,application/json,application/pdf"
            disabled={busy || disabled}
            onChange={(event) => {
              const file = event.target.files?.[0];
              if (file) void read(file);
            }}
          />
        </label>
        {fileName && (
          <div className="recipe-selected-file">
            <FileText size={20} aria-hidden="true" />
            <span>{fileName}</span>
            <button
              type="button"
              className="icon-button"
              aria-label="Datei entfernen"
              title="Datei entfernen"
              disabled={busy || disabled}
              onClick={() => {
                if (busy || disabled) return;
                setFileName("");
                setRecipes([]);
                setKeepCopies(new Set());
                setError("");
                if (fileInput.current) {
                  fileInput.current.value = "";
                  fileInput.current.focus();
                }
              }}
            >
              <X size={18} aria-hidden="true" />
            </button>
          </div>
        )}
        <p role="status">
          {busy
            ? "Rezepte werden verarbeitet …"
            : recipes.length
              ? !store.loaded
                ? "Rezeptsammlung wird geladen …"
                : selected.length === 1
                  ? "1 Rezept bereit zum Importieren"
                  : `${selected.length} Rezepte bereit zum Importieren`
              : ""}
        </p>
        {recipes.length > 0 && (
          <>
            {duplicates.size > 0 && (
              <div className="recipe-import-duplicates">
                <p>
                  {duplicates.size === 1
                    ? "1 identisches Rezept gefunden."
                    : `${duplicates.size} identische Rezepte gefunden.`}
                </p>
                <p>
                  Alle Rezeptangaben stimmen überein. Du kannst die Duplikate
                  überspringen oder weitere Kopien importieren.
                </p>
                <label className="recipe-import-skip">
                  <input
                    ref={allSkip}
                    type="checkbox"
                    checked={skippedCount === duplicates.size}
                    disabled={busy || disabled}
                    onChange={(event) =>
                      setKeepCopies(
                        event.target.checked
                          ? new Set()
                          : new Set(duplicates.keys()),
                      )
                    }
                  />
                  <span>Identische Rezepte überspringen</span>
                </label>
              </div>
            )}
            <ul
              className="recipe-file-preview"
              tabIndex={0}
              aria-label="Rezepte in der Datei"
            >
              {recipes.map((recipe, index) => (
                <li key={index}>
                  <span>{recipe.title}</span>
                  {duplicates.has(index) && (
                    <>
                      <small>
                        {duplicates.get(index) === "household"
                          ? "Identisch im Haushalt vorhanden"
                          : "Identisch mehrfach in dieser Datei"}
                      </small>
                      <label className="recipe-import-skip">
                        <input
                          type="checkbox"
                          checked={!keepCopies.has(index)}
                          disabled={busy || disabled}
                          onChange={(event) => {
                            const skip = event.target.checked;
                            setKeepCopies((previous) => {
                              const next = new Set(previous);
                              if (skip) next.delete(index);
                              else next.add(index);
                              return next;
                            });
                          }}
                        />
                        <span>
                          Überspringen
                          <span className="sr-only">: {recipe.title}</span>
                        </span>
                      </label>
                    </>
                  )}
                </li>
              ))}
            </ul>
          </>
        )}
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
      </div>
      {recipes.length > 0 && (
        <div className="recipe-file-actions">
          <button
            className="primary"
            disabled={busy || disabled || !store.loaded || !selected.length}
            onClick={() => void save()}
          >
            <FileUp size={17} />
            {selected.length === 1
              ? "1 Rezept importieren"
              : `${selected.length} Rezepte importieren`}
          </button>
          {store.loaded && !selected.length && (
            <p>
              Alle Rezepte werden übersprungen. Entferne den Haken bei einem
              Duplikat, um es trotzdem zu importieren.
            </p>
          )}
        </div>
      )}
    </section>
  );
}
