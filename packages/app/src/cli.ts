#!/usr/bin/env node
import { main } from '@expressive/cli';
import { Dev } from '@expressive/dev/command';

import { App } from './app';
import { declared } from './declared';

if (declared()) Dev.for(App);

export default main(import.meta, Dev, { as: 'expressive', name: 'dev' });
