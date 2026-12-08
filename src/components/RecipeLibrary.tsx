import {
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import type { RecipeRow } from "../types.ts";
import {
  RECIPE_ALPHABET,
  alphabetLetter,
  beginAlphabetDrag,
  moveAlphabetDrag,
  sortAlphabetRecipes,
  type AlphabetDrag,
} from "../recipe-alphabet.ts";
import "./recipe-library.css";

export function RecipeLibrary({
  rows,
  renderRecipe,
  onOpenRecipe,
}: {
  rows: RecipeRow[];
  renderRecipe: (row: RecipeRow) => ReactNode;
  onOpenRecipe: (row: RecipeRow) => void;
}) {
  const sorted = useMemo(() => sortAlphabetRecipes(rows), [rows]);
  const titles = sorted.map((row) => row.data.title);
  const grid = useRef<HTMLDivElement>(null);
  const rail = useRef<HTMLDivElement>(null);
  const gesture = useRef<{ pointer: number; drag: AlphabetDrag } | null>(null);
  const ignoreScrollUntil = useRef(0);
  const [selectedId, setSelectedId] = useState("");
  const [mode, setMode] = useState<"idle" | "alphabet" | "fine">("idle");
  const [focused, setFocused] = useState(false);
  const [hovered, setHovered] = useState<number | null>(null);
  const [hoverRatio, setHoverRatio] = useState(50);
  const [previewDismissed, setPreviewDismissed] = useState(false);
  const helpId = useId();
  const listId = useId();
  const previewId = useId();
  const active = Math.max(
    0,
    sorted.findIndex((row) => row.id === selectedId),
  );
  const letter = alphabetLetter(titles[active] || "");
  const available = new Set(titles.map(alphabetLetter));
  const previewIndex = mode === "idle" && hovered !== null ? hovered : active;
  const previewLetter = alphabetLetter(titles[previewIndex] || "");
  const previewRatio = mode === "idle" && hovered !== null ? hoverRatio : 50;

  useEffect(() => {
    const dismiss = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      if (rail.current?.parentElement?.contains(document.activeElement))
        rail.current.focus({ preventScroll: true });
      setPreviewDismissed(true);
      setHovered(null);
      setFocused(false);
    };
    document.addEventListener("keydown", dismiss);
    return () => document.removeEventListener("keydown", dismiss);
  }, []);

  function cards() {
    return Array.from(
      grid.current?.querySelectorAll<HTMLElement>("[data-recipe]") || [],
    );
  }
  function select(index: number) {
    if (!sorted.length) return;
    const next = Math.max(0, Math.min(index, sorted.length - 1));
    setSelectedId(sorted[next].id);
    ignoreScrollUntil.current = performance.now() + 150;
    const card = cards()[next];
    const header =
      document.querySelector(".app-header")?.getBoundingClientRect().height ||
      0;
    if (card)
      window.scrollBy({
        top: card.getBoundingClientRect().top - header - 16,
        behavior: "instant",
      });
  }
  function bounds() {
    const rect = rail.current!.getBoundingClientRect();
    return { top: rect.top, height: rect.height };
  }
  function previewAt(y: number, time: number) {
    const box = bounds();
    setHovered(beginAlphabetDrag(titles, y, time, box).index);
    setHoverRatio(
      Math.max(
        0,
        Math.min(100, ((y - box.top) / Math.max(1, box.height)) * 100),
      ),
    );
  }
  function finish() {
    gesture.current = null;
    setMode("idle");
  }
  useEffect(() => {
    // Filtering or household changes must not retain an old pointer selection.
    finish();
    setHovered(null);
    let frame = 0;
    const sync = () => {
      if (frame) return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        if (gesture.current || performance.now() < ignoreScrollUntil.current)
          return;
        const header =
          document.querySelector(".app-header")?.getBoundingClientRect()
            .height || 0;
        const visible = cards().find(
          (card) => card.getBoundingClientRect().bottom > header + 20,
        );
        if (visible) setSelectedId(visible.dataset.recipe || "");
      });
    };
    sync();
    window.addEventListener("scroll", sync, { passive: true });
    window.addEventListener("resize", sync);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("scroll", sync);
      window.removeEventListener("resize", sync);
    };
  }, [sorted]);

  return (
    <div className="recipe-browser">
      {sorted.length > 0 && (
        <>
          <p className="recipe-alphabet-hint">
            A–Z ziehen · langsam für Feinauswahl
          </p>
          <p id={helpId} className="sr-only">
            Klicken oder ziehen zum Buchstaben. Langsam ziehen für einzelne
            Gerichte. Pfeiltasten wählen ein Gericht, Bild auf und Bild ab einen
            Buchstaben. Pos1 und Ende springen zum Anfang und Ende. Eingabe
            fokussiert das gewählte Gericht. Mit Tab erreichst du die Rezepte in
            der Vorschau und öffnest sie mit Eingabe.
          </p>
          <div
            className="recipe-alphabet"
            data-mode={mode}
            onPointerLeave={() => setHovered(null)}
            onFocusCapture={() => setFocused(true)}
            onBlur={(event) => {
              if (!event.currentTarget.contains(event.relatedTarget))
                setFocused(false);
            }}
          >
            <div
              ref={rail}
              className="recipe-alphabet-track"
              role="slider"
              tabIndex={0}
              aria-label="Gerichte nach Alphabet"
              aria-describedby={helpId}
              aria-controls={listId}
              aria-details={
                !previewDismissed &&
                (mode !== "idle" || focused || hovered !== null)
                  ? previewId
                  : undefined
              }
              aria-orientation="vertical"
              aria-valuemin={1}
              aria-valuemax={sorted.length}
              aria-valuenow={active + 1}
              aria-valuetext={`${letter === "#" ? "Weitere Zeichen" : letter}: ${titles[active]}`}
              onFocus={() => {
                setFocused(true);
                setPreviewDismissed(false);
              }}
              onPointerEnter={(event) => {
                if (event.pointerType === "touch" || gesture.current) return;
                setPreviewDismissed(false);
                previewAt(event.clientY, event.timeStamp);
              }}
              onPointerDown={(event) => {
                if (event.button !== 0 || !event.isPrimary) return;
                event.preventDefault();
                setPreviewDismissed(false);
                setHovered(null);
                event.currentTarget.focus({ preventScroll: true });
                setFocused(false);
                event.currentTarget.setPointerCapture(event.pointerId);
                const drag = beginAlphabetDrag(
                  titles,
                  event.clientY,
                  event.timeStamp,
                  bounds(),
                );
                gesture.current = { pointer: event.pointerId, drag };
                setMode("alphabet");
                select(drag.index);
              }}
              onPointerMove={(event) => {
                const current = gesture.current;
                if (!current) {
                  if (event.pointerType !== "touch" && !previewDismissed)
                    previewAt(event.clientY, event.timeStamp);
                  return;
                }
                if (current.pointer !== event.pointerId) return;
                const drag = moveAlphabetDrag(
                  current.drag,
                  titles,
                  event.clientY,
                  event.timeStamp,
                  bounds(),
                );
                gesture.current = { ...current, drag };
                setMode(drag.fine ? "fine" : "alphabet");
                select(drag.index);
              }}
              onPointerUp={finish}
              onPointerCancel={finish}
              onLostPointerCapture={finish}
              onKeyDown={(event) => {
                if (event.key === "Escape") return;
                setHovered(null);
                setPreviewDismissed(false);
                setFocused(true);
                let next = active;
                if (event.key === "ArrowDown" || event.key === "ArrowRight")
                  next++;
                else if (event.key === "ArrowUp" || event.key === "ArrowLeft")
                  next--;
                else if (event.key === "Home") next = 0;
                else if (event.key === "End") next = sorted.length - 1;
                else if (event.key === "PageDown") {
                  const index = titles.findIndex(
                    (title, i) =>
                      i > active && alphabetLetter(title) !== letter,
                  );
                  next = index < 0 ? sorted.length - 1 : index;
                } else if (event.key === "PageUp") {
                  const previous = titles.findLastIndex(
                    (title, i) =>
                      i < active && alphabetLetter(title) !== letter,
                  );
                  next =
                    previous < 0
                      ? 0
                      : titles.findIndex(
                          (title) =>
                            alphabetLetter(title) ===
                            alphabetLetter(titles[previous]),
                        );
                } else if (event.key === "Enter") {
                  cards()
                    [active]?.querySelector<HTMLButtonElement>(".title-button")
                    ?.focus({ preventScroll: true });
                } else if (/^[a-zäöüß#]$/iu.test(event.key)) {
                  const index = titles.findIndex(
                    (title) =>
                      alphabetLetter(title) === alphabetLetter(event.key),
                  );
                  if (index >= 0) next = index;
                } else return;
                event.preventDefault();
                select(next);
              }}
            >
              {RECIPE_ALPHABET.map((item) => (
                <span
                  key={item}
                  aria-hidden="true"
                  className={`${item === letter ? "is-active" : ""} ${available.has(item) ? "is-available" : ""}`}
                >
                  {item}
                </span>
              ))}
            </div>
            {!previewDismissed &&
              (mode !== "idle" || focused || hovered !== null) && (
                <div
                  className="recipe-alphabet-preview"
                  id={previewId}
                  role="region"
                  aria-label="Gerichte im Alphabetbereich"
                  style={{
                    insetBlockStart: `${previewRatio}%`,
                    transform: `translateY(-${previewRatio}%)`,
                  }}
                >
                  <div className="recipe-alphabet-preview-heading">
                    <strong>{previewLetter}</strong>
                    <span>
                      {mode === "fine" ? "Feinauswahl" : "Deine Gerichte"}
                    </span>
                  </div>
                  <ol>
                    {sorted
                      .slice(Math.max(0, previewIndex - 2), previewIndex + 3)
                      .filter(
                        (row) =>
                          alphabetLetter(row.data.title) === previewLetter,
                      )
                      .map((row) => (
                        <li
                          key={row.id}
                          className={
                            row.id === sorted[previewIndex]?.id
                              ? "is-current"
                              : ""
                          }
                        >
                          <button
                            type="button"
                            onClick={() => {
                              rail.current?.focus({ preventScroll: true });
                              setFocused(false);
                              setHovered(null);
                              setPreviewDismissed(true);
                              onOpenRecipe(row);
                            }}
                          >
                            {row.data.title}
                          </button>
                        </li>
                      ))}
                  </ol>
                </div>
              )}
          </div>
        </>
      )}
      <div id={listId} ref={grid} className="recipe-grid">
        {sorted.map(renderRecipe)}
      </div>
    </div>
  );
}
