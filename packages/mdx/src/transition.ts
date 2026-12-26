import { STAGES, type Compiled, type Mdx } from './mdx';

/** The page leaves, then the next rises in, over a frame that holds still. */
const LOOK = `
::view-transition { pointer-events: none; background: var(--mdx-paper); }
::view-transition-old(root) { animation: mdx-leave 90ms ease-in both; }
::view-transition-new(root) { animation: mdx-enter 240ms 70ms cubic-bezier(0.2, 0, 0, 1) both; }
::view-transition-group(mdx-here) { animation-duration: 280ms; animation-timing-function: cubic-bezier(0.2, 0, 0, 1); }
@keyframes mdx-leave { to { opacity: 0; } }
@keyframes mdx-enter { from { opacity: 0; transform: translateY(10px); } }
`;

let styled: HTMLStyleElement | undefined;

/** Hold each page navigated to until the browser has a picture of the one it replaces, and animate between them. */
export function transitions(mdx: Mdx) {
  const { router } = mdx;

  /** Settles as the page is on screen, or is given up for another. */
  const landed = (page: Compiled) =>
    new Promise<void>((resolve) => {
      const done = () => void setTimeout(resolve);

      if (!router.is.navigating) return done();

      page.set(null, done);
      router.set('navigating', () => {
        done();
        return null;
      });
    });

  STAGES.set(mdx.is, (page) => {
    if (
      !router.is.navigating ||
      !document.startViewTransition ||
      matchMedia('(prefers-reduced-motion: reduce)').matches
    )
      return;

    if (!styled) {
      styled = document.createElement('style');
      styled.textContent = LOOK;
      document.head.append(styled);
    }

    return new Promise<void>((open) => {
      const { ready } = document.startViewTransition(() => {
        open();
        return landed(page);
      });

      ready.catch(() => {});
    });
  });
}
