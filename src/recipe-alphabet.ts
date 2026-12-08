export const RECIPE_ALPHABET = "#ABCDEFGHIJKLMNOPQRSTUVWXYZ".split("");
const collator = new Intl.Collator("de", {
  sensitivity: "base",
  numeric: true,
});
const clamp = (value: number, min: number, max: number) =>
  Math.max(min, Math.min(value, max));

export function alphabetLetter(title: string): string {
  const first = title
    .trim()
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLocaleUpperCase("de")[0];
  return first && /^[A-Z]$/.test(first) ? first : "#";
}

export function sortAlphabetRecipes<
  T extends { id: string; data: { title: string } },
>(rows: T[]): T[] {
  return [...rows].sort(
    (a, b) =>
      RECIPE_ALPHABET.indexOf(alphabetLetter(a.data.title)) -
        RECIPE_ALPHABET.indexOf(alphabetLetter(b.data.title)) ||
      collator.compare(a.data.title.trim(), b.data.title.trim()) ||
      collator.compare(a.id, b.id),
  );
}

type Bounds = { top: number; height: number };
export type AlphabetDrag = {
  index: number;
  position: number;
  y: number;
  time: number;
  slowMs: number;
  fine: boolean;
  letter: string;
};

function indexAt(titles: string[], y: number, bounds: Bounds): number {
  const slot = clamp(
    Math.floor(
      ((y - bounds.top) / Math.max(1, bounds.height)) * RECIPE_ALPHABET.length,
    ),
    0,
    RECIPE_ALPHABET.length - 1,
  );
  const index = titles.findIndex(
    (title) => RECIPE_ALPHABET.indexOf(alphabetLetter(title)) >= slot,
  );
  return index < 0 ? Math.max(0, titles.length - 1) : index;
}

export function beginAlphabetDrag(
  titles: string[],
  y: number,
  time: number,
  bounds: Bounds,
): AlphabetDrag {
  const index = indexAt(titles, y, bounds);
  return {
    index,
    position: index,
    y,
    time,
    slowMs: 0,
    fine: false,
    letter: alphabetLetter(titles[index] || ""),
  };
}

export function moveAlphabetDrag(
  previous: AlphabetDrag,
  titles: string[],
  y: number,
  time: number,
  bounds: Bounds,
): AlphabetDrag {
  const elapsed = Math.max(1, time - previous.time);
  const delta = y - previous.y;
  const speed = Math.abs(delta) / elapsed;
  const slowMs = speed <= 0.18 ? previous.slowMs + Math.min(elapsed, 300) : 0;
  const fine = speed < 0.65 && (previous.fine || slowMs >= 200);
  // Keep the chosen letter steady while confirming slow intent. Applying the
  // coarse scale here would jump through dense groups before fine mode starts.
  if (!fine && speed <= 0.18) return { ...previous, y, time, slowMs };
  if (!fine) {
    const coarse = beginAlphabetDrag(titles, y, time, bounds);
    const slot = clamp(
      ((y - bounds.top) / Math.max(1, bounds.height)) * RECIPE_ALPHABET.length,
      0,
      RECIPE_ALPHABET.length - 0.0001,
    );
    const requestedLetter = RECIPE_ALPHABET[Math.floor(slot)];
    const last = titles.findLastIndex(
      (title) => alphabetLetter(title) === requestedLetter,
    );
    const index =
      coarse.letter === requestedLetter
        ? coarse.index +
          Math.round((slot % 1) * Math.max(0, last - coarse.index))
        : coarse.index;
    return { ...coarse, index, position: index, slowMs };
  }
  const first = titles.findIndex(
    (title) => alphabetLetter(title) === previous.letter,
  );
  const last = titles.findLastIndex(
    (title) => alphabetLetter(title) === previous.letter,
  );
  const position = clamp(
    previous.position + delta / 32,
    Math.max(0, first),
    Math.max(0, last),
  );
  return {
    ...previous,
    index: Math.round(position),
    position,
    y,
    time,
    slowMs,
    fine,
  };
}
