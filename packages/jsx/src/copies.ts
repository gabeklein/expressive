const COPIES = Symbol.for('@expressive/jsx');
let announced = false;

function announce() {
  if (announced) return;

  const copies = ((globalThis as { [COPIES]?: string[] })[COPIES] ||= []);

  // Not `import.meta`, a syntax error where a bundler evaluates packages as scripts.
  const here = String(String(Error().stack).match(/\S+?(?=(\?\S*)?:\d+:\d+)/)?.[0]);

  announced = true;

  if (copies.includes(here)) return;

  copies.push(here);

  if (copies.length == 2)
    console.error(
      '@expressive/jsx is loaded more than once - each copy renders and styles on its own, so styles from one are lost in the other. ' +
      'Dedupe it: one version, and no separate pre-bundle (Vite optimizeDeps).'
    );
}

export { announce };
