import { Download } from "lucide-react";
import type { RecipeRow } from "../types.ts";
import { useAccount } from "../account.ts";
import { useRecipeExport } from "../use-recipe-export.ts";
import { loadRecipeExportImage } from "../recipe-export-image.ts";
import "./recipe-library-export.css";

export function RecipeLibraryExport({
  rows,
  selecting,
}: {
  rows: RecipeRow[];
  selecting: boolean;
}) {
  const account = useAccount();
  const imageOwners = new Map<string, { recipeId: string; url: string }>();
  for (const row of rows)
    for (const url of [row.data.image, ...(row.data.images ?? [])]) {
      if (!/^https?:\/\//i.test(url)) continue;
      try {
        const canonical = new URL(url).href;
        if (!imageOwners.has(canonical))
          imageOwners.set(canonical, { recipeId: row.id, url });
      } catch {
        // Invalid stored image addresses receive the PDF's placeholder.
      }
    }
  const { exporting, error, message, download } = useRecipeExport(
    async (url, signal) => {
      const owner = imageOwners.get(url);
      if (!owner || !account.activeHouseholdId) return null;
      return loadRecipeExportImage(
        owner.recipeId,
        owner.url,
        account.activeHouseholdId,
        account.csrfToken,
        signal,
      );
    },
  );
  return (
    <div className={`library-export${selecting ? " is-selection" : ""}`}>
      <div className="library-export-bar">
        {!selecting && (
          <span>
            {exporting
              ? "Export wird erstellt …"
              : selecting
                ? rows.length === 1
                  ? "1 ausgewähltes Rezept exportieren"
                  : `${rows.length} ausgewählte Rezepte exportieren`
                : rows.length === 1
                  ? "1 angezeigtes Rezept exportieren"
                  : `${rows.length} angezeigte Rezepte exportieren`}
          </span>
        )}
        {selecting && exporting && <span>Export wird erstellt …</span>}
        <div
          className="share-export-actions"
          role="group"
          aria-label="Rezepte exportieren"
        >
          {(["pdf", "json"] as const).map((format) => (
            <button
              key={format}
              type="button"
              className="secondary"
              aria-label={`Als ${format.toUpperCase()} exportieren`}
              disabled={exporting || !rows.length}
              onClick={() =>
                void download(
                  rows.map((row) => row.data),
                  format,
                )
              }
            >
              <Download size={17} aria-hidden="true" />
              {format.toUpperCase()}
            </button>
          ))}
        </div>
      </div>
      <p className="sr-only" role="status">
        {exporting ? "Export wird erstellt …" : message}
      </p>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
