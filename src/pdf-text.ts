export type PdfTextLine = {
  png: string;
  width: number;
  height: number;
  /** Distance from the image's top edge to the text baseline, in PDF points. */
  baseline: number;
};
export type PdfTextOptions = {
  width: number;
  size: number;
  bold: boolean;
  green: boolean;
};
export type PdfTextRenderer = (
  text: string,
  options: PdfTextOptions,
) => Promise<PdfTextLine[]>;

/** Use the browser's local font fallback for scripts absent from PDF standard fonts. */
export const renderPdfText: PdfTextRenderer = async (text, options) => {
  const scale = 3;
  const padding = 2;
  const font = `${options.bold ? 600 : 400} ${options.size}px system-ui, "Segoe UI", "Noto Sans", "Apple Color Emoji", "Segoe UI Emoji", sans-serif`;
  const measure = document.createElement("canvas").getContext("2d")!;
  measure.font = font;
  const maxWidth = options.width - padding * 2;
  const words = new Intl.Segmenter(undefined, { granularity: "word" });
  const graphemes = new Intl.Segmenter(undefined, { granularity: "grapheme" });
  const lines: string[] = [];
  for (const paragraph of text.split("\n")) {
    let line = "";
    for (const { segment } of words.segment(paragraph)) {
      if (line && measure.measureText(line + segment).width > maxWidth) {
        lines.push(line.trimEnd());
        line = "";
      }
      // Keep emoji families, combining marks and other grapheme clusters whole.
      if (measure.measureText(segment).width > maxWidth) {
        for (const { segment: cluster } of graphemes.segment(segment)) {
          if (line && measure.measureText(line + cluster).width > maxWidth) {
            lines.push(line.trimEnd());
            line = "";
          }
          line += cluster;
        }
      } else line += line ? segment : segment.trimStart();
    }
    lines.push(line.trimEnd());
  }
  return lines.map((line) => {
    const metrics = measure.measureText(line);
    const ascent = Math.max(options.size, metrics.actualBoundingBoxAscent);
    const descent = Math.max(
      options.size * 0.3,
      metrics.actualBoundingBoxDescent,
    );
    const baseline = padding + ascent;
    const height = Math.max(options.size * 1.45, baseline + descent + padding);
    const canvas = document.createElement("canvas");
    canvas.width = Math.ceil(options.width * scale);
    canvas.height = Math.ceil(height * scale);
    const context = canvas.getContext("2d")!;
    context.scale(scale, scale);
    context.font = font;
    context.fillStyle = options.green ? "#006133" : "#122119";
    const firstLetter = line.match(/\p{Letter}/u)?.[0] || "";
    context.direction = /[\u0590-\u08ff]/u.test(firstLetter) ? "rtl" : "ltr";
    context.textAlign = "start";
    context.textBaseline = "alphabetic";
    context.fillText(
      line,
      context.direction === "rtl" ? options.width - padding : padding,
      baseline,
    );
    return {
      png: canvas.toDataURL("image/png"),
      width: options.width,
      height,
      baseline,
    };
  });
};
