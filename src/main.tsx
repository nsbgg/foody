import React, { useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import {
  CalendarDays,
  BookOpen,
  ShoppingBasket,
  Plus,
  ChevronLeft,
  ChevronRight,
  X,
  ArrowUpRight,
  Clock3,
  Users,
  Search,
  CookingPot,
  Download,
  Link,
  Pencil,
  Play,
  Minus,
  GripHorizontal,
  Undo2,
  Share2,
  Check,
} from "lucide-react";
import "@fontsource/instrument-sans/400.css";
import "@fontsource/instrument-sans/500.css";
import "@fontsource/instrument-sans/600.css";
import "./style.css";
import "./account.css";
import "./sharing.css";
import { PwaUpdate } from "./PwaUpdate.tsx";
import {
  useStore,
  change,
  addRecipes,
  resolveConflict,
  privateStoragePrefix,
} from "./store.ts";
import { useAccount } from "./account.ts";
import { AuthGate, AccountShell } from "./components/AuthGate.tsx";
import { AccountPanel } from "./components/AccountPanel.tsx";
import {
  dateKey,
  monday,
  addDays,
  prettyDate,
  dayNames,
  shoppingList,
  parseIngredient,
  formatAmount,
  recipeSchema,
  type Recipe,
  type Entry,
  type Row,
} from "../shared/domain.ts";
import type { RecipeRow, EntryRow } from "./types.ts";
import { FoodArt } from "./components/FoodArt.tsx";
import { RecipeLibrary } from "./components/RecipeLibrary.tsx";
import { RecipeLibraryTools } from "./components/RecipeLibraryTools.tsx";
import { SiteFooter } from "./components/SiteFooter.tsx";
import { UpdatesPage } from "./components/UpdatesPage.tsx";
import { LaunchScreen } from "./components/LaunchScreen.tsx";
import { RecipeLibraryExport } from "./components/RecipeLibraryExport.tsx";
import { Dialog } from "./components/Dialog.tsx";
import { Editor } from "./components/Editor.tsx";
import { Importer } from "./components/Importer.tsx";
import { RecipeDetail } from "./components/RecipeDetail.tsx";
import { PlanDialog } from "./components/PlanDialog.tsx";
import { Shopping } from "./components/Shopping.tsx";
import { Cook } from "./components/Cook.tsx";
import { ConflictView } from "./components/ConflictView.tsx";
import { ThemeToggle } from "./components/ThemeToggle.tsx";
import {
  ShareRecipes,
  SharedRecipesPage,
} from "./components/RecipeSharing.tsx";
type Modal =
  | { type: "recipe"; row: RecipeRow | EntryRow }
  | { type: "edit"; row?: RecipeRow; draft?: Recipe }
  | { type: "import" }
  | { type: "plan"; row: RecipeRow | EntryRow }
  | { type: "cook"; row: RecipeRow | EntryRow }
  | { type: "share"; rows: RecipeRow[] }
  | { type: "conflicts" };
function App() {
  const account = useAccount();
  const state = useStore();
  const [view, setView] = useState<"week" | "recipes" | "shopping">("week");
  const [accountOpen, setAccountOpen] = useState(false);
  const headerRef = useRef<HTMLElement>(null);
  const recipeSearchRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    const header = headerRef.current;
    if (!header) return;
    const updateHeight = () =>
      document.documentElement.style.setProperty(
        "--app-header-height",
        `${header.getBoundingClientRect().height}px`,
      );
    updateHeight();
    const observer = new ResizeObserver(updateHeight);
    observer.observe(header);
    return () => {
      observer.disconnect();
      document.documentElement.style.removeProperty("--app-header-height");
    };
  }, [
    account.loaded,
    account.user?.id,
    account.activeHouseholdId,
    state.loaded,
  ]);
  useEffect(() => {
    document.title = `${view === "week" ? "Wochenplan" : view === "recipes" ? "Gerichte" : "Einkaufsliste"} · Foody`;
  }, [view]);
  const [week, setWeek] = useState(monday());
  const [day, setDay] = useState((new Date().getDay() + 6) % 7);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("Alle");
  const [modal, setModal] = useState<Modal | null>(null);
  const activeModal = useRef(modal);
  activeModal.current = modal;
  const [notice, setNotice] = useState("");
  const [showArchive, setShowArchive] = useState(false);
  const [selectingRecipes, setSelectingRecipes] = useState(false);
  const [selectedRecipes, setSelectedRecipes] = useState<string[]>([]);
  const [install, setInstall] = useState<any>(null);
  useEffect(() => {
    setModal(null);
    setSelectingRecipes(false);
    setSelectedRecipes([]);
    setAccountOpen(false);
    cancelDrag();
    const menu = document.getElementById("account-menu");
    if (menu?.matches(":popover-open")) menu.hidePopover();
  }, [account.user?.id, account.activeHouseholdId]);
  const weekKey = dateKey(week),
    dates = dayNames.map((_, i) => dateKey(addDays(week, i)));
  const recipes = state.rows.filter((r) => r.kind === "recipe") as RecipeRow[];
  const detailSource =
    modal?.type === "recipe"
      ? modal.row.kind === "entry"
        ? recipes.find(
            (recipe) => recipe.id === (modal.row as EntryRow).data.recipeId,
          )
        : (modal.row as RecipeRow)
      : undefined;
  const entries = (state.rows.filter((r) => r.kind === "entry") as EntryRow[])
    .filter((r) => !r.data.deleted && dates.includes(r.data.date))
    .sort((a, b) => a.data.order - b.data.order || a.id.localeCompare(b.id));
  const filtered = recipes.filter(
    (r) =>
      r.data.archived === showArchive &&
      `${r.data.title} ${r.data.ingredients.map((i) => i.name).join(" ")}`
        .toLowerCase()
        .includes(query.toLowerCase()) &&
      (filter === "Alle" ||
        (filter === "Schnell" && r.data.minutes <= 25) ||
        r.data.category === filter),
  );
  const today = entries.find((e) => e.data.date === dateKey(new Date()));
  const allFilteredSelected =
    filtered.length > 0 &&
    filtered.every((row) => selectedRecipes.includes(row.id));
  useEffect(() => {
    const listener = (e: Event) => {
      e.preventDefault();
      setInstall(e);
    };
    window.addEventListener("beforeinstallprompt", listener);
    return () => window.removeEventListener("beforeinstallprompt", listener);
  }, []);
  useEffect(() => {
    if (!notice) return;
    const t = setTimeout(() => setNotice(""), 4500);
    return () => clearTimeout(t);
  }, [notice]);
  function plan(row: RecipeRow, date: string) {
    const recipe = structuredClone(row.data);
    change("entry", crypto.randomUUID(), {
      date,
      recipeId: row.id,
      recipe,
      servings: recipe.servings,
      order: Date.now(),
      deleted: false,
    });
    setNotice(`${recipe.title} eingeplant`);
  }
  async function markCooked(row: RecipeRow | EntryRow, cooked: boolean) {
    if (row.kind !== "entry") return true;
    const current = state.rows.find(
      (entry) => entry.kind === "entry" && entry.id === row.id,
    ) as EntryRow | undefined;
    if (!current || current.data.deleted || !!current.data.cooked === cooked)
      return true;
    return change(
      "entry",
      current.id,
      { ...current.data, cooked },
      current.rev,
    );
  }
  function move(row: EntryRow, date: string, before?: EntryRow) {
    if (before?.id === row.id && row.data.date === date) return;
    const same = entries.filter((e) => e.data.date === date && e.id !== row.id);
    const pos = before ? same.findIndex((e) => e.id === before.id) : -1;
    const next =
      pos >= 0 ? same[pos].data.order : (same.at(-1)?.data.order ?? 0) + 2000;
    const prev =
      pos > 0
        ? same[pos - 1].data.order
        : pos === 0
          ? next - 2000
          : next - 2000;
    void change(
      "entry",
      row.id,
      { ...row.data, date, order: (prev + next) / 2 },
      row.rev,
    );
    setNotice(
      `${row.data.recipe.title} auf ${prettyDate(new Date(date + "T12:00:00"))} verschoben`,
    );
  }
  const dragRef = useRef<{
    row: RecipeRow | EntryRow;
    pointer: number;
    x: number;
    y: number;
    currentX: number;
    currentY: number;
    active: boolean;
    source: HTMLElement;
    offsetX: number;
    offsetY: number;
    preview: HTMLElement | null;
  } | null>(null);
  const dragScrollFrame = useRef<number | undefined>(undefined);
  const dragScrollTime = useRef<number | undefined>(undefined);
  const [dropDay, setDropDay] = useState("");
  const [draggedKind, setDraggedKind] = useState<"recipe" | "entry" | null>(
    null,
  );
  const [dropStack, setDropStack] = useState(false);
  const suppressDragClick = useRef(false);
  function pointerDown(
    e: React.PointerEvent<HTMLElement>,
    row: RecipeRow | EntryRow,
  ) {
    if (e.button !== 0 || !e.isPrimary) return;
    suppressDragClick.current = false;
    const source = e.currentTarget.closest<HTMLElement>("article");
    if (!source) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const bounds = source.getBoundingClientRect();
    dragRef.current = {
      row,
      pointer: e.pointerId,
      x: e.clientX,
      y: e.clientY,
      currentX: e.clientX,
      currentY: e.clientY,
      active: false,
      source,
      offsetX: e.clientX - bounds.left,
      offsetY: e.clientY - bounds.top,
      preview: null,
    };
  }
  function pointerMove(e: React.PointerEvent) {
    const d = dragRef.current;
    if (!d || d.pointer !== e.pointerId) return;
    d.currentX = e.clientX;
    d.currentY = e.clientY;
    if (!d.active && Math.hypot(e.clientX - d.x, e.clientY - d.y) > 6) {
      d.active = true;
      setDraggedKind(d.row.kind === "entry" ? "entry" : "recipe");
      dragScrollFrame.current = requestAnimationFrame(scrollDuringDrag);
    }
    if (!d.active) return;
    if (!d.preview) {
      const bounds = d.source.getBoundingClientRect();
      // Preserve the layout context for cards in the recipe library.
      const preview = document.createElement("div");
      preview.className = `${d.source.parentElement?.className || ""} card-drag-preview`;
      preview.setAttribute("aria-hidden", "true");
      preview.inert = true;
      preview.style.width = `${bounds.width}px`;
      preview.style.height = `${bounds.height}px`;
      const copy = d.source.cloneNode(true) as HTMLElement;
      for (const element of [
        copy,
        ...copy.querySelectorAll(
          "[id], [data-entry], [data-date], [data-recipe]",
        ),
      ]) {
        element.removeAttribute("id");
        element.removeAttribute("data-entry");
        element.removeAttribute("data-date");
        element.removeAttribute("data-recipe");
      }
      preview.append(copy);
      document.body.append(preview);
      d.preview = preview;
      d.source.classList.add("card-drag-source");
    }
    d.preview.style.transform = `translate3d(${e.clientX - d.offsetX}px, ${e.clientY - d.offsetY}px, 0)`;
    suppressDragClick.current = true;
    updateDropTarget(e.clientX, e.clientY, d.row);
    document.documentElement.classList.add("dragging");
  }
  function updateDropTarget(x: number, y: number, row: RecipeRow | EntryRow) {
    const direction = scrollZoneAt(x, y);
    if (direction) {
      setDropDay("");
      setDropStack(false);
      return;
    }
    const hovered = document.elementFromPoint(x, y);
    const target = hovered?.closest<HTMLElement>("[data-date]");
    setDropDay(target?.dataset.date || "");
    setDropStack(
      row.kind === "entry" && !!hovered?.closest("[data-recipe-stack]"),
    );
  }
  function scrollZoneAt(x: number, y: number): "up" | "down" | null {
    if (x < 0 || x > window.innerWidth || y < 0 || y > window.innerHeight)
      return null;
    return y < 80 ? "up" : y > window.innerHeight - 80 ? "down" : null;
  }
  function scrollDuringDrag(timestamp: number) {
    const d = dragRef.current;
    if (!d?.active) return;
    const elapsed = Math.min(
      32,
      timestamp - (dragScrollTime.current ?? timestamp - 16),
    );
    dragScrollTime.current = timestamp;
    const direction = scrollZoneAt(d.currentX, d.currentY);
    if (direction) {
      const depth =
        direction === "up"
          ? (80 - d.currentY) / 80
          : (d.currentY - window.innerHeight + 80) / 80;
      const distance = ((180 + depth * 540) * elapsed) / 1000;
      window.scrollBy(0, direction === "up" ? -distance : distance);
      updateDropTarget(d.currentX, d.currentY, d.row);
    }
    dragScrollFrame.current = requestAnimationFrame(scrollDuringDrag);
  }
  function pointerEnd(e: React.PointerEvent) {
    const d = dragRef.current;
    if (!d || d.pointer !== e.pointerId) return;
    const el = document.elementFromPoint(e.clientX, e.clientY);
    const date = el?.closest<HTMLElement>("[data-date]")?.dataset.date;
    const before = entries.find(
      (r) => r.id === el?.closest<HTMLElement>("[data-entry]")?.dataset.entry,
    );
    if (d.active && !scrollZoneAt(e.clientX, e.clientY) && date) {
      if (d.row.kind === "entry") move(d.row as EntryRow, date, before);
      else plan(d.row as RecipeRow, date);
    } else if (
      d.active &&
      !scrollZoneAt(e.clientX, e.clientY) &&
      d.row.kind === "entry" &&
      el?.closest("[data-recipe-stack]")
    ) {
      void returnToStack(d.row as EntryRow);
    }
    cancelDrag();
  }
  function cancelDrag() {
    if (dragScrollFrame.current !== undefined)
      cancelAnimationFrame(dragScrollFrame.current);
    dragScrollFrame.current = undefined;
    dragScrollTime.current = undefined;
    dragRef.current?.preview?.remove();
    dragRef.current?.source.classList.remove("card-drag-source");
    dragRef.current = null;
    setDropDay("");
    setDropStack(false);
    setDraggedKind(null);
    document.documentElement.classList.remove("dragging");
  }
  async function returnToStack(row: EntryRow) {
    const scope = privateStoragePrefix();
    const source = recipes.find((recipe) => recipe.id === row.data.recipeId);
    if (!source || source.data.archived) {
      const id =
        source?.id ||
        (row.data.recipeId.length > 0 && row.data.recipeId.length <= 500
          ? row.data.recipeId
          : crypto.randomUUID());
      const restored = await change(
        "recipe",
        id,
        { ...(source?.data || row.data.recipe), archived: false },
        source?.rev,
      );
      if (!restored || scope !== privateStoragePrefix()) return;
    }
    const saved = await change(
      "entry",
      row.id,
      { ...row.data, deleted: true },
      row.rev,
    );
    if (saved && scope === privateStoragePrefix()) {
      setQuery("");
      setFilter("Alle");
      setNotice(`${row.data.recipe.title} zurück im Gerichtestapel`);
    }
  }
  function dragHandle(row: RecipeRow | EntryRow) {
    const title =
      row.kind === "entry"
        ? (row as EntryRow).data.recipe.title
        : (row as RecipeRow).data.title;
    return (
      <button
        type="button"
        className="card-drag-handle"
        aria-label={`${title} verschieben`}
        title="Ziehen zum Verschieben. Klicken für die Planung."
        {...handleDragEvents(row)}
        onClick={() => setModal({ type: "plan", row })}
      >
        <GripHorizontal size={18} aria-hidden="true" />
      </button>
    );
  }
  function handleDragEvents(row: RecipeRow | EntryRow) {
    return {
      onPointerDown: (event: React.PointerEvent<HTMLElement>) =>
        pointerDown(event, row),
      onPointerMove: pointerMove,
      onPointerUp: pointerEnd,
      onPointerCancel: cancelDrag,
      onLostPointerCapture: cancelDrag,
      onDragStart: (event: React.DragEvent<HTMLElement>) =>
        event.preventDefault(),
      onClickCapture: (event: React.MouseEvent<HTMLElement>) => {
        if (!suppressDragClick.current || event.detail === 0) return;
        event.preventDefault();
        event.stopPropagation();
        suppressDragClick.current = false;
      },
    };
  }
  useEffect(() => {
    const f = (e: KeyboardEvent) => {
      if (e.key === "Escape") cancelDrag();
    };
    window.addEventListener("keydown", f);
    return () => {
      window.removeEventListener("keydown", f);
      if (dragScrollFrame.current !== undefined)
        cancelAnimationFrame(dragScrollFrame.current);
      dragRef.current?.preview?.remove();
      document.documentElement.classList.remove("dragging");
    };
  }, []);
  const weekNav = (
    <div className="week-nav">
      <button
        className="icon-button"
        aria-label="Vorherige Woche"
        onClick={() => setWeek(addDays(week, -7))}
      >
        <ChevronLeft size={19} />
      </button>
      <span>
        {prettyDate(week, { day: "numeric", month: "short" })} –{" "}
        {prettyDate(addDays(week, 6), {
          day: "numeric",
          month: "short",
          year: "numeric",
        })}
      </span>
      <button
        className="icon-button"
        aria-label="Nächste Woche"
        onClick={() => setWeek(addDays(week, 7))}
      >
        <ChevronRight size={19} />
      </button>
      <button
        className="text-button"
        onClick={() => {
          setWeek(monday());
          setDay((new Date().getDay() + 6) % 7);
        }}
      >
        Heute
      </button>
    </div>
  );
  function recipeCard(row: RecipeRow, draggable = false) {
    return (
      <article
        className={`recipe-card${draggable ? " has-drag-handle" : ""}`}
        key={row.id}
        data-recipe={row.id}
        onDragStart={(event) => event.preventDefault()}
      >
        {draggable && dragHandle(row)}
        {!draggable && selectingRecipes && (
          <label className="recipe-share-selection">
            <input
              type="checkbox"
              checked={selectedRecipes.includes(row.id)}
              onChange={(event) =>
                setSelectedRecipes((selected) =>
                  event.target.checked
                    ? [...selected, row.id]
                    : selected.filter((id) => id !== row.id),
                )
              }
            />
            <span>{row.data.title} auswählen</span>
          </label>
        )}
        <button
          className="image-button"
          onClick={() => setModal({ type: "recipe", row })}
          aria-label={`${row.data.title} öffnen`}
        >
          <FoodArt recipe={row.data} index={recipes.indexOf(row)} />
        </button>
        <div className="recipe-copy">
          <div className="card-top">
            <span className="category">{row.data.category}</span>
          </div>
          <button
            className="title-button"
            onClick={() => setModal({ type: "recipe", row })}
          >
            {row.data.title}
          </button>
          <div className="card-foot">
            <span>
              <Clock3 size={13} />
              {row.data.minutes} Min.
            </span>
            <button
              className="text-button"
              onClick={() => setModal({ type: "plan", row })}
            >
              Einplanen <Plus size={14} />
            </button>
          </div>
        </div>
      </article>
    );
  }
  if (!account.loaded || !account.user) return <AuthGate />;
  if (account.activeHouseholdId && !state.loaded) return <LaunchScreen />;
  if (!account.activeHouseholdId)
    return (
      <AccountShell>
        <AccountPanel onboarding />
      </AccountShell>
    );
  return (
    <>
      <a href="#main" className="skip-link">
        Zum Inhalt
      </a>
      <header className="app-header" ref={headerRef}>
        <div className="brand">
          <a href="/" aria-label="Foody Startseite">
            <img
              className="brand-logo"
              src="/foody_green.svg"
              alt="Foody"
              width={84}
              height={42}
            />
          </a>
          <span className="brand-note">Gemeinsam gut essen.</span>
        </div>
        <nav aria-label="Hauptnavigation">
          {(
            [
              ["week", "Wochenplan", CalendarDays],
              ["recipes", "Gerichte", BookOpen],
              ["shopping", "Einkaufsliste", ShoppingBasket],
            ] as const
          ).map(([v, label, Icon]) => (
            <button
              key={v}
              className={view === v ? "nav-link active" : "nav-link"}
              aria-current={view === v ? "page" : undefined}
              onClick={() => setView(v)}
            >
              <Icon size={17} />
              <span>{label}</span>
            </button>
          ))}
        </nav>
        <div className="header-actions">
          <ThemeToggle />
          <button
            type="button"
            className="household"
            popoverTarget="account-menu"
            title="Account-Menü"
            aria-label="Account-Menü"
            aria-controls="account-menu"
            aria-expanded={accountOpen}
          >
            <span className="avatar" aria-hidden="true">
              {account.user.name.slice(0, 1).toLocaleUpperCase("de")}
            </span>
            <span className="sr-only">Account-Menü</span>
          </button>
          <div
            id="account-menu"
            className="account-menu"
            popover="auto"
            role="region"
            aria-label="Account"
            onKeyDown={(event) => {
              if (event.key === "Escape") {
                event.preventDefault();
                event.currentTarget.hidePopover();
              }
            }}
            onToggle={(event) =>
              setAccountOpen(event.currentTarget.matches(":popover-open"))
            }
          >
            <AccountPanel syncStatus={state.status} />
          </div>
        </div>
      </header>
      <main
        id="main"
        className={
          view === "shopping"
            ? "shopping-main"
            : view === "recipes"
              ? "recipes-main"
              : undefined
        }
      >
        <div
          className={`page-heading${view === "shopping" ? " shopping-heading" : ""}`}
        >
          <h1>
            {view === "week"
              ? "Wochenplan"
              : view === "recipes"
                ? "Gerichte"
                : "Einkaufsliste"}
          </h1>
          <div className="page-heading-actions">
            {state.loaded && (
              <div className="sync-state">
                <PwaUpdate />
                {state.conflicts.length > 0 && (
                  <button onClick={() => setModal({ type: "conflicts" })}>
                    Konflikte ({state.conflicts.length})
                  </button>
                )}
                {install && (
                  <button
                    className="text-button"
                    onClick={async () => {
                      await install.prompt();
                      setInstall(null);
                    }}
                  >
                    <Download size={14} />
                    App installieren
                  </button>
                )}
              </div>
            )}
            <button
              className="secondary"
              onClick={() => setModal({ type: "edit" })}
            >
              <Plus size={17} />
              Neues Gericht
            </button>
          </div>
        </div>
        {!state.loaded ? (
          <div className="empty">Deine Küche wird geladen …</div>
        ) : (
          <>
            {state.error && (
              <p className="error" role="alert">
                {state.error}
              </p>
            )}
            {view === "week" ? (
              <>
                <div className="planner-layout">
                  <section className="planner">
                    <div className="section-heading">
                      <h2>
                        <CalendarDays size={18} />
                        Diese Woche
                      </h2>
                      {weekNav}
                    </div>
                    <div className="mobile-week" aria-label="Wochentag">
                      {dates.map((date, i) => (
                        <button
                          key={date}
                          aria-pressed={day === i}
                          className={day === i ? "selected" : ""}
                          onClick={() => setDay(i)}
                        >
                          <span>{dayNames[i].slice(0, 2)}</span>
                          <strong>{addDays(week, i).getDate()}</strong>
                          <i
                            className={
                              entries.some((e) => e.data.date === date)
                                ? "has-meal"
                                : ""
                            }
                          />
                        </button>
                      ))}
                    </div>
                    <div className="board">
                      {dates.map((date, i) => {
                        const meals = entries.filter(
                          (e) => e.data.date === date,
                        );
                        return (
                          <section
                            key={date}
                            data-date={date}
                            className={`day-column ${day !== i ? "mobile-hidden" : ""} ${date === dateKey(new Date()) ? "today" : ""} ${dropDay === date ? "drop-target" : ""}`}
                          >
                            <div className="day-heading">
                              <h3>
                                {dayNames[i].slice(0, 2)}
                                <span className="full-day">
                                  {dayNames[i].slice(2)}
                                </span>
                              </h3>
                              <span>{addDays(week, i).getDate()}</span>
                            </div>
                            <div className="day-meals">
                              {meals.map((row) => (
                                <article
                                  className={`meal has-drag-handle${row.data.cooked ? " is-cooked" : ""}`}
                                  key={row.id}
                                  data-entry={row.id}
                                  onDragStart={(event) =>
                                    event.preventDefault()
                                  }
                                >
                                  {dragHandle(row)}
                                  <div className="meal-layout">
                                    <FoodArt
                                      recipe={row.data.recipe}
                                      index={recipes.findIndex(
                                        (r) => r.id === row.data.recipeId,
                                      )}
                                    />
                                    <div className="meal-body">
                                      <span className="meal-category">
                                        {row.data.recipe.category}
                                      </span>
                                      <button
                                        className="title-button"
                                        onClick={() =>
                                          setModal({ type: "recipe", row })
                                        }
                                      >
                                        {row.data.recipe.title}
                                      </button>
                                      <span className="meal-meta">
                                        {row.data.cooked && (
                                          <span>
                                            <Check size={13} />
                                            Gekocht
                                          </span>
                                        )}
                                        <span>
                                          <Clock3 size={13} />
                                          {row.data.recipe.minutes} Min.
                                        </span>
                                        <span
                                          title={`${row.data.servings} Portionen`}
                                        >
                                          <Users size={13} />
                                          {row.data.servings}
                                        </span>
                                      </span>
                                      <div className="meal-actions">
                                        <button
                                          className="text-button"
                                          onClick={() =>
                                            setModal({ type: "plan", row })
                                          }
                                          aria-label={`Ändern: ${row.data.recipe.title}`}
                                          title="Eintrag ändern"
                                        >
                                          <Pencil size={15} />
                                          <span className="meal-action-label">
                                            Ändern
                                          </span>
                                        </button>
                                        <button
                                          className="icon-button"
                                          onClick={() =>
                                            setModal({ type: "cook", row })
                                          }
                                          aria-label={`${row.data.recipe.title} kochen`}
                                          title="Kochen"
                                        >
                                          <Play size={15} />
                                          <span className="meal-action-label">
                                            Kochen
                                          </span>
                                        </button>
                                      </div>
                                    </div>
                                  </div>
                                </article>
                              ))}
                              <button
                                className="add-slot"
                                aria-label={`${meals.length ? "Gericht ergänzen" : "Was gibt’s?"} für ${dayNames[i]}`}
                                onClick={() => {
                                  setDay(i);
                                  setModal({
                                    type: "plan",
                                    row: filtered[0] || recipes[0],
                                  });
                                }}
                                disabled={
                                  !recipes.some((r) => !r.data.archived)
                                }
                              >
                                <Plus size={18} />
                                <span>
                                  {meals.length
                                    ? "Gericht ergänzen"
                                    : "Was gibt’s?"}
                                </span>
                              </button>
                            </div>
                          </section>
                        );
                      })}
                    </div>
                    <div className="board-footer">
                      <span>{entries.length} Gerichte geplant</span>
                      <span>
                        {new Set(entries.map((e) => e.data.date)).size} von 7
                        Tagen belegt
                      </span>
                    </div>
                  </section>
                  <aside
                    data-recipe-stack=""
                    className={`recipe-stack${draggedKind === "entry" ? " accepting-return" : ""}${dropStack ? " return-target" : ""}`}
                  >
                    <div className="section-heading">
                      <h2>
                        <BookOpen size={18} />
                        Dein Gerichtestapel
                      </h2>
                      <span>
                        {recipes.filter((r) => !r.data.archived).length}
                      </span>
                    </div>
                    {draggedKind === "entry" && (
                      <div className="stack-return-hint">
                        <Undo2 size={17} aria-hidden="true" />
                        <span>
                          Hier ablegen, um das Gericht aus dem Wochenplan zu
                          nehmen
                        </span>
                      </div>
                    )}
                    <label className="search">
                      <Search size={16} />
                      <span className="sr-only">Gerichte suchen</span>
                      <input
                        type="search"
                        placeholder="Worauf hast du Lust?"
                        value={query}
                        onChange={(e) => setQuery(e.target.value)}
                      />
                    </label>
                    <div className="filters">
                      {["Alle", "Vegetarisch", "Schnell"].map((f) => (
                        <button
                          key={f}
                          aria-pressed={filter === f}
                          onClick={() => setFilter(f)}
                        >
                          {f}
                        </button>
                      ))}
                    </div>
                    <div className="stack-list">
                      {filtered.map((row) => recipeCard(row, true))}
                      {!filtered.length && (
                        <p className="empty">
                          Keine passenden Gerichte. Ändere die Suche oder lege
                          ein Gericht an.
                        </p>
                      )}
                    </div>
                    <button
                      className="import-button"
                      onClick={() => setModal({ type: "import" })}
                    >
                      <Link size={16} />
                      Rezept aus dem Internet
                      <ArrowUpRight size={16} />
                    </button>
                  </aside>
                </div>
                <div className="under-board">
                  <section className="cooking-invitation">
                    <CookingPot size={28} />
                    <div>
                      <h2>
                        {today ? "Heute auf dem Tisch" : "Zeit zum Kochen?"}
                      </h2>
                      <p>
                        {today
                          ? today.data.recipe.title
                          : "Öffne ein Gericht und koche Schritt für Schritt."}
                      </p>
                    </div>
                    <button
                      className="secondary"
                      onClick={() =>
                        today
                          ? setModal({ type: "cook", row: today })
                          : setView("recipes")
                      }
                    >
                      {today ? "Kochmodus starten" : "Gericht auswählen"}
                      <ChevronRight size={16} />
                    </button>
                  </section>
                  <button
                    className="shopping-shortcut"
                    onClick={() => setView("shopping")}
                  >
                    <ShoppingBasket size={23} />
                    <span>
                      <strong>Dein Einkauf ist schon geplant.</strong>
                      <small>
                        {shoppingList(entries.map((e) => e.data)).length}{" "}
                        Zutaten für diese Woche
                      </small>
                    </span>
                    <ChevronRight size={18} />
                  </button>
                </div>
              </>
            ) : view === "recipes" ? (
              <section className="recipe-library">
                <RecipeLibraryTools
                  key={account.activeHouseholdId}
                  searchRef={recipeSearchRef}
                  query={query}
                  onQueryChange={setQuery}
                  onImport={() => setModal({ type: "import" })}
                  onSelect={() => {
                    setSelectingRecipes(true);
                    setSelectedRecipes([]);
                  }}
                  onOpenShared={() => setModal({ type: "share", rows: [] })}
                  onToggleArchive={() => setShowArchive(!showArchive)}
                  selecting={selectingRecipes}
                  archived={showArchive}
                />
                <h2 className="library-label">
                  {showArchive
                    ? "Archivierte Gerichte"
                    : "Deine Rezeptsammlung"}{" "}
                  <span>{filtered.length}</span>
                </h2>
                {selectingRecipes && (
                  <div
                    className="recipe-share-selection-bar"
                    role="region"
                    aria-label="Rezeptauswahl"
                  >
                    {selectingRecipes && (
                      <div className="recipe-selection-heading">
                        <strong role="status">
                          {selectedRecipes.length} ausgewählt
                        </strong>
                        <button
                          type="button"
                          className="text-button"
                          aria-label="Auswahl beenden"
                          onClick={() => {
                            recipeSearchRef.current?.focus();
                            setSelectingRecipes(false);
                            setSelectedRecipes([]);
                          }}
                        >
                          <X size={16} />
                          <span className="recipe-selection-exit-label">
                            Auswahl beenden
                          </span>
                        </button>
                      </div>
                    )}
                    <div className="recipe-selection-actions">
                      {selectingRecipes && (
                        <button
                          type="button"
                          className="text-button"
                          disabled={!filtered.length && !selectedRecipes.length}
                          onClick={() =>
                            setSelectedRecipes((selected) =>
                              allFilteredSelected || !filtered.length
                                ? []
                                : [
                                    ...new Set([
                                      ...selected,
                                      ...filtered.map((row) => row.id),
                                    ]),
                                  ],
                            )
                          }
                        >
                          {allFilteredSelected ||
                          (!filtered.length && selectedRecipes.length)
                            ? "Alles abwählen"
                            : "Alles auswählen"}
                        </button>
                      )}
                      <RecipeLibraryExport
                        key={`${account.user?.id}:${account.activeHouseholdId}`}
                        rows={
                          selectingRecipes
                            ? recipes.filter((row) =>
                                selectedRecipes.includes(row.id),
                              )
                            : filtered
                        }
                        selecting={selectingRecipes}
                      />
                      {selectingRecipes && (
                        <button
                          type="button"
                          className="primary"
                          aria-label="Auswahl teilen"
                          disabled={!selectedRecipes.length}
                          onClick={() =>
                            setModal({
                              type: "share",
                              rows: recipes.filter((row) =>
                                selectedRecipes.includes(row.id),
                              ),
                            })
                          }
                        >
                          <Share2 size={16} />
                          <span className="recipe-share-label-full">
                            Auswahl teilen
                          </span>
                          <span className="recipe-share-label-short">
                            Teilen
                          </span>
                        </button>
                      )}
                    </div>
                  </div>
                )}
                <RecipeLibrary
                  rows={filtered}
                  renderRecipe={(row) => recipeCard(row)}
                  onOpenRecipe={(row) => setModal({ type: "recipe", row })}
                />
                {!filtered.length && (
                  <p className="empty">
                    Hier sind noch keine passenden Gerichte. Lege dein erstes
                    Rezept an.
                  </p>
                )}
              </section>
            ) : (
              <Shopping
                weekKey={weekKey}
                entries={entries}
                rows={state.rows}
                weekNav={weekNav}
              />
            )}
          </>
        )}
      </main>
      <SiteFooter />
      <div className="toast" role="status">
        {notice}
      </div>
      {modal && (
        <Dialog
          onClose={() => setModal(null)}
          fullscreen={modal.type === "cook"}
        >
          {modal.type === "share" ? (
            <ShareRecipes rows={modal.rows} onClose={() => setModal(null)} />
          ) : modal.type === "edit" ? (
            <Editor
              row={modal.row}
              draft={modal.draft}
              onDone={() => {
                setModal(null);
                setNotice("Gericht gespeichert");
              }}
            />
          ) : modal.type === "import" ? (
            <Importer
              onImported={(recipe) => setModal({ type: "edit", draft: recipe })}
              onFilesImported={async (recipes) => {
                const saved = await addRecipes(recipes);
                if (saved) {
                  setModal((current) => (current === modal ? null : current));
                  setNotice(`${recipes.length} Rezepte importiert`);
                }
                return saved;
              }}
            />
          ) : modal.type === "recipe" ? (
            <RecipeDetail
              row={modal.row}
              onEdit={
                detailSource
                  ? () => setModal({ type: "edit", row: detailSource })
                  : undefined
              }
              onPlan={() => setModal({ type: "plan", row: modal.row })}
              onCook={() => setModal({ type: "cook", row: modal.row })}
              onShare={
                detailSource
                  ? () => setModal({ type: "share", rows: [detailSource] })
                  : undefined
              }
              onArchive={
                modal.row.kind === "recipe" && detailSource
                  ? async () => {
                      const saved = await change(
                        "recipe",
                        detailSource.id,
                        {
                          ...detailSource.data,
                          archived: !detailSource.data.archived,
                        },
                        detailSource.rev,
                      );
                      if (saved) setModal(null);
                    }
                  : undefined
              }
            />
          ) : modal.type === "plan" ? (
            <PlanDialog
              key={modal.row?.id}
              row={modal.row}
              recipes={recipes.filter((r) => !r.data.archived)}
              entries={(
                state.rows.filter((r) => r.kind === "entry") as EntryRow[]
              ).filter((r) => !r.data.deleted)}
              week={week}
              initialDay={day}
              onSave={async (row, date, servings, order) => {
                let saved: boolean;
                if (row.kind === "entry") {
                  const current = row.data as Entry;
                  saved = await change(
                    "entry",
                    row.id,
                    {
                      ...current,
                      date,
                      servings,
                      order,
                    },
                    row.rev,
                  );
                } else {
                  const r = row as RecipeRow;
                  saved = await change("entry", crypto.randomUUID(), {
                    date,
                    recipeId: r.id,
                    recipe: structuredClone(r.data),
                    servings,
                    order,
                    deleted: false,
                  });
                }
                if (saved) {
                  setModal(null);
                  setNotice("Wochenplan gespeichert");
                }
                return saved;
              }}
              onRemove={async (row) => {
                const saved = await change(
                  "entry",
                  row.id,
                  { ...row.data, deleted: true },
                  row.rev,
                );
                if (saved) setModal(null);
              }}
              onRefresh={async (row) => {
                const latest = recipes.find((r) => r.id === row.data.recipeId);
                if (latest) {
                  const updated = {
                    ...row,
                    data: { ...row.data, recipe: structuredClone(latest.data) },
                  };
                  const saved = await change(
                    "entry",
                    row.id,
                    updated.data,
                    row.rev,
                  );
                  if (saved) {
                    setModal({
                      type: "plan",
                      row: { ...updated, rev: row.rev + 1 },
                    });
                    setNotice("Rezeptfassung aktualisiert");
                  }
                }
              }}
            />
          ) : modal.type === "cook" ? (
            <Cook
              row={modal.row}
              onRestart={() => markCooked(modal.row, false)}
              onDone={async () => {
                if (!(await markCooked(modal.row, true))) return;
                if (activeModal.current !== modal) return;
                setView("week");
                setModal(null);
              }}
            />
          ) : (
            <ConflictView
              conflicts={state.conflicts}
              onResolve={resolveConflict}
            />
          )}
        </Dialog>
      )}
    </>
  );
}

createRoot(document.getElementById("root")!).render(
  window.location.pathname === "/share" ? (
    <SharedRecipesPage />
  ) : window.location.pathname.replace(/\/$/, "") === "/neuigkeiten" ? (
    <UpdatesPage />
  ) : (
    <App />
  ),
);
