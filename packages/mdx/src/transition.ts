import { STAGES, type Mdx } from './mdx';

/** The page leaves, then the next rises in, over a frame that holds still. */
const LOOK = `
::view-transition { pointer-events: none; background: var(--mdx-paper); }
::view-transition-old(root) { animation: mdx-leave 90ms ease-in both; }
::view-transition-new(root) { animation: mdx-enter 240ms 70ms cubic-bezier(0.2, 0, 0, 1) both; }
::view-transition-group(mdx-here) { animation-duration: 280ms; animation-timing-function: cubic-bezier(0.2, 0, 0, 1); }
@keyframes mdx-leave { to { opacity: 0; } }
@keyframes mdx-enter { from { opacity: 0; transform: translateY(10px); } }
`;

/** The browser draws nothing meanwhile, so a page that needs longer to show is not animated. */
const PATIENCE = 150;

/** Hold each page navigated to until the browser has a picture of the one it replaces, and animate between them. */
export function transitions(mdx: Mdx) {
  const { router } = mdx;
  let traveled: string | undefined;

  mdx.get(() => {
    const travel = () => (traveled = location.pathname);

    addEventListener('popstate', travel);
    return () => removeEventListener('popstate', travel);
  });

  STAGES.set(mdx.is, (page, show) => {
    const { navigating, path } = router.is;
    /** The browser scrolls as it travels, which it can't on a page held back. */
    const native = traveled == path;

    traveled = undefined;

    if (
      !navigating ||
      native ||
      !document.startViewTransition ||
      matchMedia('(prefers-reduced-motion: reduce)').matches
    )
      return;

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
      const look = document.createElement('style');

      look.textContent = LOOK;
      document.head.prepend(look);

      const view = document.startViewTransition(async () => {
        open();

        const late = new Promise<boolean>((resolve) =>
          setTimeout(resolve, PATIENCE, false)
        );

        if (!(await Promise.race([landed, late]))) view.skipTransition();
      });

      const done = () => look.remove();

      view.ready.catch(() => {});
      view.finished.then(done, done);
    });
  });
}
