import assert from 'node:assert/strict';
import '@expressive/spy/install';
import Model from '@expressive/mvc';
import { find, journal } from '@expressive/spy';
import { inspect } from '@expressive/spy/bridge';
import vite from '@expressive/spy/vite';
import { handle } from '@expressive/spy/http';

class Composer extends Model {
  draft = '';
  submit(text) { this.draft = text }
}

const composer = Composer.new();
const page = { evaluate: async (fn, arg) => fn(arg) };
const api = inspect(page);

assert.equal(typeof globalThis.__EXPRESSIVE_INSPECT__, 'object');
assert.equal(await api.get('Composer.draft'), '');

const frames = await find('Composer').act((s) => s.submit('hi'));

assert.equal(frames[0].events[0].key, 'draft');
assert.equal(composer.draft, 'hi');
assert.equal(journal.record().level, 'off');
assert.equal(vite().name, 'expressive-spy');

const served = await handle(new Request('http://localhost/__inspect', { method: 'POST', body: '["get", "Composer.draft"]' }), { ip: '127.0.0.1' });

assert.equal(served.status, 200);
assert.equal(await served.json(), 'hi');

console.log('inspect: install + act + bridge + vite + http ok');
