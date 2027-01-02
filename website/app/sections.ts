/** Parts of the site with a home page and docs of their own - one folder of `app/` each. */
export const SECTIONS = [
  { to: '/react', label: 'React', about: 'The same classes, in your React app' },
  { to: '/mvc', label: 'MVC', about: 'State and components as classes' },
  { to: '/web', label: 'Web', about: 'Pages, server calls and a build' },
  { to: '/dev', label: 'Dev', about: 'An API on its own, with hot reload' },
  { to: '/steps', label: 'Steps', about: 'Jobs which undo what they did' },
  { to: '/url', label: 'URL', about: 'Nested routes, and the menu they make' },
  { to: '/orm', label: 'ORM', about: 'Tables as classes, on SQLite or Postgres' },
  { to: '/dom', label: 'DOM', about: 'Rendering, built-in styles, and email' },
  { to: '/inspect', label: 'Inspect', about: 'Your agent, in your app on localhost' },
  { to: '/cli', label: 'CLI', about: 'Commands of your own, as classes' }
];

/** Without the slash a static host adds to a folder. */
export const trim = (path: string) => path.replace(/(.)\/$/, '$1');

/** The address search engines keep: an example's page in its docs, over the one in the playground. */
export const canonical = (path: string) =>
  trim(path)
    .replace(/^\/examples\/router\//, '/url/examples/')
    .replace(/^\/examples\/steps\//, '/steps/')
    .replace(/^\/examples\//, '/mvc/examples/');

/** The section a page is in. */
export const within = (path: string) =>
  SECTIONS.find(({ to }) => `${trim(path)}/`.startsWith(`${to}/`));

/** The section whose sidebar frames a page - none for a home page. */
export const framing = (path: string) => {
  const section = within(path);

  return section?.to == trim(path) ? undefined : section;
};
