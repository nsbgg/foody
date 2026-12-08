import { test, expect } from "./fixtures.ts";

test("the first paint is a dark launch screen with only the Foody wordmark", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  let release!: () => void;
  const gate = new Promise<void>((resolve) => (release = resolve));
  await page.route("**/assets/index-*.js", async (route) => {
    await gate;
    await route.continue().catch(() => {});
  });
  try {
    await page.goto("/", { waitUntil: "commit" });
    const launch = page.getByRole("main", {
      name: "Foody wird geladen",
      exact: true,
    });
    await expect(launch).toBeVisible();
    await expect(launch).toHaveCSS("background-color", "rgb(16, 26, 21)");
    await expect(
      launch.getByRole("img", { name: "Foody", exact: true }),
    ).toHaveAttribute("src", "/foody_green.svg");
    expect(await launch.innerText()).toBe("");
    await page.screenshot({ path: "test-results/foody-launch-mobile.png" });
  } finally {
    release();
  }
  await expect(
    page.getByRole("button", { name: "Gerichte", exact: true }),
  ).toBeVisible();
  await expect(page.locator(".app-launch")).toHaveCount(0);
});

test("link previews are in initial HTML and use a public absolute brand image", async ({
  request,
}) => {
  for (const path of ["/", "/share", "/neuigkeiten", "/index.html"]) {
    const response = await request.get(path);
    expect(response.ok()).toBe(true);
    const html = await response.text();
    expect(html).toContain('property="og:image"');
    expect(html).toContain('name="twitter:image"');
    expect(html).toContain('content="http://localhost:3002/foody-share.png"');
    expect(html).not.toContain('content="/foody-share.png"');
  }
  const image = await request.get("/foody-share.png");
  expect(image.headers()["content-type"]).toContain("image/png");
});

test("account loading keeps the same logo-only screen and branded assets work offline", async ({
  page,
  context,
}) => {
  let release!: () => void;
  const gate = new Promise<void>((resolve) => (release = resolve));
  await page.route("**/api/session", async (route) => {
    await gate;
    await route.continue().catch(() => {});
  });
  try {
    await page.goto("/");
    const launch = page.getByRole("main", {
      name: "Foody wird geladen",
      exact: true,
    });
    await expect(launch).toBeVisible();
    await expect(launch).toHaveCSS("background-color", "rgb(16, 26, 21)");
    expect(await launch.innerText()).toBe("");
    await expect(launch.locator("img")).toHaveCount(1);
    await expect(page.locator(".app-header")).toHaveCount(0);
  } finally {
    release();
  }
  await expect(
    page.getByRole("button", { name: "Gerichte", exact: true }),
  ).toBeVisible();
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
  await page.reload();
  await expect(
    page.getByRole("button", { name: "Gerichte", exact: true }),
  ).toBeVisible();
  await context.setOffline(true);
  await page.reload();
  await expect(
    page.getByRole("button", { name: "Gerichte", exact: true }),
  ).toBeVisible();
  const cached = await page.evaluate(async () =>
    Promise.all(
      [
        "/foody_app.svg",
        "/foody_green.svg",
        "/icon-192.png",
        "/apple-touch-icon.png",
      ].map(async (url) => (await fetch(url)).ok),
    ),
  );
  expect(cached).toEqual([true, true, true, true]);
});
