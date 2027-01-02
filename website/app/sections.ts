/** Parts of the site with a home page and docs of their own - one folder of `app/` each. */
export const SECTIONS = [
  { to: '/mvc', label: 'MVC', about: 'State and components as classes' },
  { to: '/web', label: 'Web', about: 'Pages, importable server functions, and MDX' },
  { to: '/url', label: 'URL', about: 'Nested routes, and the menu they make' },
  { to: '/orm', label: 'ORM', about: 'Tables as classes, on SQLite or Postgres' },
  { to: '/dom', label: 'DOM', about: 'Rendering, built-in styles, and email' },
  { to: '/react', label: 'React', about: 'Same classes, but with React' },
  { to: '/inspect', label: 'Inspect', about: 'Your agent, in the app you have open' },
  { to: '/cli', label: 'CLI', about: 'Commands of your own, as classes' }
];

/** Without the slash a static host adds to a folder. */
export const trim = (path: string) => path.replace(/(.)\/$/, '$1');

/** The section a page is in. */
export const within = (path: string) =>
  SECTIONS.find(({ to }) => `${trim(path)}/`.startsWith(`${to}/`));

/** The section whose sidebar frames a page - none for a home page. */
export const framing = (path: string) => {
  const section = within(path);

  return section?.to == trim(path) ? undefined : section;
};
