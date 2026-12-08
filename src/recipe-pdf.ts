import type { Recipe } from "../shared/domain.ts";
import { formatAmount } from "../shared/domain.ts";
import { recipeImages } from "../shared/recipe-image.ts";
import {
  renderPdfText,
  type PdfTextRenderer,
  type PdfTextLine,
} from "./pdf-text.ts";
import {
  loadPdfImage,
  pdfImageBytes,
  type PdfImageLoader,
} from "./pdf-images.ts";
import type { PDFPage, PDFImage } from "pdf-lib";

export type RecipePdfOptions = {
  renderPdfText?: PdfTextRenderer;
  loadPdfImage?: PdfImageLoader;
};
type TextLine =
  { text: string; baseline: number; height: number } | PdfTextLine;
type TextBlock = {
  lines: TextLine[];
  height: number;
  size: number;
  bold: boolean;
  green: boolean;
};
type TextFlow = {
  items: ({ block: TextBlock; line: TextLine } | { gap: number })[];
  position: number;
};

const normalize = (text: string) =>
  text
    .normalize("NFC")
    .replace(/\r\n?|[\u2028\u2029]/g, "\n")
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f]/g, "")
    .replace(/[^\S\n]/gu, " ");

export async function createRecipePdf(
  recipes: Recipe[],
  subject: string,
  options: RecipePdfOptions,
): Promise<Uint8Array> {
  const {
    PDFDocument,
    StandardFonts,
    rgb,
    degrees,
    pushGraphicsState,
    popGraphicsState,
    rectangle,
    clip,
    endPath,
  } = await import("pdf-lib");
  const doc = await PDFDocument.create();
  doc.setTitle("Foody – Rezepte");
  doc.setCreator("Foody");
  doc.setSubject(subject);
  const fonts = {
    regular: await doc.embedFont(StandardFonts.Helvetica),
    bold: await doc.embedFont(StandardFonts.HelveticaBold),
  };
  const supported = new Set(fonts.regular.getCharacterSet());
  const colors = {
    green: rgb(0, 0.49, 0.24),
    logo: rgb(0, 0.71765, 0.29804),
    ink: rgb(0.065, 0.18, 0.13),
    muted: rgb(0.31, 0.42, 0.37),
    tint: rgb(0.93, 0.97, 0.94),
    line: rgb(0.8, 0.88, 0.83),
  };
  async function measure(
    text: string,
    width: number,
    size: number,
    bold = false,
    green = false,
  ): Promise<TextBlock> {
    const value = normalize(text);
    let lines: TextLine[];
    if (
      Array.from(value).some(
        (char) => char !== "\n" && !supported.has(char.codePointAt(0)!),
      )
    ) {
      lines = await (options.renderPdfText ?? renderPdfText)(value, {
        width,
        size,
        bold,
        green,
      });
    } else {
      const font = bold ? fonts.bold : fonts.regular;
      const height = size * 1.36;
      const texts: string[] = [];
      for (const paragraph of value.split("\n")) {
        let line = "",
          lineWidth = 0;
        const space = font.widthOfTextAtSize(" ", size);
        for (const word of paragraph.split(/\s+/).filter(Boolean)) {
          const wordWidth = font.widthOfTextAtSize(word, size);
          if (line && lineWidth + space + wordWidth > width) {
            texts.push(line);
            line = "";
            lineWidth = 0;
          }
          if (wordWidth > width) {
            for (const char of word) {
              const charWidth = font.widthOfTextAtSize(char, size);
              if (line && lineWidth + charWidth > width) {
                texts.push(line);
                line = "";
                lineWidth = 0;
              }
              line += char;
              lineWidth += charWidth;
            }
          } else {
            line += (line ? " " : "") + word;
            lineWidth += (lineWidth ? space : 0) + wordWidth;
          }
        }
        texts.push(line);
      }
      lines = texts.map((text) => ({ text, height, baseline: size }));
    }
    return {
      lines,
      height: lines.reduce((sum, line) => sum + line.height, 0),
      size,
      bold,
      green,
    };
  }
  async function paint(
    block: TextBlock,
    page: PDFPage,
    x: number,
    top: number,
    scale = 1,
  ): Promise<number> {
    let y = top;
    for (const line of block.lines) {
      if ("png" in line) {
        const image = await doc.embedPng(line.png);
        page.drawImage(image, {
          x,
          y: y - line.height * scale,
          width: line.width * scale,
          height: line.height * scale,
        });
      } else {
        page.drawText(line.text, {
          x,
          y: y - line.baseline * scale,
          font: block.bold ? fonts.bold : fonts.regular,
          size: block.size * scale,
          color: block.green ? colors.green : colors.ink,
        });
      }
      y -= line.height * scale;
    }
    return y;
  }
  async function paintBlocks(
    blocks: TextBlock[],
    page: PDFPage,
    x: number,
    top: number,
    gap: number,
    scale = 1,
  ) {
    let y = top;
    for (const block of blocks)
      y = (await paint(block, page, x, y, scale)) - gap * scale;
  }
  const totalHeight = (blocks: TextBlock[], gap: number) =>
    blocks.reduce((sum, block) => sum + block.height + gap, 0);
  function flow(blocks: TextBlock[], gap = 7): TextFlow {
    const items: TextFlow["items"] = [];
    for (const block of blocks) {
      for (const line of block.lines) items.push({ block, line });
      items.push({ gap });
    }
    return { items, position: 0 };
  }
  const remaining = (flow: TextFlow) => flow.position < flow.items.length;
  async function paintColumn(
    flow: TextFlow,
    page: PDFPage,
    x: number,
    top: number,
    bottom: number,
  ) {
    let y = top;
    while (remaining(flow)) {
      const item = flow.items[flow.position];
      if ("gap" in item) {
        y = Math.max(bottom, y - item.gap);
        flow.position++;
        continue;
      }
      if (y - item.line.height < bottom) {
        // A single unusually tall grapheme image still makes forward progress.
        // Ordinary text and image lines are kept at their measured font size.
        if (y !== top) break;
        const scale = Math.min(1, (top - bottom) / item.line.height);
        await paint({ ...item.block, lines: [item.line] }, page, x, y, scale);
        flow.position++;
        y = bottom;
        continue;
      }
      y = await paint({ ...item.block, lines: [item.line] }, page, x, y);
      flow.position++;
    }
  }
  const loadedPhotos = new Map<string, Promise<PDFImage | null>>();
  function embeddedPhoto(url: string) {
    let promise = loadedPhotos.get(url);
    if (!promise) {
      promise = (async () => {
        const image = await pdfImageBytes(
          url,
          options.loadPdfImage ?? loadPdfImage,
        );
        if (!image) return null;
        try {
          return image.kind === "jpg"
            ? await doc.embedJpg(image.bytes)
            : await doc.embedPng(image.bytes);
        } catch {
          return null;
        }
      })();
      loadedPhotos.set(url, promise);
    }
    return promise;
  }
  const footers: { page: PDFPage; source: TextBlock | null }[] = [];
  function newPage(index: number) {
    const page = doc.addPage([595.28, 841.89]);
    const margin = 38;
    page.drawSvgPath(FOODY_LOGO_PATH, {
      x: margin,
      y: 807,
      scale: 6.3,
      color: colors.logo,
    });
    page.drawText("Dein Rezeptbuch", {
      x: 442,
      y: 790,
      size: 10,
      font: fonts.bold,
      color: colors.green,
    });
    page.drawText(`Rezept ${index + 1} von ${recipes.length}`, {
      x: 442,
      y: 774,
      size: 9,
      font: fonts.regular,
      color: colors.muted,
    });
    page.drawLine({
      start: { x: margin, y: 745 },
      end: { x: 557.28, y: 745 },
      thickness: 0.7,
      color: colors.line,
    });
    return page;
  }
  for (const [index, recipe] of recipes.entries()) {
    let page = newPage(index);
    const margin = 38;
    const photo = { x: 378, y: 565, width: 179.28, height: 160 };
    let photoDrawn = false;
    const imageURL = recipeImages(recipe)[0];
    if (imageURL) {
      const embedded = await embeddedPhoto(imageURL);
      if (embedded) {
        const { width, height } = embedded.scale(
          Math.max(
            photo.width / embedded.width,
            photo.height / embedded.height,
          ),
        );
        page.pushOperators(
          pushGraphicsState(),
          rectangle(photo.x, photo.y, photo.width, photo.height),
          clip(),
          endPath(),
        );
        page.drawImage(embedded, {
          x: photo.x + (photo.width - width) / 2,
          y: photo.y + (photo.height - height) / 2,
          width,
          height,
        });
        page.pushOperators(popGraphicsState());
        photoDrawn = true;
      }
    }
    if (!photoDrawn) {
      page.drawRectangle({ ...photo, color: colors.tint });
      const centerX = photo.x + photo.width / 2,
        centerY = photo.y + photo.height / 2;
      page.drawCircle({
        x: centerX,
        y: centerY,
        size: 58,
        color: rgb(0.8, 0.89, 0.82),
      });
      page.drawCircle({
        x: centerX,
        y: centerY,
        size: 46,
        color: rgb(0.99, 0.995, 0.99),
      });
      page.drawEllipse({
        x: centerX - 10,
        y: centerY - 5,
        xScale: 24,
        yScale: 17,
        color: rgb(0.91, 0.72, 0.32),
        rotate: degrees(-22),
      });
      page.drawEllipse({
        x: centerX + 16,
        y: centerY + 13,
        xScale: 17,
        yScale: 8,
        color: colors.green,
        rotate: degrees(35),
      });
      page.drawEllipse({
        x: centerX - 15,
        y: centerY + 18,
        xScale: 14,
        yScale: 7,
        color: rgb(0.35, 0.59, 0.38),
        rotate: degrees(-32),
      });
    }
    const category = recipe.category
      ? await measure(recipe.category, 316, 10, true, true)
      : null;
    let title = await measure(recipe.title, 316, 23, true, true);
    const metadata = await measure(
      `${recipe.minutes} Minuten · ${recipe.servings} ${recipe.servings === 1 ? "Portion" : "Portionen"}`,
      316,
      10,
    );
    let header = [...(category ? [category] : []), title, metadata];
    if (totalHeight(header, 9) > 160) {
      title = await measure(recipe.title, 316, 18, true, true);
      header = [...(category ? [category] : []), title, metadata];
    }
    await paintBlocks(header, page, margin, 725, 9);
    let bodyTop = Math.min(539, 725 - totalHeight(header, 9) - 22);
    const left = { x: 52, width: 138 },
      right = { x: 225, width: 332.28 };
    const ingredients = flow(
      await Promise.all(
        recipe.ingredients.map((item) =>
          measure(
            [formatAmount(item.amount, item.unit), item.name]
              .filter(Boolean)
              .join(" "),
            left.width,
            9.5,
          ),
        ),
      ),
    );
    const rightBlocks = [
      ...(recipe.description
        ? [await measure(recipe.description, right.width, 9.5)]
        : []),
      ...(await Promise.all(
        recipe.steps.map((step, index) =>
          measure(`${index + 1}. ${step}`, right.width, 10),
        ),
      )),
    ];
    let footerSource = recipe.source
      ? await measure(`Quelle: ${recipe.source}`, 400, 8)
      : null;
    if (footerSource && footerSource.height > 30) {
      rightBlocks.push(
        await measure(`Quelle: ${recipe.source}`, right.width, 9.5),
      );
      footerSource = await measure("Quelle am Rezeptende", 400, 8);
    }
    const steps = flow(rightBlocks);
    let continuation = 0;
    while (true) {
      const bottom = 96,
        contentTop = bodyTop - 44;
      if (remaining(ingredients) || continuation === 0) {
        page.drawRectangle({
          x: margin,
          y: bottom,
          width: 166,
          height: bodyTop - bottom,
          color: colors.tint,
        });
        await paint(
          await measure("Zutaten", left.width, 13, true, true),
          page,
          left.x,
          bodyTop - 13,
        );
      }
      if (remaining(steps) || continuation === 0)
        await paint(
          await measure("Zubereitung", right.width, 13, true, true),
          page,
          right.x,
          bodyTop - 13,
        );
      await paintColumn(ingredients, page, left.x, contentTop, bottom + 12);
      await paintColumn(steps, page, right.x, contentTop, bottom + 12);
      footers.push({ page, source: footerSource });
      if (!remaining(ingredients) && !remaining(steps)) break;
      page = newPage(index);
      continuation++;
      const continuationTitle = await measure(
        recipe.title,
        519.28,
        16,
        true,
        true,
      );
      const label = await measure(
        `Fortsetzung · Rezeptseite ${continuation + 1}`,
        519.28,
        9.5,
      );
      await paint(continuationTitle, page, margin, 725);
      await paint(label, page, margin, 725 - continuationTitle.height - 8);
      bodyTop = 725 - continuationTitle.height - label.height - 30;
    }
  }
  for (const [index, footer] of footers.entries()) {
    footer.page.drawLine({
      start: { x: 38, y: 76 },
      end: { x: 557.28, y: 76 },
      thickness: 0.7,
      color: colors.line,
    });
    if (footer.source) await paint(footer.source, footer.page, 38, 61);
    const label = `Seite ${index + 1} von ${footers.length}`;
    footer.page.drawText(label, {
      x: 557.28 - fonts.regular.widthOfTextAtSize(label, 8),
      y: 42,
      size: 8,
      font: fonts.regular,
      color: colors.green,
    });
  }
  return doc.save();
}

// Vector artwork matches public/foody_green.svg.
const FOODY_LOGO_PATH =
  "M11 1V0.5H10V1H10.5H11ZM13.5 1H14V0.5H13.5V1ZM10.5 3H10V4H10.5H11V3H10.5ZM10.5 3H11V1H10.5H10V3H10.5ZM12 2.5H11.5V4H12H12.5V2.5H12ZM13 5V5.5H13.5V5V4.5H13V5ZM13.5 5H14V2.5H13.5H13V5H13.5ZM13.5 1V0.5L11.5 0.500001V1V1.5L13.5 1.5V1ZM13.5 1H13V2H13.5H14V1H13.5ZM9.5 1V0.5H2.5V1V1.5H9.5V1ZM9.5 3V3.5H10.5V3V2.5H9.5V3ZM12 6.5V6H0V6.5V7H12V6.5ZM0.5 3V3.5H2V3V2.5H0.5V3ZM0.5 3H0V5.5H0.5H1V3H0.5ZM13.5 5H13C13 5.55228 12.5523 6 12 6V6.5V7C13.1046 7 14 6.10457 14 5H13.5ZM12 4H11.5C11.5 4.82843 12.1716 5.5 13 5.5V5V4.5C12.7239 4.5 12.5 4.27614 12.5 4H12ZM6.5 5V4.5C6.22386 4.5 6 4.27614 6 4H5.5H5C5 4.82843 5.67157 5.5 6.5 5.5V5ZM7.5 4H7C7 4.27614 6.77614 4.5 6.5 4.5V5V5.5C7.32843 5.5 8 4.82843 8 4H7.5ZM6.5 3V3.5C6.77614 3.5 7 3.72386 7 4H7.5H8C8 3.17157 7.32843 2.5 6.5 2.5V3ZM6.5 3V2.5C5.67157 2.5 5 3.17157 5 4H5.5H6C6 3.72386 6.22386 3.5 6.5 3.5V3ZM3.5 5V4.5C3.22386 4.5 3 4.27614 3 4H2.5H2C2 4.82843 2.67157 5.5 3.5 5.5V5ZM4.5 4H4C4 4.27614 3.77614 4.5 3.5 4.5V5V5.5C4.32843 5.5 5 4.82843 5 4H4.5ZM8.5 4H9C9 3.72386 9.22386 3.5 9.5 3.5V3V2.5C8.67157 2.5 8 3.17157 8 4H8.5ZM9.5 5V4.5C9.22386 4.5 9 4.27614 9 4H8.5H8C8 4.82843 8.67157 5.5 9.5 5.5V5ZM10.5 4H10C10 4.27614 9.77614 4.5 9.5 4.5V5V5.5C10.3284 5.5 11 4.82843 11 4H10.5ZM3.5 3V2.5C2.67157 2.5 2 3.17157 2 4H2.5H3C3 3.72386 3.22386 3.5 3.5 3.5V3ZM3.5 3V3.5C3.77614 3.5 4 3.72386 4 4H4.5H5C5 3.17157 4.32843 2.5 3.5 2.5V3ZM0.5 3H1C1 2.17157 1.67157 1.5 2.5 1.5V1V0.5C1.11929 0.5 0 1.61929 0 3H0.5Z";
