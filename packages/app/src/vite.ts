import { expressive as host } from '@expressive/dev/vite';

import { App } from './app';

/** The app as Vite plugins - the first is the host, with its `api`. */
export const expressive = () => host(App);
