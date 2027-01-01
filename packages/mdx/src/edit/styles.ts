export const css = `
[data-mdx-editing] :is(p, h1, h2, h3, h4, h5, h6, li, td, th, dt, dd, figcaption):has(mdx-text)::selection,
[data-mdx-editing] :is(p, h1, h2, h3, h4, h5, h6, li, td, th, dt, dd, figcaption):has(mdx-text) *::selection { background: transparent; }

[data-mdx-highlights] {
  position: absolute;
  top: 0;
  left: 0;
  width: 1px;
  height: 1px;
  overflow: visible;
  pointer-events: none;
}

[data-mdx-highlights='stuck'] { z-index: 2147482000; }
[data-mdx-highlights] path { stroke-width: 1; }
[data-mdx-highlights] [data-kind='selection'] { fill: light-dark(rgb(0 122 255 / 20%), rgb(10 132 255 / 28%)); stroke: light-dark(rgb(0 122 255 / 28%), rgb(10 132 255 / 50%)); }
[data-mdx-highlights] [data-kind='ins'] { fill: light-dark(rgb(26 127 55 / 16%), rgb(63 185 80 / 20%)); stroke: light-dark(rgb(26 127 55 / 45%), rgb(63 185 80 / 50%)); }
[data-mdx-highlights] [data-kind='del'] { fill: light-dark(rgb(207 34 46 / 12%), rgb(255 123 114 / 18%)); stroke: light-dark(rgb(207 34 46 / 38%), rgb(255 123 114 / 45%)); }

mdx-ins, mdx-del { padding-inline: 3px; -webkit-box-decoration-break: clone; box-decoration-break: clone; }
mdx-del { text-decoration: line-through; text-decoration-color: light-dark(rgb(207 34 46 / 60%), rgb(255 123 114 / 60%)); }

[data-mdx-change] { margin: 12px 0; padding: 1px 14px; border: 1px solid; border-radius: 8px; }
[data-mdx-change='ins'] { border-color: light-dark(rgb(26 127 55 / 45%), rgb(63 185 80 / 50%)); background: light-dark(rgb(26 127 55 / 9%), rgb(63 185 80 / 10%)); }
[data-mdx-change='del'] { border-color: light-dark(rgb(207 34 46 / 38%), rgb(255 123 114 / 45%)); background: light-dark(rgb(207 34 46 / 7%), rgb(255 123 114 / 9%)); }
[data-mdx-change='del'] > * { opacity: .7; }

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

[data-mdx-editor] :is([data-popover], [data-bar], [data-menu], button[data-plus]) {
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
[data-mdx-editor] :is([data-line], [data-span]) { height: 4px; translate: 0 -50%; border-radius: 2px; background: var(--fill); }
[data-mdx-editor] [data-line] { left: 0; right: 0; }
[data-mdx-editor] [data-span] { background: var(--tint); }
[data-mdx-editor] [data-stop] { width: 5px; height: 5px; translate: -50% -50%; border-radius: 50%; background: light-dark(#fff, #d8d8dc); box-shadow: 0 0 0 .5px var(--soft); }
[data-mdx-editor] [data-stop='commit'] { box-sizing: border-box; width: 8px; height: 8px; border: 1.5px solid var(--soft); background: light-dark(#fff, #2c2c2e); box-shadow: none; }
[data-mdx-editor] [data-stop='undone'] { opacity: .5; }
[data-mdx-editor] [data-dense] [data-stop]:not([data-stop='saved'], [data-stop='commit']) { visibility: hidden; }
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

[data-mdx-editor] button[data-handle='from'] { top: calc(50% + 11px); width: 12px; height: 12px; border-radius: 2px 50% 50%; rotate: 45deg; background: var(--tint); z-index: 1; }
[data-mdx-editor] button[data-handle='to']:hover { background: #fff; }
[data-mdx-editor] button[data-handle='from']:hover { background: var(--tint); }
[data-mdx-editor] button[data-handle]:active { opacity: 1; }
[data-mdx-editor] [data-handle]::before { content: ''; position: absolute; inset: -5px -7px; }
[data-mdx-editor] [data-handle='from']::before { inset: 0 -5px -5px 0; }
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

[data-mdx-editor] [data-bar]:has([data-changes]) { width: 640px; }
[data-mdx-editor] [data-changes] ~ [data-tools] [data-tip] { display: none; }

[data-mdx-editor] [data-changes] {
  display: grid;
  grid-template-columns: 1fr auto 1fr auto;
  align-items: center;
  gap: 12px;
  margin: 3px 3px 5px;
  padding: 0 0 6px 10px;
  border-bottom: .5px solid var(--line);
}

[data-mdx-editor] [data-caption] { min-width: 0; }
[data-mdx-editor] [data-caption]:nth-of-type(2) { text-align: end; }
[data-mdx-editor] [data-caption] :is(b, small) { display: block; min-height: 1.35em; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
[data-mdx-editor] [data-caption] b { font-weight: 600; }
[data-mdx-editor] [data-caption] small { color: var(--soft); font-size: 11px; font-variant-numeric: tabular-nums; }
[data-mdx-editor] [data-changes] output { max-width: 200px; padding: 3px 10px; border-radius: 10px; background: var(--fill); font-variant-numeric: tabular-nums; }
[data-mdx-editor] [data-changes] button { padding: 0 10px; }

[data-mdx-editor] :focus-visible { outline: 2px solid var(--tint); outline-offset: 1px; }

[data-mdx-editor] button[data-plus] {
  z-index: 2147482999;
  min-width: 26px;
  width: 26px;
  height: 26px;
  padding: 0;
  border-radius: 8px;
  color: var(--soft);
  visibility: hidden;
}

[data-mdx-editor] button[data-plus][data-open] { visibility: visible; }
[data-mdx-editor] button[data-plus]:is(:hover, [aria-expanded='true']) { color: var(--tint); background: light-dark(#fff, #3a3a3d); }
[data-mdx-editor] button[aria-expanded='true'] { color: var(--tint); }

[data-mdx-editor] [data-menu] { box-sizing: border-box; width: 260px; padding: 6px; border-radius: 13px; user-select: none; }
[data-mdx-editor] [data-menu]:has(form) { width: min(520px, calc(100vw - 16px)); }
[data-mdx-editor] [data-menu] p { margin: 8px 10px; color: var(--soft); }
[data-mdx-editor] [data-menu] > input[role] { box-sizing: border-box; width: 100%; }
[data-mdx-editor] [data-menu] [role='listbox'] { max-height: min(300px, 40vh); margin-top: 6px; overflow-y: auto; overscroll-behavior: contain; }
[data-mdx-editor] [data-menu] [role='option'] { display: flex; align-items: center; gap: 10px; height: 34px; padding: 0 10px; border-radius: 9px; cursor: default; }
[data-mdx-editor] [data-menu] [aria-selected='true'] { background: var(--tint); color: #fff; }
[data-mdx-editor] [data-menu] form { display: grid; gap: 6px; }
[data-mdx-editor] [data-menu] [data-tools] { display: flex; justify-content: space-between; }

[data-mdx-editor] [data-menu] textarea {
  box-sizing: border-box;
  width: 100%;
  padding: 10px;
  border: 0;
  border-radius: 9px;
  outline: none;
  background: var(--fill);
  color: inherit;
  font: 12px/1.5 ui-monospace, SFMono-Regular, Menlo, monospace;
  resize: vertical;
  tab-size: 2;
}

[data-mdx-editor] :is([data-popover], [data-menu]) input {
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
