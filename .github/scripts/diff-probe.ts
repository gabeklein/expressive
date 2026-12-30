import { cpSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { join, resolve } from 'node:path';

import { Browser, CHROME, until } from './chrome';

if (!(await Bun.file(CHROME).exists())) {
  console.log(`No Chrome at ${CHROME} - set CHROME to run the diff probe.`);
  process.exit(0);
}

const ROOT = resolve('.edit-probe', String(process.pid));
const FILE = join(ROOT, 'app/(docs)/index.mdx');
const SECTION = join(ROOT, 'app/(docs)/index.tsx');
const profile = `${ROOT}-chrome`;
const read = () => readFileSync(FILE, 'utf8');
const git = (...args: string[]) => {
  const { exitCode, stderr } = Bun.spawnSync(
    [
      'git',
      '-c',
      'user.name=probe',
      '-c',
      'user.email=probe@localhost',
      '-c',
      'commit.gpgsign=false',
      ...args
    ],
    { cwd: ROOT }
  );
  if (exitCode) throw new Error(`git ${args[0]}: ${stderr}`);
};
const commit = (message: string, change: (source: string) => string) => {
  writeFileSync(FILE, change(read()));
  git('add', 'app');
  git('commit', '-qm', message);
};
const FILLER = Array.from(
  { length: 12 },
  (_, i) =>
    `## Part ${i + 1}\n\nFiller paragraph number ${i + 1}, so the page scrolls.\n`
).join('\n');

rmSync(ROOT, { recursive: true, force: true });
cpSync(resolve('.github/scripts/edit-probe'), ROOT, { recursive: true });
git('init', '-q');
commit(
  'First draft',
  (x) =>
    x +
    '\nAn old paragraph with <Badge>a badge</Badge>, later removed.\n\n' +
    FILLER
);
commit('Reword the intro', (x) =>
  x
    .replace(
      'Hold Command and click this paragraph.',
      'Hold Command, then click this paragraph.'
    )
    .replace('**bold text**', '**bold words**')
);
commit('Change the code, drop a paragraph', (x) =>
  x
    .replace('locked = true', 'locked = false')
    .replace(/An old paragraph.*\n\n/, '')
    .replace(
      '*   Another, oddly spaced',
      '*   Another, oddly spaced\n*   A third bullet'
    )
);

const port = await new Promise<number>((done) => {
  const server = createServer().listen(0, () => {
    const { port } = server.address() as { port: number };
    server.close(() => done(port));
  });
});
const app = Bun.spawn(['node', resolve('packages/web/dist/cli.js'), 'dev'], {
  cwd: ROOT,
  env: {
    ...process.env,
    PORT: String(port),
    VITE_CONFIG_NATIVE_IGNORE_WARNING: 'true'
  },
  stdout: 'pipe',
  stderr: 'pipe'
});
const browser = new Browser();
let failed = 0;

function equal(actual: unknown, expected: unknown) {
  if (JSON.stringify(actual) !== JSON.stringify(expected))
    throw new Error(
      `got ${JSON.stringify(actual)}, not ${JSON.stringify(expected)}`
    );
}

async function test(name: string, run: () => Promise<void>) {
  if (process.env.ONLY && !new RegExp(process.env.ONLY).test(name)) return;
  try {
    await run();
    console.log(`ok    ${name}`);
  } catch (error) {
    failed++;
    console.log(
      `FAIL  ${name}\n      ${(error as Error).message.slice(0, 700)}\n      bar: ${await bar()}\n      changes: ${await browser.eval(`[...document.querySelectorAll('mdx-ins, mdx-del, [data-mdx-change]')].map((x) => x.localName + ':' + x.textContent.trim()).join(' | ')`)}`
    );
    await shoot('failed');
    if (process.env.BAIL) throw new Error('stopped at the first failure');
  }
}

const shoot = async (name: string) => {
  if (!process.env.SHOTS) return;
  const shot = await browser.send('Page.captureScreenshot', { format: 'png' });
  writeFileSync(
    join(process.env.SHOTS!, `diff-${name}.png`),
    Buffer.from(shot.result.data, 'base64')
  );
};
const body = () =>
  browser.eval(
    `document.querySelector('article, main').innerHTML.replace(/<!--.*?-->|<\\/?mdx-text[^>]*>|\\u200b/g, '').replace(/<(\\w[\\w-]*)( [^>]*?)?>/g, (_, tag, rest = '') => '<' + tag + (/ data-mdx-change="[^"]*"/.exec(rest) ?? [''])[0] + '>')`
  ) as Promise<string>;
const shows = (html: string) =>
  until(async () => (await body()).includes(html)).catch(async () => {
    throw new Error(`page lacks ${html}: ${(await body()).slice(75, 1500)}`);
  });
const lacks = (html: string) =>
  until(async () => !(await body()).includes(html));
const bar = () =>
  browser.eval(
    `(() => { const bar = document.querySelector('[data-changes]'); return bar && [...bar.querySelectorAll('[data-caption] b, output')].map(x => x.textContent).join(' | '); })()`
  ) as Promise<string | null>;
const reads = (text: string) =>
  until(async () => (await bar()) == text).catch(async () => {
    throw new Error(`bar reads ${await bar()}, not ${text}`);
  });
const mouse = (type: string, x: number, y: number, more = {}) =>
  browser.send('Input.dispatchMouseEvent', {
    type,
    x,
    y,
    button: 'left',
    buttons: type == 'mouseReleased' ? 0 : 1,
    clickCount: 1,
    ...more
  });
const key = async (key: string, modifiers = 0, code = 0) => {
  for (const type of ['rawKeyDown', 'keyUp'])
    await browser.send('Input.dispatchKeyEvent', {
      type,
      key,
      code: key,
      modifiers,
      windowsVirtualKeyCode: code
    });
};
/** Where a handle is, and where a stop is. */
const spot = (selector: string) =>
  browser.eval(
    `(({ x, y, width, height }) => ({ x: x + width / 2, y: y + height / 2 }))(document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect())`
  ) as Promise<{ x: number; y: number }>;
const stop = (n: number) => spot(`[data-stop]:nth-of-type(${n + 1})`);
const open = async () => {
  await until(() => browser.eval(`!!document.querySelector('[data-bar]')`));
  await browser.eval(`document.querySelector('[data-enter]')?.click()`);
  await until(() =>
    browser.eval(
      `document.querySelector('[aria-label=Diff]')?.disabled == false`
    )
  );
  await browser.eval(`document.querySelector('[aria-label=Diff]').click()`);
  await until(async () => await bar());
};

async function hold(side: 'from' | 'to') {
  const { x, y } = await spot(`[data-handle=${side}]`);
  await mouse('mousePressed', x, y);
}

async function drag(side: 'from' | 'to', to: number) {
  await hold(side);
  const { x, y } = await stop(to);
  await mouse('mouseMoved', x + 3, y);
  await mouse('mouseReleased', x + 3, y);
}

const RUN = (text: string) =>
  `[...document.querySelectorAll('mdx-text')].find(x => x.textContent.includes(${JSON.stringify(text)}))`;

async function type(find: string, text: string) {
  const at = await browser.eval(
    `(() => { const el = ${RUN(find)}; el.scrollIntoView({ block: 'center', behavior: 'instant' }); const r = [...el.getClientRects()].at(-1); return { x: r.right - 1, y: r.top + r.height / 2 }; })()`
  );
  await mouse('mousePressed', at.x, at.y, { modifiers: 4 });
  await mouse('mouseReleased', at.x, at.y, { modifiers: 4 });
  await browser.eval(
    `getSelection().collapse(${RUN(find)}.firstChild, ${RUN(find)}.textContent.length)`
  );
  await until(() =>
    browser.eval(`!!${RUN(find)}.closest('[contenteditable=plaintext-only]')`)
  );
  for (const char of text)
    await browser.send('Input.dispatchKeyEvent', {
      type: 'char',
      text: char,
      key: char
    });
}

try {
  await until(
    async () =>
      (
        await fetch(`http://localhost:${port}/docs`, {
          headers: { accept: 'text/html' }
        })
      ).ok,
    12000
  );
  await browser.open(`http://localhost:${port}/docs`, profile);
  await browser.send('Emulation.setDeviceMetricsOverride', {
    width: 1400,
    height: 900,
    deviceScaleFactor: 1,
    mobile: false
  });
  await browser.send('Emulation.setEmulatedMedia', {
    features: [{ name: 'prefers-color-scheme', value: 'light' }]
  });
  await until(() => browser.eval(`!!${RUN('Hold Command')}`), 15000);

  const original = read();

  await test('opens on the page as it was opened, with nothing changed', async () => {
    await open();
    await reads('Page opened | No changes | Page opened').catch(
      async (error) => {
        if (!(await bar())?.includes('No changes')) throw error;
      }
    );
    equal(
      await browser.eval(`document.querySelectorAll('[data-stop]').length`),
      4
    );
    await key('Escape');
    await until(async () => !(await bar()));
  });

  await test('shows unsaved typing in the prose, and leaves the file alone', async () => {
    await type('A heading to', ' today');
    await open();
    await reads('Page opened | 1 change | Typing');
    await shows('A heading to change<mdx-ins> today</mdx-ins>');
    equal(read(), original);
  });

  await test('every change in the text is drawn, headings too', async () => {
    await until(
      async () =>
        (await browser.eval(
          `document.querySelectorAll('[data-mdx-highlights] [data-kind=ins]').length`
        )) == 1
    );
    await browser.eval(`scrollTo({ top: 420, behavior: 'instant' })`);
    await Bun.sleep(200);
    equal(
      await browser.eval(
        `Math.abs(document.querySelector('[data-mdx-highlights] [data-kind=ins]').getBoundingClientRect().top - document.querySelector('mdx-ins').getBoundingClientRect().top) < 6`
      ),
      true
    );
    await browser.eval(`scrollTo({ top: 0, behavior: 'instant' })`);
  });

  await test('drags the start back through commits', async () => {
    await drag('from', 1);
    await reads('Reword the intro | 4 changes | Typing');
    await shows('<mdx-ins>A third bullet</mdx-ins>');
    const code = (kind: string) =>
      browser.eval(
        `document.querySelector('[data-mdx-change=${kind}] pre')?.textContent ?? ''`
      ) as Promise<string>;
    equal(
      [
        (await code('del')).includes('locked = true'),
        (await code('ins')).includes('locked = false')
      ],
      [true, true]
    );
    await drag('from', 0);
    await reads('First draft | 5 changes | Typing');
    await shows(
      'Hold Command<mdx-ins>, then</mdx-ins><mdx-del> and</mdx-del> click'
    ).catch(() =>
      shows(
        'Hold Command<mdx-del> and</mdx-del><mdx-ins>, then</mdx-ins> click'
      )
    );
    await shows(
      '<strong>bold <mdx-del>text</mdx-del><mdx-ins>words</mdx-ins></strong>'
    );
  });

  await test('leaves an unchanged component in a changed paragraph alone', async () => {
    await shows(', a <mark>component</mark> and 2 computed.');
  });

  await test('shows a removed component as its source', () =>
    until(() =>
      browser.eval(
        `[...document.querySelectorAll('[data-mdx-change=del] pre')].some(x => x.textContent.includes('<Badge>a badge</Badge>'))`
      )
    ));
  await test('pictures', async () => {
    await browser.eval('scrollTo(0, 0)');
    await Bun.sleep(300);
    await shoot('light');
    await browser.send('Emulation.setEmulatedMedia', {
      features: [{ name: 'prefers-color-scheme', value: 'dark' }]
    });
    await browser.eval('scrollTo(0, 500)');
    await Bun.sleep(300);
    await shoot('warm');
    await Bun.sleep(400);
    await shoot('dark');
  });

  await test('drags the version through commits, and either side of the other handle', async () => {
    await drag('to', 1);
    await reads('First draft | 1 change | Reword the intro');
    await lacks('A third bullet');
    await drag('to', 0);
    await reads('First draft | No changes | First draft');
    await drag('to', 4);
    await reads('First draft | 5 changes | Typing');
    await drag('from', 4);
    await reads('Typing | No changes | Typing');
    await drag('to', 1);
    await reads('Typing | 4 changes | Reword the intro');
    await shows('<mdx-del>A third bullet</mdx-del>');
    await drag('to', 4);
    await reads('Typing | No changes | Typing');
    await drag('from', 0);
    await reads('First draft | 5 changes | Typing');
  });

  await test('moving the version to one from this session undoes to it', async () => {
    await drag('to', 3);
    await reads('First draft | 4 changes | Page opened');
    await lacks('today');
    await key('z', 12, 90);
    await reads('First draft | 5 changes | Typing');
    await key('z', 4, 90);
    await reads('First draft | 4 changes | Page opened');
    await drag('to', 4);
    await reads('First draft | 5 changes | Typing');
  });

  await test('changes are drawn around the text', async () => {
    const boxes = await browser.eval(
      `(() => { const near = (a, b) => Math.abs(a.left - b.left) < 6 && Math.abs(a.right - b.right) < 6 && Math.abs(a.top - b.top) < 5; const drawn = (kind) => [...document.querySelectorAll('[data-mdx-highlights] [data-kind=' + kind + ']')].map(x => x.getBoundingClientRect()); return ['ins', 'del'].map(kind => { const [el] = [...document.querySelectorAll('mdx-' + kind)].filter(x => x.textContent.trim() && !x.querySelector('*:not(mdx-text)')); return !!el && drawn(kind).some(x => near(x, el.getBoundingClientRect())); }); })()`
    );
    equal(boxes, [true, true]);
  });

  await test('moves a handle by keyboard', async () => {
    await browser.eval(`document.querySelector('[data-handle=from]').focus()`);
    await key('ArrowRight', 0, 39);
    await reads('Reword the intro | 4 changes | Typing');
    await key('ArrowRight', 0, 39);
    await key('ArrowRight', 0, 39);
    await reads('Page opened | 1 change | Typing');
    equal(await browser.eval(`document.activeElement.dataset.handle`), 'from');
  });

  await test('hot refresh: the file changing mid-drag', async () => {
    await browser.eval(
      `window.kept = true; scrollTo({ top: 700, behavior: 'instant' }); window.handle = document.querySelector('[data-handle=from]')`
    );
    await hold('from');
    const { x, y } = await stop(1);
    await mouse('mouseMoved', x, y);
    await reads('Reword the intro | 4 changes | Typing');
    const scroll = await browser.eval('scrollY');
    writeFileSync(
      FILE,
      read().replace('Filler paragraph number 9', 'Outside paragraph number 9')
    );
    await reads('Reword the intro | 5 changes | Changed on disk');
    await shows('<mdx-ins>Outside</mdx-ins>');
    equal(
      await browser.eval(
        `handle.isConnected && handle.hasAttribute('data-held') && scrollY`
      ),
      scroll
    );
    const next = await stop(0);
    await mouse('mouseMoved', next.x, next.y);
    await reads('First draft | 6 changes | Changed on disk');
    await mouse('mouseReleased', next.x, next.y);
    equal(
      await browser.eval(
        `[window.kept, handle.hasAttribute('data-held'), Math.abs(scrollY - ${scroll}) < 150]`
      ),
      [true, false, true]
    );
  });

  await test('hot refresh: many changes while dragging', async () => {
    await hold('from');
    for (let i = 0; i < 12; i++) {
      const { x, y } = await stop(i % 3);
      await mouse('mouseMoved', x, y);
      if (i % 3 == 0)
        writeFileSync(
          FILE,
          read().replace(
            /number 7[^,]*,/,
            `number 7 ${'again '.repeat(i + 1).trim()},`
          )
        );
      await Bun.sleep(40);
    }
    const { x, y } = await stop(1);
    await mouse('mouseMoved', x, y);
    await mouse('mouseReleased', x, y);
    await until(
      async () =>
        (await bar())?.startsWith('Reword the intro') &&
        (await bar())?.endsWith('Changed on disk')
    );
    let last: string | null = '';
    await until(async () => {
      const before = last;
      last = (await bar()) + (await body());
      return last == before || void (await Bun.sleep(800));
    });
    await shows('again '.repeat(10).trim());
    equal(await browser.eval('window.kept'), true);
  });

  await test('hot refresh: the section around the page', async () => {
    const before = 'Reword the intro | 6 changes | Changed on disk';
    await reads(before);
    writeFileSync(
      SECTION,
      readFileSync(SECTION, 'utf8').replace('<mark>', '<mark title="new">')
    );
    await until(() =>
      browser.eval(`!!document.querySelector('mark[title=new]')`)
    );
    await shows('<mdx-ins>Outside</mdx-ins>');
    equal(await bar(), before);
    equal(await browser.eval('handle.isConnected && window.kept'), true);
  });

  await test('hot refresh: a syntax error, then its fix', async () => {
    const good = read();
    const shown = await bar();
    writeFileSync(FILE, good + '\n<Broken\n');
    await Bun.sleep(600);
    equal(await bar(), shown);
    await shows('<mdx-ins>Outside</mdx-ins>');
    equal(
      await browser.eval(`!!document.querySelector('vite-error-overlay')`),
      false
    );
    writeFileSync(FILE, good);
    await Bun.sleep(600);
    equal(await bar(), shown);
    equal(await browser.eval('handle.isConnected && window.kept'), true);
  });

  await test('a commit made meanwhile joins the timeline', async () => {
    const before = await browser.eval(
      `document.querySelectorAll('[data-stop=commit]').length`
    );
    git('commit', '-qam', 'Meanwhile');
    await browser.eval(`window.dispatchEvent(new Event('focus'))`);
    await until(
      async () =>
        (await browser.eval(
          `document.querySelectorAll('[data-stop=commit]').length`
        )) ==
        before + 1
    );
    equal((await bar())!.startsWith('Reword the intro'), true);
  });

  await test('a full reload comes back to the same diff', async () => {
    await browser.eval(`scrollTo({ top: 600, behavior: 'instant' })`);
    await Bun.sleep(100);
    const before = await bar();
    await browser.send('Page.reload');
    await until(async () => (await browser.eval('window.kept')) == undefined);
    await until(async () => (await bar()) == before);
    await shows('<mdx-ins>Outside</mdx-ins>');
  });

  await test('a click in the diff goes on editing there, without the text moving', async () => {
    await browser.eval('window.kept = 2');
    const box = await browser.eval(
      `(() => { const el = ${RUN('Filler paragraph number 2')}; el.scrollIntoView({ block: 'center', behavior: 'instant' }); const r = document.createRange(); r.setStart(el.firstChild, 6); r.setEnd(el.firstChild, 7); const { left, top, height } = r.getBoundingClientRect(); return { left, y: top + height / 2, top: el.getBoundingClientRect().top }; })()`
    );
    await mouse('mousePressed', box.left, box.y);
    await mouse('mouseReleased', box.left, box.y);
    await until(
      async () =>
        !(await bar()) &&
        (await browser.eval(`document.activeElement.isContentEditable`))
    ).catch(async () => {
      throw new Error(
        `not editing: ${await browser.eval(`JSON.stringify([window.kept, document.querySelector('[data-bar] p')?.textContent, document.elementFromPoint(${box.left}, ${box.y})?.outerHTML.slice(0, 200)])`)}`
      );
    });
    equal(
      await browser.eval(
        `[getSelection().focusNode.data.slice(0, 24), getSelection().focusOffset]`
      ),
      ['Filler paragraph number 2', 6].map((x) =>
        typeof x == 'string' ? x.slice(0, 24) : x
      )
    );
    const moved = await browser.eval(
      `${RUN('Filler paragraph number 2')}.getBoundingClientRect().top`
    );
    if (Math.abs(moved - box.top) > 2)
      throw new Error(`moved by ${moved - box.top}`);
    await lacks('mdx-ins');
    const before = read();
    await type('Filler paragraph number 2', ' More.');
    await Bun.sleep(400);
    await open();
    await shows('<mdx-ins> More.</mdx-ins>');
    await key('s', 4, 83);
    await until(async () => read() != before);
    equal(
      read(),
      before
        .replace('A heading to change', 'A heading to change today')
        .replace(
          'number 2, so the page scrolls.',
          'number 2, so the page scrolls. More.'
        )
    );
    await until(async () => (await bar())?.includes('No changes'));
    await key('Escape');
    await until(async () => !(await bar()));
    equal(
      await browser.eval(
        `document.documentElement.hasAttribute('data-mdx-editing')`
      ),
      true
    );
  });

  await test('hot refresh: a page saved broken, with nothing unsaved', async () => {
    const good = read();
    await open();
    const shown = await body();
    writeFileSync(FILE, good + '\n<Broken\n');
    await until(async () => (await bar())?.includes("can't be read"));
    equal(await body(), shown);
    writeFileSync(FILE, good);
    await until(async () => /\d changes?|No changes/.test((await bar())!));
    await key('Escape');
    await until(async () => !(await bar()));
  });

  await test('leaving the page closes it', async () => {
    await open();
    await browser.eval(
      `document.querySelector('a[href="/docs/second"]').click()`
    );
    await until(() => browser.eval(`!!${RUN('brought you here')}`)).catch(
      async () => {
        throw new Error(`still at ${await browser.eval('location.pathname')}`);
      }
    );
    await until(async () => !(await bar()));
  });

  equal(browser.errors.filter((x) => !x.includes('WebSocket')).join('\n'), '');
} catch (error) {
  failed++;
  console.log('FAIL ', (error as Error).message.slice(0, 1500));
} finally {
  await browser.close().catch(() => {});
  app.kill();
  await app.exited;
  const log =
    (await new Response(app.stdout).text()) +
    (await new Response(app.stderr).text());
  if (process.env.LOG || (failed && process.env.DEBUG))
    console.log(log.slice(-2500));
  for (const x of [ROOT, profile]) rmSync(x, { recursive: true, force: true });
}

console.log(failed ? `${failed} failed` : 'all passed');
process.exit(failed ? 1 : 0);
