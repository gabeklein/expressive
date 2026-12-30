/** Parts of the site with a landing page, docs and examples of their own - one folder of `app/` each. */
export const SECTIONS = [
  { to: '/mvc', label: 'MVC' },
  { to: '/web', label: 'Web' }
];

/** Without the slash a static host adds to a folder. */
export const trim = (path: string) => path.replace(/(.)\/$/, '$1');

/** The section whose sidebar frames a page - none for a landing page. */
export const framing = (path: string) =>
  SECTIONS.find(({ to }) => trim(path).startsWith(`${to}/`));
