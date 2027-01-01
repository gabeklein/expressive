import '@expressive/inspect/install';

const FRAMES = import.meta.glob('./frame.*.ts');
const HOST = import.meta.env.MODE == 'dom' ? 'dom' : 'react';

const alone = new URLSearchParams(location.search).has('page');

if (window == window.top && !alone) {
  const { createElement, render } = await import('@expressive/dom');
  const { default: Shell } = await import('./Shell');

  render(createElement(Shell, null), document.getElementById('root')!);
} else {
  // Centers example content; the shell opts out, and sets the frame's theme itself.
  document.body.classList.add('example');

  await FRAMES[`./frame.${HOST}.ts`]();

  // The shell hides this frame until it has painted, so a load never flashes white.
  requestAnimationFrame(() =>
    requestAnimationFrame(() => parent.postMessage('example:ready', '*'))
  );
}
