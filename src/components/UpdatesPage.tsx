import { useEffect } from "react";
import { ArrowLeft } from "lucide-react";
import { productUpdates } from "../updates.ts";
import { AccountShell } from "./AuthGate.tsx";
import "./updates.css";

export function UpdatesPage() {
  useEffect(() => {
    document.title = "Neuigkeiten · Foody";
  }, []);
  return (
    <AccountShell>
      <div className="updates-page">
        <a className="updates-back" href="/">
          <ArrowLeft size={17} aria-hidden="true" />
          Zurück zu Foody
        </a>
        <header className="updates-intro">
          <h1>Neuigkeiten</h1>
          <p>Was sich beim Sammeln, Teilen und Kochen verbessert hat.</p>
        </header>
        {productUpdates.map((update) => (
          <article className="product-update" key={update.id}>
            <header className="product-update-heading">
              <time dateTime={update.date}>
                {new Intl.DateTimeFormat("de-DE", {
                  day: "numeric",
                  month: "long",
                  year: "numeric",
                  timeZone: "UTC",
                }).format(new Date(`${update.date}T12:00:00Z`))}
              </time>
              <h2>{update.title}</h2>
              <p>{update.description}</p>
            </header>
            {update.sections.map((section) => (
              <section className="product-update-section" key={section.title}>
                <h3>{section.title}</h3>
                <ul>
                  {section.items.map((item) => (
                    <li key={item}>{item}</li>
                  ))}
                </ul>
              </section>
            ))}
          </article>
        ))}
      </div>
    </AccountShell>
  );
}
