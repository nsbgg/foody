import { useId } from "react";
import type { RecipeShareProgress } from "../../shared/recipe-sharing.ts";

export function ShareProgress({
  label,
  progress,
}: {
  label: string;
  progress: RecipeShareProgress | null;
}) {
  const id = useId();
  const percent = progress
    ? Math.floor((progress.completed / progress.total) * 100)
    : null;
  return (
    <div className="share-progress">
      <div className="share-progress-caption">
        <label htmlFor={id}>{label}</label>
        {percent !== null && <span aria-hidden="true">{percent} %</span>}
      </div>
      <progress
        id={id}
        aria-describedby={`${id}-count`}
        max={progress?.total ?? 1}
        value={progress?.completed}
      />
      <p id={`${id}-count`}>
        {progress
          ? `${progress.completed} von ${progress.total} Rezepten verarbeitet`
          : "Gesamtzahl wird ermittelt …"}
      </p>
    </div>
  );
}
