/** Parts of the site with a home page and docs of their own - one folder of `app/` each. */
export const SECTIONS = [
  { to: '/mvc', label: 'MVC', about: 'State and components as classes' },
  { to: '/jsx', label: 'JSX', about: 'Rendering, styles and email' },
  { to: '/orm', label: 'ORM', about: 'SQL tables as classes' },
  { to: '/web', label: 'Web', about: 'Pages, server calls and MDX' }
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
