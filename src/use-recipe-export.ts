import { useEffect, useRef, useState } from "react";
import type { Recipe } from "../shared/domain.ts";
import { exportRecipes } from "./recipe-files.ts";

export type RecipeExportImageLoader = (
  url: string,
  signal: AbortSignal,
) => Promise<Uint8Array | null>;

export function useRecipeExport(loadPdfImage?: RecipeExportImageLoader) {
  const [exporting, setExporting] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const alive = useRef(true);
  const exportController = useRef<AbortController | null>(null);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      exportController.current?.abort();
    };
  }, []);

  async function download(recipes: Recipe[], format: "pdf" | "json") {
    if (!recipes.length || exportController.current) return;
    setExporting(true);
    setError("");
    setMessage("");
    const controller = new AbortController();
    exportController.current = controller;
    const images = new Map<string, Promise<Uint8Array | null>>();
    try {
      const blob = await exportRecipes(recipes, format, {
        loadPdfImage: loadPdfImage
          ? (url) => {
              let image = images.get(url);
              if (!image) {
                image = loadPdfImage(url, controller.signal);
                images.set(url, image);
              }
              return image;
            }
          : undefined,
      });
      if (!alive.current || controller.signal.aborted) return;
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `foody-rezepte.${format}`;
      document.body.append(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 60000);
      setMessage(
        `${recipes.length} Rezepte als ${format.toUpperCase()} exportiert.`,
      );
    } catch (cause) {
      if (alive.current && !controller.signal.aborted)
        setError(
          cause instanceof Error
            ? cause.message
            : "Export fehlgeschlagen. Bitte erneut versuchen.",
        );
    } finally {
      if (exportController.current === controller)
        exportController.current = null;
      if (alive.current) setExporting(false);
    }
  }
  return { exporting, message, error, download };
}
