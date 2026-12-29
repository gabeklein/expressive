/** On `#root`, the path it was rendered for at build. On an element in the head, that the render put it there. */
export const PRERENDERED = "data-prerender";

/** On `#root`, the route modules its render used. */
export const LOADED = "data-prerender-load";

/** On a prerendered root: the `index.html` head tags the page replaced, for when it leaves. */
export const REPLACED = "data-prerender-head";
