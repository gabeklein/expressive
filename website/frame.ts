import '@examples/global.css';
import './frame.css';

import { render } from '@expressive/web';
import { jsx } from '@expressive/web/jsx-runtime';
import { loadFrame } from '@examples/pages';

const load = loadFrame();

// Routing examples expect to start at `/`, as they would in an app of their own.
history.replaceState(null, '', '/');

const { default: Example } = await load();

render(jsx(Example, {}), document.getElementById('root')!);
