import "./updates.css";

export function SiteFooter() {
  return (
    <footer className="site-footer">
      <span>Foody · Gemeinsam gut essen.</span>
      <a
        href="/neuigkeiten"
        aria-current={
          window.location.pathname.replace(/\/$/, "") === "/neuigkeiten"
            ? "page"
            : undefined
        }
      >
        Neuigkeiten
      </a>
    </footer>
  );
}
