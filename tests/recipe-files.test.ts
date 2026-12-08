import test from "node:test";
import assert from "node:assert/strict";
import { exportRecipes, importRecipesFile } from "../src/recipe-files.ts";
import type { Recipe } from "../shared/domain.ts";
import { pdfImageBytes, readPdfImageHeader } from "../src/pdf-images.ts";

const recipe: Recipe = {
  title: "Käsepfannkuchen",
  description: "Mit frischen Kräutern",
  servings: 2,
  minutes: 25,
  ingredients: [{ name: "Mehl", amount: 125, unit: "g" }],
  steps: ["Alles verrühren und goldbraun backen."],
  image: "https://example.com/image.jpg",
  source: "https://example.com/recipe",
  category: "Vegetarisch",
  archived: false,
};

test("oversized or unverified raster dimensions are rejected before PDF or browser decoding", async () => {
  const png = Uint8Array.from(
    Buffer.from(
      "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=",
      "base64",
    ),
  );
  const oversizedPng = png.slice();
  const view = new DataView(oversizedPng.buffer);
  view.setUint32(16, 10000);
  view.setUint32(20, 10000);
  // JPEG SOF with 10000 x 10000 dimensions and a tiny compressed body.
  const oversizedJpeg = new Uint8Array([
    255, 216, 255, 192, 0, 17, 8, 39, 16, 39, 16, 3, 1, 17, 0, 2, 17, 0, 3, 17,
    0, 255, 217,
  ]);
  for (const bytes of [
    oversizedPng,
    oversizedJpeg,
    new Uint8Array([255, 216, 255, 0, 0]),
  ]) {
    assert.equal(
      await pdfImageBytes("https://example.com/image", async () => bytes),
      null,
    );
  }
  assert.equal(
    (await pdfImageBytes("https://example.com/image", async () => png))?.kind,
    "png",
  );
});

test("PNG rejects allocation-changing depths and animation chunks before decoding", () => {
  const png = Uint8Array.from(
    Buffer.from(
      "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=",
      "base64",
    ),
  );
  for (const [offset, value] of [
    [24, 255],
    [25, 255],
    [26, 1],
    [27, 1],
    [28, 255],
  ]) {
    const changed = png.slice();
    changed[offset] = value;
    assert.equal(readPdfImageHeader(changed), null);
  }
  for (const type of ["acTL", "fcTL", "fdAT"]) {
    const animated = new Uint8Array(png.length + 12);
    animated.set(png.subarray(0, 33));
    animated.set(new TextEncoder().encode(type), 37);
    animated.set(png.subarray(33), 45);
    assert.equal(readPdfImageHeader(animated), null);
  }
});

test("GIF frame and static WebP dimensions are checked without a browser decoder", () => {
  const gif = Uint8Array.from(
    Buffer.from(
      "R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7",
      "base64",
    ),
  );
  assert.deepEqual(readPdfImageHeader(gif), {
    width: 1,
    height: 1,
    kind: "gif",
  });
  const hugeGif = gif.slice();
  new DataView(hugeGif.buffer).setUint16(6, 10000, true);
  new DataView(hugeGif.buffer).setUint16(8, 10000, true);
  assert.equal(readPdfImageHeader(hugeGif), null);
  const frameGif = gif.slice();
  const descriptor = frameGif.indexOf(0x2c);
  new DataView(frameGif.buffer).setUint16(descriptor + 5, 10000, true);
  assert.equal(readPdfImageHeader(frameGif), null);
  // Lossless WebP header with a 1x1 raster; compressed body validity is left to
  // the decoder only after allocation dimensions have passed this boundary.
  const webp = new Uint8Array(26);
  webp.set(new TextEncoder().encode("RIFF"));
  webp.set(new TextEncoder().encode("WEBPVP8L"), 8);
  new DataView(webp.buffer).setUint32(4, 18, true);
  new DataView(webp.buffer).setUint32(16, 5, true);
  webp[20] = 0x2f;
  assert.deepEqual(readPdfImageHeader(webp), {
    width: 1,
    height: 1,
    kind: "webp",
  });
  new DataView(webp.buffer).setUint32(21, 10000 - 1, true);
  assert.equal(readPdfImageHeader(webp), null);
  assert.equal(
    readPdfImageHeader(
      new TextEncoder().encode("....ftypavif................"),
    ),
    null,
  );
});

test("JSON exports only selected recipe data and reimports without losing fields", async () => {
  const blob = await exportRecipes(
    [{ ...recipe, id: "private-id", token: "secret" } as Recipe],
    "json",
  );
  const payload = JSON.parse(await blob.text());
  assert.equal(payload.format, "foody-recipes");
  assert.equal(payload.version, 1);
  assert.deepEqual(payload.recipes, [recipe]);
  assert.deepEqual(await importRecipesFile(new File([blob], "rezepte.json")), [
    recipe,
  ]);
});

test("unsupported versions, malformed files, empty selections and oversized files fail with actionable errors", async () => {
  const { PDFDocument } = await import("pdf-lib");
  const pdf = await PDFDocument.create();
  pdf.addPage();
  const plainPdf = await pdf.save();
  for (const file of [
    new File(["not json"], "broken.json"),
    new File(["%PDF-1.7 broken"], "broken.pdf"),
    new File([new Uint8Array(plainPdf)], "external.pdf"),
    new File(
      [
        JSON.stringify({
          format: "foody-recipes",
          version: 2,
          recipes: [recipe],
        }),
      ],
      "future.json",
    ),
  ])
    await assert.rejects(importRecipesFile(file), /Foody/);
  const oversized = new File(["{}"], "large.json");
  Object.defineProperty(oversized, "size", { value: 128 * 1024 * 1024 + 1 });
  await assert.rejects(importRecipesFile(oversized), /128 MB/);
  await assert.rejects(exportRecipes([], "json"), /gültige Foody/);
});

test("PDF continues long recipes across readable pages and starts the next recipe on a new cover", async () => {
  const { PDFDocument, PDFArray, PDFRawStream, decodePDFRawStream } =
    await import("pdf-lib");
  const recipes = [
    {
      ...recipe,
      title: "Kräuter, Käse & Crêpes",
      steps: Array.from({ length: 60 }, (_, i) =>
        `Schritt ${i + 1}: ${"Sehr lange Beschreibung für die Zubereitung. ".repeat(12)}`.trim(),
      ),
      images: ["data:image/jpeg;base64,/9j/AAAA"],
    },
    recipe,
  ];
  const blob = await exportRecipes(recipes, "pdf");
  assert.equal(blob.type, "application/pdf");
  const doc = await PDFDocument.load(await blob.arrayBuffer());
  assert.ok(doc.getPageCount() > recipes.length);
  assert.equal(doc.getTitle(), "Foody – Rezepte");
  const printed = doc
    .getPages()
    .map((page) => {
      const contents = page.node.Contents();
      const references =
        contents instanceof PDFArray ? contents.asArray() : [contents!];
      return references
        .map((reference) => {
          const stream = doc.context.lookup(reference);
          assert.ok(stream instanceof PDFRawStream);
          return new TextDecoder().decode(decodePDFRawStream(stream).decode());
        })
        .join("");
    })
    .join("");
  // Independent expected printable text, rather than only the round-trip payload.
  assert.ok(
    printed.includes("<3132352067204D65686C> Tj"),
    "125 g Mehl must be printed",
  );
  assert.ok(
    printed.includes("536368726974742036303A"),
    "the last preparation step must be printed",
  );
  const bodySizes = printed
    .split("BT")
    .filter((block) => /53636872697474|3132352067204D65686C/.test(block))
    .map((block) => Number(block.match(/ ([\d.]+) Tf/)?.[1]));
  assert.ok(bodySizes.length > 10);
  assert.ok(
    bodySizes.every((size) => size >= 9),
    "recipe content must remain readable instead of being shrunk to one page",
  );
  for (const match of printed.matchAll(/1 0 0 1 ([\d.-]+) ([\d.-]+) Tm/g)) {
    assert.ok(Number(match[1]) >= 0 && Number(match[1]) < 595.28);
    assert.ok(Number(match[2]) >= 0 && Number(match[2]) < 841.89);
  }
  assert.deepEqual(
    await importRecipesFile(new File([blob], "rezepte.pdf")),
    recipes,
  );
});

test("long preparation keeps a short ingredient column at readable size and separates recipe metadata", async () => {
  const { PDFDocument, PDFArray, PDFRawStream, decodePDFRawStream } =
    await import("pdf-lib");
  const longRecipe = {
    ...recipe,
    minutes: 20,
    steps: Array.from({ length: 60 }, (_, i) =>
      `${i + 1}: ${"Die Zubereitung benötigt viele sorgfältige Schritte. ".repeat(12)}`.trim(),
    ),
  };
  const pdf = await exportRecipes([longRecipe], "pdf");
  const doc = await PDFDocument.load(await pdf.arrayBuffer());
  assert.ok(doc.getPageCount() > 1);
  const contents = doc.getPage(0).node.Contents();
  assert.ok(contents instanceof PDFArray);
  const printed = contents
    .asArray()
    .map((ref) => {
      const stream = doc.context.lookup(ref);
      assert.ok(stream instanceof PDFRawStream);
      return new TextDecoder().decode(decodePDFRawStream(stream).decode());
    })
    .join("");
  const ingredientBlock = printed
    .split("BT")
    .find((block) => block.includes("<3132352067204D65686C> Tj"));
  assert.ok(ingredientBlock);
  const fontSize = Number(ingredientBlock.match(/ ([\d.]+) Tf/)?.[1]);
  assert.ok(
    fontSize >= 9,
    "a single ingredient must not shrink because preparation is long",
  );
  assert.ok(
    printed.includes("<3230204D696E7574656E20B7203220506F7274696F6E656E> Tj"),
    "time and servings need a visible separator",
  );
});

test("oversized individual steps, ingredients and descriptions split at lines without dropping their endings", async () => {
  const { PDFDocument, PDFArray, PDFRawStream, decodePDFRawStream } =
    await import("pdf-lib");
  const changed: Recipe = {
    ...recipe,
    description: "Beschreibung.\n".repeat(65) + "BESCHREIBUNGSENDE",
    ingredients: Array.from({ length: 40 }, (_, i) => ({
      name: `Zutat ${i + 1} ${"frische Kräuter ".repeat(8)}`.trim(),
      amount: 1,
      unit: "g",
    })),
    steps: ["Sorgfältig mischen. ".repeat(240) + "SCHLUSSMARKE"],
  };
  const pdf = await exportRecipes([changed], "pdf");
  const doc = await PDFDocument.load(await pdf.arrayBuffer());
  assert.ok(doc.getPageCount() >= 3);
  const texts = doc.getPages().map((page) => {
    const contents = page.node.Contents();
    assert.ok(contents instanceof PDFArray);
    return contents
      .asArray()
      .map((ref) => {
        const stream = doc.context.lookup(ref);
        assert.ok(stream instanceof PDFRawStream);
        return new TextDecoder().decode(decodePDFRawStream(stream).decode());
      })
      .join("");
  });
  const all = texts.join("");
  for (const marker of ["BESCHREIBUNGSENDE", "SCHLUSSMARKE", "Zutat 40"])
    assert.ok(
      all.includes(Buffer.from(marker, "latin1").toString("hex").toUpperCase()),
      `${marker} must be visibly printed`,
    );
  assert.ok(
    texts.slice(1).every((text) => text.includes("466F72747365747A756E67")),
    "continuation pages are labelled",
  );
  texts.forEach((text, index) => {
    const label = Buffer.from(
      `Seite ${index + 1} von ${texts.length}`,
      "latin1",
    )
      .toString("hex")
      .toUpperCase();
    assert.ok(
      text.includes(`<${label}> Tj`),
      "page numbering is global and complete",
    );
    for (const match of text.matchAll(/1 0 0 1 ([\d.-]+) ([\d.-]+) Tm/g)) {
      assert.ok(Number(match[1]) >= 0 && Number(match[1]) < 595.28);
      assert.ok(Number(match[2]) >= 0 && Number(match[2]) < 841.89);
    }
  });
  assert.deepEqual(await importRecipesFile(new File([pdf], "recipes.pdf")), [
    changed,
  ]);
});

test("PDF includes the Foody vector logo and a loaded recipe photo, while unavailable photos use a placeholder", async () => {
  const {
    PDFDocument,
    PDFArray,
    PDFDict,
    PDFName,
    decodePDFRawStream,
    PDFRawStream,
  } = await import("pdf-lib");
  const calls: string[] = [];
  const png = Uint8Array.from(
    Buffer.from(
      "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=",
      "base64",
    ),
  );
  const blob = await exportRecipes(
    [recipe, { ...recipe, image: "https://example.com/missing.webp" }],
    "pdf",
    {
      loadPdfImage: async (url) => {
        calls.push(url);
        return url.endsWith("image.jpg") ? png : null;
      },
    },
  );
  assert.deepEqual(calls, [
    "https://example.com/image.jpg",
    "https://example.com/missing.webp",
  ]);
  const doc = await PDFDocument.load(await blob.arrayBuffer());
  assert.equal(doc.getPageCount(), 2);
  assert.ok(
    doc
      .getPage(0)
      .node.Resources()
      ?.lookup(PDFName.of("XObject"), PDFDict)
      .keys().length! > 0,
  );
  const contents = doc.getPage(0).node.Contents();
  assert.ok(contents instanceof PDFArray);
  const printed = contents
    .asArray()
    .map((ref) => {
      const stream = doc.context.lookup(ref);
      assert.ok(stream instanceof PDFRawStream);
      return new TextDecoder().decode(decodePDFRawStream(stream).decode());
    })
    .join("");
  assert.ok(
    printed.includes("6.3 0 0 -6.3 0 0 cm"),
    "the SVG logo is embedded as vector artwork",
  );
  assert.ok(
    printed.includes("14 0.5 l"),
    "the original logo contour is preserved",
  );
  assert.ok(
    printed.includes("179.28 0 0 179.28 0 0 cm"),
    "a square photo must cover the whole 179.28 by 160 frame without letterboxing",
  );
  assert.ok(
    printed.includes("378 565 179.28 160 re\nW\nn"),
    "photo overflow must be clipped to its fixed frame",
  );
  assert.deepEqual(await importRecipesFile(new File([blob], "recipes.pdf")), [
    recipe,
    { ...recipe, image: "https://example.com/missing.webp" },
  ]);
});

test("embedded and broken photos never invoke the network loader or prevent PDF export", async () => {
  const { PDFDocument } = await import("pdf-lib");
  const blob = await exportRecipes(
    [{ ...recipe, image: "data:image/jpeg;base64,/9j/AAAA" }],
    "pdf",
    {
      loadPdfImage: async () => {
        throw new Error("data images must remain local");
      },
    },
  );
  assert.equal(
    (await PDFDocument.load(await blob.arrayBuffer())).getPageCount(),
    1,
  );
});

test("recipes with the same photo reuse one embedded PDF image", async () => {
  const { PDFDocument, PDFName, PDFDict } = await import("pdf-lib");
  let calls = 0;
  const pdf = await exportRecipes(
    [recipe, { ...recipe, title: "Noch ein Gericht" }],
    "pdf",
    {
      loadPdfImage: async () => {
        calls++;
        return Uint8Array.from(
          Buffer.from(
            "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=",
            "base64",
          ),
        );
      },
    },
  );
  assert.equal(calls, 1);
  const doc = await PDFDocument.load(await pdf.arrayBuffer());
  const references = doc.getPages().map((page) => {
    const images = page.node
      .Resources()!
      .lookup(PDFName.of("XObject"), PDFDict);
    return String(images.get(images.keys()[0]));
  });
  assert.equal(
    references[0],
    references[1],
    "the PDF must reference the same photo object on both pages",
  );
});

test("PDF renders unsupported writing systems through the local image renderer and preserves original data", async () => {
  const { PDFDocument, PDFName, PDFDict } = await import("pdf-lib");
  const rendered: string[] = [];
  const renderPdfText = async (text: string) => {
    rendered.push(text);
    return [
      {
        png: "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=",
        width: 100,
        height: 16,
        baseline: 12,
      },
    ];
  };
  for (const value of ["Πίτα", "饼", "🥞"]) {
    for (const changed of [
      { ...recipe, title: value },
      { ...recipe, description: value },
      { ...recipe, category: value },
      { ...recipe, ingredients: [{ name: value, amount: 1, unit: "g" }] },
      { ...recipe, ingredients: [{ name: "Mehl", amount: 1, unit: value }] },
      { ...recipe, steps: [value] },
    ]) {
      const pdf = await exportRecipes([changed], "pdf", { renderPdfText });
      assert.deepEqual(
        await importRecipesFile(new File([pdf], "recipes.pdf")),
        [changed],
      );
      const doc = await PDFDocument.load(await pdf.arrayBuffer());
      assert.ok(
        doc
          .getPage(0)
          .node.Resources()
          ?.lookup(PDFName.of("XObject"), PDFDict)
          .keys().length! > 0,
      );
      const json = await exportRecipes([changed], "json");
      assert.deepEqual(
        await importRecipesFile(new File([json], "recipes.json")),
        [changed],
      );
    }
  }
  for (const value of ["Πίτα", "饼", "🥞"])
    assert.ok(rendered.some((text) => text.includes(value)));
});

test("PDF normalizes visual whitespace and ignores invisible controls without changing imported data", async () => {
  const changed = {
    ...recipe,
    title: "Käse\u0000\u0007\u2009und\tKräuter",
    steps: ["Mischen\r\nBacken\u2028Servieren"],
  };
  const pdf = await exportRecipes([changed], "pdf");
  assert.deepEqual(await importRecipesFile(new File([pdf], "recipes.pdf")), [
    changed,
  ]);
});

test("rendered Unicode paragraphs continue across pages without losing a line or payload", async () => {
  const { PDFDocument, PDFName, PDFDict } = await import("pdf-lib");
  const changed = { ...recipe, steps: ["饼".repeat(4000)] };
  const pdf = await exportRecipes([changed], "pdf", {
    renderPdfText: async () =>
      Array.from({ length: 60 }, () => ({
        png: "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=",
        width: 500,
        height: 20,
        baseline: 15,
      })),
  });
  const doc = await PDFDocument.load(await pdf.arrayBuffer());
  assert.ok(doc.getPageCount() > 1);
  const images = doc
    .getPages()
    .reduce(
      (count, page) =>
        count +
        (page.node
          .Resources()
          ?.lookupMaybe(PDFName.of("XObject"), PDFDict)
          ?.keys().length ?? 0),
      0,
    );
  assert.equal(
    images,
    60,
    "every Unicode line must remain present across page breaks",
  );
  assert.deepEqual(await importRecipesFile(new File([pdf], "recipes.pdf")), [
    changed,
  ]);
});

test("an unusually tall rendered line does not create an empty continuation page", async () => {
  const { PDFDocument } = await import("pdf-lib");
  const pdf = await exportRecipes(
    [{ ...recipe, description: "", steps: ["饼"] }],
    "pdf",
    {
      renderPdfText: async () => [
        {
          png: "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=",
          width: 100,
          height: 1000,
          baseline: 900,
        },
      ],
    },
  );
  const document = await PDFDocument.load(await pdf.arrayBuffer());
  assert.equal(document.getPageCount(), 1);
});

test("unsafe resource URLs are removed and invalid batches never import partially", async () => {
  const blob = await exportRecipes(
    [
      {
        ...recipe,
        source: "javascript:alert(1)",
        image: "https://user:password@example.com/private.jpg",
        images: ["data:text/html,hi", "https://example.com/ok.jpg"],
      },
    ],
    "json",
  );
  const [clean] = await importRecipesFile(new File([blob], "recipes.json"));
  assert.equal(clean.source, "");
  assert.equal(clean.image, "");
  assert.deepEqual(clean.images, ["https://example.com/ok.jpg"]);
  const invalid = {
    format: "foody-recipes",
    version: 1,
    recipes: [recipe, { ...recipe, servings: -1 }],
  };
  await assert.rejects(
    importRecipesFile(new File([JSON.stringify(invalid)], "recipes.json")),
    /gültige Foody/,
  );
});
