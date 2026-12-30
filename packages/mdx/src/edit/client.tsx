import { render } from '@expressive/web';

import type { Hot } from './connection';
import { Editor } from './editor';
import { css } from './styles';

/** Adds the editor to the page. */
export function start(hot: Hot) {
  const style = document.createElement('style');

  style.textContent = css;
  document.head.append(style);
  render(
    <Editor hot={hot} />,
    document.body.appendChild(document.createElement('div'))
  );
}
