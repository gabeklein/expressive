import '@examples/global.css';
import '@expressive/react';

import { loadFrame } from '@examples/pages';
import { createRoot } from 'react-dom/client';

const load = loadFrame();

// Routing examples expect to start at `/`, as they would in an app of their own.
history.replaceState(null, '', '/');

const { default: Example } = await load();

createRoot(document.getElementById('root')!).render(<Example />);
