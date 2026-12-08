function escapeAttribute(value: string) {
  return value.replace(
    /[&<>"']/g,
    (character) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        character
      ]!,
  );
}

/** Metadata is generic Foody branding; share secrets and recipe data never enter HTML. */
export function socialMetadataHtml(
  html: string,
  origin: string,
  requestPath: string,
): string {
  const base = new URL(origin);
  if (
    !["http:", "https:"].includes(base.protocol) ||
    base.username ||
    base.password ||
    base.pathname !== "/" ||
    base.search ||
    base.hash
  )
    throw new Error(
      "APP_ORIGIN muss eine öffentliche HTTP-/HTTPS-Origin ohne Pfad oder Zugangsdaten sein.",
    );
  const page = new URL(base.origin);
  page.pathname = new URL(requestPath, "https://path.invalid/").pathname;
  const image = escapeAttribute(new URL("/foody-share.png", base).href);
  return html
    .replaceAll('content="/foody-share.png"', `content="${image}"`)
    .replace(
      'property="og:url" content="/"',
      `property="og:url" content="${escapeAttribute(page.href)}"`,
    );
}
