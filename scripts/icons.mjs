import assert from "node:assert/strict";
import { chromium } from "@playwright/test";
import { readFile, writeFile } from "node:fs/promises";

const browserName = process.env.PLAYWRIGHT_BROWSER || "msedge";
if (!["msedge", "chromium"].includes(browserName))
  throw new Error("PLAYWRIGHT_BROWSER must be msedge or chromium");
const svg = await readFile(
  new URL("../public/foody_app.svg", import.meta.url),
  "utf8",
);
const browser = await chromium.launch({
  ...(browserName === "msedge" ? { channel: "msedge" } : {}),
  headless: true,
});
try {
  const page = await browser.newPage({ deviceScaleFactor: 1 });
  const outputs = [
    { name: "icon-192.png", width: 192, height: 192 },
    { name: "icon-512.png", width: 512, height: 512 },
    // The supplied glyph occupies the central 50%; retain its full dark background.
    { name: "icon-maskable.png", width: 512, height: 512 },
    { name: "apple-touch-icon.png", width: 180, height: 180 },
    { name: "foody-share.png", width: 1200, height: 630 },
  ];
  for (const { name, width, height } of outputs) {
    await page.setViewportSize({ width, height });
    await page.setContent(`<style>
      html,body{margin:0;width:100%;height:100%;background:#101a15}
      body{display:grid;place-items:center;overflow:hidden}
      svg{display:block;width:${height}px;height:${height}px;flex-shrink:0}
      ${width !== height ? "svg{mask-image:linear-gradient(to right,transparent,#000 15%,#000 85%,transparent)}" : ""}
    </style>${svg}`);
    const bytes = await page.screenshot({
      animations: "disabled",
      scale: "css",
    });
    assert.equal(bytes.readUInt32BE(16), width, `${name}: incorrect PNG width`);
    assert.equal(
      bytes.readUInt32BE(20),
      height,
      `${name}: incorrect PNG height`,
    );
    if (name === "icon-maskable.png") {
      // Check the actual rendered green glyph, excluding its decorative blur.
      // Manifest maskable safe zones are circles with radius 40% of icon width.
      const { pixels, radius, opaque } = await page.evaluate(async (source) => {
        const image = new Image();
        image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(source)}`;
        await image.decode();
        const canvas = document.createElement("canvas");
        canvas.width = canvas.height = 512;
        const context = canvas.getContext("2d");
        context.drawImage(image, 0, 0, 512, 512);
        const data = context.getImageData(0, 0, 512, 512).data;
        let pixels = 0,
          radius = 0,
          opaque = true;
        for (let index = 0; index < data.length; index += 4) {
          opaque &&= data[index + 3] === 255;
          if (
            data[index] <= 5 &&
            data[index + 1] >= 180 &&
            data[index + 2] >= 73 &&
            data[index + 2] <= 79
          ) {
            pixels++;
            const pixel = index / 4;
            radius = Math.max(
              radius,
              Math.hypot(
                (pixel % 512) + 0.5 - 256,
                Math.floor(pixel / 512) + 0.5 - 256,
              ),
            );
          }
        }
        return { pixels, radius, opaque };
      }, svg);
      assert.ok(opaque, "Maskable icons must have an opaque background");
      assert.ok(pixels > 0, "The supplied green glyph must remain visible");
      assert.ok(
        radius <= 512 * 0.4,
        "The glyph must fit inside the maskable safe zone",
      );
      console.log(
        `Maskable glyph radius ${radius.toFixed(1)}px / 204.8px safe zone`,
      );
    }
    await writeFile(new URL(`../public/${name}`, import.meta.url), bytes);
    console.log(`${name}: ${width}x${height}`);
  }
} finally {
  await browser.close();
}
