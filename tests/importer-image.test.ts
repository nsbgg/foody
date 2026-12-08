import test from "node:test";
import assert from "node:assert/strict";
import { createRecipeImporter } from "../server/recipe-import.ts";

const source = "https://recipes.example/recipes/pasta";
const structured = (image?: unknown) =>
  `<script type="application/ld+json">${JSON.stringify({
    "@type": "Recipe",
    name: "Pasta",
    image,
  })}</script>`;

async function importedImage(html: string, url = source) {
  const recipe = await createRecipeImporter(async () => ({ html, url }))(
    source,
  );
  return recipe.image;
}

test("generic imports use Open Graph images resolved against the final recipe URL", async () => {
  assert.equal(
    await importedImage(
      structured() + '<meta property="og:image" content="../photos/pasta.jpg">',
      "https://other.example/recipes/pasta",
    ),
    "https://other.example/photos/pasta.jpg",
  );
  assert.equal(
    await importedImage(
      structured("/recipe.jpg") +
        '<meta property="og:image" content="/preview.jpg">',
    ),
    "https://recipes.example/recipe.jpg",
  );
});

test("imports skip unusable candidates and support ImageObject contentUrl and image lists", async () => {
  for (const image of [
    [null, "javascript:alert(1)", { contentUrl: "/dish.jpg" }],
    { url: "data:image/svg+xml,unsafe", contentUrl: "/dish.jpg" },
    { contentUrl: "/dish.jpg" },
  ]) {
    assert.equal(
      await importedImage(structured(image)),
      "https://recipes.example/dish.jpg",
    );
  }
});

test("imports use recipe image markup, Open Graph and Twitter metadata in priority order", async () => {
  const cases = [
    [
      '<meta name="twitter:image" content="//cdn.example/pasta.jpg">',
      "https://cdn.example/pasta.jpg",
    ],
    [
      '<meta name="twitter:image:src" content="/twitter.jpg">',
      "https://recipes.example/twitter.jpg",
    ],
    [
      '<meta property="og:image" content="javascript:bad"><meta property="og:image" content="/second.jpg">',
      "https://recipes.example/second.jpg",
    ],
    [
      '<meta property="og:image" content="/og.jpg"><meta name="twitter:image" content="/twitter.jpg">',
      "https://recipes.example/og.jpg",
    ],
    [
      '<img itemprop="image" src="/recipe.jpg"><meta property="og:image" content="/og.jpg">',
      "https://recipes.example/recipe.jpg",
    ],
    [
      '<meta itemprop="image" content="/recipe.jpg">',
      "https://recipes.example/recipe.jpg",
    ],
    [
      '<link itemprop="image" href="/recipe.jpg">',
      "https://recipes.example/recipe.jpg",
    ],
  ];
  for (const [markup, expected] of cases) {
    assert.equal(
      await importedImage(
        structured() +
          `<main itemscope itemtype="https://schema.org/Recipe">${markup}</main>`,
      ),
      expected,
      markup,
    );
  }
});

test("unsafe or missing optional images leave the recipe import usable", async () => {
  for (const image of [
    "javascript:alert(1)",
    "data:image/svg+xml,unsafe",
    "file:///private.jpg",
    "https://user:password@images.example/food.jpg",
    "https://images.example/" + "a".repeat(2000),
    "http://[invalid",
    {},
    42,
    "   ",
    undefined,
  ]) {
    assert.equal(await importedImage(structured(image)), "");
    assert.equal(
      await importedImage(
        structured(image) + '<meta name="twitter:image" content="/safe.jpg">',
      ),
      "https://recipes.example/safe.jpg",
    );
  }
  assert.equal(
    await importedImage(structured() + '<img src="/advertisement.jpg">'),
    "",
  );
});

test("unrelated microdata logos do not replace the recipe image", async () => {
  const logo = `<header itemscope itemtype="https://schema.org/Organization">
    <img itemprop="image" src="/logo.jpg"></header>`;
  assert.equal(
    await importedImage(
      structured() +
        logo +
        `<main itemscope itemtype="https://schema.org/Recipe">
          <img itemprop="image" src="/pasta.jpg"></main>
          <meta property="og:image" content="/preview.jpg">`,
    ),
    "https://recipes.example/pasta.jpg",
  );
  assert.equal(
    await importedImage(
      structured() + logo + '<meta property="og:image" content="/preview.jpg">',
    ),
    "https://recipes.example/preview.jpg",
  );
});
