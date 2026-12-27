import '@examples/global.css';

import { render } from '@expressive/dom';
import { jsx } from '@expressive/dom/jsx-runtime';
import { loadFrame } from '@examples/pages';

const load = loadFrame();

// Routing examples expect to start at `/`, as they would in an app of their own.
history.replaceState(null, '', '/');

const { default: Example } = await load();

render(jsx(Example, {}), document.getElementById('root')!);
