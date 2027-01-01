export const css = `
[contenteditable='plaintext-only']:has(mdx-text) {
  outline: none;
  border-radius: 6px;
  background: light-dark(rgb(0 122 255 / 5%), rgb(10 132 255 / 9%));
  box-shadow: 0 0 0 6px light-dark(rgb(0 122 255 / 5%), rgb(10 132 255 / 9%));
  caret-color: light-dark(#007aff, #0a84ff);
  cursor: text;
}

[contenteditable='plaintext-only']:has(mdx-text) [contenteditable='false'] {
  opacity: .5;
  cursor: default;
}

[data-mdx-editing] mdx-text { cursor: text; }

[data-mdx-editing] :is(p, h1, h2, h3, h4, h5, h6, li, td, th, dt, dd, figcaption):has(mdx-text):hover:not([contenteditable], :has(:is(p, li):hover)) {
  border-radius: 6px;
  outline: 1.5px solid light-dark(rgb(0 122 255 / 35%), rgb(10 132 255 / 45%));
  outline-offset: 5px;
}

[data-mdx-editor] {
  --tint: light-dark(#007aff, #0a84ff);
  --ink: light-dark(#1d1d1f, #f5f5f7);
  --soft: light-dark(rgb(0 0 0 / 50%), rgb(255 255 255 / 55%));
  --fill: light-dark(rgb(0 0 0 / 6%), rgb(255 255 255 / 10%));
  --line: light-dark(rgb(0 0 0 / 9%), rgb(255 255 255 / 12%));
  color: var(--ink);
  font: 13px/1.4 -apple-system, BlinkMacSystemFont, 'Segoe UI', system-ui, sans-serif;
}

[data-mdx-editor] :is([data-popover], [data-bar]) {
  position: fixed;
  z-index: 2147483000;
  background: light-dark(rgb(255 255 255 / 78%), rgb(40 40 43 / 74%));
  backdrop-filter: blur(28px) saturate(180%);
  box-shadow: 0 0 0 .5px var(--line), 0 1px 2px rgb(0 0 0 / 6%), 0 12px 36px light-dark(rgb(0 0 0 / 14%), rgb(0 0 0 / 45%));
}

[data-mdx-editor] [data-popover], [data-mdx-editor] [data-bar] { padding: 5px; user-select: none; }
[data-mdx-editor] [data-popover] :is([data-tools], form), [data-mdx-editor] [data-bar] [data-tools] { display: flex; align-items: center; gap: 2px; }

[data-mdx-editor] [data-popover] {
  left: 0;
  top: 0;
  width: max-content;
  border-radius: 13px;
  transform-origin: 50% 100%;
  opacity: 0;
  scale: .94;
  visibility: hidden;
  pointer-events: none;
  transition: opacity .12s, scale .18s cubic-bezier(.2, .9, .3, 1.2), visibility 0s .12s;
}

[data-mdx-editor] [data-popover][data-below] { transform-origin: 50% 0; }
[data-mdx-editor] [data-popover][data-open] { opacity: 1; scale: 1; visibility: visible; pointer-events: auto; transition-delay: 0s; }

[data-mdx-editor] [data-bar] {
  left: 50%;
  bottom: 28px;
  translate: -50% 0;
  box-sizing: border-box;
  width: max-content;
  max-width: calc(100vw - 16px);
  border-radius: 14px;
  touch-action: none;
}

[data-mdx-editor] [data-bar] p { margin: 4px 8px 8px; max-width: 300px; color: var(--soft); white-space: pre-line; }
[data-mdx-editor] [data-bar] i { width: 1px; height: 18px; margin: 0 5px; background: var(--line); }
[data-mdx-editor] [data-bar] [data-grip] { width: 4px; height: 18px; margin: 0 6px 0 5px; border-radius: 2px; background: var(--line); cursor: grab; }
[data-mdx-editor] [data-bar]:active [data-grip] { cursor: grabbing; }
[data-mdx-editor] button[data-enter] { gap: 5px; padding: 0 10px 0 6px; font-weight: 550; }

[data-mdx-editor] button {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 32px;
  height: 32px;
  padding: 0 6px;
  border: 0;
  border-radius: 9px;
  background: none;
  color: inherit;
  font: inherit;
  cursor: default;
  transition: background .12s, opacity .12s;
}

[data-mdx-editor] button:hover:not(:disabled) { background: var(--fill); }
[data-mdx-editor] button:active:not(:disabled) { opacity: .7; }
[data-mdx-editor] button:disabled { opacity: .3; }
[data-mdx-editor] button[aria-pressed='true'] { background: color-mix(in srgb, var(--tint) 16%, transparent); color: var(--tint); }
[data-mdx-editor] button[data-primary] { padding: 0 14px; margin-left: 4px; background: var(--tint); color: #fff; font-weight: 600; }
[data-mdx-editor] button[data-primary]:hover:not(:disabled) { background: color-mix(in srgb, var(--tint) 88%, #000); }
[data-mdx-editor] button[data-primary]:disabled { background: var(--fill); color: inherit; }
[data-mdx-editor] [data-track] { position: relative; flex: 1 1 auto; width: 180px; min-width: 60px; height: 32px; margin: 0 14px; touch-action: none; }
[data-mdx-editor] [data-track] > * { position: absolute; top: 50%; }
[data-mdx-editor] :is([data-line], [data-past]) { height: 4px; translate: 0 -50%; border-radius: 2px; background: var(--fill); }
[data-mdx-editor] [data-line] { left: 0; right: 0; }
[data-mdx-editor] [data-past] { background: var(--tint); }
[data-mdx-editor] [data-stop] { width: 5px; height: 5px; translate: -50% -50%; border-radius: 50%; background: light-dark(#fff, #d8d8dc); box-shadow: 0 0 0 .5px var(--soft); }
[data-mdx-editor] [data-stop='undone'] { opacity: .5; }
[data-mdx-editor] [data-dense] [data-stop]:not([data-stop='saved']) { visibility: hidden; }
[data-mdx-editor] [data-stop='saved'] { width: 3px; height: 14px; border-radius: 2px; background: light-dark(#1a7f37, #3fb950); box-shadow: none; }

[data-mdx-editor] button[data-handle] {
  min-width: 0;
  width: 14px;
  height: 22px;
  padding: 0;
  border-radius: 7px;
  translate: -50% -50%;
  background: #fff;
  box-shadow: 0 0 0 .5px rgb(0 0 0 / 14%), 0 2px 6px rgb(0 0 0 / 26%);
  cursor: ew-resize;
  transition: scale .15s;
}

[data-mdx-editor] button[data-handle]:hover { background: #fff; }
[data-mdx-editor] button[data-handle]:active { opacity: 1; }
[data-mdx-editor] [data-handle]::before { content: ''; position: absolute; inset: -5px -7px; }
[data-mdx-editor] [data-handle][data-held] { scale: 1.12; }

[data-mdx-editor] [data-tip] {
  position: absolute;
  bottom: calc(100% + 12px);
  padding: 5px 10px;
  border-radius: 9px;
  background: light-dark(#fff, #3a3a3d);
  box-shadow: 0 0 0 .5px var(--line), 0 6px 20px rgb(0 0 0 / 20%);
  color: var(--ink);
  font-weight: 550;
  text-align: center;
  white-space: nowrap;
  pointer-events: none;
  opacity: 0;
  transition: opacity .12s;
}

[data-mdx-editor] [data-tip] small { display: block; color: var(--soft); font-size: 11px; font-weight: 400; }
[data-mdx-editor] :is([data-handle]:hover, [data-handle]:focus-visible, [data-held]) > [data-tip] { opacity: 1; }

[data-mdx-editor] :focus-visible { outline: 2px solid var(--tint); outline-offset: 1px; }

[data-mdx-editor] [data-popover] input {
  width: 260px;
  height: 32px;
  padding: 0 10px;
  border: 0;
  border-radius: 9px;
  outline: none;
  background: var(--fill);
  color: inherit;
  font: inherit;
}

@media (prefers-reduced-motion: reduce) {
  [data-mdx-editor] [data-popover] { transition: none; }
}
`;
