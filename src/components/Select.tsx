import type { ComponentProps } from "react";
import { ChevronDown } from "lucide-react";
import "./select.css";

/** Keep the native picker and keyboard behavior, with a consistently inset arrow. */
export function Select(props: ComponentProps<"select">) {
  return (
    <span className="select-control">
      <select {...props} />
      <ChevronDown size={18} aria-hidden="true" />
    </span>
  );
}
