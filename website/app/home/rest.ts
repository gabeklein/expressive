/** Calls back each time scrolling pauses, until what it returns is called. */
export function rest(then: () => void) {
  let timer = 0;

  const scroll = () => {
    clearTimeout(timer);
    timer = window.setTimeout(then, 150);
  };

  addEventListener('scroll', scroll, { passive: true });

  return () => {
    removeEventListener('scroll', scroll);
    clearTimeout(timer);
  };
}
