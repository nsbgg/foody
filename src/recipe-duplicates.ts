import type { Recipe } from "../shared/domain.ts";

const emptyImages: string[] = [];

function sameStrings(left: string[], right: string[]) {
  return (
    left.length === right.length &&
    left.every((value, index) => value === right[index])
  );
}

function sameRecipe(left: Recipe, right: Recipe) {
  return (
    left.title === right.title &&
    left.description === right.description &&
    Object.is(left.servings, right.servings) &&
    Object.is(left.minutes, right.minutes) &&
    left.image === right.image &&
    left.source === right.source &&
    left.category === right.category &&
    left.archived === right.archived &&
    sameStrings(left.images ?? emptyImages, right.images ?? emptyImages) &&
    sameStrings(left.steps, right.steps) &&
    left.ingredients.length === right.ingredients.length &&
    left.ingredients.every((ingredient, index) => {
      const other = right.ingredients[index];
      return (
        ingredient.name === other.name &&
        Object.is(ingredient.amount, other.amount) &&
        ingredient.unit === other.unit
      );
    })
  );
}

function fingerprint(recipe: Recipe) {
  let first = 2166136261,
    second = 5381,
    length = 0;
  const append = (text: string) => {
    length += text.length;
    for (let index = 0; index < text.length; index++) {
      const code = text.charCodeAt(index);
      first = Math.imul(first ^ code, 16777619);
      second = Math.imul(second, 33) ^ code;
    }
  };
  const value = (value: string | number | boolean | null) => {
    if (typeof value === "string") {
      append(`s${value.length}:`);
      append(value);
    } else
      append(
        value === null
          ? "z;"
          : typeof value === "boolean"
            ? value
              ? "t;"
              : "f;"
            : `n${Object.is(value, -0) ? "-0" : value};`,
      );
  };
  value(recipe.title);
  value(recipe.description);
  value(recipe.servings);
  value(recipe.minutes);
  value(recipe.ingredients.length);
  for (const ingredient of recipe.ingredients) {
    value(ingredient.name);
    value(ingredient.amount);
    value(ingredient.unit);
  }
  value(recipe.steps.length);
  for (const step of recipe.steps) value(step);
  value(recipe.image);
  const images = recipe.images ?? emptyImages;
  value(images.length);
  for (const image of images) value(image);
  value(recipe.source);
  value(recipe.category);
  value(recipe.archived);
  return `${first >>> 0}:${second >>> 0}:${length}`;
}

export function findRecipeDuplicates(
  incoming: Recipe[],
  existing: Recipe[],
): Map<number, "household" | "file"> {
  if (!incoming.length) return new Map();
  const titles = new Set(incoming.map((recipe) => recipe.title));
  const household = new Map<string, Recipe[]>();
  for (const recipe of existing) {
    if (!titles.has(recipe.title)) continue;
    const key = fingerprint(recipe),
      bucket = household.get(key);
    if (bucket) bucket.push(recipe);
    else household.set(key, [recipe]);
  }
  const duplicates = new Map<number, "household" | "file">();
  const file = new Map<string, Recipe[]>();
  incoming.forEach((recipe, index) => {
    const key = fingerprint(recipe);
    // Hashes only narrow candidates. Exact comparison prevents collisions from
    // marking a different recipe as a duplicate, even for large inline photos.
    if (household.get(key)?.some((candidate) => sameRecipe(recipe, candidate)))
      duplicates.set(index, "household");
    else {
      const bucket = file.get(key);
      if (bucket?.some((candidate) => sameRecipe(recipe, candidate)))
        duplicates.set(index, "file");
      else if (bucket) bucket.push(recipe);
      else file.set(key, [recipe]);
    }
  });
  return duplicates;
}
