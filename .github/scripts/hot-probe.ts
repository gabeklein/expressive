import { mkdirSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { createServer as listen } from 'node:net';
import { dirname, join, resolve } from 'node:path';
import type { Plugin, ViteDevServer } from 'vite';

import inspect from '../../packages/inspect/src/vite';
import domHot from '../../packages/dom/src/vite';
import reactHot from '../../packages/react/src/vite';
import { expressive } from '../../packages/web/src/vite';
import mdx from '../../packages/mdx/src/vite';
import { Browser, CHROME, until, within } from './chrome';

/**
 * Class and component HMR, end to end: a fixture app per host, on the examples
 * app's toolchain, runs under a Vite dev server with the host's hot plugin and
 * inspect's relay; headless Chrome loads it, and each scenario edits a module
 * and asserts - through the relay where state is the question - that the edit
 * applied, state survived and the app still works. A server section drives
 * Vite's module runner the way a session host would. The browser modes skip
 * when Chrome is absent; set `CHROME` to a binary.
 */
const chrome = await Bun.file(CHROME).exists();

type Mode = 'react' | 'strict' | 'dom';

const host = (mode: Mode) => (mode == 'dom' ? 'dom' : 'react');

const examples = createRequire(resolve('examples/package.json'));
const { createServer, createServerModuleRunner } = (await import(examples.resolve('vite'))) as typeof import('vite');
const { default: react } = (await import(examples.resolve('@vitejs/plugin-react'))) as typeof import('@vitejs/plugin-react');

const ROOT = resolve('examples/.hot-probe');
const src = (pkg: string) => resolve('packages', pkg, 'src');

const shared: Record<string, string> = {
  'timer.tsx': `import { Component } from '@expressive/mvc';

export class Timer extends Component {
  count = 0;

  new() {
    const id = setInterval(() => this.count++, 20);
    return () => clearInterval(id);
  }

  render() {
    return <p id="timer" style={{ color: 'rgb(255, 0, 0)' }}>tick {this.count}</p>;
  }
}
`,
  'settings.ts': `import { Model } from '@expressive/mvc';

export class Settings extends Model {
  unit = 's';

  format(n: number) {
    return n + this.unit;
  }
}
`,
  'clock.tsx': `import { Component, get } from '@expressive/mvc';
import { Settings } from './settings';

export class Clock extends Component {
  settings = get(Settings);
  seconds = 5;

  render() {
    const { settings, seconds } = this;
    const { unit } = settings;

    return <p id="clock" data-unit={unit}>{settings.format(seconds)}</p>;
  }
}
`,
  'child.ts': `import { Model } from '@expressive/mvc';

export class Child extends Model {
  value = 1;

  label() {
    return 'child ' + this.value;
  }
}
`,
  'parent.tsx': `import { Component } from '@expressive/mvc';
import { Child } from './child';

export class Parent extends Component {
  child = new Child();

  render() {
    const { child } = this;
    const { value } = child;

    return <p id="child" data-value={value}>{child.label()}</p>;
  }
}
`,
  'row.ts': `import { Model } from '@expressive/mvc';

export class Row extends Model {
  n = 0;

  text() {
    return 'row ' + this.n;
  }
}
`,
  'list.tsx': `import { Component, has } from '@expressive/mvc';
import { Row } from './row';

export class List extends Component {
  rows = has(Row);

  new() {
    for (const n of [1, 2, 3]) this.rows.add({ n });
  }

  render() {
    return <ul id="rows">{[...this.rows].map((row) => <li key={row.n}>{row.text()}</li>)}</ul>;
  }
}
`,
  'theme.ts': `import { Model } from '@expressive/mvc';

export class Theme extends Model {
  hue = 'red';

  get label() {
    return 'theme ' + this.hue;
  }
}
`,
  'themed.tsx': `import { Theme } from './theme';

export const Themed = () => <p id="themed">view {Theme.get().label}</p>;
`,
  'base.ts': `import { Model } from '@expressive/mvc';

export class Base extends Model {
  amount = 1;

  describe() {
    return 'base ' + this.amount;
  }
}
`,
  'derived.tsx': `import { Component } from '@expressive/mvc';
import { Base } from './base';

export class Derived extends Base {}

export class Shown extends Component {
  item = new Derived();

  render() {
    const { item } = this;
    const { amount } = item;

    return <p id="derived" data-amount={amount}>{item.describe()}</p>;
  }
}
`,
  'watcher.tsx': `import { Component } from '@expressive/mvc';

const log = ((window as any).__effect ||= { runs: 0, cleanups: 0 });

export class Watcher extends Component {
  value = 1;

  new() {
    return this.get((self) => {
      void self.value;
      log.runs++;
      return () => void log.cleanups++;
    });
  }

  render() {
    return <p id="watcher">watch {this.value}</p>;
  }
}
`,
  'models/counter.ts': `import { Model } from '@expressive/mvc';

export class Counter extends Model {
  total = 1;

  show() {
    return 'count ' + this.total;
  }
}
`,
  'models/index.ts': `export { Counter } from './counter';
`,
  'barrel.tsx': `import { Component } from '@expressive/mvc';
import { Counter } from './models';

export class Tally extends Component {
  counter = new Counter();

  render() {
    const { counter } = this;
    const { total } = counter;

    return <p id="barrel" data-total={total}>{counter.show()}</p>;
  }
}
`,
  'page.tsx': `import { Component } from '@expressive/mvc';

export class Page extends Component {
  visits = 2;

  render() {
    return <p id="page">page {this.visits}</p>;
  }
}
`,
  'away.tsx': `import { Component } from '@expressive/mvc';

(window as any).__away = ((window as any).__away || 0) + 1;

export class Away extends Component {
  render() {
    return <p id="away">away</p>;
  }
}
`,
  'routed.tsx': `import { Route } from '@expressive/url';
import { Page } from './page';
import { Away } from './away';

export const Routed = () => (
  <Route>
    <Route as={Page} />
    <Route to="away" as={Away} />
  </Route>
);
`,
  'pack.ts': `import { Style } from '@expressive/dom';

class Pack extends Style {
  tone(value: string) {
    return { color: value };
  }
}

export const style = Pack.use();
`,
  'tint.tsx': `import { Style } from '@expressive/dom';

class Tint extends Style {
  readonly $hue = '--probe-hue';
}

const tint = Tint.use({ $hue: 'rgb(255, 0, 0)' });

export const Hued = () => <i id="hued">hued</i>;

tint(Hued, ($) => ({ color: $.hue }));
`,
  'badge.tsx': `import { Component } from '@expressive/mvc';
import { style } from './pack';

export class Badge extends Component {
  clicks = 0;

  render() {
    return <b id="badge">badge {this.clicks}</b>;
  }
}

style(Badge, { tone: 'rgb(255, 0, 0)' });

export const Wrapper = () => <div id="wrapper"><Badge /></div>;
`,
  'loader.tsx': `import { Component, set } from '@expressive/mvc';

export class Loader extends Component {
  data = set<string>();
  fallback = <p id="loader">loading</p>;

  render() {
    return <p id="loader">loaded {this.data}</p>;
  }
}
`,
  'late.tsx': `import { Component } from '@expressive/mvc';

export default class Late extends Component {
  seen = 1;

  render() {
    return <p id="late">late {this.seen}</p>;
  }
}
`,
  'kit.tsx': `import { Component, map, ref, set } from '@expressive/mvc';

export class Kit extends Component {
  node = ref<HTMLElement>();
  tags = map<string, number>();
  base = 2;
  doubled = set((self: Kit) => self.base * 2);

  new() {
    this.tags.set('a', 1);
  }

  format(doubled: number, size: number) {
    return 'kit ' + doubled + ' ' + size;
  }

  probe() {
    return this.node.current?.id + ':' + this.tags.get('a') + ':' + this.doubled;
  }

  render() {
    const { doubled, tags } = this;

    return <p id="kit" ref={this.node}>{this.format(doubled, tags.size)}</p>;
  }
}
`,
  'pill.tsx': `import { Component } from '@expressive/mvc';

export class Pill extends Component {
  tag = '';
  hits = 0;

  render() {
    const { tag, hits } = this;

    return <i id={'pill-' + tag} onClick={() => this.hits++}>pill {hits}</i>;
  }
}
`,
  'vault.tsx': `import { Component } from '@expressive/mvc';

export class Vault extends Component {
  #key = 'k';

  reveal() {
    return 'vault ' + this.#key;
  }

  render() {
    return <p id="vault">{this.reveal()}</p>;
  }
}
`,
  'deck.tsx': `import { Component } from '@expressive/mvc';

export class Deck extends Component {
  title = 'deck';

  Header() {
    const { title } = this;

    return <h2 id="deck">{title} head</h2>;
  }

  render() {
    return <this.Header />;
  }
}
`,
  'folio.tsx': `import { Component, Model } from '@expressive/mvc';

class Hits extends Model {
  count = 0;
}

export class Folio extends Model {
  title = 'folio';
  hits = new Hits();

  Header() {
    const { title, hits } = this;

    return <h3 id="folio" onClick={() => hits.count++}>{title} head {hits.count}</h3>;
  }
}

export class Shelf extends Component {
  folio = new Folio();

  render() {
    return <this.folio.Header />;
  }
}
`,
  'guard.tsx': `import { Component } from '@expressive/mvc';

function Fuse({ label }: { label: string }) {
  const { armed } = Guard.get();

  if (armed) throw new Error('boom');

  return <p id="guard">{label}</p>;
}

export class Guard extends Component {
  armed = false;

  async catch() {
    this.fallback = <p id="guard">caught</p>;
    await new Promise((resolve) => ((window as any).__recover = resolve));
  }

  render() {
    return <Fuse label="safe" />;
  }
}
`,
  'unnamed.tsx': `import { Component } from '@expressive/mvc';

export function Caption() {
  return <i>caption</i>;
}

export default class extends Component {
  count = 0;

  render() {
    return <p><button id="unnamed" onClick={() => this.count++}>unnamed {this.count}</button><Caption /></p>;
  }
}
`,
  'phrase.ts': `import { Model } from '@expressive/mvc';

export class Phrase extends Model {}

export default () => 'phrase';
`,
  'phrased.tsx': `import phrase from './phrase';

export const Phrased = () => <p id="phrase">{phrase()}</p>;
`,
  'titled.tsx': `import { Component } from '@expressive/mvc';

export class Rule extends Component {
  render() {
    return <hr />;
  }
}

export default () => <div><b id="titled">old</b><Rule /></div>;
`,
  'stage.tsx': `import { Component, pending, set } from '@expressive/mvc';

function Scene() {
  const stage = Stage.get();
  const { step } = stage;

  if (step == 2) return <p id="stage">{stage.label(step)} {stage.extra}</p>;

  return <p id="stage">{stage.label(step)}</p>;
}

export class Stage extends Component {
  step = 1;
  extra = set<string>();
  fallback = <p id="stage">wait</p>;

  go() {
    pending(() => {
      this.step = 2;
    });
  }

  label(step: number) {
    return 'scene ' + step;
  }

  render() {
    return <Scene />;
  }
}
`,
  'labels.ts': `import { Model } from '@expressive/mvc';

export const PREFIX = 'note';

export class Note extends Model {
  count = 1;
}
`,
  'noted.tsx': `import { Component } from '@expressive/mvc';
import { Note, PREFIX } from './labels';

export class Noted extends Component {
  note = new Note();

  render() {
    const { count } = this.note;

    return <p id="note">{PREFIX} {count}</p>;
  }
}
`
};

const shell = (from: string) => `import { Component } from '@expressive/mvc';
${from == 'react'
  ? `import { lazy } from 'react';

const Late = lazy(() => import('./late'));`
  : `
const Late = () => import('./late');`}

export class Shell extends Component {
  fallback = <p id="late">wait</p>;

  render() {
    return <Late />;
  }
}
`;

function app(mode: Mode) {
  const badge = mode == 'dom';

  return `import { Component } from '@expressive/mvc';
import { Timer } from './timer';
import { Clock } from './clock';
import { Settings } from './settings';
import { Parent } from './parent';
import { List } from './list';
import { Theme } from './theme';
import { Themed } from './themed';
import { Shown } from './derived';
import { Watcher } from './watcher';
import { Tally } from './barrel';
import { Routed } from './routed';
import { Loader } from './loader';
import { Shell } from './shell';
import { Kit } from './kit';
import { Pill } from './pill';
import { Noted } from './noted';
import { Vault } from './vault';
import { Deck } from './deck';
import { Guard } from './guard';
import { Stage } from './stage';
import Unnamed from './unnamed';
import { Phrased } from './phrased';
import Titled from './titled';
${badge ? "import { Wrapper } from './badge';\nimport { Shelf } from './folio';\nimport { Hued } from './tint';\n" : ''}
export const App = () => (
  <Component for={Settings}>
  <Component for={Theme}>
    <Timer />
    <Clock />
    <Parent />
    <List />
    <Themed />
    <Shown />
    <Watcher />
    <Tally />
    <Routed />
    <Loader />
    <Shell />
    <Kit />
    <Pill tag="a" />
    <Pill tag="b" />
    <Noted />
    <Vault />
    <Deck />
    <Guard />
    <Stage />
    <Unnamed />
    <Phrased />
    <Titled />
    ${badge ? '<Wrapper /><Shelf /><Hued />' : ''}
  </Component>
  </Component>
);
`;
}

const main: Record<Mode, string> = {
  react: `import '@expressive/react';
import { createRoot } from 'react-dom/client';
import { App } from './app';

createRoot(document.getElementById('root')!).render(<App />);
`,
  strict: `import '@expressive/react';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './app';

createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>);
`,
  dom: `import { render } from '@expressive/dom';
import { App } from './app';

render(<App />, document.getElementById('root')!);
`
};

function write(dir: string, files: Record<string, string>) {
  for (const [name, text] of Object.entries(files)) {
    mkdirSync(dirname(join(dir, name)), { recursive: true });
    writeFileSync(join(dir, name), text);
  }
}

function freePort() {
  return new Promise<number>((done, fail) => {
    const probe = listen().once('error', fail);

    probe.listen(0, '127.0.0.1', () => {
      const { port } = probe.address() as { port: number };
      probe.close(() => done(port));
    });
  });
}

async function serve(mode: Mode, dir: string) {
  const plugins: Plugin[] = host(mode) == 'react' ? [react(), inspect(), reactHot()] : [inspect(), domHot()];
  const server = await createServer({
    configFile: false,
    root: dir,
    logLevel: 'silent',
    cacheDir: join(ROOT, `.vite-${mode}`),
    plugins,
    esbuild: host(mode) == 'dom' ? { jsx: 'automatic', jsxImportSource: '@expressive/dom' } : undefined,
    resolve: {
      alias: {
        host: src(host(mode)),
        '@expressive/inspect': src('inspect'),
        '@expressive/url': src('url'),
        '@expressive/react': src('react'),
        '@expressive/dom': src('dom'),
        '@expressive/jsx': src('jsx'),
        '@expressive/mvc': src('mvc')
      }
    },
    server: { host: '127.0.0.1', port: await freePort(), strictPort: true }
  });

  await server.listen();

  const address = server.httpServer!.address() as { port: number };
  return { server, base: `http://127.0.0.1:${address.port}` };
}

/**
 * `until` for an edit: also waits for the watcher to report it, then stay quiet. Without fsevents, chokidar drops a second
 * change to a file within 50ms of the last and holds an unlink for 100ms, so an edit made sooner may never reach the server.
 */
function watching(vite: ViteDevServer) {
  let told = 0;
  const tell = () => (told = Date.now());

  vite.watcher.on('raw', tell).on('all', tell);

  return async (check: () => Promise<boolean>) => {
    await until(check);
    await until(async () => told && Date.now() - told > 150).catch(() => {
      throw new Error(told ? 'the watcher never went quiet' : 'the watcher never reported the edit');
    });
    told = 0;
  };
}

/** Write a file, but not until the watcher has reported the last write to it and would report another - see `watching`. */
function saving(vite: ViteDevServer) {
  const told = new Map<string, number>();

  vite.watcher.on('all', (_, file) => told.set(file, Date.now()));

  return async (file: string, text: string) => {
    await until(async () => Date.now() - (told.get(file) ?? 0) > 100).catch(() => {
      throw new Error(`the watcher never reported the last edit to ${file}`);
    });
    told.set(file, Infinity);
    await Bun.write(file, text);
  };
}

const sleep = (ms: number) => Bun.sleep(ms);

let stalled = 0;

const shut = (vite: ViteDevServer) => async () => {
  vite.httpServer?.closeAllConnections?.();
  await within('vite.close()', vite.close());
};

async function teardown(name: string, ...steps: (() => Promise<unknown>)[]) {
  for (const step of steps)
    await step().catch((error) => {
      stalled++;
      console.log(`FAIL [${name}] teardown: ${error instanceof Error ? error.message : error}`);
    });
}

async function run(mode: Mode) {
  const dir = join(ROOT, mode);
  const files = {
    ...shared,
    'shell.tsx': shell(host(mode) == 'dom' ? '@expressive/dom' : 'react'),
    'app.tsx': app(mode),
    'main.tsx': main[mode]
  };

  if (mode != 'dom') {
    delete files['badge.tsx'];
    delete files['pack.ts'];
    delete files['tint.tsx'];
    delete files['folio.tsx'];
  }

  write(dir, {
    ...files,
    'index.html': '<!doctype html><html><body><div id="root"></div><script type="module" src="/main.tsx"></script></body></html>'
  });

  const { server, base } = await serve(mode, dir);
  const save = saving(server);
  const browser = new Browser();
  const results: [string, boolean, string?][] = [];

  const relay = async (...call: unknown[]) => {
    const response = await fetch(`${base}/__inspect`, { method: 'POST', body: JSON.stringify(call) });
    const body = await response.json();
    if (!response.ok) throw new Error(body.error);
    return body;
  };

  const edit = async (file: string, ...pairs: string[]) => {
    const path = join(dir, file);
    let text = await Bun.file(path).text();

    for (let i = 0; i < pairs.length; i += 2) {
      if (!text.includes(pairs[i])) throw new Error(`"${pairs[i]}" not in ${file}`);
      text = text.replace(pairs[i], pairs[i + 1]);
    }

    await save(path, text);
  };

  const hot = async (since: number) => {
    const events = (await relay('journal.frames', { since })).flatMap((frame: any) => frame.events);
    return {
      patched: (type: string) => events.some((e: any) => e.kind == 'hot' && e.key == 'patch' && e.type == type),
      destroyed: (type: string) => events.some((e: any) => e.kind == 'destroy' && e.type == type)
    };
  };

  const scenario = async (name: string, body: () => Promise<void>) => {
    try {
      await body();
      results.push([name, true]);
      console.log(`PASS [${mode}] ${name}`);
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      results.push([name, false, reason]);
      console.log(`FAIL [${mode}] ${name} - ${reason}`);
    }
  };

  const see = (selector: string, expected: string, timeout?: number) =>
    until(async () => (await browser.text(selector)) == expected, timeout).catch(async () => {
      throw new Error(`${selector} shows ${JSON.stringify(await browser.text(selector))}, expected ${JSON.stringify(expected)}`);
    });

  const check = (condition: unknown, message: string) => {
    if (!condition) throw new Error(message);
  };

  try {
    await browser.open(base + '/', join(ROOT, `.chrome-${mode}`));
    await until(async () => (await (await fetch(`${base}/__inspect`)).json()).length > 0, 15000);
    await until(async () => {
      await until(() => browser.text('#timer'));
      await browser.eval(`window.__probe = 'alive'`);
      await sleep(1500);
      return (await browser.eval('window.__probe')) === 'alive';
    }, 20000);

    const orphans = async () => (await relay('health')).orphans as number;
    const { baseline } = await until(async () => {
      const count = await orphans();
      await sleep(300);
      return (await orphans()) == count && { baseline: count };
    });
    const alive = async () => (await browser.eval('window.__probe')) === 'alive';

    await scenario('timer keeps its count and rate through a render edit', async () => {
      const a = await relay('get', 'Timer.count');
      await sleep(400);
      const b = await relay('get', 'Timer.count');

      await edit('timer.tsx', "'rgb(255, 0, 0)'", "'rgb(0, 0, 255)'");
      await until(async () => (await browser.color('#timer')) == 'rgb(0, 0, 255)');

      const c = await relay('get', 'Timer.count');
      await sleep(400);
      const d = await relay('get', 'Timer.count');

      check(c >= b, `count reset: ${b} before, ${c} after`);
      check(d - c > (b - a) * 0.4, `stopped ticking: ${b - a} then ${d - c} per 400ms`);
      check(d - c < (b - a) * 1.7, `interval doubled: ${b - a} then ${d - c} per 400ms`);
      check(await alive(), 'page reloaded');
    });

    await scenario('class reached through get() takes a method edit, both keep state', async () => {
      await relay('set', 'Clock.seconds', 7);
      await relay('set', 'Settings.unit', 'm');
      await see('#clock', '7m');

      const since = await relay('journal.seq');
      await edit('settings.ts', 'return n + this.unit;', "return '[' + n + this.unit + ']';");
      await see('#clock', '[7m]');

      const journal = await hot(since);
      check(journal.patched('Settings'), 'no patch recorded for Settings');
      check(!journal.destroyed('Settings') && !journal.destroyed('Clock'), 'an instance was destroyed');
      check(await alive(), 'page reloaded');
    });

    await scenario('owned child is patched in place', async () => {
      await relay('set', 'Child.value', 3);
      await see('#child', 'child 3');
      await edit('child.ts', "return 'child ' + this.value;", "return 'kid ' + this.value;");
      await see('#child', 'kid 3');
      check(await alive(), 'page reloaded');
    });

    await scenario('collection rows keep their members through a row edit', async () => {
      await see('#rows', 'row 1row 2row 3');

      const since = await relay('journal.seq');
      await edit('row.ts', "return 'row ' + this.n;", "return 'item ' + this.n;");
      await see('#rows', 'item 1item 2item 3');
      check(!(await hot(since)).destroyed('Row'), 'a row was destroyed');
      check(await alive(), 'page reloaded');
    });

    await scenario('provided class takes a getter edit, consumer stays connected', async () => {
      await relay('set', 'Theme.hue', 'blue');
      await see('#themed', 'view theme blue');
      await edit('theme.ts', "return 'theme ' + this.hue;", "return 'palette ' + this.hue;");
      await see('#themed', 'view palette blue');

      await relay('set', 'Theme.hue', 'green');
      await see('#themed', 'view palette green');
      check(await alive(), 'page reloaded');
    });

    await scenario('function component edit keeps the state it reads', async () => {
      await edit('themed.tsx', 'view {Theme', 'seen {Theme');
      await see('#themed', 'seen palette green');
      check(await alive(), 'page reloaded');
    });

    await scenario('subclass in another module follows a base class edit', async () => {
      await relay('set', 'Derived.amount', 4);
      await see('#derived', 'base 4');
      await edit('base.ts', "return 'base ' + this.amount;", "return 'core ' + this.amount;");
      await see('#derived', 'core 4');
      check(await alive(), 'page reloaded');
    });

    await scenario('effect re-runs once per patch, its cleanup with it', async () => {
      const before = await browser.eval('({ ...window.__effect })');

      check(before.runs == before.cleanups + 1, `effect leaked before editing: ${JSON.stringify(before)}`);
      await edit('watcher.tsx', "watch {this.value}", "seen {this.value}");
      await see('#watcher', 'seen 1');
      await sleep(300);

      const after = await browser.eval('({ ...window.__effect })');

      check(after.runs == after.cleanups + 1, `effect leaked: ${JSON.stringify(after)}`);
      check(after.runs - before.runs <= 1, `effect ran ${after.runs - before.runs} times for one edit`);

      await relay('set', 'Watcher.value', 2);
      await see('#watcher', 'seen 2');
      check(await alive(), 'page reloaded');
    });

    await scenario('class re-exported through a barrel is patched', async () => {
      await relay('set', 'Counter.total', 9);
      await see('#barrel', 'count 9');
      await edit('models/counter.ts', "return 'count ' + this.total;", "return 'total ' + this.total;");
      await see('#barrel', 'total 9');
      check(await alive(), 'page reloaded');
    });

    await scenario('routed page takes a render edit, route and page state kept', async () => {
      await relay('set', 'Page.visits', 5);
      await see('#page', 'page 5');
      await edit('page.tsx', 'page {this.visits}', 'viewed {this.visits}');
      await see('#page', 'viewed 5');
      check(await alive(), 'page reloaded');
    });

    if (mode == 'dom')
      await scenario('style map edit applies without a reset (dom)', async () => {
        await relay('set', 'Badge.clicks', 5);
        await see('#badge', 'badge 5');
        await edit('badge.tsx', "style(Badge, { tone: 'rgb(255, 0, 0)' });", "style(Badge, { tone: 'rgb(0, 128, 0)' });");
        await until(async () => (await browser.color('#badge')) == 'rgb(0, 128, 0)');
        check((await browser.text('#badge')) == 'badge 5', 'clicks reset');
        check(await alive(), 'page reloaded');
      });

    if (mode == 'dom')
      await scenario('variable default edit replaces the stale root (dom)', async () => {
        await until(async () => (await browser.color('#hued')) == 'rgb(255, 0, 0)');
        await edit('tint.tsx', "Tint.use({ $hue: 'rgb(255, 0, 0)' })", "Tint.use({ $hue: 'rgb(0, 128, 0)' })");
        await until(async () => (await browser.color('#hued')) == 'rgb(0, 128, 0)');
        check(await alive(), 'page reloaded');
      });

    if (mode == 'dom')
      await scenario('style pack edit rebinds its components without a reset (dom)', async () => {
        await relay('set', 'Badge.clicks', 6);
        await see('#badge', 'badge 6');
        await edit('pack.ts', 'return { color: value };', "return { color: value == 'rgb(0, 128, 0)' ? 'rgb(0, 0, 255)' : value };");
        await until(async () => (await browser.color('#badge')) == 'rgb(0, 0, 255)');
        check((await browser.text('#badge')) == 'badge 6', 'clicks reset');
        check(await alive(), 'page reloaded');
      });

    await scenario('interaction still works after every edit', async () => {
      await relay('set', 'Clock.seconds', 11);
      await see('#clock', '[11m]');
      await relay('set', 'Child.value', 8);
      await see('#child', 'kid 8');
    });

    const overlay = () => browser.eval(`!!document.querySelector('vite-error-overlay')`);

    await scenario('a syntax error, then its fix, patches from the last good version', async () => {
      const since = await relay('journal.seq');
      await edit('theme.ts', "return 'palette ' + this.hue;", "return 'palette ' + ;");
      await until(overlay);
      await edit('theme.ts', "return 'palette ' + ;", "return 'hue ' + this.hue;");
      await see('#themed', 'seen hue green');
      check(!(await overlay()), 'error overlay still up');
      check(!(await hot(since)).destroyed('Theme'), 'Theme was destroyed');
      check(await alive(), 'page reloaded');
    });

    await scenario('rapid saves settle on the last one', async () => {
      await relay('set', 'Page.visits', 6);
      await see('#page', 'viewed 6');

      for (const [from, to] of [['viewed {', 'one {'], ['one {', 'two {'], ['two {', 'three {']])
        await edit('page.tsx', from, to);

      await see('#page', 'three 6');
      await sleep(500);
      check((await browser.text('#page')) == 'three 6', `settled on ${await browser.text('#page')}`);

      const since = await relay('journal.seq');
      await browser.eval(`import('/page.tsx?t=1000000000000').then(() => true)`);
      check(!(await hot(since)).patched('Page'), 'an older version, run last, patched the class');
      check(await alive(), 'page reloaded');
    });

    await scenario('model and view saved together both apply', async () => {
      await edit('child.ts', "return 'kid ' + this.value;", "return 'tot ' + this.value;");
      await edit('parent.tsx', '{child.label()}</p>', '{child.label()}!</p>');
      await see('#child', 'tot 8!');
      check(await alive(), 'page reloaded');
    });

    await scenario('adding a class to a module leaves the rest patching', async () => {
      const since = await relay('journal.seq');
      await edit(
        'child.ts',
        'export class Child', 'export class Spare extends Model {\n  on = true;\n}\n\nexport class Child',
        "return 'tot ' + this.value;", "return 'add ' + this.value;"
      );
      await see('#child', 'add 8!');
      check((await hot(since)).patched('Child'), 'no patch recorded for Child');
      check(await alive(), 'page reloaded');
    });

    await scenario('removing a class re-runs importers without a reload', async () => {
      const since = await relay('journal.seq');
      await edit(
        'child.ts',
        'export class Spare extends Model {\n  on = true;\n}\n\n', '',
        "return 'add ' + this.value;", "return 'less ' + this.value;"
      );
      await see('#child', 'less 8!');
      check(!(await hot(since)).destroyed('Child'), 'Child was destroyed');
      await relay('set', 'Child.value', 9);
      await see('#child', 'less 9!');
      check(await alive(), 'page reloaded');
    });

    await scenario('a plain export change re-runs importers, their classes patched', async () => {
      await relay('set', 'Note.count', 3);
      await see('#note', 'note 3');
      await edit('labels.ts', "PREFIX = 'note'", "PREFIX = 'memo'");
      await see('#note', 'memo 3');
      await relay('set', 'Note.count', 4);
      await see('#note', 'memo 4');
      check(await alive(), 'page reloaded');
    });

    await scenario('editing a suspended component applies once it resolves', async () => {
      await see('#loader', 'loading');

      const since = await relay('journal.seq');
      await edit('loader.tsx', 'loaded {', 'ready {');
      await until(async () => (await hot(since)).patched('Loader'));
      check((await browser.text('#loader')) == 'loading', 'fallback dropped before resolving');

      await relay('set', 'Loader.data', 'yes');
      await see('#loader', 'ready yes');
      check(await alive(), 'page reloaded');
    });

    await scenario('lazily loaded component takes a render edit', async () => {
      await see('#late', 'late 1');
      await relay('set', 'Late.seen', 4);
      await see('#late', 'late 4');
      await edit('late.tsx', 'late {', 'later {');
      await see('#late', 'later 4');
      check(await alive(), 'page reloaded');
    });

    await scenario('ref, map and computed keep their values through a method edit', async () => {
      await relay('set', 'Kit.base', 3);
      await relay('set', 'Kit.tags.b', 5);
      await see('#kit', 'kit 6 2');
      await edit('kit.tsx', "return 'kit ' +", "return 'box ' +");
      await see('#kit', 'box 6 2');

      const probe = await relay('call', 'Kit.probe');
      check(probe == 'kit:1:6', `ref, map or computed lost: ${probe}`);

      await relay('set', 'Kit.base', 4);
      await see('#kit', 'box 8 2');
      check(await alive(), 'page reloaded');
    });

    await scenario('two instances of one class both take an edit, each keeps its state', async () => {
      const click = (id: string) => browser.eval(`document.getElementById('${id}').click()`);

      await click('pill-a');
      await click('pill-a');
      await see('#pill-a', 'pill 2');
      await see('#pill-b', 'pill 0');
      await edit('pill.tsx', 'pill {hits}', 'chip {hits}');
      await see('#pill-a', 'chip 2');
      await see('#pill-b', 'chip 0');
      await click('pill-b');
      await see('#pill-b', 'chip 1');
      check(await alive(), 'page reloaded');
    });

    await scenario('subcomponent takes an edit, its state kept', async () => {
      await relay('set', 'Deck.title', 'd2');
      await see('#deck', 'd2 head');
      await edit('deck.tsx', 'head</h2>', 'top</h2>');
      await see('#deck', 'd2 top');
      await relay('set', 'Deck.title', 'd3');
      await see('#deck', 'd3 top');
      check(await alive(), 'page reloaded');
    });

    if (mode == 'dom')
      await scenario('plain Model subcomponent takes an edit, its owner and child kept (dom)', async () => {
        await browser.eval(`document.getElementById('folio').click()`);
        await see('#folio', 'folio head 1');
        await edit('folio.tsx', 'head {hits.count}', 'top {hits.count}');
        await see('#folio', 'folio top 1');
        await relay('set', 'Folio.title', 'f2');
        await see('#folio', 'f2 top 1');
        check(await alive(), 'page reloaded');
      });

    await scenario('component edited while showing its error recovers into the edit', async () => {
      await see('#guard', 'safe');
      await relay('set', 'Guard.armed', true);
      await see('#guard', 'caught');
      await edit('guard.tsx', '<Fuse label="safe" />', '<Fuse label="sound" />');

      const since = await relay('journal.seq');
      await until(async () => (await hot(since)).patched('Guard') || (await browser.text('#guard')) == 'sound').catch(() => {});
      await relay('set', 'Guard.armed', false);
      await browser.eval('window.__recover?.()');
      await see('#guard', 'sound');
      check(await alive(), 'page reloaded');
    });

    await scenario('edit during a pending transition applies once it resolves', async () => {
      await see('#stage', 'scene 1');
      await relay('call', 'Stage.go');
      await edit('stage.tsx', "return 'scene ' + step;", "return 'stage ' + step;");
      await sleep(300);
      await relay('set', 'Stage.extra', 'x');
      await see('#stage', 'stage 2 x');
      check(await alive(), 'page reloaded');
    });

    await scenario('page patched while unmounted shows the edit when navigated to', async () => {
      const runs = await browser.eval('window.__away');
      await edit('away.tsx', 'away</p>', 'gone</p>');
      await until(async () => (await browser.eval('window.__away')) > runs);
      await relay('call', 'Router.go', '/away');
      await see('#away', 'gone');
      await relay('call', 'Router.go', '/');
      await until(() => browser.text('#page'));
      check(await alive(), 'page reloaded');
    });

    await scenario('edits leave no more orphaned instances than a fresh page', async () => {
      await until(async () => (await orphans()) <= baseline).catch(async () => {
        throw new Error(`${await orphans()} orphans, ${baseline} on a fresh page`);
      });
    });

    const rearm = async () => {
      await until(async () => (await (await fetch(`${base}/__inspect`)).json()).length > 0);
      await browser.eval(`window.__probe = 'alive'`);
    };

    await scenario('unnamed defaults update beside another component or class', async () => {
      await browser.eval(`document.getElementById('unnamed').click()`);
      await see('#unnamed', 'unnamed 1');
      await edit('unnamed.tsx', '>unnamed {', '>patched {');
      await see('#unnamed', 'patched 1');
      await edit('phrase.ts', "'phrase'", "'edited'");
      await see('#phrase', 'edited');
      await edit('titled.tsx', '>old<', '>new<');
      await see('#titled', 'new');
      await edit('titled.tsx', '() => <div>', 'function Titled() { return <div>', '>new<', '>named<', '</div>;', '</div>; }');
      await see('#titled', 'named');
      check(await alive(), 'page reloaded');
    });

    await scenario('class with private members reloads on edit and says why', async () => {
      await see('#vault', 'vault k');
      await edit('vault.tsx', "return 'vault ' +", "return 'safe ' +");
      await until(async () => !(await alive()) && (await browser.text('#vault')) == 'safe k', 10000);

      const reload = await until(async () => {
        const events = (await relay('journal.frames')).flatMap((frame: any) => frame.events);
        return events.find((e: any) => e.kind == 'hot' && e.key == 'reload' && e.value?.class == 'Vault');
      });

      check(reload.value.reason == 'private members', `reload reason: ${JSON.stringify(reload.value)}`);

      const warned = () => browser.warnings.filter((text) => text.startsWith('[expressive] Vault')).length;
      await until(async () => warned() == 1).catch(() => {
        throw new Error(`${warned()} private-member warnings after the reload`);
      });

      await rearm();
      await edit('vault.tsx', "return 'safe ' +", "return 'vault ' +");
      await until(async () => !(await alive()) && (await browser.text('#vault')) == 'vault k', 10000);
      await rearm();
      check(warned() == 1, `warned ${warned()} times`);
    });

    await scenario('renaming a class across modules reloads into a working app', async () => {
      await edit('row.ts', 'class Row', 'class Line');
      await edit('list.tsx', "import { Row } from './row';", "import { Line } from './row';", 'has(Row)', 'has(Line)');
      await until(async () => !(await alive()) && (await browser.text('#rows')) == 'item 1item 2item 3', 10000);
      await until(async () => (await (await fetch(`${base}/__inspect`)).json()).length > 0);
      await relay('set', 'Clock.seconds', 12);
      await see('#clock', '[12s]');
      check(!(await overlay()), 'error overlay up');
      await rearm();
    });

    await scenario('field change reloads and says why', async () => {
      await edit('settings.ts', "unit = 's';", "unit = 's';\n  extra = 1;");
      await until(async () => !(await alive()) && (await browser.text('#clock')) == '[5s]', 10000);

      const reload = await until(async () => {
        const events = (await relay('journal.frames')).flatMap((frame: any) => frame.events);
        return events.find((e: any) => e.kind == 'hot' && e.key == 'reload' && e.value?.class == 'Settings');
      });

      check(reload.value?.class == 'Settings', `reload reason: ${JSON.stringify(reload.value)}`);
    });
  } finally {
    await teardown(mode, () => browser.close(), shut(server));
  }

  for (const error of browser.errors) console.log(`  [${mode}] page error: ${error.split('\n')[0]}`);

  return results.filter(([, ok]) => !ok).length;
}

async function server() {
  const dir = join(ROOT, 'server');
  const results: boolean[] = [];

  write(dir, {
    'base.ts': `import { Model } from '@expressive/mvc';

export class Base extends Model {
  a = 1;

  hello() {
    return 'old';
  }
}
`,
    'limit.ts': `export const limit = 3;
`,
    'label.ts': `export const label = 'store';
`,
    'store.ts': `import { Model } from '@expressive/mvc';
import { limit } from './limit';

export class Store extends Model {
  max = limit * 2;
  count = 0;

  name() {
    return 'none';
  }
}
`,
    'job.ts': `import { Steps } from '@expressive/steps';

export class Job extends Steps {
  log: string[] = [];

  async run() {
    this.a();
  }

  protected async a() {
    this.log = [...this.log, 'old'];
  }
}
`,
    'session.ts': `import { Base } from './base';

export class Session extends Base {
  greet() {
    return 'hi ' + this.hello();
  }
}
`
  });

  const vite = await createServer({
    configFile: false,
    root: dir,
    logLevel: 'silent',
    cacheDir: join(ROOT, '.vite-server'),
    plugins: [reactHot()],
    resolve: { alias: { '@expressive/mvc': src('mvc'), '@expressive/steps': src('steps') } },
    server: { middlewareMode: true }
  });

  const landed = watching(vite);
  const runner = createServerModuleRunner(vite.environments.ssr, { hmr: { logger: false } });
  const hot = await runner.import('@expressive/mvc/hot');
  const sessions = new Map<string, any>();
  const replaced: string[] = [];

  hot.replaced(({ name, prev }: { name: string; prev: Function }) => {
    replaced.push(name);
    for (const [key, session] of sessions)
      if (session instanceof prev) {
        session.set(null);
        sessions.delete(key);
      }
  });

  const session = async (key: string) => {
    if (!sessions.has(key)) sessions.set(key, (await runner.import('/session.ts')).Session.new());
    return sessions.get(key);
  };

  const edit = async (file: string, from: string, to: string) => {
    const path = join(dir, file);
    await Bun.write(path, (await Bun.file(path).text()).replace(from, to));
  };

  const scenario = async (name: string, body: () => Promise<void>) => {
    try {
      await body();
      results.push(true);
      console.log(`PASS [server] ${name}`);
    } catch (error) {
      results.push(false);
      console.log(`FAIL [server] ${name} - ${error instanceof Error ? error.message : error}`);
    }
  };

  const check = (condition: unknown, message: string) => {
    if (!condition) throw new Error(message);
  };

  try {
    const first = await session('u1');
    first.a = 5;

    await scenario('method edit patches a long-lived session in place', async () => {
      await edit('base.ts', "return 'old';", "return 'new';");
      await landed(async () => (await session('u1')).greet() == 'hi new');
      check((await session('u1')) === first, 'session was rebuilt');
      check(first.a == 5, `state lost: a = ${first.a}`);
      check(!replaced.length, `reported replaced: ${replaced}`);
    });

    await scenario('import added above a class patches it in place', async () => {
      const store = (await runner.import('/store.ts')).Store.new();
      store.count = 7;

      await Bun.write(
        join(dir, 'store.ts'),
        (await Bun.file(join(dir, 'store.ts')).text())
          .replace("import { limit }", "import { label } from './label';\nimport { limit }")
          .replace("return 'none';", 'return label;')
      );
      await landed(async () => store.name() == 'store');
      check((await runner.import('/store.ts')).Store === store.constructor, 'class was replaced');
      check(store.count == 7 && store.max == 6, `state lost: count = ${store.count}, max = ${store.max}`);
      check(!replaced.length, `reported replaced: ${replaced}`);
    });

    await scenario('step edit patches a live Steps instance, its steps re-wired', async () => {
      const job = (await runner.import('/job.ts')).Job.new();

      await job.run();
      await edit('job.ts', "'old'", "'new'");
      await landed(async () => (await job.run(), job.log.at(-1) == 'new'));
      check((await runner.import('/job.ts')).Job === job.constructor, 'class was replaced');

      await edit('job.ts', 'this.a();\n  }', "this.a();\n    this.b();\n  }\n\n  protected async b() {\n    this.log = [...this.log, 'b'];\n  }");
      await landed(async () => (await job.run(), job.log.at(-1) == 'b'));
      check(job.then.status == 'idle', `status: ${job.then.status}`);
      check(!replaced.length, `reported replaced: ${replaced}`);
    });

    await scenario('field edit on a base retires sessions through hot.replaced', async () => {
      await edit('base.ts', 'a = 1;', 'a = 1;\n  b = 2;');
      await landed(async () => replaced.includes('Base'));
      check(!sessions.has('u1'), 'session not retired');
    });

    await scenario('rematerialized session extends the new base', async () => {
      const next = await session('u1');
      check(next !== first, 'same instance');
      check(next.b == 2, `new field missing: b = ${next.b}`);
      check(next.greet() == 'hi new', `stale base method: ${next.greet()}`);
      check(replaced.includes('Session'), `subclass not reported: ${replaced}`);
    });

    await scenario('server transform carries no browser-only code', async () => {
      const result = await vite.environments.ssr.transformRequest('/base.ts');
      const code = result?.code ?? '';
      check(/\.accept\)\("\/base\.ts"/.test(code), 'no hot binding injected');
      check(!/sessionStorage|location\.reload|dispatchEvent/.test(code), 'browser-only code in the ssr transform');
    });
  } finally {
    await teardown('server', () => within('runner.close()', runner.close()), shut(vite));
  }

  return results.filter((ok) => !ok).length;
}

async function settings() {
  const dir = join(ROOT, 'settings');
  const packages = ['mvc', 'jsx', 'dom', 'url', 'rpc', 'env', 'inspect', 'dev', 'web'];
  let ok = false;

  write(dir, {
    'index.ts': `import { config } from '@expressive/web';
import { label } from './label';

export default config({
  async handle({ request, env, next }) {
    if (new URL(request.url).pathname === '/label') return new Response(label + ' old');
    if (new URL(request.url).pathname === '/env') return new Response(String((env as any).NAME ?? 'none'));
    return next();
  }
});
`,
    'label.ts': `export const label = 'handle';
`,
    'app/index.tsx': `export const Page = () => <h1>hi</h1>;
`
  });

  const vite = await createServer({
    configFile: false,
    root: dir,
    logLevel: 'silent',
    cacheDir: join(ROOT, '.vite-settings'),
    plugins: [expressive()],
    resolve: { alias: packages.flatMap(pkg => [{ find: new RegExp(`^@expressive/${pkg}$`), replacement: src(pkg) }, { find: new RegExp(`^@expressive/${pkg}/(.+)$`), replacement: `${src(pkg)}/$1` }]) },
    optimizeDeps: { noDiscovery: true, include: [] },
    server: { host: '127.0.0.1', port: await freePort(), strictPort: true }
  });

  const landed = watching(vite);

  await vite.listen();

  const { port } = vite.httpServer!.address() as { port: number };
  const label = async () => (await fetch(`http://127.0.0.1:${port}/label`)).text();
  const named = async () => (await fetch(`http://127.0.0.1:${port}/env`)).text();
  const stood = async () => (await fetch(`http://127.0.0.1:${port}/stand`)).text();
  const stand = (name: string, tag: string) => `import settings from './index';

const inner = settings.handle!;

settings.env = () => ({ NAME: '${name}' });
settings.handle = args => (new URL(args.request.url).pathname === '/stand' ? new Response('${tag}') : inner(args));

export default settings;
`;

  try {
    if ((await label()) != 'handle old') throw new Error(`before the edit: ${await label()}`);

    await Bun.write(join(dir, 'index.ts'), (await Bun.file(join(dir, 'index.ts')).text()).replace("' old'", "' new'"));
    await landed(async () => (await label()) == 'handle new');

    await Bun.write(join(dir, 'label.ts'), "export const label = 'imported';\n");
    await landed(async () => (await label()) == 'imported new');

    console.log('PASS [server] index.ts edit swaps handle, its imports too');

    await Bun.write(join(dir, 'index.dev.ts'), stand('dev', 'one'));
    await landed(async () => (await named()) == 'dev');
    if ((await stood()) != 'one') throw new Error(`index.dev.ts's handle not read: ${await stood()}`);

    await Bun.write(join(dir, 'index.dev.ts'), stand('changed', 'two'));
    await landed(async () => (await stood()) == 'two');
    if ((await named()) != 'dev') throw new Error(`env() ran again on reload: ${await named()}`);

    await Bun.write(join(dir, 'index.ts'), (await Bun.file(join(dir, 'index.ts')).text()).replace("' new'", "' newer'"));
    await landed(async () => (await label()) == 'imported newer');
    if ((await stood()) != 'two' || (await named()) != 'dev') throw new Error(`index.ts edit dropped index.dev.ts: ${await stood()}, ${await named()}`);

    rmSync(join(dir, 'index.dev.ts'));
    await landed(async () => (await named()) == 'none');

    ok = true;
    console.log('PASS [server] index.dev.ts added, edited and removed, env() once per server');
  } catch (error) {
    console.log(`FAIL [server] settings edit - ${error instanceof Error ? error.message : error}`);
  } finally {
    await teardown('settings', shut(vite));
  }

  return ok ? 0 : 1;
}

async function api() {
  const dir = join(ROOT, 'api');
  const packages = ['mvc', 'jsx', 'dom', 'url', 'rpc', 'env', 'inspect', 'dev', 'web'];
  let ok = false;

  write(dir, {
    'api/(hello).ts': `import { label } from './label';
import { suffix } from '../server/suffix';

export const GET = () => label + suffix + ' old';
`,
    'api/label.ts': `export const label = 'hello';
`,
    'api/greet.ts': `export async function greet(name: string) { return 'hi ' + name; }
`,
    'api/quiet.ts': `export async function hush() { return 'shh'; }
`,
    'app/greet.ts': `export * from '../api/greet';
`,
    'server/suffix.ts': `export const suffix = '';
`,
    'app/index.tsx': `export const Page = () => <h1>hi</h1>;
`
  });

  const vite = await createServer({
    configFile: false,
    root: dir,
    logLevel: 'silent',
    cacheDir: join(ROOT, '.vite-api'),
    plugins: [expressive()],
    resolve: { alias: packages.flatMap(pkg => [{ find: new RegExp(`^@expressive/${pkg}$`), replacement: src(pkg) }, { find: new RegExp(`^@expressive/${pkg}/(.+)$`), replacement: `${src(pkg)}/$1` }]) },
    optimizeDeps: { noDiscovery: true, include: [] },
    server: { host: '127.0.0.1', port: await freePort(), strictPort: true }
  });

  const landed = watching(vite);

  await vite.listen();

  const { port } = vite.httpServer!.address() as { port: number };
  const get = async (path: string) => {
    const reply = await fetch(`http://127.0.0.1:${port}${path}`);
    return `${reply.status} ${await reply.text()}`;
  };

  try {
    if ((await get('/api/hello')) != '200 hello old') throw new Error(`before the edit: ${await get('/api/hello')}`);

    await Bun.write(join(dir, 'api/(hello).ts'), (await Bun.file(join(dir, 'api/(hello).ts')).text()).replace("' old'", "' new'"));
    await landed(async () => (await get('/api/hello')) == '200 hello new');

    await Bun.write(join(dir, 'api/label.ts'), "export const label = 'helper';\n");
    await landed(async () => (await get('/api/hello')) == '200 helper new');

    await Bun.write(join(dir, 'server/suffix.ts'), "export const suffix = '+server';\n");
    await landed(async () => (await get('/api/hello')) == '200 helper+server new');

    if (!(await get('/api/label')).startsWith('404 ')) throw new Error(`helper served: ${await get('/api/label')}`);

    renameSync(join(dir, 'api/(hello).ts'), join(dir, 'api/hello.test.ts'));
    await landed(async () => (await get('/api/hello')).startsWith('404 '));

    renameSync(join(dir, 'api/hello.test.ts'), join(dir, 'api/(hello).ts'));
    await landed(async () => (await get('/api/hello')) == '200 helper+server new');

    await Bun.write(join(dir, 'api/(hello).ts'), "export const POST = () => 'posted';\n");
    await landed(async () => (await get('/api/hello')).startsWith('405 '));

    await Bun.write(join(dir, 'api/(added).ts'), "export const GET = () => 'added';\n");
    await landed(async () => (await get('/api/added')) == '200 added');

    await Bun.write(join(dir, 'api/added/index.ts'), "export default () => new Response('gated', { status: 403 });\n");
    await landed(async () => (await get('/api/added')) == '403 gated');

    rmSync(join(dir, 'api/added'), { recursive: true });
    await landed(async () => (await get('/api/added')) == '200 added');

    rmSync(join(dir, 'api/(added).ts'));
    await landed(async () => (await get('/api/added')).startsWith('404 '));

    const call = async (name: string) => {
      const reply = await fetch(`http://127.0.0.1:${port}/api/greet/${name}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: name == 'greet' ? '{"name":"ada"}' : undefined });
      return `${reply.status} ${await reply.text()}`;
    };
    const loaded = async (name: string, expected: string) => {
      await vite.transformRequest('/app/greet.ts');
      await vite.transformRequest('/api/greet.ts');
      return (await call(name)) == expected;
    };

    await until(() => loaded('greet', '200 "hi ada"'));
    await vite.transformRequest('/api/quiet.ts');

    const hushed = await fetch(`http://127.0.0.1:${port}/api/quiet/hush`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '[]' });
    if (hushed.status != 404) throw new Error(`a call the client never imports answered ${hushed.status}`);

    await Bun.write(join(dir, 'api/greet.ts'), "export async function greet(name: string) { return 'hello ' + name; }\nexport async function wave() { return 'wave'; }\n");
    await landed(async () => (await call('greet')) == '200 "hello ada"');
    await until(() => loaded('wave', '200 "wave"'));

    ok = true;
    console.log('PASS [server] api/ route edited, its helper and import edited, renamed out of api/ and back, a route and its folder gate added and removed, a call edited and added, a call nothing imports unserved');
  } catch (error) {
    console.log(`FAIL [server] api/ edit - ${error instanceof Error ? error.message : error}`);
  } finally {
    await teardown('api', shut(vite));
  }

  return ok ? 0 : 1;
}

async function tables() {
  const dir = join(ROOT, 'tables');
  const packages = ['jsx', 'dom', 'url', 'rpc', 'env', 'inspect', 'dev', 'web', 'orm', 'sql', 'cli'];
  let ok = false;

  write(dir, {
    'api/tables.ts': `import { many, str, Type } from '@expressive/orm';
import { Post } from './post';

export class User extends Type {
  name = str();
  posts = many(Post);

  greet() {
    return 'old';
  }
}
`,
    'api/post.ts': `import { one, Type } from '@expressive/orm';
import { User } from './tables';

export class Post extends Type {
  author = one(User);
}
`,
    'api/notes.ts': `import { SQLiteConnection, str, Type } from '@expressive/sql';

export class Note extends Type {
  text = str();
}

await SQLiteConnection.new([Note]);
`,
    'api/db.ts': `import { Memory } from '@expressive/orm';
import { Post } from './post';
import { User } from './tables';

Memory.new({ User, Post });

export const inserted: unknown[] = [];

Post.on({ insert: () => void inserted.push(1) });

export * from './post';
export * from './tables';
`,
    'api/visits.ts': `import { Model } from '@expressive/mvc';

class Visits extends Model {
  count = 0;

  mark() {
    return 'first';
  }
}

export const visits = Visits.new();
`,
    'api/label.ts': `export const label = 'one';
`,
    'api/(posts).ts': `import { Query } from '@expressive/orm';
import { inserted, Post, User } from './db';
import { label } from './label';
import { Note } from './notes';
import { visits } from './visits';

export const GET = async () => {
  inserted.length = 0;
  await Post.insert({ author: await User.insert({ name: 'ada' }) });

  await Note.insert({ text: 'hi' });

  const [name] = await Query(where => (where(Post).author as any).name);
  const { author } = await Post.get(1);

  const answer = [name, author.greet(), author instanceof User, Object.keys(author.columns).join('+'), inserted.length, label, visits.mark()].join();

  return [answer, await Post.count(), await Note.count(), ++visits.count].join(' ');
};
`,
    'app/index.tsx': `export const Page = () => <h1>hi</h1>;
`
  });

  const vite = await createServer({
    configFile: false,
    root: dir,
    logLevel: 'silent',
    cacheDir: join(ROOT, '.vite-tables'),
    plugins: [expressive()],
    resolve: { alias: packages.flatMap(pkg => [{ find: new RegExp(`^@expressive/${pkg}$`), replacement: src(pkg) }, { find: new RegExp(`^@expressive/${pkg}/(.+)$`), replacement: `${src(pkg)}/$1` }]) },
    optimizeDeps: { noDiscovery: true, include: [] },
    server: { host: '127.0.0.1', port: await freePort(), strictPort: true }
  });

  const landed = watching(vite);

  await vite.listen();

  const { port } = vite.httpServer!.address() as { port: number };
  let edited = 'nothing';
  let reply = '';
  let served = 0;
  let lost = '';

  const answers = async (expected: string) => {
    const response = await fetch(`http://127.0.0.1:${port}/api/posts`);
    const [status, answer, ...counts] = (reply = `${response.status} ${await response.text()}`).split(' ');

    if (`${status} ${answer}` != `200 ${expected}`) return false;
    if (counts.some(count => Number(count) <= served)) lost ||= edited;

    served = Math.min(...counts.map(Number));
    return true;
  };
  const edit = async (what: string, file: string, from: string, to: string, expected: string) => {
    const path = join(dir, file);

    edited = what;
    await Bun.write(path, (await Bun.file(path).text()).replace(from, to));
    await landed(() => answers(expected));
  };

  try {
    if (!(await answers('ada,old,true,id+name,1,one,first'))) throw new Error('no answer');

    await edit('a method', 'api/tables.ts', "'old'", "'new'", 'ada,new,true,id+name,1,one,first');
    await edit('a field', 'api/tables.ts', 'name = str();', 'name = str();\n  bio = str(null);', 'ada,new,true,id+name+bio,1,one,first');
    await edit('another module', 'api/label.ts', 'one', 'two', 'ada,new,true,id+name+bio,1,two,first');

    await edit("a Model's method", 'api/visits.ts', 'first', 'second', 'ada,new,true,id+name+bio,1,two,second');

    await edit('an in-memory table', 'api/notes.ts', 'text = str();', 'text = str();\n  more = str(null);', 'ada,new,true,id+name+bio,1,two,second');
    await edit('the last of it', 'api/label.ts', 'two', 'three', 'ada,new,true,id+name+bio,1,three,second');

    if (lost) throw new Error(`rows or a Model started over after ${lost}`);

    ok = true;
    console.log('PASS [server] api/ tables edited apart from their connection - a method, a field, another module and a Model, a relation queried and a hook run once after each, with every row and the Model kept');
  } catch (error) {
    console.log(`FAIL [server] api/ tables, ${edited} edited - ${error instanceof Error ? error.message : error}, last reply: ${reply}`);
  } finally {
    await teardown('tables', shut(vite));
  }

  return ok ? 0 : 1;
}

async function modules() {
  const dir = join(ROOT, 'modules');
  const packages = ['mvc', 'jsx', 'dom', 'url', 'rpc', 'env', 'inspect', 'dev', 'web'];
  let ok = false;

  write(dir, {
    'app/index.tsx': `export default () => <h1>home</h1>;
`,
    'app/(desk)/index.tsx': `import { greet } from './_index';
import { total } from './_ledger';

export default () => <h1>{String([greet, total])}</h1>;
`,
    'app/(desk)/_index.ts': `import { word } from '../../api/word';

export default () => {};

export async function greet(name: string) { return word + ' ' + name; }
`,
    'api/word.ts': `export const word = 'hi';
`,
    'app/(desk)/_ledger.ts': `export async function total() { return 1; }
`
  });

  const vite = await createServer({
    configFile: false,
    root: dir,
    logLevel: 'silent',
    cacheDir: join(ROOT, '.vite-modules'),
    plugins: [expressive()],
    resolve: { alias: packages.flatMap(pkg => [{ find: new RegExp(`^@expressive/${pkg}$`), replacement: src(pkg) }, { find: new RegExp(`^@expressive/${pkg}/(.+)$`), replacement: `${src(pkg)}/$1` }]) },
    optimizeDeps: { noDiscovery: true, include: [] },
    server: { host: '127.0.0.1', port: await freePort(), strictPort: true }
  });

  const landed = watching(vite);

  await vite.listen();

  const { port } = vite.httpServer!.address() as { port: number };
  const at = `http://127.0.0.1:${port}`;
  const call = async (path: string, body = '[]') => {
    const reply = await fetch(at + path, { method: 'POST', headers: { 'content-type': 'application/json' }, body });
    return `${reply.status} ${await reply.text()}`;
  };
  const page = async (path: string) => (await fetch(at + path, { headers: { accept: 'text/html' } })).status;
  const loaded = async (from: string, path: string, expected: string, body?: string) => {
    await vite.transformRequest(from).catch(() => {});
    return (await call(path, body)) == expected;
  };

  try {
    await until(() => loaded('/app/(desk)/index.tsx', '/desk/greet', '200 "hi ada"', '["ada"]'), 20000);

    await Bun.write(join(dir, 'app/(desk)/_index.ts'), (await Bun.file(join(dir, 'app/(desk)/_index.ts')).text()).replace("word + ' '", "word + ', '"));
    await landed(async () => (await call('/desk/greet', '["ada"]')) == '200 "hi, ada"');

    await Bun.write(join(dir, 'api/word.ts'), "export const word = 'hello';\n");
    await landed(async () => (await call('/desk/greet', '["ada"]')) == '200 "hello, ada"');

    if ((await fetch(`${at}/app/(desk)/_index.ts?raw`)).status != 404) throw new Error("a module's source was served");

    await Bun.write(join(dir, 'app/(desk)/_extra.ts'), "export async function more() { return 'more'; }\n");
    await Bun.write(join(dir, 'app/(desk)/(more).tsx'), "import { more } from './_extra';\n\nexport default () => <h1>{String(more)}</h1>;\n");
    await landed(() => loaded('/app/(desk)/(more).tsx', '/desk/extra/more', '200 "more"'));

    rmSync(join(dir, 'app/(desk)/(more).tsx'));
    rmSync(join(dir, 'app/(desk)/_extra.ts'));
    await landed(async () => (await call('/desk/extra/more')).startsWith('404'));

    await Bun.write(join(dir, 'app/(desk)/_ledger.ts'), 'export async function total( {\n');
    await landed(async () => (await call('/desk/ledger/total')).startsWith('500') && (await call('/desk/ledger/total')).includes("doesn't parse"));

    if ((await call('/desk/greet', '["ada"]')) != '200 "hello, ada"') throw new Error(`a broken module took down its sibling: ${await call('/desk/greet', '["ada"]')}`);
    if ((await page('/desk')) != 200) throw new Error(`a broken module took down the page: ${await page('/desk')}`);

    await Bun.write(join(dir, 'app/(desk)/_ledger.ts'), 'export async function total() { return 2; }\n');
    await landed(() => loaded('/app/(desk)/index.tsx', '/desk/ledger/total', '200 2'));

    ok = true;
    console.log('PASS [server] `_` module call and its api/ import edited, a module added and removed, a broken module refusing only its calls, then fixed');
  } catch (error) {
    console.log(`FAIL [server] \`_\` module edit - ${error instanceof Error ? error.message : error}`);
  } finally {
    await teardown('modules', shut(vite));
  }

  return ok ? 0 : 1;
}

const rpcSource = (): Plugin => ({
  name: 'rpc-source',
  enforce: 'pre',
  resolveId(id, importer, options) {
    const [, sub] = /^@expressive\/rpc(?:\/(.+))?$/.exec(id) ?? [];

    if (sub) return this.resolve(`${src('rpc')}/${sub}`, importer, options);
    if (id == '@expressive/rpc') return join(src('rpc'), options.ssr ? 'server.ts' : 'client.ts');
  }
});

async function gates() {
  const dir = join(ROOT, 'gates');
  const packages = ['mvc', 'jsx', 'dom', 'url', 'env', 'inspect', 'dev', 'web'];
  let ok = false;

  write(dir, {
    'app/index.tsx': `export default props => props.children;
`,
    'app/(vault)/index.tsx': `import { Route } from '@expressive/web';
import { open } from '../../api/vault/open';

export default class Vault extends Route {
  shown = '';

  async run() {
    try {
      this.shown = await open();
    } catch (error) {
      this.shown = (error as Error).message;
    }
  }

  render() {
    return <><h1>Vault</h1><button onClick={() => this.run()}>Open</button><p id="shown">{this.shown}</p></>;
  }
}
`,
    'api/vault/index.ts': `export default () => {};
`,
    'api/vault/open.ts': `export async function open() { return 'open'; }
`
  });

  const vite = await createServer({
    configFile: false,
    root: dir,
    logLevel: 'silent',
    cacheDir: join(ROOT, '.vite-gates'),
    plugins: [rpcSource(), expressive(), { name: 'sources', enforce: 'post', config(config) { config.optimizeDeps!.include = []; } }],
    resolve: { alias: [{ find: /^@expressive\/env$/, replacement: join(src('env'), 'browser.ts') }, ...packages.flatMap(pkg => [{ find: new RegExp(`^@expressive/${pkg}$`), replacement: src(pkg) }, { find: new RegExp(`^@expressive/${pkg}/(.+)$`), replacement: `${src(pkg)}/$1` }])] },
    optimizeDeps: { noDiscovery: true, include: [] },
    server: { host: '127.0.0.1', port: await freePort(), strictPort: true }
  });

  await vite.listen();

  const { port } = vite.httpServer!.address() as { port: number };
  const browser = new Browser();
  const shown = (text: string) => until(async () => (await browser.text('#shown')) == text);
  const press = () => browser.eval(`document.querySelector('button').click()`);

  try {
    await browser.open(`http://127.0.0.1:${port}/vault`, join(ROOT, '.chrome-gates'));
    await until(() => browser.text('h1'), 20000);
    await browser.eval(`window.__probe = 'alive'`);

    await press();
    await shown('open');

    await Bun.write(join(dir, 'api/vault/index.ts'), "export default () => { throw new Error('Closed for the night.'); };\n");
    await sleep(500);
    await press();
    await shown('Closed for the night.');

    if ((await browser.eval('window.__probe')) != 'alive') throw new Error('the gate edit reloaded the page');

    ok = true;
    console.log('PASS [dev] api/ folder gate edited - the next call sees it, without a reload');
  } catch (error) {
    console.log(`FAIL [dev] gate edit - ${error instanceof Error ? error.message : error}`);
  } finally {
    await teardown('gates', () => browser.close(), shut(vite));
  }

  return ok ? 0 : 1;
}

async function params() {
  const dir = join(ROOT, 'params');
  const packages = ['mvc', 'jsx', 'dom', 'url', 'env', 'inspect', 'dev', 'web'];
  const room = (id: string) => `import { Route } from '@expressive/web';

export default class Room extends Route {
  id = '${id}';
  name = '';

  protected new() {
    this.name = this.id;
  }

  render() {
    return <><h1>Room {this.name}</h1><p id="read">{this.id}</p></>;
  }
}
`;
  let ok = false;

  write(dir, {
    'app/index.tsx': `export default props => props.children;
`,
    'app/(room)/[id]/index.tsx': room('lobby')
  });

  const vite = await createServer({
    configFile: false,
    root: dir,
    logLevel: 'silent',
    cacheDir: join(ROOT, '.vite-params'),
    plugins: [rpcSource(), expressive(), { name: 'sources', enforce: 'post', config(config) { config.optimizeDeps!.include = []; } }],
    resolve: { alias: [{ find: /^@expressive\/env$/, replacement: join(src('env'), 'browser.ts') }, ...packages.flatMap(pkg => [{ find: new RegExp(`^@expressive/${pkg}$`), replacement: src(pkg) }, { find: new RegExp(`^@expressive/${pkg}/(.+)$`), replacement: `${src(pkg)}/$1` }])] },
    optimizeDeps: { noDiscovery: true, include: [] },
    server: { host: '127.0.0.1', port: await freePort(), strictPort: true }
  });

  await vite.listen();

  const { port } = vite.httpServer!.address() as { port: number };
  const browser = new Browser();
  const shows = (selector: string, text: string) => until(async () => (await browser.text(selector)) == text);

  try {
    await browser.open(`http://127.0.0.1:${port}/room`, join(ROOT, '.chrome-params'));
    await shows('h1', 'Room lobby');
    await shows('#read', 'lobby');
    await browser.eval(`window.__probe = 'alive'`);

    await Bun.write(join(dir, 'app/(room)/[id]/index.tsx'), room('hall'));
    await shows('h1', 'Room hall');
    await shows('#read', 'hall');

    if ((await browser.eval('window.__probe')) == 'alive') throw new Error('the param default edit kept the page - its routes would keep the old default');

    ok = true;
    console.log('PASS [dev] a route\'s param default edited - the page reloads with the new default');
  } catch (error) {
    console.log(`FAIL [dev] params default edit - ${error instanceof Error ? error.message : error}`);
  } finally {
    await teardown('params', () => browser.close(), shut(vite));
  }

  return ok ? 0 : 1;
}

async function routeDefault() {
  const dir = join(ROOT, 'route-default');
  const packages = ['mvc', 'jsx', 'dom', 'url', 'env', 'inspect', 'dev', 'web'];
  const file = join(dir, 'app/(counter).tsx');
  const page = (label: string, title: string, initial: number, field: string) => `import { Route } from '@expressive/web';

export default class Counter extends Route {
  count = ${field};

  protected new() {
    this.count = ${initial};
  }

  render() {
    return <><h1>${title}</h1><button id="count" onClick={() => this.count++}>${label} {this.count}</button></>;
  }
}
`;
  write(dir, {
    'app/index.tsx': `export default props => props.children;
`,
    'app/(counter).tsx': page('count', 'old', 1, '0'),
  });

  const vite = await createServer({
    configFile: false,
    root: dir,
    logLevel: 'silent',
    cacheDir: join(ROOT, '.vite-route-default'),
    plugins: [rpcSource(), expressive(), { name: 'sources', enforce: 'post', config(config) { config.optimizeDeps!.include = []; } }],
    resolve: { alias: [{ find: /^@expressive\/env$/, replacement: join(src('env'), 'browser.ts') }, ...packages.flatMap(pkg => [{ find: new RegExp(`^@expressive/${pkg}$`), replacement: src(pkg) }, { find: new RegExp(`^@expressive/${pkg}/(.+)$`), replacement: `${src(pkg)}/$1` }])] },
    optimizeDeps: { noDiscovery: true, include: [] },
    server: { host: '127.0.0.1', port: await freePort(), strictPort: true }
  });

  const save = saving(vite);

  await vite.listen();

  const { port } = vite.httpServer!.address() as { port: number };
  const browser = new Browser();
  const count = (value: string) => until(async () => (await browser.text('#count')) == value);
  const alive = async (expected: boolean, edit: string) => {
    if (((await browser.eval('window.__probe')) == 'alive') != expected) throw new Error(`the ${edit} edit ${expected ? 'reloaded' : 'kept'} the page`);
  };
  let ok = false;

  try {
    await browser.open(`http://127.0.0.1:${port}/counter`, join(ROOT, '.chrome-route-default'));
    await count('count 1');
    await browser.eval(`window.__probe = 'alive'`);
    await browser.eval(`document.getElementById('count').click()`);
    await count('count 2');
    await save(file, page('count', 'new', 1, '0'));
    await until(async () => (await browser.text('h1')) == 'new');
    await count('count 2');
    await save(file, page('total', 'new', 1, '0'));
    await count('total 2');
    await alive(true, 'render');
    await save(file, page('total', 'new', 3, '0'));
    await count('total 3');
    await alive(true, 'new()');
    await browser.eval(`document.getElementById('count').click()`);
    await count('total 4');
    await save(file, page('total', 'new', 3, '5'));
    await count('total 3');
    await alive(false, 'field');
    ok = true;
    console.log('PASS [dev] a route class keeps state across render edits, rebuilds for a new() edit, reloads for a field edit');
  } catch (error) {
    console.log(`FAIL [dev] route class edit - ${error instanceof Error ? error.message : error}`);
  } finally {
    await teardown('route-default', () => browser.close(), shut(vite));
  }

  return ok ? 0 : 1;
}

async function componentPage() {
  const dir = join(ROOT, 'component-page');
  const packages = ['mvc', 'jsx', 'dom', 'url', 'env', 'inspect', 'dev', 'web'];
  const file = join(dir, 'app/(login).tsx');
  const page = (label: string) => `import { Component } from '@expressive/mvc';

export default class Login extends Component {
  count = 0;

  render() {
    return <button id="count" onClick={() => this.count++}>${label} {this.count}</button>;
  }
}
`;
  write(dir, {
    'app/index.tsx': `export default props => props.children;
`,
    'app/(login).tsx': page('tries'),
  });

  const vite = await createServer({
    configFile: false,
    root: dir,
    logLevel: 'silent',
    cacheDir: join(ROOT, '.vite-component-page'),
    plugins: [rpcSource(), expressive(), { name: 'sources', enforce: 'post', config(config) { config.optimizeDeps!.include = []; } }],
    resolve: { alias: [{ find: /^@expressive\/env$/, replacement: join(src('env'), 'browser.ts') }, ...packages.flatMap(pkg => [{ find: new RegExp(`^@expressive/${pkg}$`), replacement: src(pkg) }, { find: new RegExp(`^@expressive/${pkg}/(.+)$`), replacement: `${src(pkg)}/$1` }])] },
    optimizeDeps: { noDiscovery: true, include: [] },
    server: { host: '127.0.0.1', port: await freePort(), strictPort: true }
  });

  await vite.listen();

  const { port } = vite.httpServer!.address() as { port: number };
  const browser = new Browser();
  const count = (value: string) => until(async () => (await browser.text('#count')) == value);
  let ok = false;

  try {
    await browser.open(`http://127.0.0.1:${port}/login`, join(ROOT, '.chrome-component-page'));
    await count('tries 0');
    await browser.eval(`window.__probe = 'alive'`);
    await browser.eval(`document.getElementById('count').click()`);
    await count('tries 1');
    await Bun.write(file, page('attempts'));
    await count('attempts 1');

    if ((await browser.eval('window.__probe')) != 'alive') throw new Error('the render edit reloaded the page');

    ok = true;
    console.log('PASS [dev] a Component class page keeps its state through a render edit, without a reload');
  } catch (error) {
    console.log(`FAIL [dev] Component page edit - ${error instanceof Error ? error.message : error}`);
  } finally {
    await teardown('component-page', () => browser.close(), shut(vite));
  }

  return ok ? 0 : 1;
}

async function routeHooks() {
  const dir = join(ROOT, 'route-hooks');
  const packages = ['mvc', 'jsx', 'dom', 'url', 'env', 'inspect', 'dev', 'web'];
  const file = join(dir, 'app/(counter)/index.tsx');
  const page = (label: string, frame = 'frame', lost = 'no') => `import { Route } from '@expressive/web';

export default class Counter extends Route {
  count = 0;

  Frame({ children }) {
    return <section><h1>${frame}</h1>{children}<aside><Route to="log" /></aside></section>;
  }

  Index() {
    return <button id="count" onClick={() => this.count++}>${label} {this.count}</button>;
  }

  Default({ path }) {
    return <p id="lost">${lost} {path} {this.count}</p>;
  }
}
`;
  write(dir, {
    'app/index.tsx': `export default props => props.children;
`,
    'app/(counter)/index.tsx': page('tries'),
    'app/(counter)/(log).tsx': `export default () => <p id="log">log</p>;
`,
  });

  const vite = await createServer({
    configFile: false,
    root: dir,
    logLevel: 'silent',
    cacheDir: join(ROOT, '.vite-route-hooks'),
    plugins: [rpcSource(), expressive(), { name: 'sources', enforce: 'post', config(config) { config.optimizeDeps!.include = []; } }],
    resolve: { alias: [{ find: /^@expressive\/env$/, replacement: join(src('env'), 'browser.ts') }, ...packages.flatMap(pkg => [{ find: new RegExp(`^@expressive/${pkg}$`), replacement: src(pkg) }, { find: new RegExp(`^@expressive/${pkg}/(.+)$`), replacement: `${src(pkg)}/$1` }])] },
    optimizeDeps: { noDiscovery: true, include: [] },
    server: { host: '127.0.0.1', port: await freePort(), strictPort: true }
  });

  const save = saving(vite);

  await vite.listen();

  const { port } = vite.httpServer!.address() as { port: number };
  const browser = new Browser();
  const count = (value: string) => until(async () => (await browser.text('#count')) == value);
  let ok = false;

  try {
    await browser.open(`http://127.0.0.1:${port}/counter`, join(ROOT, '.chrome-route-hooks'));
    await count('tries 0');
    await browser.eval(`window.__probe = 'alive'`);
    await browser.eval(`document.getElementById('count').click()`);
    await count('tries 1');
    await save(file, page('attempts'));
    await count('attempts 1');
    await save(file, page('attempts', 'edited'));
    await until(async () => (await browser.text('h1')) == 'edited');
    await count('attempts 1');
    await browser.eval(`history.pushState(null, '', '/counter/nope'); dispatchEvent(new PopStateEvent('popstate'))`);
    await until(async () => (await browser.text('#lost')) == 'no nope 1');
    await save(file, page('attempts', 'edited', 'nothing at'));
    await until(async () => (await browser.text('#lost')) == 'nothing at nope 1');
    await browser.eval(`history.pushState(null, '', '/counter/log'); dispatchEvent(new PopStateEvent('popstate'))`);
    await until(async () => (await browser.text('aside #log')) == 'log');

    const framed = page('attempts', 'edited');
    await save(file, framed.replace(/  Frame[^]*?\n  }\n\n/, ''));
    await until(async () => (await browser.text('#log')) == 'log' && !(await browser.eval(`!!document.querySelector('aside')`)));
    await save(file, framed);
    await until(async () => (await browser.text('aside #log')) == 'log');
    await browser.eval(`history.pushState(null, '', '/counter'); dispatchEvent(new PopStateEvent('popstate'))`);
    await count('attempts 1');

    if ((await browser.eval('window.__probe')) != 'alive') throw new Error('a hook edit reloaded the page');

    ok = true;
    console.log("PASS [dev] a Route's Index, Frame and Default edited, and its Frame removed and put back - the route keeps its state and its placements, without a reload");
  } catch (error) {
    console.log(`FAIL [dev] Route hook edit - ${error instanceof Error ? error.message : error}`);
  } finally {
    await teardown('route-hooks', () => browser.close(), shut(vite));
  }

  return ok ? 0 : 1;
}

async function functionPage() {
  const dir = join(ROOT, 'function-page');
  const packages = ['mvc', 'jsx', 'dom', 'url', 'env', 'inspect', 'dev', 'web'];
  const file = join(dir, 'app/(section)/(page).tsx');
  const store = join(dir, 'app/(section)/(store).tsx');
  const badge = join(dir, 'ui/badge.tsx');
  const badgeView = (label: string) => `export const Badge = () => <b id="badge">${label}</b>;
`;
  const page = (title: string, card: string, color: string, open = 'export default () =>', close = '') => `import { style } from '@expressive/web';
import { Badge } from '../../ui/badge';

const Title = ({ children }) => <h2 id="title">{children}</h2>;

style(Title, { color: '${color}' });

export function Card() {
  return <p id="card">${card}</p>;
}

${open} <main><Title>${title}</Title><Card /><Badge /></main>;${close}
`;
  const storePage = (title: string, label: string) => `import { Component } from '@expressive/mvc';

export class Tally extends Component {
  count = 0;

  render() {
    return <button id="tally" onClick={() => this.count++}>${label} {this.count}</button>;
  }
}

export default function () {
  return <main><h2 id="title">${title}</h2><Tally /></main>;
}
`;
  write(dir, {
    'app/index.tsx': `export default props => props.children;
`,
    'app/(section)/index.tsx': `import { Route } from '@expressive/web';

export default class Section extends Route {
  count = 0;

  Frame({ children }) {
    return <section><button id="count" onClick={() => this.count++}>{this.count}</button>{children}</section>;
  }
}
`,
    'app/(section)/(page).tsx': page('old', 'card', 'rgb(1, 1, 1)'),
    'app/(section)/(store).tsx': storePage('old', 'tally'),
    'ui/badge.tsx': badgeView('badge'),
  });

  const vite = await createServer({
    configFile: false,
    root: dir,
    logLevel: 'silent',
    cacheDir: join(ROOT, '.vite-function-page'),
    plugins: [rpcSource(), expressive(), { name: 'sources', enforce: 'post', config(config) { config.optimizeDeps!.include = []; } }],
    resolve: { alias: [{ find: /^@expressive\/env$/, replacement: join(src('env'), 'browser.ts') }, ...packages.flatMap(pkg => [{ find: new RegExp(`^@expressive/${pkg}$`), replacement: src(pkg) }, { find: new RegExp(`^@expressive/${pkg}/(.+)$`), replacement: `${src(pkg)}/$1` }])] },
    optimizeDeps: { noDiscovery: true, include: [] },
    server: { host: '127.0.0.1', port: await freePort(), strictPort: true }
  });

  const save = saving(vite);

  await vite.listen();

  const { port } = vite.httpServer!.address() as { port: number };
  const browser = new Browser();
  const shows = (selector: string, value: string) => until(async () => (await browser.text(selector)) == value).catch(async () => {
    throw new Error(`${selector} is ${JSON.stringify(await browser.text(selector))}, not ${JSON.stringify(value)}`);
  });
  const colored = (value: string) => until(async () => (await browser.eval(`getComputedStyle(document.getElementById('title')).color`)) == value).catch(() => {
    throw new Error(`the style() edit to ${value} never applied`);
  });
  const kept = async (edit: string) => {
    if ((await browser.eval('window.__probe')) != 'alive') throw new Error(`the ${edit} edit reloaded the page`);
    await shows('#count', '1');
  };
  let ok = false;

  try {
    await browser.open(`http://127.0.0.1:${port}/section/page`, join(ROOT, '.chrome-function-page'));
    await shows('#title', 'old');
    await colored('rgb(1, 1, 1)');
    await browser.eval(`window.__probe = 'alive'`);
    await browser.eval(`document.getElementById('count').click()`);
    await shows('#count', '1');

    await save(file, page('new', 'card', 'rgb(1, 1, 1)'));
    await shows('#title', 'new');
    await kept('unnamed default');
    await save(file, page('new', 'edited', 'rgb(1, 1, 1)'));
    await shows('#card', 'edited');
    await kept('named component');
    await save(file, page('new', 'edited', 'rgb(2, 2, 2)'));
    await colored('rgb(2, 2, 2)');
    await kept('style()');
    await save(badge, badgeView('imported'));
    await shows('#badge', 'imported');
    await kept('imported component');

    await browser.eval(`history.pushState(null, '', '/section/store'); dispatchEvent(new PopStateEvent('popstate'))`);
    await shows('#tally', 'tally 0');
    await browser.eval(`document.getElementById('tally').click()`);
    await shows('#tally', 'tally 1');
    await save(store, storePage('new', 'tally'));
    await shows('#title', 'new');
    await shows('#tally', 'tally 1');
    await save(store, storePage('new', 'total'));
    await shows('#tally', 'total 1');
    await kept('unnamed default beside a class');

    await browser.eval(`history.pushState(null, '', '/section/page'); dispatchEvent(new PopStateEvent('popstate'))`);
    await shows('#title', 'new');
    await save(file, page('named', 'edited', 'rgb(2, 2, 2)', 'export default function Page() { return', ' }'));
    await shows('#title', 'named');
    await save(file, page('again', 'edited', 'rgb(2, 2, 2)', 'export default function Page() { return', ' }'));
    await shows('#title', 'again');
    ok = true;
    console.log('PASS [dev] function components edited - an unnamed default beside a component or class, a style() rule, an import - without a reload, and a default given a name');
  } catch (error) {
    console.log(`FAIL [dev] function component edit - ${error instanceof Error ? error.message : error}`);
  } finally {
    await teardown('function-page', () => browser.close(), shut(vite));
  }

  return ok ? 0 : 1;
}

async function mdxPage() {
  const dir = join(ROOT, 'mdx-page');
  const packages = ['mvc', 'jsx', 'dom', 'url', 'env', 'inspect', 'mdx', 'dev', 'web'];
  const page = join(dir, 'app/(docs)/guide.mdx');
  const section = join(dir, 'app/(docs)/index.tsx');
  const docs = (label: string, extra = '') => `import { Mdx } from '@expressive/mdx';

export default class Docs extends Mdx {
  count = 0;

  protected Tries() {
    return <button id="count" onClick={() => this.count++}>${label} {this.count}</button>;
  }
${extra}}
`;
  write(dir, {
    'app/index.tsx': `export default () => null;
`,
    'app/(docs)/index.tsx': docs('tries'),
    'app/(docs)/guide.mdx': `Before\n\n<Tries />\n`,
  });

  const vite = await createServer({
    configFile: false,
    root: dir,
    logLevel: 'silent',
    cacheDir: join(ROOT, '.vite-mdx-page'),
    plugins: [rpcSource(), expressive(), mdx(), { name: 'sources', enforce: 'post', config(config) { config.optimizeDeps!.include = []; } }],
    resolve: { alias: [{ find: /^@expressive\/env$/, replacement: join(src('env'), 'browser.ts') }, ...packages.flatMap(pkg => [{ find: new RegExp(`^@expressive/${pkg}$`), replacement: src(pkg) }, { find: new RegExp(`^@expressive/${pkg}/(.+)$`), replacement: `${src(pkg)}/$1` }])] },
    optimizeDeps: { noDiscovery: true, include: [] },
    server: { host: '127.0.0.1', port: await freePort(), strictPort: true }
  });

  const save = saving(vite);

  await vite.listen();

  const { port } = vite.httpServer!.address() as { port: number };
  const browser = new Browser();
  const shows = (selector: string, value: string) => until(async () => (await browser.text(selector)) == value);
  let ok = false;

  try {
    await browser.open(`http://127.0.0.1:${port}/docs/guide`, join(ROOT, '.chrome-mdx-page'));
    await shows('p', 'Before');
    await browser.eval(`window.__probe = 'alive'`);
    await browser.eval(`document.getElementById('count').click()`);
    await shows('#count', 'tries 1');
    await save(page, `After\n\n<Tries />\n`);
    await shows('p', 'After');
    await shows('#count', 'tries 1');
    await save(section, docs('attempts'));
    await shows('#count', 'attempts 1');
    await save(section, docs('goes', `\n  protected Note() {\n    return <aside>noted {this.count}</aside>;\n  }\n`));
    await shows('#count', 'goes 1');
    await save(page, `After\n\n<Tries />\n\n<Note />\n`);
    await shows('aside', 'noted 1');

    if ((await browser.eval('window.__probe')) != 'alive') throw new Error('an edit reloaded the page');

    ok = true;
    console.log('PASS [dev] an .mdx page and its Mdx edited, a component added - the section keeps its state, without a reload');
  } catch (error) {
    console.log(`FAIL [dev] .mdx page edit - ${error instanceof Error ? error.message : error}`);
  } finally {
    await teardown('mdx-page', () => browser.close(), shut(vite));
  }

  return ok ? 0 : 1;
}

let failed = 0;

// Host and app both run mvc from source here, each its own copy - kept off the list by which rpc refuses a gate.
Object.assign(globalThis, { [Symbol.for('@expressive/mvc')]: Object.assign([], { push: () => 0 }) });

const guard = async (name: string, work: () => Promise<number>) => {
  try {
    return await within(`[${name}] case`, work(), 90000);
  } catch (error) {
    console.log(`FAIL [${name}] ${error instanceof Error ? error.message : error}`);
    return 1;
  }
};

try {
  failed += await guard('server', server);
  failed += await guard('settings', settings);
  failed += await guard('api', api);
  failed += await guard('tables', tables);
  failed += await guard('modules', modules);

  if (chrome) {
    failed += await guard('gates', gates);
    failed += await guard('params', params);
    failed += await guard('route-default', routeDefault);
    failed += await guard('component-page', componentPage);
    failed += await guard('route-hooks', routeHooks);
    failed += await guard('function-page', functionPage);
    failed += await guard('mdx-page', mdxPage);
    for (const mode of ['react', 'strict', 'dom'] as const) failed += await guard(mode, () => run(mode));
  } else console.log(`No Chrome at ${CHROME} - set CHROME to run the browser modes.`);
} finally {
  Browser.kill();
  rmSync(ROOT, { recursive: true, force: true });
}

failed += stalled;

console.log(failed ? `\n${failed} hot reload scenario(s) failed.` : '\nHot reload verified.');
process.exit(failed ? 1 : 0);
