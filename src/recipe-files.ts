import { z } from "zod";
import { recipeSchema, type Recipe } from "../shared/domain.ts";
import { isStoredRecipeImage } from "../shared/recipe-image.ts";
import type { RecipePdfOptions } from "./recipe-pdf.ts";

export const MAX_RECIPE_FILE_BYTES = 128 * 1024 * 1024;
const PDF_PAYLOAD_PREFIX = "Foody recipe export v1\n";
function checkedFile(blob: Blob): Blob {
  if (blob.size > MAX_RECIPE_FILE_BYTES)
    throw new Error(
      "Die Datei ist größer als 128 MB. Bitte exportiere eine kleinere Rezeptauswahl.",
    );
  return blob;
}

const fileSchema = z.object({
  format: z.literal("foody-recipes"),
  version: z.literal(1),
  recipes: z.array(recipeSchema).min(1),
});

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

function cleanRecipes(value: unknown): Recipe[] {
  const parsed = fileSchema.safeParse(value);
  if (!parsed.success)
    throw new Error(
      "Die Datei enthält keine gültige Foody-Rezeptauswahl. Bitte exportiere sie erneut als JSON oder PDF aus Foody.",
    );
  return parsed.data.recipes.map((recipe) => {
    const image = (value: string) =>
      isStoredRecipeImage(value) ? value : safeURL(value);
    return {
      ...recipe,
      source: safeURL(recipe.source),
      image: image(recipe.image),
      ...(recipe.images
        ? { images: recipe.images.map(image).filter(Boolean) }
        : {}),
    };
  });
}

export async function exportRecipes(
  recipes: Recipe[],
  format: "json" | "pdf",
  options: RecipePdfOptions = {},
): Promise<Blob> {
  const payload = {
    format: "foody-recipes",
    version: 1,
    recipes: cleanRecipes({ format: "foody-recipes", version: 1, recipes }),
  };
  if (format === "json")
    return checkedFile(
      new Blob([JSON.stringify(payload, null, 2)], {
        type: "application/json",
      }),
    );
  const { createRecipePdf } = await import("./recipe-pdf.ts");
  const bytes = await createRecipePdf(
    payload.recipes,
    PDF_PAYLOAD_PREFIX + JSON.stringify(payload),
    options,
  );
  return checkedFile(
    new Blob([new Uint8Array(bytes)], { type: "application/pdf" }),
  );
}
export async function importRecipesFile(file: File): Promise<Recipe[]> {
  checkedFile(file);
  let value: unknown;
  try {
    if (/\.pdf$/i.test(file.name)) {
      const { PDFDocument } = await import("pdf-lib");
      const doc = await PDFDocument.load(await file.arrayBuffer());
      const subject = doc.getSubject();
      if (!subject?.startsWith(PDF_PAYLOAD_PREFIX))
        throw new Error("missing payload");
      value = JSON.parse(subject.slice(PDF_PAYLOAD_PREFIX.length));
    } else value = JSON.parse(await file.text());
  } catch {
    throw new Error(
      "Die Datei enthält keine gültige Foody-Rezeptauswahl. Bitte exportiere sie erneut als JSON oder PDF aus Foody.",
    );
  }
  return cleanRecipes(value);
}
