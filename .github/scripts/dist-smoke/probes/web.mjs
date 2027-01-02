import assert from 'node:assert/strict';
import * as dev from '@expressive/dev';
import * as web from '@expressive/web';
import { Root, start } from '@expressive/web/client';
import app from '@expressive/web/fetch';
import * as jsx from '@expressive/web/jsx-runtime';
import handler from '@expressive/web/node';
import { render } from '@expressive/web/render';
import { compose } from '@expressive/web/server';
import { expressive, runBuild } from '@expressive/web/vite';

for (const [name, value] of Object.entries({ Root, start, 'app.fetch': app.fetch, 'jsx.jsx': jsx.jsx, handler, render, compose, runBuild, Link: web.Link, style: web.style }))
  assert.equal(typeof value, 'function', name + ' is not exported by the built dist');

for (const name of Object.keys(dev)) assert.equal(web[name], dev[name], `${name} is not @expressive/dev's own`);

const names = expressive().map(plugin => plugin.name);

assert.deepEqual(names, ['expressive', 'expressive:compiled', 'expressive:html', 'expressive:images', '@expressive/dom:hot', 'expressive:server-hot']);

console.log('web: one install carries pages, server and vite entries');
