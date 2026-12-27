import type { Component } from '@expressive/mvc';

import { STAGES, type Mdx } from './mdx';
import { pagesOf } from './pages';
import { RETURNS, trim } from './scroll';

/**
 * The page leaves to one side as the next comes in from the other, over a frame that holds still.
 * Layered, so any style of a site's own wins.
 */
const look = (way: 1 | -1) => `
@layer mdx {
  :root { --mdx-way: ${way}; }
  ::view-transition { pointer-events: none; background: var(--mdx-paper); }
  ::view-transition-group(*) { animation-duration: 300ms; animation-timing-function: cubic-bezier(0.4, 0, 0.2, 1); }
  ::view-transition-old(root) { animation: mdx-leave 300ms cubic-bezier(0.4, 0, 0.2, 1) both; }
  ::view-transition-new(root) { animation: mdx-enter 300ms cubic-bezier(0.4, 0, 0.2, 1) both; }
  ::view-transition-old(mdx-entries) { --mdx-way: 0; animation: mdx-leave 300ms cubic-bezier(0.4, 0, 0.2, 1) both; }
  ::view-transition-new(mdx-entries) { --mdx-way: 0; animation: mdx-enter 300ms cubic-bezier(0.4, 0, 0.2, 1) both; }
  @keyframes mdx-leave { 30% { opacity: 0; } to { opacity: 0; transform: translateX(calc(var(--mdx-way) * -20px)); } }
  @keyframes mdx-enter { from { opacity: 0; transform: translateX(calc(var(--mdx-way) * 20px)); } 30% { opacity: 0; } }
}
`;

/** The browser draws nothing meanwhile, so a page that needs longer to show is not animated. */
const PATIENCE = 150;

/** Hold each page navigated to until the browser has a picture of the one it replaces, and animate between them. */
export function transitions(mdx: Mdx) {
  const { router } = mdx;
  let from = '';
  let traveled: string | undefined;

  /** One not listed, such as a post, is after those that are. */
  const place = (path: string) => {
    const { path: base, children } = mdx.is as Mdx & {
      children?: Component.Node;
    };
    const at = pagesOf(children, trim(base).replace(/^\/$/, '')).findIndex(
      (page) => trim(page.path + '/') == trim(path)
    );

    return at < 0 ? Infinity : at;
  };

  mdx.get(() =>
    router.get(({ navigating, path }) => {
      if (!navigating) from = path;
    })
  );

  mdx.get(() => {
    const travel = () => (traveled = location.pathname);

    addEventListener('popstate', travel);
    return () => removeEventListener('popstate', travel);
  });

  STAGES.set(mdx.is, (page, show) => {
    const { navigating, path } = router.is;
    const pin = RETURNS.get(mdx.is);
    /** The browser scrolls as it travels, which it can't on a page held back. */
    const native = traveled == path && !pin;

    traveled = undefined;

    if (
      !navigating ||
      native ||
      !document.startViewTransition ||
      matchMedia('(prefers-reduced-motion: reduce)').matches
    )
      return;

    pin?.();

    const landed = new Promise<boolean>((resolve) => {
      router.set('navigating', () => {
        const here = !page.get(null);

        if (here) show();
        setTimeout(resolve, 0, here);
        return null;
      });
      router.set('path', () => {
        resolve(false);
        return null;
      });
    });

    return new Promise<void>((open) => {
      const style = document.createElement('style');

      style.textContent = look(place(path) < place(from) ? -1 : 1);
      document.head.prepend(style);

      const view = document.startViewTransition(async () => {
        open();

        const late = new Promise<boolean>((resolve) =>
          setTimeout(resolve, PATIENCE, false)
        );

        if (!(await Promise.race([landed, late]))) view.skipTransition();
      });

      const done = () => style.remove();

      view.ready.catch(() => {});
      view.finished.then(done, done);
    });
  });
}
