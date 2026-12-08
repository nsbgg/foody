import test from "node:test";
import assert from "node:assert/strict";
import { findRecipeDuplicates } from "../src/recipe-duplicates.ts";
import type { Recipe } from "../shared/domain.ts";

const recipe: Recipe = {
  title: "Kräuterpfannkuchen",
  description: "Mit frischen Kräutern",
  servings: 2,
  minutes: 25,
  ingredients: [
    { name: "Mehl", amount: 125, unit: "g" },
    { name: "Kräuter", amount: null, unit: "" },
  ],
  steps: ["Alles verrühren.", "Goldbraun backen."],
  image: "https://example.com/image.jpg",
  images: ["https://example.com/a.jpg", "https://example.com/b.jpg"],
  source: "https://example.com/recipe",
  category: "Vegetarisch",
  archived: false,
};

test("identical recipes are marked as household duplicates even with different private metadata", () => {
  const incoming = { ...recipe, id: "incoming", rev: 0, private: "not shared" };
  const existing = { ...recipe, id: "existing", rev: 17 };
  assert.deepEqual(
    [...findRecipeDuplicates([incoming], [existing])],
    [[0, "household"]],
  );
});

test("every recipe field, nested value and array order must match exactly", () => {
  const changes: Recipe[] = [
    { ...recipe, title: "kräuterpfannkuchen" },
    { ...recipe, title: recipe.title + " " },
    { ...recipe, description: recipe.description + "." },
    { ...recipe, servings: 3 },
    { ...recipe, minutes: 26 },
    {
      ...recipe,
      ingredients: [
        { ...recipe.ingredients[0], name: "Dinkelmehl" },
        recipe.ingredients[1],
      ],
    },
    {
      ...recipe,
      ingredients: [
        { ...recipe.ingredients[0], amount: 126 },
        recipe.ingredients[1],
      ],
    },
    {
      ...recipe,
      ingredients: [
        recipe.ingredients[0],
        { ...recipe.ingredients[1], amount: 0 },
      ],
    },
    {
      ...recipe,
      ingredients: [
        { ...recipe.ingredients[0], unit: "kg" },
        recipe.ingredients[1],
      ],
    },
    { ...recipe, ingredients: [...recipe.ingredients].reverse() },
    { ...recipe, ingredients: [recipe.ingredients[0]] },
    { ...recipe, steps: ["Alles verrühren!", recipe.steps[1]] },
    { ...recipe, steps: [...recipe.steps].reverse() },
    { ...recipe, steps: [recipe.steps[0]] },
    { ...recipe, image: "https://example.com/other.jpg" },
    { ...recipe, images: [recipe.images![0]] },
    { ...recipe, images: [...recipe.images!].reverse() },
    { ...recipe, images: ["https://example.com/other.jpg", recipe.images![1]] },
    { ...recipe, source: "https://example.com/other" },
    { ...recipe, category: "Backen" },
    { ...recipe, archived: true },
  ];
  assert.deepEqual([...findRecipeDuplicates(changes, [recipe])], []);
  assert.deepEqual(
    [...findRecipeDuplicates([recipe], [{ ...recipe, archived: true }])],
    [],
  );
  assert.deepEqual(
    [
      ...findRecipeDuplicates(
        [{ ...recipe, archived: true }],
        [{ ...recipe, archived: true }],
      ),
    ],
    [[0, "household"]],
  );
});

test("object key order is irrelevant, missing additional images equal an empty array, and inputs stay unchanged", () => {
  const { images: _images, ...withoutImages } = recipe;
  const reordered = Object.fromEntries(
    Object.entries({ ...recipe, images: [] }).reverse(),
  ) as Recipe;
  reordered.ingredients = recipe.ingredients.map((item) => ({
    unit: item.unit,
    amount: item.amount,
    name: item.name,
  }));
  const freeze = (value: any): any => {
    if (value && typeof value === "object") {
      Object.freeze(value);
      for (const child of Object.values(value)) freeze(child);
    }
    return value;
  };
  const incoming = freeze([withoutImages, reordered]);
  const existing = freeze([{ ...withoutImages, images: [] }]);
  assert.deepEqual(
    [...findRecipeDuplicates(incoming, existing)],
    [
      [0, "household"],
      [1, "household"],
    ],
  );
  assert.equal("images" in incoming[0], false);
  assert.equal(incoming[1].images.length, 0);
  assert.deepEqual(
    [...findRecipeDuplicates([withoutImages, reordered], [])],
    [[1, "file"]],
  );
  assert.deepEqual([...findRecipeDuplicates([], existing)], []);
  assert.deepEqual([...findRecipeDuplicates([recipe], [])], []);
});

test("hundreds of recipes with large inline photos are matched by contents without altering them", () => {
  const image = "data:image/jpeg;base64,/9j/" + "A".repeat(400_000);
  const existing = Array.from({ length: 500 }, (_, i) => ({
    ...recipe,
    title: `Gericht ${i}`,
    image,
  }));
  const incoming = [...existing].reverse().map((item) => ({ ...item }));
  const duplicates = findRecipeDuplicates(incoming, existing);
  assert.equal(duplicates.size, 500);
  assert.equal(duplicates.get(0), "household");
  assert.equal(duplicates.get(499), "household");
  assert.equal(incoming[0].image, image);
});

test("later identical recipes within a file are duplicates, with household matches taking priority", () => {
  const other = { ...recipe, title: "Anderes Gericht" };
  assert.deepEqual(
    [
      ...findRecipeDuplicates(
        [recipe, { ...recipe }, other, { ...other }, { ...recipe }],
        [other],
      ),
    ],
    [
      [1, "file"],
      [2, "household"],
      [3, "household"],
      [4, "file"],
    ],
  );
});
