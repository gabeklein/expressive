import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { Docs, Mdx, Prose, Theme } from '@expressive/mdx';
import mdx from '@expressive/mdx/vite';

assert(Docs.prototype instanceof Prose && Prose.prototype instanceof Mdx);
assert.equal(typeof Theme.use(), 'function');

const root = mkdtempSync(join(tmpdir(), 'mdx-'));
const file = join(root, 'app/guide.mdx');
const source = '---\ntitle: Guide\n---\n\n## Start\n\nHello\n';

mkdirSync(join(root, 'app'));
writeFileSync(file, source);

const plugin = mdx();

plugin.config({}, { mode: 'production' });
plugin.configResolved({ command: 'build', root });

const { code } = await plugin.transform.call({}, source, file);
const documents = plugin.load.call({ addWatchFile() {} }, plugin.resolveId('virtual:expressive-mdx/documents'));

assert.match(code, /export default function MDXPage/);
assert.match(documents, /"path":"\/guide".*"heading":"Start","text":"Hello"/);

console.log('mdx: a page compiles and is indexed');
