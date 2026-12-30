import { cpSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { createServer } from 'node:net';

import { Browser, CHROME, until } from './chrome';

if (!await Bun.file(CHROME).exists()) {
  console.log(`No Chrome at ${CHROME} - set CHROME to run the edit probe.`);
  process.exit(0);
}

const HERE = resolve('.edit-probe', String(process.pid));
const FILE = join(HERE, 'app/(docs)/index.mdx');

rmSync(HERE, { recursive: true, force: true });
cpSync(resolve('.github/scripts/edit-probe'), HERE, { recursive: true });

const port = await new Promise<number>((done) => {
  const server = createServer().listen(0, () => {
    const { port } = server.address() as { port: number };
    server.close(() => done(port));
  });
});
const profile = `${HERE}-chrome`;
const app = Bun.spawn(['node', resolve('packages/web/dist/cli.js'), 'dev'], { cwd: HERE, env: { ...process.env, EDIT_ORIGIN: 'https://edit.example', __VITE_ADDITIONAL_SERVER_ALLOWED_HOSTS: '.example', PORT: String(port), VITE_CONFIG_NATIVE_IGNORE_WARNING: "true" }, stdout: 'pipe', stderr: 'pipe' });
const browser = new Browser();
const read = () => readFileSync(FILE, 'utf8');
let failed = 0;

async function test(name: string, run: () => Promise<void>) {
  if (process.env.ONLY && !new RegExp(process.env.ONLY).test(name)) return;
  try {
    await run();
    console.log(`ok    ${name}`);
  } catch (error) {
    failed++;
    if (process.env.DEBUG) console.log(await browser.eval(`JSON.stringify([document.querySelector('[data-bar]')?.textContent, String(getSelection()), document.activeElement.outerHTML.slice(0, 200), window.trace])`));
    console.log(`FAIL  ${name}\n      ${error instanceof Error ? error.message : error}`);
    await browser.eval(`document.activeElement.blur?.(); document.body.click()`);
  }
}

function equal(actual: unknown, expected: unknown) {
  if (actual !== expected) throw new Error(`got ${JSON.stringify(actual)}, not ${JSON.stringify(expected)}`);
}

const RUN = (text: string) => `[...document.querySelectorAll('mdx-text')].find(x => x.textContent.includes(${JSON.stringify(text)}))`;

async function click(text: string, modifiers = 0, side = 'right') {
  const at = await until(() => browser.eval(`(() => { const el = ${RUN(text)}; if (!el) return; el.scrollIntoView({ block: 'center', behavior: 'instant' }); const r = [...el.getClientRects()].at(-1); return { x: ${side == 'right' ? 'r.right - 1' : 'r.left + r.width / 2'}, y: r.top + r.height / 2 }; })()`));
  for (const type of ['mousePressed', 'mouseReleased']) await browser.send('Input.dispatchMouseEvent', { type, ...at, button: 'left', clickCount: 1, modifiers });
}

async function key(key: string, code = key, windowsVirtualKeyCode = 0, modifiers = 0) {
  for (const type of ['rawKeyDown', 'keyUp']) await browser.send('Input.dispatchKeyEvent', { type, key, code, windowsVirtualKeyCode, modifiers });
}

const type = async (text: string, pause = 0) => {
  for (const key of text) {
    await browser.send('Input.dispatchKeyEvent', { type: 'keyDown', key, text: key });
    await browser.send('Input.dispatchKeyEvent', { type: 'keyUp', key });
    await Bun.sleep(pause);
  }
};
const end = (text: string) => browser.eval(`getSelection().collapse(${RUN(text)}.firstChild, ${RUN(text)}.textContent.length)`);
const enter = async () => {
  await browser.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, text: '\r' });
  await browser.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 });
};
const escape = () => key('Escape', 'Escape', 27);
const press = (letter: string, shift = false) => key(shift ? letter.toUpperCase() : letter, `Key${letter.toUpperCase()}`, letter.toUpperCase().charCodeAt(0), shift ? 12 : 4);
const message = () => browser.eval(`document.querySelector('[data-bar] p')?.textContent ?? ''`);
const popover = () => browser.eval(`getComputedStyle(document.querySelector('[data-popover]')).visibility`);
const isClean = () => until(() => browser.eval(`document.querySelector('[data-bar] [data-primary]')?.disabled`));
const shows = (html: string) => until(async () => (await body()).includes(html)).catch(async () => { throw new Error(`page lacks ${html}: ${(await body()).replace(/\n/g, ' ').slice(75, 700)}`); });
/** The page's markup without the editor's wrappers, attributes and comments. */
const body = () => browser.eval(`document.querySelector('article, main').innerHTML.replace(/<!--.*?-->|<\\/?mdx-text[^>]*>/g, '').replace(/<(\\w+)( [^>]*?)?>/g, (_, tag, rest = '') => '<' + tag + (tag == 'a' ? (/ href="[^"]*"/.exec(rest) ?? [''])[0] : '') + '>')`) as Promise<string>;
/** Selects from the start of one text to the end of another. */
const select = (from: string, to = from) => browser.eval(`(() => {
  const point = (text, end) => { const el = ${'${'}''}[...document.querySelectorAll('mdx-text')].find(x => x.textContent.includes(text)); return [el.firstChild, el.textContent.indexOf(text) + (end ? text.length : 0)]; };
  getSelection().setBaseAndExtent(...point(${JSON.stringify(from)}, false), ...point(${JSON.stringify(to)}, true));
})()`.replace("${''}", ''));

async function saved(run: () => Promise<unknown>, from: string, to: string) {
  const before = read();
  if (!before.includes(from)) throw new Error(`fixture lacks ${from}`);
  await run();
  await Bun.sleep(50);
  equal(read(), before);
  await press('s');
  await until(async () => !['', before].includes(read()), 4000).catch(async () => { throw new Error(`never saved: ${await message()}`); });
  const line = (x: string) => x.split('\n').filter((x, i, all) => all.length != before.split('\n').length || x != before.split('\n')[i]).join('\n');
  equal(line(read()), line(before.replace(from, () => to)));
  await isClean();
  await escape();
}

const change = (find: string, typed: string, from: string, to: string) =>
  saved(async () => { await click(find); await end(find); await type(typed); }, from, to);
const format = (find: string, run: () => Promise<unknown>, from: string, to: string) =>
  saved(async () => { await click(find); await run(); }, from, to);

try {
  await until(async () => (await fetch(`http://localhost:${port}/docs`, { headers: { accept: "text/html" } })).ok, 12000);
  await browser.open(`http://localhost:${port}/docs`, profile);
  await until(() => browser.eval(`!!${RUN('Hold Command')}`), 15000);
  await browser.send('Emulation.setDeviceMetricsOverride', { width: 1400, height: 900, deviceScaleFactor: 1, mobile: false });
  await browser.eval(`window.kept = true`);

  await test('shows nothing until text is edited', async () => {
    await click('Hold Command', 0);
    equal(await browser.eval(`document.querySelectorAll('main [contenteditable]').length`), 0);
    equal(await browser.eval(`document.querySelector('[data-bar]').textContent`), 'Edit');
    equal(await popover(), 'hidden');
  });

  await test('command-click edits one block, but not its component or expression', async () => {
    await click('Hold Command', 4);
    equal(await browser.eval(`[...document.querySelectorAll('[contenteditable=plaintext-only]')].map(x => x.tagName).join()`), 'P');
    equal(await browser.eval(`document.querySelector('mark').isContentEditable`), false);
    await until(() => browser.eval(`!!document.querySelector('[data-bar] [data-primary]')`));
    equal(await popover(), 'hidden');
    await escape();
    equal(await browser.eval(`document.querySelectorAll('main [contenteditable]').length`), 0);
  });

  const editing = () => browser.eval(`document.querySelector('[contenteditable=plaintext-only]')?.textContent.slice(0, 12) ?? ''`);

  await test('edit mode: one click edits any text, and another moves on', async () => {
    equal(await browser.eval(`document.documentElement.hasAttribute('data-mdx-editing')`), true);
    await click('A quote that', 0);
    equal(await editing(), 'A quote that');
    await click('first cell', 0);
    equal(await editing(), 'first cell');
    await click('link', 0);
    equal(await editing(), 'Hold Command');
    equal(await browser.eval('location.pathname'), '/docs');
  });

  await test('edit mode: escape leaves the text, then the mode', async () => {
    await escape();
    equal(await editing(), '');
    equal(await browser.eval(`document.documentElement.hasAttribute('data-mdx-editing')`), true);
    await escape();
    equal(await browser.eval(`document.documentElement.hasAttribute('data-mdx-editing')`), false);
    await click('A quote that', 0);
    equal(await editing(), '');
    await browser.eval(`document.querySelector('[data-enter]').click()`);
    await click('A quote that', 0);
    equal(await editing(), 'A quote that');
    await escape();
  });

  await test('edit mode: other controls and pages work, and it stays on', async () => {
    await browser.eval(`document.querySelector('a[href="/docs/second"]').click()`);
    await until(() => browser.eval(`!!${RUN('brought you here')}`));
    await Bun.sleep(1000);
    await click('brought you here', 0);
    await until(async () => (await editing()) != '');
    await escape();
    await browser.eval('history.back()');
    await until(() => browser.eval(`!!${RUN('Hold Command')}`));
    await Bun.sleep(1000);
  });

  await test('popover: follows what is selected, without taking the focus', async () => {
    const rects = () => browser.eval(`(() => { const p = document.querySelector('[data-popover]').getBoundingClientRect(), s = getSelection().getRangeAt(0).getBoundingClientRect(); return { gap: Math.round(s.top - p.bottom), below: Math.round(p.top - s.bottom), off: Math.round(Math.abs((p.left + p.right - s.left - s.right) / 2)), focus: document.activeElement.isContentEditable }; })()`);
    await click('A quote that', 0);
    await until(async () => (await popover()) == 'hidden');
    await select('quote');
    await until(async () => (await popover()) == 'visible');
    await Bun.sleep(300);
    equal(JSON.stringify(await rects()), JSON.stringify({ ...(await rects()), gap: 10, off: 0, focus: true }));
    await browser.eval(`scrollBy({ top: ${RUN('A quote that')}.getBoundingClientRect().top - 20, behavior: 'instant' })`);
    await Bun.sleep(300);
    const { below, gap } = await rects();
    if (below != 10 && gap != 10) throw new Error(`popover is off: ${below} below, ${gap} above`);
    await escape();
    await until(async () => (await popover()) == 'hidden');
  });

  await test('popover: shows on a link, which command-click still follows', async () => {
    await click('link', 0);
    await until(async () => (await popover()) == 'visible');
    equal(await browser.eval(`document.querySelector('[data-popover] [aria-pressed=true]').ariaLabel`), 'Link');
    await escape();
    await browser.eval(`${RUN('link')}.addEventListener('click', (event) => { window.followed = !event.defaultPrevented; event.preventDefault(); }, { once: true })`);
    await click('link', 4, 'middle');
    equal(await browser.eval('window.followed'), true);
    equal(await editing(), '');
  });

  await test('popover: a drag over text not yet being edited keeps the selection', async () => {
    const box = await browser.eval(`(() => { const el = ${RUN('An odd bullet')}; el.scrollIntoView({ block: 'center', behavior: 'instant' }); const r = document.createRange(); r.setStart(el.firstChild, 3); r.setEnd(el.firstChild, 6); const { left, right, top, height } = r.getBoundingClientRect(); return { left, right, y: top + height / 2 }; })()`);
    const mouse = (type: string, x: number) => browser.send('Input.dispatchMouseEvent', { type, x, y: box.y, button: 'left', buttons: type == 'mouseReleased' ? 0 : 1, clickCount: 1 });
    await mouse('mousePressed', box.left);
    await mouse('mouseMoved', box.right);
    await mouse('mouseReleased', box.right);
    await until(async () => (await popover()) == 'visible');
    equal(await browser.eval('getSelection().toString()'), 'odd');
    await escape();
  });

  await test('typing: only that text changes, and only on save', () => change('It has', 'now ', 'It has **', 'It has now **'));
  await test('typing: in bold', () => change('bold text', ' too', '**bold text**', '**bold text too**'));
  await test('typing: inline code', () => change('code', '()', '`code`', '`code()`'));
  await test('typing: link text, without following it', async () => {
    await change('link', 's', '[link]', '[links]');
    equal(await browser.eval('location.pathname'), '/docs');
  });
  await test('typing: a heading', () => change('A heading to', '!', 'to change', 'to change!'));
  await test('typing: a list item, keeping its spacing', () => change('Another, oddly', '!', '*   Another, oddly spaced', '*   Another, oddly spaced!'));
  await test('typing: beside escapes and entities', () => change('an entity', '!', '&amp; an entity.', '&amp; an entity.!'));
  await test('typing: a wrapped quote', () => change('A quote that', '!', 'second line.\n\n> [', 'second line.!\n\n> ['));
  await test('typing: an alert', () => change('A callout made', '!', 'from a quote.', 'from a quote.!'));
  await test('typing: a table cell, escaping a pipe', () => change('first cell', ' | x', 'first cell |', 'first cell \\| x |'));
  await test('typing: a block component', () => change('Text in a block', '!', 'block component.', 'block component.!'));
  await test('typing: harmless punctuation stays plain', () => change('Another, oddly', ' snake_case * 2', 'spaced!', 'spaced! snake_case * 2'));
  await test('typing: escapes what would be syntax', () => change('An odd bullet', ' <b> {x} *hi*', 'as written', 'as written \\<b\\> \\{x\\} \\*hi\\*'));
  await test('typing: edits text it escaped', () => change('An odd bullet', '?', '\\*hi\\*', '\\*hi\\*?'));
  await test('typing: an address becomes a link, without losing what follows', () => saved(async () => {
    await click('Addresses go');
    await end('Addresses go');
    for (const text of [' see https://a.dev', '/x', ' or', ' https://b.dev,', ' and on']) {
      await type(text);
      await Bun.sleep(230 + Math.random() * 60);
    }
    await type(' it goes');
    await shows('see <a href="https://a.dev/x">https://a.dev/x</a> or <a href="https://b.dev">https://b.dev</a>, and on it goes');
  }, 'Addresses go here:', 'Addresses go here: see https://a.dev/x or https://b.dev, and on it goes'));
  await test('typing: in an address already there', () => saved(async () => {
    await click('https://a.dev/x');
    await end('https://a.dev/x');
    await type('yz');
    await Bun.sleep(260);
    await type(' too');
    await shows('>https://a.dev/xyz</a> too or');
  }, 'https://a.dev/x or', 'https://a.dev/xyz too or'));
  await test('typing: pauses after a space', () => saved(async () => {
    await click('A quote that');
    await end('A quote that');
    await type(' ok ');
    await Bun.sleep(700);
    await type('then');
  }, 'second line.!', 'second line.! ok then'));
  await test('typing: backspace', () => saved(async () => {
    await click('A quote that');
    await end('A quote that');
    await browser.eval(`new MutationObserver(() => window.flashed = true).observe(document.querySelector('[data-popover]'), { attributes: true, attributeFilter: ['data-open'] })`);
    for (let i = 0; i < 5; i++) await key('Backspace', 'Backspace', 8);
    equal(await browser.eval('window.flashed'), undefined);
  }, 'ok then', 'ok'));

  await test('format: bold a selection', () => format('A callout made', async () => { await select('callout made'); await press('b'); await shows('A <strong>callout made</strong> from'); }, 'A callout made from', 'A **callout made** from'));
  await test('format: the selection stays, so again removes it', () => saved(async () => {
    await click('callout made');
    await select('callout made');
    await press('b');
    await shows('A callout made from');
    await press('i');
    await shows('A <em>callout made</em> from');
  }, 'A **callout made** from', 'A *callout made* from'));
  await test('format: the word at the caret', () => format('over two lines', async () => {
    await browser.eval(`getSelection().collapse(${RUN('over two')}.firstChild, ${RUN('over two')}.textContent.indexOf('two') + 1)`);
    await press('x', true);
    await shows('over <del>two</del> lines');
  }, 'over two lines', 'over ~~two~~ lines'));
  await test('format: across bold, a link and code', () => format('Hold Command', async () => {
    await select('now ', 'code()');
    await press('i');
    await shows('<em>now <strong>bold text too</strong>, a <a href="/docs/second">links</a>, <code>code()</code></em>');
  }, 'now **bold text too**, a [links](/docs/second), `code()`,', '*now **bold text too**, a [links](/docs/second), `code()`*,'));
  await test('format: bolds plain text beside bold as one', () => format('bold text too', async () => {
    await select(', a ', ', a ');
    await press('b');
    await shows('too, a</strong>');
  }, '**bold text too**, a ', '**bold text too, a** '));
  await test('format: code holding syntax', () => format('An odd bullet', async () => {
    await select('<b> {x} *hi*');
    await press('e');
    await shows('<code>&lt;b&gt; {x} *hi*</code>?');
  }, '\\<b\\> \\{x\\} \\*hi\\*?', '`<b> {x} *hi*`?'));
  await test('format: and back to text', () => format('An odd bullet', async () => {
    await select('<b> {x} *hi*');
    await press('e');
    await shows('written &lt;b&gt; {x} *hi*?');
  }, '`<b> {x} *hi*`?', '\\<b\\> \\{x\\} \\*hi\\*?'));
  await test('format: a link, typed in the popover', () => format('Text in a block', async () => {
    await select('block');
    await press('k');
    await until(() => browser.eval(`document.activeElement.name == 'href'`));
    await type('https://a.dev/x y');
    await enter();
    await shows('<a href="https://a.dev/x%20y">block</a>');
  }, 'in a block component', 'in a [block](https://a.dev/x%20y) component'));
  await test('format: refuses a script address', async () => {
    const before = read();
    await click('first cell');
    await select('cell');
    await press('k');
    await until(() => browser.eval(`document.activeElement.name == 'href'`));
    await type('javascript:alert(1)');
    await enter();
    await until(async () => (await message()).includes("can't be linked"));
    await escape();
    equal(read(), before);
  });
  await test('format: typing straight after is kept', () => format('one', async () => {
    await select('one');
    await press('b');
    await key('ArrowRight', 'ArrowRight', 39);
    await type(' more words');
    await shows('one more words');
  }, '| one |', '| **one more words** |').catch(async (error) => { throw new Error(`${error.message.slice(0, 200)} | ${read().split('\n').find((x) => x.includes('more w'))}`); }));
  await test('delete: across formatting', () => saved(async () => {
    await click('Hold Command');
    await select('It has ', 'links');
    await key('Backspace', 'Backspace', 8);
    await shows('paragraph. <em>, <code>');
  }, 'It has *now **bold text too, a** [links](/docs/second), `', '*, `'));

  await test('undo and redo, and typing goes on', async () => {
    await click('Another, oddly');
    await end('Another, oddly');
    await type(' first');
    await select('first');
    await press('b');
    await shows('<strong>first</strong>');
    await press('z');
    await shows('* 2 first');
    await press('z');
    await until(async () => !(await body()).includes('* 2 first'));
    await press('z', true);
    await shows('* 2 first');
    await press('z');
    await escape();
    await isClean();
  });

  const mouse = (type: string, x: number, y: number) => browser.send('Input.dispatchMouseEvent', { type: `mouse${type}`, x, y, button: 'left', buttons: type == 'Released' ? 0 : 1, clickCount: 1 });
  const middle = (selector: string) => browser.eval(`(({ x, y, width, height }) => ({ x: x + width / 2, y: y + height / 2 }))([...document.querySelectorAll(${JSON.stringify(selector)})].at(-1).getBoundingClientRect())`);
  const stops = () => browser.eval(`[...document.querySelectorAll('[data-stop]')].map(x => { const { x: left, width } = x.getBoundingClientRect(); return left + width / 2; })`);
  const version = () => browser.eval(`document.querySelector('[data-handle]').getAttribute('aria-valuetext').split(',')[0]`);

  await test('timeline: dragging it is undo and redo', async () => {
    await click('Another, oddly');
    await end('Another, oddly');
    await type(' first');
    await select('first');
    await press('b');
    await shows('<strong>first</strong>');
    const { x, y } = await middle('[data-handle]');
    const at = await stops();
    const top = await browser.eval('scrollY');
    await mouse('Pressed', x, y);
    for (let step = 0; step <= 20; step++) await mouse('Moved', x + (at.at(-3) - x) * step / 20, y);
    await until(async () => !(await body()).includes('* 2 first') && !(await body()).includes('<strong>first'));
    equal(await browser.eval(`document.querySelector('[data-handle]').hasAttribute('data-held')`), true);
    await until(async () => Math.abs((await middle('[data-handle]')).x - at.at(-3)) < 2);
    await mouse('Moved', at.at(-2), y);
    await shows('* 2 first');
    equal(await version(), 'Typing');
    await mouse('Moved', at.at(-1), y);
    await shows('<strong>first</strong>');
    await mouse('Moved', at.at(-3), y);
    await mouse('Released', at.at(-3), y);
    await until(async () => !(await body()).includes('* 2 first') && !(await body()).includes('<strong>first'));
    equal(await browser.eval('scrollY'), top);
    equal(await editing(), 'Another, odd');
    await isClean();
    await escape();
  });

  await test('timeline: from the keyboard, keeping its focus', async () => {
    await browser.eval(`document.querySelector('[data-handle]').focus()`);
    await key('ArrowRight', 'ArrowRight', 39);
    await shows('* 2 first');
    await key('ArrowLeft', 'ArrowLeft', 37);
    await until(async () => !(await body()).includes('* 2 first'));
    equal(await browser.eval(`document.activeElement.hasAttribute('data-handle')`), true);
    await browser.eval('document.activeElement.blur()');
    await isClean();
  });

  await test('selecting goes on while the text is redrawn on a slow connection', async () => {
    await browser.eval(`(() => { const { send } = WebSocket.prototype; window.unslow = () => { WebSocket.prototype.send = send; }; WebSocket.prototype.send = function (data) { setTimeout(() => send.call(this, data), String(data).includes('expressive-edit:ask') ? 400 : 0); }; })()`);
    await click('Another, oddly');
    await select('Another');
    const spot = (text: string) => browser.eval(`(() => { const el = ${RUN('oddly')}, r = document.createRange(), at = el.firstChild.data.indexOf(${JSON.stringify(text)}); r.setStart(el.firstChild, at); r.setEnd(el.firstChild, at + ${text.length}); const b = r.getBoundingClientRect(); return { left: b.left + 1, right: b.right - 1, y: b.top + b.height / 2 }; })()`);
    const before = await spot('oddly');
    await press('b');
    await mouse('Pressed', before.left, before.y);
    await mouse('Moved', before.left + 12, before.y);
    await shows('<strong>Another</strong>');
    await Bun.sleep(200);
    const after = await spot('oddly');
    await mouse('Moved', after.right, after.y);
    await mouse('Released', after.right, after.y);
    await until(() => browser.eval(`getSelection().toString().length > 0`));
    const chosen = await browser.eval('getSelection().toString()');
    if (!'oddly'.endsWith(chosen) && !', oddly'.endsWith(chosen)) throw new Error(`selected ${chosen}`);
    await type('Q');
    await until(async () => (await body()).includes('Q spaced'));
    if (!(await body()).includes('<strong>Another</strong>')) throw new Error('typing took more than was selected');
    await browser.eval('unslow()');
    await Bun.sleep(900);
    await press('z');
    await press('z');
    await shows('Another, oddly spaced');
    await escape();
    await isClean();
  });

  await test('page never reloaded', async () => equal(await browser.eval('window.kept'), true));

  await test('keeps typing while another program edits the file', async () => {
    await click('Another, oddly');
    await end('Another, oddly');
    await type(' draft');
    writeFileSync(FILE, read().replace('## A heading', 'A new paragraph above.\n\n## A heading'));
    await until(() => browser.eval(`!!${RUN('A new paragraph above')}`));
    await Bun.sleep(300);
    await type('ed');
    equal((await browser.eval(`${RUN('Another, oddly')}.textContent`)).split('* 2')[1], ' drafted');
    await press('s');
    await until(async () => read().includes('* 2 drafted\n') && read().includes('A new paragraph above.'));
    await isClean();
    await escape();
  });

  await test('refuses to save over the same text changed elsewhere, until discarded', async () => {
    await click('Name');
    await end('Name');
    await type(' mine');
    await until(() => browser.eval(`!document.querySelector('[data-bar] [data-primary]').disabled`));
    writeFileSync(FILE, read().replace('| Name |', '| Title |'));
    await Bun.sleep(500);
    await press('s');
    await until(async () => (await message()).includes('also changed on disk'));
    equal(read().includes('| Title |') && !read().includes('mine'), true);
    await escape();
    await browser.eval(`[...document.querySelectorAll('[data-bar] button')].find((x) => x.textContent == 'Discard').click()`);
    await until(() => browser.eval(`!!${RUN('Title')}`));
    await isClean();
  });

  await test('saves after the file was broken elsewhere, then fixed', async () => {
    const good = read();
    await click('Title');
    await end('Title');
    await type(' kept');
    await until(() => browser.eval(`!document.querySelector('[data-bar] [data-primary]').disabled`));
    writeFileSync(FILE, good + '\n<Broken\n');
    await Bun.sleep(500);
    writeFileSync(FILE, good);
    await Bun.sleep(500);
    await press('s');
    await until(async () => read().includes('| Title kept |'));
    await isClean();
    await escape();
  });

  await test('keeps unsaved edits across pages and a reload', async () => {
    await click('Meaning');
    await end('Meaning');
    await type('s');
    await escape();
    await browser.eval(`document.querySelector('a[href="/docs/second"]').click()`);
    await until(() => browser.eval(`!!${RUN('brought you here')}`));
    await browser.eval('history.back()');
    await until(() => browser.eval(`!!${RUN('Meanings')}`));
    await browser.send('Page.reload');
    await Bun.sleep(500);
    await until(() => browser.eval(`!!${RUN('Meanings')}`));
    equal(read().includes('Meanings'), false);
    await until(() => browser.eval(`!document.querySelector('[data-bar] [data-primary]').disabled`));
    await browser.eval(`document.querySelector('[data-bar] [data-primary]').click()`);
    await until(async () => read().includes('| Meanings |'));
  });

  await test('keeps unsaved edits when the server restarts', () => saved(async () => {
    await click('from a quote');
    await end('from a quote');
    await type(' Again');
    await Bun.sleep(600);
    await browser.eval('window.old = true');
    writeFileSync(join(HERE, 'vite.config.ts'), readFileSync(join(HERE, 'vite.config.ts'), 'utf8') + '\n');
    await until(() => browser.eval('!window.old'), 10000);
    await until(() => browser.eval(`!!${RUN('from a quote.! Again')}`), 10000);
    await click('from a quote.! Again');
  }, 'from a quote.!', 'from a quote.! Again'));
  await test('pastes as plain text', () => saved(async () => {
    await click('A new paragraph');
    await end('A new paragraph');
    await browser.eval(`(() => { const data = new DataTransfer(); data.setData('text/plain', ' two\\nthree'); data.setData('text/html', '<b>no</b>'); document.activeElement.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true })); })()`);
  }, 'paragraph above.', 'paragraph above. two three'));

  await test('bar: drags, stays on screen and is remembered', async () => {
    await click('A new paragraph');
    const box = () => browser.eval(`(({ x, y, width, height }) => ({ x, y, width, height }))(document.querySelector('[data-bar]').getBoundingClientRect())`);
    await Bun.sleep(400);
    const from = await box();
    const mouse = (type: string, x: number, y: number) => browser.send('Input.dispatchMouseEvent', { type, x, y, button: 'left', buttons: 1, clickCount: 1 });
    await mouse('mousePressed', from.x + 13, from.y + 22);
    await mouse('mouseMoved', from.x + 100, 300);
    await mouse('mouseMoved', 5000, 200);
    await mouse('mouseReleased', 5000, 200);
    const to = await box();
    equal(Math.round(to.x + to.width), 1392);
    equal(await browser.eval(`!!document.querySelector('[contenteditable=plaintext-only]')`), true);
    await browser.send('Page.reload');
    await Bun.sleep(500);
    await until(() => browser.eval(`!!${RUN('A new paragraph')}`));
    await click('A new paragraph');
    await Bun.sleep(300);
    equal(Math.round((await box()).x), Math.round(to.x));
    await escape();
  });

  const line = (text: string) => read().split('\n').find((x) => x.includes(text))!;
  const backspace = () => key('Backspace', 'Backspace', 8);
  const at = (text: string, offset: number) => browser.eval(`getSelection().collapse(${RUN(text)}.firstChild, ${offset})`);

  await test('emptying a paragraph takes it out on save', async () => {
    await click('A new paragraph');
    await select('A new paragraph above. two three');
    await key('Backspace', 'Backspace', 8);
    await until(async () => !(await body()).includes('A new paragraph above'));
    const before = read();
    await type('Typed again');
    await shows('<p>Typed again</p>');
    await select('Typed again');
    await key('Backspace', 'Backspace', 8);
    await until(async () => !(await body()).includes('Typed again'));
    await press('s');
    await until(async () => read() != before);
    equal(read(), before.replace('A new paragraph above. two three\n\n', ''));
    await isClean();
    await escape();
    await until(async () => !(await body()).includes('\u200b'));
  });

  await test('paragraphs: enter starts one, typing on without a pause', () => saved(async () => {
    await click('an entity');
    await end('an entity');
    await enter();
    await type('Second one.');
    await enter();
    await type('Third, with <b> in it.');
    await shows('<p>Second one.</p>\n<p>Third, with &lt;b&gt; in it.</p>');
  }, line('an entity'), `${line('an entity')}\n\nSecond one.\n\nThird, with \\<b\\> in it.`));

  await test('paragraphs: enter in bold splits it', () => saved(async () => {
    await click('Second one');
    await select('one');
    await press('b');
    await shows('Second <strong>one</strong>.');
    await at('one', 1);
    await enter();
    await type('w');
    await shows('<p>Second <strong>o</strong></p>\n<p><strong>wne</strong>.</p>');
  }, 'Second one.', 'Second **o**\n\n**wne**.'));

  await test('paragraphs: backspace at the start joins, and undo splits again', () => saved(async () => {
    await click('wne');
    await at('wne', 0);
    await backspace();
    await shows('<p>Second <strong>owne</strong>.</p>');
    await press('z');
    await shows('<strong>wne</strong>.</p>');
    await press('z', true);
    await shows('<p>Second <strong>owne</strong>.</p>');
  }, 'Second **o**\n\n**wne**.', 'Second **owne**.'));

  await test('paragraphs: a heading is followed by text', () => saved(async () => {
    await click('A heading to');
    await end('A heading to');
    await enter();
    await type('Under it.');
    await shows('</h2><p>Under it.</p>').catch(() => shows('<p>Under it.</p>'));
  }, line('A heading to'), `${line('A heading to')}\n\nUnder it.`));

  await test('paragraphs: a list goes on, and enter on an empty item ends it', () => saved(async () => {
    await click('An odd bullet');
    await end('An odd bullet');
    await type(' end');
    await enter();
    await type('Between');
    await shows('<li>Between</li>');
    await click('Another, oddly');
    await end('Another, oddly');
    await enter();
    await enter();
    await type('After the list.');
    await shows('</ul>\n<p>After the list.</p>');
  }, `${line('An odd bullet')}\n${line('Another, oddly')}`, `${line('An odd bullet')} end\n* Between\n${line('Another, oddly')}\n\nAfter the list.`));

  await test('paragraphs: stays in a quote', () => saved(async () => {
    await click('A quote that');
    await end('A quote that');
    await enter();
    await type('- not a list');
    await shows('<p>- not a list</p>\n</blockquote>');
  }, line('onto a second line'), `${line('onto a second line')}\n>\n> \\- not a list`));

  await test('paragraphs: an empty one is never saved', async () => {
    const before = read();
    await click('Third, with');
    await end('Third, with');
    await enter();
    await until(() => browser.eval(`[...document.querySelectorAll('mdx-text')].some(x => x.textContent == '\u200b\u2060')`));
    await isClean();
    await press('s');
    await Bun.sleep(300);
    equal(read(), before);
    await backspace();
    await until(() => browser.eval(`![...document.querySelectorAll('mdx-text')].some(x => x.textContent == '\u200b\u2060')`));
    await type('!');
    await shows('in it.!</p>');
    await press('s');
    await until(async () => read() == before.replace('in it.', 'in it.!'));
    await enter();
    await until(async () => (await body()).includes('\u200b'));
    await escape();
    await until(async () => !(await body()).includes('\u200b'));
    await isClean();
  });

  await test('paragraphs: pastes several', () => saved(async () => {
    await click('Third, with');
    await end('Third, with');
    await browser.eval(`(() => { const data = new DataTransfer(); data.setData('text/plain', ' More.\\n\\nPasted one\\nline.\\n\\nPasted two.'); document.activeElement.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true })); })()`);
    await shows('<p>Pasted two.</p>');
  }, 'in it.!', 'in it.! More.\n\nPasted one line.\n\nPasted two.'));

  await test('paragraphs: none in a table cell', async () => {
    const before = read();
    await click('first cell');
    await enter();
    await until(async () => (await message()).includes("can't start here"));
    await escape();
    await isClean();
    equal(read(), before);
  });

  await test('input methods: composes in a paragraph, and in an empty one', () => saved(async () => {
    const compose = async (...steps: string[]) => {
      for (const text of steps) {
        await browser.send('Input.imeSetComposition', { text, selectionStart: text.length, selectionEnd: text.length });
        await Bun.sleep(180);
      }
      await browser.send('Input.insertText', { text: steps.at(-1) });
    };
    await click('Pasted two');
    await end('Pasted two');
    await compose('´', 'é');
    await shows('Pasted two.é</p>');
    await type('x');
    await enter();
    await until(() => browser.eval(`[...document.querySelectorAll('mdx-text')].some(x => x.textContent == '\u200b\u2060')`));
    await compose('に', 'にほ', '日本');
    await type('!');
    await shows('<p>日本!</p>');
  }, 'Pasted two.', 'Pasted two.éx\n\n日本!'));

  await test('focus: a field elsewhere keeps what is typed in it', () => saved(async () => {
    await browser.eval(`(() => {
      const field = document.createElement('input');
      const found = document.createElement('i');
      field.id = 'field';
      field.oninput = () => { found.textContent = field.value; };
      document.querySelector('main, article').append(found);
      document.body.prepend(field);
      Object.assign(field.style, { position: 'fixed', top: 0, left: 0, zIndex: 99 });
    })()`);
    await click('After the');
    await end('After the');
    await type('!');
    for (const type of ['mousePressed', 'mouseReleased']) await browser.send('Input.dispatchMouseEvent', { type, x: 20, y: 10, button: 'left', clickCount: 1 });
    await type('hello');
    await Bun.sleep(500);
    equal(await browser.eval(`document.querySelector('#field').value`), 'hello');
    equal(await editing(), '');
    await browser.eval(`document.querySelector('#field').remove()`);
    await click('After the');
  }, 'After the list.', 'After the list.!'));
  await test('fast: a new paragraph is finished before it is left', () => saved(async () => {
    await click('After the');
    await end('After the');
    await enter();
    await type('abc');
    await click('Pasted one');
    await shows('<p>abc</p>');
  }, 'After the list.!\n', 'After the list.!\n\nabc\n'));
  await test('fast: typing stays where it was typed when another text is clicked', () => saved(async () => {
    await click('abc');
    await select('abc');
    await press('b');
    await key('ArrowRight', 'ArrowRight', 39);
    await type('ZZ');
    await click('After the');
    await shows('<strong>abcZZ</strong>');
  }, '\nabc\n', '\n**abcZZ**\n'));
  await test('fast: composes while the text is redrawn', () => saved(async () => {
    await click('After the');
    await end('After the');
    await type('ab');
    await Bun.sleep(260);
    await browser.send('Input.imeSetComposition', { text: '日', selectionStart: 1, selectionEnd: 1 });
    await Bun.sleep(300);
    await browser.send('Input.insertText', { text: '日本' });
    await type('c');
  }, 'After the list.!', 'After the list.!ab日本c'));
  await test('fast: a paragraph after typing beside bold', () => saved(async () => {
    await click('Second');
    await browser.eval(`(() => { const el = ${RUN('owne')}; const next = [...document.querySelectorAll('mdx-text')]; const to = next[next.indexOf(el) + 1]; getSelection().collapse(to.firstChild, to.textContent.length); })()`);
    await type(' tail');
    await Bun.sleep(400);
    await enter();
    await type('y');
  }, 'Second **owne**.', 'Second **owne**. tail\n\ny'));
  await test('fast: undo waits its turn', () => saved(async () => {
    await click('After the');
    await end('After the');
    await type('d');
    await press('z');
    await type('e');
  }, 'ab日本c', 'ab日本ce'));
  await test('fast: a space typed as an address becomes a link', () => saved(async () => {
    await click('After the');
    await end('After the');
    for (const [i, wait] of [230, 250, 270, 290].entries()) {
      await type(` https://${i}.dev`);
      await Bun.sleep(wait);
      await type(' and');
      await Bun.sleep(600);
    }
    await shows('>https://3.dev</a> and');
  }, 'ab日本ce', 'ab日本ce https://0.dev and https://1.dev and https://2.dev and https://3.dev and'));
  await test('fast: composes for long after an address', () => saved(async () => {
    await click('abcZZ');
    await end('abcZZ');
    await type(' https://a.dev');
    await Bun.sleep(260);
    await browser.send('Input.imeSetComposition', { text: '日', selectionStart: 1, selectionEnd: 1 });
    await Bun.sleep(3500);
    await browser.send('Input.insertText', { text: '日本' });
    await type('!');
  }, '**abcZZ**', '**abcZZ https://a.dev日本!**'));
  await test('fast: a control ends what is being composed', () => saved(async () => {
    await browser.eval(`(() => {
      const button = document.createElement('button');
      button.id = 'tool';
      button.onmousedown = (event) => event.preventDefault();
      Object.assign(button.style, { position: 'fixed', top: 0, left: 0, width: '40px', height: '20px', zIndex: 99 });
      document.body.prepend(button);
    })()`);
    await click('Pasted one');
    await end('Pasted one');
    await browser.send('Input.imeSetComposition', { text: 'にほ', selectionStart: 2, selectionEnd: 2 });
    for (const type of ['mousePressed', 'mouseReleased']) await browser.send('Input.dispatchMouseEvent', { type, x: 20, y: 10, button: 'left', clickCount: 1 });
    await Bun.sleep(500);
    equal(await browser.eval(`document.querySelectorAll('[contenteditable]').length`), 0);
    await browser.eval(`document.querySelector('#tool').remove()`);
    await click('After the');
  }, 'Pasted one line.', 'Pasted one line.にほ'));

  const shot = async (name: string) => {
    if (!process.env.SHOTS) return;
    const { result } = await browser.send('Page.captureScreenshot', { format: 'png' });
    await Bun.write(join(process.env.SHOTS, `menu-${name}.png`), Buffer.from(result.data, 'base64'));
  };
  const push = async (selector: string) => {
    const at = await until(() => browser.eval(`(() => { const r = document.querySelector(${JSON.stringify(selector)})?.getBoundingClientRect(); return r?.width && { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`));
    await browser.send('Input.dispatchMouseEvent', { type: 'mouseMoved', ...at });
    for (const type of ['mousePressed', 'mouseReleased']) await browser.send('Input.dispatchMouseEvent', { type, ...at, button: 'left', clickCount: 1 });
  };
  const hover = async (text: string) => {
    const at = await browser.eval(`(() => { const el = ${RUN(text)}; el.scrollIntoView({ block: 'center', behavior: 'instant' }); const r = el.getBoundingClientRect(); return { x: r.left + 8, y: r.top + 8 }; })()`);
    await browser.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 5, y: 5 });
    await browser.send('Input.dispatchMouseEvent', { type: 'mouseMoved', ...at });
  };
  const menu = () => until(() => browser.eval(`document.activeElement.closest('[data-menu]') && document.activeElement.tagName`));
  const caretIn = (text: string) => until(() => browser.eval(`document.querySelector('[contenteditable=plaintext-only]')?.textContent.replace(/[\u200b\u2060]/g, '') === ${JSON.stringify(text)} && !document.querySelector('[data-menu]')`));
  /** Saves, and tells what the file gained after some text. */
  const added = async (from: string, run: () => Promise<unknown>, to: string) => {
    const before = read();
    equal(before.split(from).length, 2);
    await run();
    await Bun.sleep(50);
    equal(read(), before);
    await press('s');
    await until(async () => read() != before, 4000).catch(async () => { throw new Error(`never saved: ${await message()}`); });
    equal(read(), before.replace(from, () => from + to));
    await isClean();
    await escape();
  };

  writeFileSync(FILE, readFileSync(resolve('.github/scripts/edit-probe/app/(docs)/index.mdx')));
  await until(() => browser.eval(`!!${RUN('Hold Command and click')} && !${RUN('ab日本ce')}`));
  await click('Hold Command', 4);
  await isClean();
  await escape();
  await escape();
  await test('menu: a heading from the + beside a paragraph', () => added('Text in a block component.</Callout>', async () => {
    await click('Text in a block', 4);
    await escape();
    await hover('Text in a block');
    await shot('plus');
    await push('[data-plus][data-open]');
    await menu();
    await shot('open');
    await type('head');
    await enter();
    await caretIn('');
    await type('More to say');
  }, '\n\n## More to say'));
  await test('menu: a list from a slash, chosen with the arrows', () => added('## More to say', async () => {
    await click('More to say', 0);
    await end('More to say');
    await enter();
    await caretIn('');
    await type('/');
    await menu();
    await type('list');
    await key('ArrowDown', 'ArrowDown', 40);
    await enter();
    await caretIn('');
    await type('uno');
    await enter();
    await type('dos');
  }, '\n\n1. uno\n2. dos'));
  await test('menu: a table goes after the whole list, its text selected', () => added('2. dos', async () => {
    await click('uno', 0);
    await push('[data-bar] [aria-label="Add a block"]');
    await menu();
    await shot('bar');
    await type('table');
    await enter();
    await caretIn('Name');
    await type('Key');
    await shot('table');
  }, '\n\n| Key | Description |\n| --- | --- |\n| First | What it is |\n| Second | What it is |'));
  await test('menu: code, which goes on in a new paragraph', () => added('| Second | What it is |', async () => {
    await click('Second', 0);
    await until(() => browser.eval(`${RUN('What it is')}.closest('table').contains(document.activeElement)`));
    await push('[data-plus][data-open]');
    await menu();
    await type('code');
    await enter();
    await until(async () => (await menu()) == 'TEXTAREA');
    await browser.send('Input.insertText', { text: 'const a = `b`;\n\nif (a) {\n  go();\n}' });
    await shot('code');
    await key('Tab', 'Tab', 9);
    await type('ts');
    await enter();
    await caretIn('');
    await type('Then this.');
    equal(await browser.eval(`!!document.querySelector('pre') && document.body.textContent.includes('go();')`), true);
  }, '\n\n```ts\nconst a = `b`;\n\nif (a) {\n  go();\n}\n```\n\nThen this.'));
  await test('menu: steps', () => added('Then this.', async () => {
    await click('Then this.', 0);
    await push('[data-plus][data-open]');
    await menu();
    await type('steps');
    await enter();
    await caretIn('First step');
    await type('Begin');
    await shot('steps');
  }, '\n\n<Steps>\n\n### Begin\n\nWhat to do.\n\n### Second step\n\nWhat to do next.\n\n</Steps>'));
  await test('menu: nothing is left of a block not used, or of a menu closed', async () => {
    const before = read();
    await click('Then this.', 0);
    await push('[data-plus][data-open]');
    await menu();
    await escape();
    await caretIn('Then this.');
    equal(await browser.eval(`document.activeElement.isContentEditable && getSelection().anchorNode.textContent`), 'Then this.');
    await push('[data-plus][data-open]');
    await menu();
    await type('quote');
    await enter();
    await caretIn('');
    await click('Then this.', 0);
    await until(() => browser.eval(`![...document.querySelectorAll('mdx-text')].some(x => x.textContent.includes('\u200b'))`));
    await isClean();
    equal(read(), before);
    await escape();
    await escape();
  });
  await test('menu: fast, a slash, a block and its text', () => added('Then this.', async () => {
    await click('Then this.', 4);
    await caretIn('Then this.');
    await end('Then this.');
    await enter();
    await type('/quote');
    await enter();
    await type('Said at once');
    await caretIn('Said at once');
  }, '\n\n> Said at once'));
  await test('menu: fast, typing after the +', () => added('Then this.', async () => {
    await click('Then this.', 4);
    await push('[data-plus][data-open]');
    await menu();
    await type('sub');
    await enter();
    await type('typed');
    await caretIn('typed');
  }, '\n\n### typed'));
  await test('menu: fast, on a long page', async () => {
    const before = read();
    const long = Array.from({ length: 300 }, (_, i) => `Filler ${i}.`).join('\n\n');
    writeFileSync(FILE, `${before}\n${long}\n\nThe end.\n`);
    await click('The end.', 4);
    await caretIn('The end.');
    await enter();
    await push('[data-bar] [aria-label="Add a block"]');
    await type('bul', 70);
    await enter();
    await type('one', 70);
    await enter();
    await type('two', 70);
    await caretIn('two');
    await press('s');
    await until(async () => read().endsWith('The end.\n\n- one\n- two\n'));
    writeFileSync(FILE, before);
    await until(() => browser.eval(`!${RUN('Filler')}`));
    await escape();
    await escape();
  });
  await test('menu: undoing a table leaves nothing selected', async () => {
    await click('Then this.', 4);
    await push('[data-plus][data-open]');
    await menu();
    await type('table');
    await enter();
    await caretIn('Name');
    await press('z');
    await until(() => browser.eval(`!${RUN('What it is')}?.closest('table')?.textContent.startsWith('Name')`));
    await isClean();
    equal(await browser.eval(`getSelection().isCollapsed`), true);
    await escape();
    await escape();
  });
  await test('menu: a slash is still one', () => added('Then this.', async () => {
    await click('Then this.', 4);
    await caretIn('Then this.');
    await end('Then this.');
    await enter();
    await caretIn('');
    await type('//');
    await caretIn('/');
    await type('docs');
  }, '\n\n/docs'));

  await test('refuses a write from another site or a proxy', async () => {
    const before = read();
    const id = await browser.eval(`${RUN('Hold Command')}.dataset.edit`);
    const token = /const wsToken = "([^"]+)"/.exec(await (await fetch(`http://localhost:${port}/@vite/client`)).text())![1];

    const ask = async (headers: Record<string, string>, what: object) => {
      const ws = new WebSocket(`ws://localhost:${port}/?token=${token}`, { headers, protocols: ['vite-hmr'] } as any);
      const reply = await new Promise<string>((done, fail) => {
        const timer = setTimeout(() => fail(new Error('no reply')), 5000);
        ws.onopen = () => ws.send(JSON.stringify({ type: 'custom', event: 'expressive-edit:ask', data: { rid: 1, ...what } }));
        ws.onmessage = ({ data }) => String(data).includes('expressive-edit:reply') && (clearTimeout(timer), done(String(data)));
        ws.onclose = ({ code }) => (clearTimeout(timer), done(`closed ${code}`));
      });
      ws.close();
      return reply;
    };

    for (const headers of [
      { origin: `http://localhost:${port}`, 'x-forwarded-for': '1.2.3.4' },
      { origin: 'https://tunnel.example' },
      { origin: 'http://edit.example', host: 'edit.example' },
      { origin: 'https://sub.edit.example', host: 'sub.edit.example' },
      { origin: 'https://edit.example.evil', host: 'edit.example' },
      { origin: 'https://edit.example', host: 'other.example' },
      { origin: 'https://edit.example' }
    ] as Record<string, string>[]) {
      const reply = await ask(headers, { do: 'apply', page: id.split(':')[0], op: { type: 'text', run: 0, text: 'hacked' } });
      if (!reply.includes('Only a browser on this computer')) throw new Error(reply);
    }

    const accepted = await ask({ origin: 'https://edit.example', host: 'edit.example', 'x-forwarded-for': '1.2.3.4' }, { do: 'save' });
    if (!accepted.includes('expressive-edit:reply') || accepted.includes('error')) throw new Error(`EDIT_ORIGIN refused: ${accepted}`);

    equal(read(), before);
  });

  equal(browser.errors.join('\n'), '');
} catch (error) {
  failed++;
  console.log('FAIL ', error, browser.errors);
} finally {
  await browser.close().catch(() => {});
  app.kill();
  await app.exited;
  const log = (await new Response(app.stdout).text() + await new Response(app.stderr).text()).trim();
  if (failed && process.env.LOG) console.log('server:', log.slice(-1500));
  for (const x of [HERE, profile]) rmSync(x, { recursive: true, force: true });
}

console.log(failed ? `${failed} failed` : 'all passed');
process.exit(failed ? 1 : 0);
