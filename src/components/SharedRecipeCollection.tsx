import { useState } from "react";
import {
  CheckSquare,
  Clock,
  Download,
  LayoutGrid,
  List,
  Users,
} from "lucide-react";
import type { Recipe } from "../../shared/domain.ts";
import { formatAmount } from "../../shared/domain.ts";
import { useRecipeExport } from "../use-recipe-export.ts";
import { Dialog } from "./Dialog.tsx";
import { FoodArt } from "./FoodArt.tsx";

function SharedRecipeDetails({ recipe }: { recipe: Recipe }) {
  return (
    <>
      <FoodArt recipe={recipe} />
      <div className="shared-recipe-content">
        <span className="recipe-context">{recipe.category}</span>
        <h2>{recipe.title}</h2>
        <div className="shared-recipe-meta">
          <span>
            <Clock size={16} />
            {recipe.minutes} Minuten
          </span>
          <span>
            <Users size={16} />
            {recipe.servings} Portionen
          </span>
        </div>
        {recipe.description && <p>{recipe.description}</p>}
        <h3>Zutaten</h3>
        <ul className="ingredient-list">
          {recipe.ingredients.map((ingredient, index) => (
            <li key={index}>
              <span>{ingredient.name}</span>
              <strong>
                {formatAmount(ingredient.amount, ingredient.unit)}
              </strong>
            </li>
          ))}
        </ul>
        <h3>Zubereitung</h3>
        <ol className="recipe-steps">
          {recipe.steps.map((step, index) => (
            <li key={index}>{step}</li>
          ))}
        </ol>
      </div>
    </>
  );
}

export function SharedRecipeCollection({
  recipes,
  loadPdfImage,
}: {
  recipes: Recipe[];
  loadPdfImage?: (
    url: string,
    signal: AbortSignal,
  ) => Promise<Uint8Array | null>;
}) {
  const [view, setView] = useState<"details" | "tiles">("details");
  const [selecting, setSelecting] = useState(false);
  const [selected, setSelected] = useState<number[]>([]);
  const [opened, setOpened] = useState<number | null>(null);
  const {
    exporting,
    message,
    error,
    download: downloadRecipes,
  } = useRecipeExport(loadPdfImage);
  const exported = selecting
    ? recipes.filter((_, index) => selected.includes(index))
    : recipes;
  function selection(recipe: Recipe, index: number) {
    return (
      selecting && (
        <label className="recipe-share-selection">
          <input
            type="checkbox"
            checked={selected.includes(index)}
            disabled={exporting}
            onChange={(event) =>
              setSelected((previous) =>
                event.target.checked
                  ? [...previous, index]
                  : previous.filter((value) => value !== index),
              )
            }
          />
          <span>{recipe.title} auswählen</span>
        </label>
      )
    );
  }
  function download(format: "pdf" | "json") {
    return downloadRecipes(exported, format);
  }
  return (
    <div className="shared-recipe-collection">
      <div className="share-collection-tools">
        <div
          className="share-view-switch shopping-grouping"
          role="group"
          aria-label="Rezeptansicht"
        >
          <div className="shopping-grouping-option">
            <button
              type="button"
              aria-label="Detailansicht"
              title="Detailansicht"
              aria-pressed={view === "details"}
              onClick={() => setView("details")}
            >
              <List size={20} aria-hidden="true" />
            </button>
          </div>
          <div className="shopping-grouping-option">
            <button
              type="button"
              aria-label="Kachelansicht"
              title="Kachelansicht"
              aria-pressed={view === "tiles"}
              onClick={() => setView("tiles")}
            >
              <LayoutGrid size={20} aria-hidden="true" />
            </button>
          </div>
        </div>
        <button
          className="secondary"
          disabled={exporting}
          aria-pressed={selecting}
          onClick={() => {
            setSelecting(!selecting);
            setSelected([]);
          }}
        >
          <CheckSquare size={17} />
          {selecting ? "Auswahl beenden" : "Rezepte auswählen"}
        </button>
        <div
          className="share-export-actions"
          role="group"
          aria-label="Rezepte exportieren"
        >
          <button
            className="secondary"
            aria-label="Als PDF exportieren"
            disabled={exporting || !exported.length}
            onClick={() => void download("pdf")}
          >
            <Download size={17} />
            PDF
          </button>
          <button
            className="secondary"
            aria-label="Als JSON exportieren"
            disabled={exporting || !exported.length}
            onClick={() => void download("json")}
          >
            <Download size={17} />
            JSON
          </button>
        </div>
      </div>
      <div className="share-export-summary">
        <span>
          {exporting
            ? "Export wird erstellt …"
            : selecting
              ? `${selected.length} von ${recipes.length} für Export ausgewählt`
              : `Export: alle ${recipes.length} Rezepte`}
        </span>
        {selecting && (
          <button
            className="text-button"
            disabled={exporting}
            onClick={() =>
              setSelected(
                selected.length === recipes.length
                  ? []
                  : recipes.map((_, index) => index),
              )
            }
          >
            {selected.length === recipes.length
              ? "Alle abwählen"
              : "Alle auswählen"}
          </button>
        )}
      </div>
      <p className="sr-only" role="status">
        {message}
      </p>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      {view === "details" ? (
        <div className="shared-recipe-list">
          {recipes.map((recipe, index) => (
            <article className="shared-recipe" key={index}>
              {selection(recipe, index)}
              <SharedRecipeDetails recipe={recipe} />
            </article>
          ))}
        </div>
      ) : (
        <div className="recipe-grid">
          {recipes.map((recipe, index) => (
            <article className="recipe-card" key={index}>
              {selection(recipe, index)}
              <button
                className="image-button"
                aria-label={`${recipe.title} öffnen`}
                onClick={() => setOpened(index)}
              >
                <FoodArt recipe={recipe} index={index} />
              </button>
              <div className="recipe-copy">
                <div className="card-top">
                  <span className="category">{recipe.category}</span>
                </div>
                <button
                  className="title-button"
                  onClick={() => setOpened(index)}
                >
                  {recipe.title}
                </button>
                <div className="card-foot">
                  <span>
                    <Clock size={13} />
                    {recipe.minutes} Min.
                  </span>
                  <button
                    className="text-button"
                    onClick={() => setOpened(index)}
                  >
                    Rezept ansehen
                  </button>
                </div>
              </div>
            </article>
          ))}
        </div>
      )}
      {opened !== null && (
        <Dialog onClose={() => setOpened(null)}>
          <div className="shared-recipe-detail">
            <SharedRecipeDetails recipe={recipes[opened]} />
          </div>
        </Dialog>
      )}
    </div>
  );
}
