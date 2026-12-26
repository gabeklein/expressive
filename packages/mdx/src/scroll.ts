import type { Mdx } from "./mdx";

/** Without the slash a static host adds to a folder. */
export const trim = (path: string) => path.replace(/(.)\/$/, "$1");

/** Scroll each page shown to its hash or the top, unless the browser does: on load, on Back, on a plain `#` link. */
export function scrolls(mdx: Mdx) {
  let shown = "";
  let traveled = "";
  let waiting = false;

  const native = () => {
    const { hash, path } = mdx.router;
    const same = traveled == path + hash;

    traveled = "";
    return same;
  };

  const scroll = () =>
    requestAnimationFrame(() => {
      const { hash } = mdx.router;
      const target = hash && document.getElementById(decodeURIComponent(hash.slice(1)));

      if (target) target.scrollIntoView();
      else scrollTo(0, 0);
    });

  mdx.get(() => {
    const travel = () => (traveled = location.pathname + location.hash);

    travel();
    addEventListener("popstate", travel);
    return () => removeEventListener("popstate", travel);
  });

  /** A page takes its `toc` with it, and the next brings its own once it loads. */
  mdx.get(({ toc }) => {
    const path = trim(mdx.router.path);

    if (path != shown) {
      waiting = !native() && !!shown;
      shown = path;
    }

    if (waiting) scroll();
    if (toc.length) waiting = false;
  });

  mdx.get(() => mdx.router.get(({ hash, path }) => {
    if (hash && trim(path) == shown && !native()) scroll();
  }));
}
