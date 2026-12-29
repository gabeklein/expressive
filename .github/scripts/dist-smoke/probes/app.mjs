import assert from 'node:assert/strict';
import * as app from '@expressive/app';
import * as dev from '@expressive/dev';
import handler from '@expressive/app/fetch';
import * as jsx from '@expressive/app/jsx-runtime';
import { compose } from '@expressive/app/server';
import { expressive } from '@expressive/app/vite';

for (const [name, value] of Object.entries({ 'app.fetch': handler.fetch, 'jsx.jsx': jsx.jsx, compose, style: app.style, Portal: app.Portal }))
  assert.equal(typeof value, 'function', name + ' is not exported by the built dist');

for (const name of ['Route', 'Router', 'NotFound', 'Redirect', 'env']) assert.equal(app[name], dev[name], `${name} is not @expressive/dev's own`);

const names = expressive().map(plugin => plugin.name);

assert.deepEqual(names, ['expressive', '@expressive/app:native', '@expressive/app:hot']);

console.log('app: server and vite entries load without NativeScript');
