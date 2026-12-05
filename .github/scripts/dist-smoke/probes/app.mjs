import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { expressive } = require('@expressive/app/webpack');

let loaderPath;
const rule = new Proxy({}, { get: (_, key) => (value) => (key == 'loader' && (loaderPath = value), rule) });

expressive({
  chainWebpack: (apply) => apply({ resolve: { extensions: { prepend() {} } }, module: rule }, { hmr: true })
});

const loader = require(loaderPath).default;
let output;

loader.call(
  { hot: true, rootContext: process.cwd(), resourcePath: `${process.cwd()}/app/app.js`, callback: (_, source) => (output = source) },
  'export class App {}'
);

assert.match(output, /__accept\("\/app\/app\.js", \{ App \}\)/);

console.log('app: webpack hot loader ok');
