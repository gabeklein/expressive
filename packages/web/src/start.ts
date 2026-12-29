import { hydrate, render } from "@expressive/dom";
import { jsx } from "@expressive/dom/jsx-runtime";
import type { Component } from "@expressive/mvc";

import { LOADED, PRERENDERED, REPLACED } from "./marks";

/** Start an app in `#root` - taking over what was rendered there at build for this path, once `preload` has the modules it used. */
export function start(App: () => Component.Node, preload?: (files: string[]) => Promise<unknown>) {
  const el = document.getElementById("root");

  if (!el) throw new Error("Missing #root element");

  const adopt = el.getAttribute(PRERENDERED) === location.pathname.replace(/(.)\/$/, "$1");
  const files = listed(el.getAttribute(LOADED));
  const replaced = el.getAttribute(REPLACED);

  el.removeAttribute(LOADED);
  el.removeAttribute(REPLACED);

  for (const node of document.querySelectorAll(`[${PRERENDERED}]`))
    if (adopt || node === el) node.removeAttribute(PRERENDERED);
    else node.remove();

  const run = () => {
    if (replaced) document.head.insertAdjacentHTML("beforeend", replaced);

    (adopt ? hydrate : render)(jsx(App, {}), el);
  };

  if (adopt && preload) void preload(files).then(run);
  else run();
}

function listed(files: string | null): string[] {
  try {
    return JSON.parse(files ?? "[]");
  } catch {
    return [];
  }
}
