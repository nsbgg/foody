export type PdfImageLoader = (url: string) => Promise<Uint8Array | null>;
const MAX_IMAGE_BYTES = 8 * 1024 * 1024;
const MAX_IMAGE_PIXELS = 16_000_000;
const MAX_IMAGE_EDGE = 8192;
type ImageHeader = {
  width: number;
  height: number;
  kind: "png" | "jpg" | "gif" | "webp";
};
const bounded = (width: number, height: number) =>
  width > 0 &&
  height > 0 &&
  width <= MAX_IMAGE_EDGE &&
  height <= MAX_IMAGE_EDGE &&
  width * height <= MAX_IMAGE_PIXELS;

/** Read allocation-relevant dimensions before handing untrusted bytes to a decoder. */
export function readPdfImageHeader(bytes: Uint8Array): ImageHeader | null {
  if (bytes.length > MAX_IMAGE_BYTES || bytes.length < 12) return null;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const tag = (offset: number, length = 4) =>
    String.fromCharCode(...bytes.subarray(offset, offset + length));
  const little24 = (offset: number) =>
    bytes[offset] + (bytes[offset + 1] << 8) + (bytes[offset + 2] << 16);
  if (
    [137, 80, 78, 71, 13, 10, 26, 10].every(
      (value, index) => bytes[index] === value,
    )
  ) {
    if (bytes.length < 33 || view.getUint32(8) !== 13 || tag(12) !== "IHDR")
      return null;
    const width = view.getUint32(16),
      height = view.getUint32(20);
    const depth = bytes[24],
      color = bytes[25];
    const depths: Record<number, number[]> = {
      0: [1, 2, 4, 8, 16],
      2: [8, 16],
      3: [1, 2, 4, 8],
      4: [8, 16],
      6: [8, 16],
    };
    if (
      !bounded(width, height) ||
      !depths[color]?.includes(depth) ||
      bytes[26] !== 0 ||
      bytes[27] !== 0 ||
      bytes[28] > 1
    )
      return null;
    let offset = 8,
      idat = false;
    while (offset + 12 <= bytes.length) {
      const length = view.getUint32(offset),
        type = tag(offset + 4);
      if (length > bytes.length - offset - 12) return null;
      // UPNG would otherwise allocate frame buffers independently of IHDR.
      if (
        ["acTL", "fcTL", "fdAT"].includes(type) ||
        (type === "IHDR" && offset !== 8)
      )
        return null;
      if (type === "IDAT") idat = true;
      offset += length + 12;
      if (type === "IEND")
        return length === 0 && idat && offset === bytes.length
          ? { width, height, kind: "png" }
          : null;
    }
    return null;
  }
  if (bytes[0] === 255 && bytes[1] === 216) {
    let offset = 2;
    while (offset < bytes.length) {
      if (bytes[offset++] !== 255) return null;
      while (bytes[offset] === 255) offset++;
      const marker = bytes[offset++];
      if (marker === 0xda || marker === 0xd9 || marker === undefined)
        return null;
      if (marker === 1 || (marker >= 0xd0 && marker <= 0xd7)) continue;
      if (offset + 2 > bytes.length) return null;
      const length = view.getUint16(offset);
      if (length < 2 || length > bytes.length - offset) return null;
      if (
        [
          0xc0, 0xc1, 0xc2, 0xc3, 0xc5, 0xc6, 0xc7, 0xc9, 0xca, 0xcb, 0xcd,
          0xce, 0xcf,
        ].includes(marker)
      ) {
        if (length < 8) return null;
        const height = view.getUint16(offset + 3),
          width = view.getUint16(offset + 5);
        return bounded(width, height) ? { width, height, kind: "jpg" } : null;
      }
      offset += length;
    }
    return null;
  }
  if (["GIF87a", "GIF89a"].includes(tag(0, 6))) {
    if (bytes.length < 13) return null;
    const width = view.getUint16(6, true),
      height = view.getUint16(8, true);
    if (!bounded(width, height)) return null;
    let offset = 13 + (bytes[10] & 128 ? 3 * (1 << ((bytes[10] & 7) + 1)) : 0),
      frames = 0;
    const subBlocks = () => {
      while (offset < bytes.length) {
        const size = bytes[offset++];
        if (!size) return true;
        offset += size;
        if (offset > bytes.length) return false;
      }
      return false;
    };
    while (offset < bytes.length) {
      const block = bytes[offset++];
      if (block === 0x3b) return frames ? { width, height, kind: "gif" } : null;
      if (block === 0x21) {
        offset++;
        if (!subBlocks()) return null;
        continue;
      }
      if (block !== 0x2c || offset + 9 > bytes.length) return null;
      const left = view.getUint16(offset, true),
        top = view.getUint16(offset + 2, true);
      const frameWidth = view.getUint16(offset + 4, true),
        frameHeight = view.getUint16(offset + 6, true),
        packed = bytes[offset + 8];
      if (
        !bounded(frameWidth, frameHeight) ||
        left + frameWidth > width ||
        top + frameHeight > height ||
        ++frames > 1000
      )
        return null;
      offset += 9 + (packed & 128 ? 3 * (1 << ((packed & 7) + 1)) : 0);
      if (offset >= bytes.length || bytes[offset] < 2 || bytes[offset] > 8)
        return null;
      offset++;
      if (!subBlocks()) return null;
    }
    return null;
  }
  if (tag(0) === "RIFF" && tag(8) === "WEBP") {
    if (view.getUint32(4, true) + 8 !== bytes.length) return null;
    let canvas: { width: number; height: number } | null = null,
      raster: { width: number; height: number } | null = null;
    const frameDimensions = (type: string, start: number, length: number) => {
      if (
        type === "VP8 " &&
        length >= 10 &&
        bytes[start + 3] === 0x9d &&
        bytes[start + 4] === 1 &&
        bytes[start + 5] === 0x2a
      )
        return {
          width: view.getUint16(start + 6, true) & 0x3fff,
          height: view.getUint16(start + 8, true) & 0x3fff,
        };
      if (type === "VP8L" && length >= 5 && bytes[start] === 0x2f) {
        const bits = view.getUint32(start + 1, true);
        return {
          width: 1 + (bits & 0x3fff),
          height: 1 + ((bits >>> 14) & 0x3fff),
        };
      }
      return null;
    };
    for (let offset = 12; offset + 8 <= bytes.length;) {
      const type = tag(offset),
        length = view.getUint32(offset + 4, true),
        start = offset + 8;
      if (length > bytes.length - start) return null;
      if (type === "VP8X") {
        if (length !== 10 || canvas) return null;
        // Animated WebP needs additional frame decoding. Keep it a placeholder
        // rather than decoding frames whose bounds have not been verified.
        if (bytes[start] & 2) return null;
        canvas = {
          width: little24(start + 4) + 1,
          height: little24(start + 7) + 1,
        };
        if (!bounded(canvas.width, canvas.height)) return null;
      }
      if (type === "ANMF" || type === "ANIM") return null;
      if (type === "VP8 " || type === "VP8L") {
        if (raster) return null;
        raster = frameDimensions(type, start, length);
        if (!raster || !bounded(raster.width, raster.height)) return null;
      }
      offset = start + length + (length & 1);
      if (offset > bytes.length) return null;
    }
    if (
      !raster ||
      (canvas &&
        (canvas.width !== raster.width || canvas.height !== raster.height))
    )
      return null;
    return { ...(canvas ?? raster), kind: "webp" };
  }
  // AVIF and unknown formats are not decoded without safely verifiable bounds.
  return null;
}

/** Local browser fetch; the share page can supply its authorized proxy loader. */
export const loadPdfImage: PdfImageLoader = async (url) => {
  if (typeof window === "undefined") return null;
  try {
    const response = await fetch(url, {
      credentials: "omit",
      referrerPolicy: "no-referrer",
      signal: AbortSignal.timeout(5000),
    });
    if (
      !response.ok ||
      Number(response.headers.get("Content-Length")) > MAX_IMAGE_BYTES
    )
      return null;
    const bytes = new Uint8Array(await response.arrayBuffer());
    return bytes.length <= MAX_IMAGE_BYTES ? bytes : null;
  } catch {
    return null;
  }
};

export async function pdfImageBytes(
  url: string,
  loader: PdfImageLoader,
): Promise<{ bytes: Uint8Array; kind: "jpg" | "png" } | null> {
  try {
    // Data images never leave the browser and must not go through a share proxy.
    const bytes = url.startsWith("data:image/jpeg;base64,")
      ? Uint8Array.from(atob(url.slice(url.indexOf(",") + 1)), (char) =>
          char.charCodeAt(0),
        )
      : await loader(url);
    if (!bytes?.length || bytes.length > MAX_IMAGE_BYTES) return null;
    const header = readPdfImageHeader(bytes);
    if (!header) return null;
    if (header.kind === "jpg") return { bytes, kind: "jpg" };
    if (header.kind === "png") return { bytes, kind: "png" };
    if (typeof document === "undefined") return null;
    const blob = new Blob([new Uint8Array(bytes)]);
    const image = await createImageBitmap(blob);
    try {
      if (!bounded(image.width, image.height)) return null;
      const factor = Math.min(1, 1600 / Math.max(image.width, image.height));
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(image.width * factor));
      canvas.height = Math.max(1, Math.round(image.height * factor));
      canvas
        .getContext("2d")!
        .drawImage(image, 0, 0, canvas.width, canvas.height);
      const png = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob(resolve, "image/png"),
      );
      return png
        ? { bytes: new Uint8Array(await png.arrayBuffer()), kind: "png" }
        : null;
    } finally {
      image.close();
    }
  } catch {
    return null;
  }
}
