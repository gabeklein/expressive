import type { Mdx } from './mdx';

/** Without the slash a static host adds to a folder. */
export const trim = (path: string) => path.replace(/(.)\/$/, '$1');

/** Scroll each page shown to its hash or the top, unless the browser does: on load, on Back, on a plain `#` link. */
export function scrolls(mdx: Mdx) {
  let shown: string | undefined;
  let at = '';
  let traveled = '';
  let waiting = false;

  const scroll = () => {
    const id = decodeURIComponent(mdx.router.hash.slice(1));
    const target = id && document.getElementById(id);

    if (target) target.scrollIntoView();
    else if (!waiting) scrollTo(0, 0);

    waiting = !!id && !target;
  };

  mdx.get(() => {
    const travel = () => (traveled = location.pathname + location.hash);

    addEventListener('popstate', travel);
    return () => removeEventListener('popstate', travel);
  });

  mdx.get(() =>
    mdx.router.get(({ hash, path, navigating }) => {
      const page = trim(path);

      if (navigating || (page == shown && hash == at)) return;

      const moved = shown !== undefined && (page != shown || !!hash);
      const native = traveled == path + hash;

      shown = page;
      at = hash;
      traveled = '';
      waiting = false;

      if (moved && !native) scroll();
    })
  );

  /** The heading a hash names may come with a page still loading. */
  mdx.get(({ toc: _page }) => {
    if (waiting) requestAnimationFrame(scroll);
  });
}
