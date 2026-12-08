import { useEffect, useId, useRef, useState, type RefObject } from "react";
import {
  Archive,
  CheckSquare,
  Link,
  MoreHorizontal,
  Search,
  Share2,
  X,
} from "lucide-react";
import "./library-tools.css";

export function RecipeLibraryTools({
  query,
  onQueryChange,
  onImport,
  onSelect,
  onOpenShared,
  onToggleArchive,
  selecting,
  archived,
  searchRef,
}: {
  query: string;
  onQueryChange: (value: string) => void;
  onImport: () => void;
  onSelect: () => void;
  onOpenShared: () => void;
  onToggleArchive: () => void;
  selecting: boolean;
  archived: boolean;
  searchRef: RefObject<HTMLInputElement | null>;
}) {
  const trigger = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const panelId = useId();
  const searchId = useId();
  const anchor = `--library-actions-${panelId.replace(/[^a-zA-Z0-9_-]/g, "")}`;
  const [open, setOpen] = useState(false);

  function positionFallback() {
    if (CSS.supports("position-area: block-end")) return;
    const button = trigger.current?.getBoundingClientRect();
    const menu = panel.current;
    if (!button || !menu) return;
    menu.dataset.positionFallback = "true";
    const rect = menu.getBoundingClientRect();
    const below = button.bottom + rect.height + 8 <= innerHeight;
    menu.style.top = `${Math.max(8, below ? button.bottom + 8 : button.top - rect.height - 8)}px`;
    menu.style.left = `${Math.max(8, Math.min(button.right - rect.width, innerWidth - rect.width - 8))}px`;
  }
  useEffect(() => {
    if (!open) return;
    window.addEventListener("resize", positionFallback);
    window.addEventListener("scroll", positionFallback, true);
    return () => {
      window.removeEventListener("resize", positionFallback);
      window.removeEventListener("scroll", positionFallback, true);
    };
  }, [open]);

  function perform(action: () => void) {
    trigger.current?.focus({ preventScroll: true });
    panel.current?.hidePopover();
    action();
  }

  return (
    <div className="library-tools">
      <div className="search library-search">
        <Search size={19} aria-hidden="true" />
        <label className="sr-only" htmlFor={searchId}>
          Gerichte suchen
        </label>
        <input
          id={searchId}
          ref={searchRef}
          placeholder={
            archived ? "Archiv durchsuchen" : "Gerichte oder Zutaten suchen"
          }
          value={query}
          onChange={(event) => onQueryChange(event.target.value)}
          enterKeyHint="search"
        />
        {query && (
          <button
            type="button"
            className="library-search-clear"
            aria-label="Suche leeren"
            onClick={() => {
              onQueryChange("");
              searchRef.current?.focus();
            }}
          >
            <X size={17} aria-hidden="true" />
          </button>
        )}
      </div>
      <button
        type="button"
        className="primary library-import"
        aria-label="Rezept importieren"
        onClick={onImport}
      >
        <Link size={17} aria-hidden="true" />
        Importieren
      </button>
      <button
        ref={trigger}
        type="button"
        className="secondary library-more"
        popoverTarget={panelId}
        aria-label="Mehr Aktionen"
        aria-expanded={open}
        aria-controls={panelId}
        style={{ anchorName: anchor }}
      >
        <MoreHorizontal size={19} aria-hidden="true" />
        Mehr
      </button>
      <div
        ref={panel}
        id={panelId}
        className="library-actions"
        popover="auto"
        role="group"
        aria-label="Weitere Aktionen für Gerichte"
        style={{ positionAnchor: anchor }}
        onToggle={(event) => {
          const isOpen = event.currentTarget.matches(":popover-open");
          setOpen(isOpen);
          if (isOpen) positionFallback();
        }}
      >
        {!selecting && (
          <button type="button" onClick={() => perform(onSelect)}>
            <CheckSquare size={17} aria-hidden="true" />
            Rezepte auswählen
          </button>
        )}
        <button type="button" onClick={() => perform(onOpenShared)}>
          <Share2 size={17} aria-hidden="true" />
          Geteilte Rezepte
        </button>
        <button type="button" onClick={() => perform(onToggleArchive)}>
          <Archive size={17} aria-hidden="true" />
          {archived ? "Aktive Gerichte" : "Archiv anzeigen"}
        </button>
      </div>
    </div>
  );
}
