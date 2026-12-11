import { expect, test } from "./fixture";

test("renders the home page and keeps its state", async ({ page, open }) => {
  await open("/");
  await expect(page.getByRole("heading")).toHaveText("Home");

  const button = page.getByRole("button");
  await button.click();
  await button.click();
  await expect(button).toHaveText("Clicked 2 times");
});

test("navigates between routes through links", async ({ page, open }) => {
  await open("/");

  await page.getByRole("link", { name: "Blog" }).click();
  await expect(page).toHaveURL("/blog");
  await expect(page.getByRole("heading")).toHaveText("Blog index");

  await page.getByRole("link", { name: "Hello post" }).click();
  await expect(page).toHaveURL("/blog/post/hello");
  await expect(page.getByRole("heading")).toHaveText("Post: hello");

  await page.getByRole("link", { name: "Home" }).click();
  await expect(page.getByRole("heading")).toHaveText("Home");
});

test("provides a route's default class to its pages", async ({ page, open }) => {
  await open("/blog");
  await expect(page.getByRole("listitem")).toHaveText(["hello", "world"]);
  await expect(page).toHaveTitle("Blog");

  await open("/blog/post/world");
  await expect(page.getByRole("heading")).toHaveText("Post: world");

  await open("/blog/post/unknown");
  await expect(page.getByRole("heading")).toHaveText("Post: unknown (draft)");
});

test("shows the blog's Default when a separate page throws NotFound", async ({ page, open }) => {
  await open("/blog/missing");
  await expect(page.getByRole("alert")).toContainText("Blog post not found");
  await expect(page.getByRole("heading")).toHaveText("Blog post not found");
  await expect(page.getByRole("alert")).toContainText("2 posts");
});

test("a default class redirects until it allows the route", async ({ page, open }) => {
  await open("/admin");
  await expect(page).toHaveURL("/");
  await expect(page.getByRole("heading")).toHaveText("Home");

  await page.evaluate(() => localStorage.setItem("admin", "1"));
  await open("/admin");
  await expect(page).toHaveURL("/admin");
  await expect(page.getByRole("heading")).toHaveText("Admin area");
});

test("follows a folder Index's redirect to a file route, and leaves for a page elsewhere", async ({ page, open }) => {
  await open("/desk");
  await expect(page).toHaveURL("/desk/claim");
  await expect(page.getByRole("heading")).toHaveText("Claim");

  await page.getByRole("link", { name: "File a report" }).click();
  await expect(page.getByRole("heading")).toHaveText("Report");
  await expect(page).toHaveURL("/report");
});

test("redirects an unknown subpath through the folder's Default", async ({ page, open }) => {
  await open("/desk/nowhere/else");
  await expect(page).toHaveURL("/desk/claim");
  await expect(page.getByRole("heading")).toHaveText("Claim");
});

test("falls through to the 404 page", async ({ page, open }) => {
  await open("/nowhere");
  await expect(page.getByRole("heading")).toHaveText("404 - Not found");
});

test("loads a route module on first entry", async ({ page, open }) => {
  const loaded: string[] = [];
  const aboutLoaded = () => loaded.some(path => /\/\(about\)[.-]/.test(path));

  page.on("request", request => {
    const { pathname } = new URL(request.url());
    loaded.push(decodeURIComponent(pathname));
  });

  await open("/");
  expect(aboutLoaded()).toBe(false);

  await page.getByRole("link", { name: "About" }).click();
  await expect(page.getByRole("heading")).toHaveText("About");
  expect(aboutLoaded()).toBe(true);
});

test("shows the frame's fallback while a page's code arrives on a cold load, or its prerendered markup", async ({ page }, { project }) => {
  let release!: () => void;
  const held = new Promise<void>(done => (release = done));
  const aboutChunk = (url: URL) => {
    return /\/\(about\)[.-]/.test(decodeURIComponent(url.pathname));
  };

  await page.route(aboutChunk, async route => {
    await held;
    await route.continue();
  });

  await page.goto("/about");
  await expect(page.getByRole("navigation")).toBeVisible();

  if (project.name == "prod") {
    await expect(page.getByRole("heading")).toHaveText("About");
    await expect(page.getByText("Loading…")).toHaveCount(0);
  }
  else await expect(page.getByText("Loading…")).toBeVisible();

  release();
  await expect(page.getByRole("heading")).toHaveText("About");
  await expect(page.getByText("Loading…")).toHaveCount(0);
});

test("prerenders pages, leaving those that call the server to the browser", async ({ request }, { project }) => {
  test.skip(project.name == "dev", "prerendering runs at build");

  const html = async (path: string) => (await request.get(path, { headers: { accept: "text/html" } })).text();

  expect(await html("/about")).toContain(`<div id="root" data-prerender="/about" data-prerender-load="[&quot;app/(about).tsx&quot;]">`);
  expect(await html("/tally")).toContain(`data-prerender="/tally"`);
  expect(await html("/blog")).toContain(`data-prerender="/blog"`);
  expect(await html("/gate")).toContain(`<div id="root"></div>`);
});
