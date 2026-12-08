import test from "node:test";
import assert from "node:assert/strict";
import {
  alphabetLetter,
  sortAlphabetRecipes,
  beginAlphabetDrag,
  moveAlphabetDrag,
} from "../src/recipe-alphabet.ts";

const rows = [
  "Zucchini",
  "Apfel",
  "Äpfel",
  "Öl",
  "Überbackenes",
  "123 Suppe",
  "Pasta 10",
  "Pasta 2",
].map((title, index) => ({ id: String(index), data: { title } }));

test("alphabet navigation sorts German titles, numbers and umlauts without mutating recipes", () => {
  assert.deepEqual(
    sortAlphabetRecipes(rows).map((row) => row.data.title),
    [
      "123 Suppe",
      "Apfel",
      "Äpfel",
      "Öl",
      "Pasta 2",
      "Pasta 10",
      "Überbackenes",
      "Zucchini",
    ],
  );
  assert.equal(rows[0].data.title, "Zucchini");
  assert.deepEqual(
    [" Äpfel", "Öl", "Überbackenes", "ßuppe", "123 Suppe"].map(alphabetLetter),
    ["A", "O", "U", "S", "#"],
  );
});

test("slow dragging refines the current letter while fast dragging crosses the alphabet", () => {
  const titles = [
    "Apfel",
    "Pasta 1",
    "Pasta 2",
    "Pasta 3",
    "Pasta 4",
    "Zucchini",
  ];
  // 27 slots at 20px; P has slot 16 and its center is y=330.
  let drag = beginAlphabetDrag(titles, 330, 0, { top: 0, height: 540 });
  assert.equal(drag.index, 1);
  drag = moveAlphabetDrag(drag, titles, 334, 250, { top: 0, height: 540 });
  assert.equal(drag.fine, true);
  drag = moveAlphabetDrag(drag, titles, 366, 500, { top: 0, height: 540 });
  assert.equal(drag.index, 2);
  drag = moveAlphabetDrag(drag, titles, 530, 520, { top: 0, height: 540 });
  assert.equal(drag.fine, false);
  assert.equal(drag.index, 5);
});

test("fast dragging can reach the end of a large letter group before refining", () => {
  const titles = [
    "Apfel",
    ...Array.from({ length: 100 }, (_, i) => `Pasta ${i + 1}`),
    "Zucchini",
  ];
  let drag = beginAlphabetDrag(titles, 330, 0, { top: 0, height: 540 });
  drag = moveAlphabetDrag(drag, titles, 339, 10, { top: 0, height: 540 });
  assert.ok(
    drag.index >= 90,
    `Expected a late Pasta recipe, got ${drag.index}`,
  );
  drag = moveAlphabetDrag(drag, titles, 340, 260, { top: 0, height: 540 });
  assert.equal(drag.fine, true);
  assert.equal(alphabetLetter(titles[drag.index]), "P");
});

test("dragging handles empty lists, missing letters and movement beyond the track", () => {
  assert.equal(beginAlphabetDrag([], 0, 0, { top: 0, height: 0 }).index, 0);
  const titles = ["Apfel", "Pasta", "Zucchini"];
  assert.equal(
    beginAlphabetDrag(titles, -100, 0, { top: 0, height: 540 }).index,
    0,
  );
  assert.equal(
    beginAlphabetDrag(titles, 999, 0, { top: 0, height: 540 }).index,
    2,
  );
  assert.equal(
    beginAlphabetDrag(titles, 100, 0, { top: 0, height: 540 }).index,
    1,
  );
  let drag = beginAlphabetDrag(titles, 330, 0, { top: 0, height: 540 });
  drag = moveAlphabetDrag(drag, titles, 334, 250, { top: 0, height: 540 });
  drag = moveAlphabetDrag(drag, titles, 500, 3000, { top: 0, height: 540 });
  assert.equal(drag.index, 1);
});

test("continuous slow movement keeps the selected letter while precision mode activates", () => {
  const titles = [
    "Apfel",
    ...Array.from({ length: 100 }, (_, i) => `Pasta ${i + 1}`),
    "Zucchini",
  ];
  let drag = beginAlphabetDrag(titles, 330, 0, { top: 0, height: 540 });
  for (let step = 1; step <= 16; step++) {
    drag = moveAlphabetDrag(drag, titles, 330 + step, step * 16, {
      top: 0,
      height: 540,
    });
    assert.equal(drag.letter, "P");
    assert.equal(drag.index, 1);
  }
  assert.equal(drag.fine, true);
});
