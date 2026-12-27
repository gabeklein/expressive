import assert from 'node:assert/strict';
import * as dev from '@expressive/dev';
import { jsx } from '@expressive/dev/jsx-runtime';
import * as web from '@expressive/web';
import * as runtime from '@expressive/web/jsx-runtime';

const { config, env, ...pages } = dev;

assert.deepEqual({ ...web }, pages);
assert.equal(runtime.jsx, jsx);

console.log("web: shares dev's page names and JSX runtime");
