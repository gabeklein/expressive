import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { execFileSync } from 'node:child_process';
import { EventEmitter } from 'node:events';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import mdx from '../vite';
import edit from './plugin';
import type { Ask, Reply } from './protocol';

let root: string;

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'edit-'));
});

afterEach(() => {
  vi.unstubAllEnvs();
  rmSync(root, { recursive: true });
});

const LOCAL = { origin: 'http://localhost:5173', host: 'localhost:5173' };

function start() {
  const plugin = edit() as any;
  const pages = mdx() as any;
  const httpServer = new EventEmitter();
  const events = new EventEmitter();
  const clients = new Set<any>();
  const reloadModule = vi.fn();
  const modules = new Map<string, Set<unknown>>();
  const config = {
    root,
    command: 'serve',
    plugins: [{}, { api: { expressiveRanges: async () => {} } }, plugin, pages]
  };

  pages.configResolved(config);
  plugin.configResolved(config);
  plugin.configureServer({
    httpServer,
    ws: { clients, on: events.on.bind(events) },
    environments: {
      client: {
        reloadModule,
        moduleGraph: { getModulesByFile: (x: string) => modules.get(x) }
      }
    }
  });

  function connect(
    headers: Record<string, string> = LOCAL,
    remoteAddress = '127.0.0.1'
  ) {
    const _socket = { remoteAddress };
    const client = { socket: { _socket }, send: vi.fn() };

    httpServer.emit('upgrade', { headers, socket: _socket });
    clients.add(client);

    return {
      client,
      told: (event: string) =>
        client.send.mock.calls.flatMap(([name, data]) =>
          name == `expressive-edit:${event}` ? [data] : []
        ),
      ask: (ask: Ask) =>
        new Promise<Reply>((done) => {
          const rid = Math.random();

          client.send.mockImplementation(
            (_, data) => data?.rid == rid && done(data)
          );
          events.emit('expressive-edit:ask', { rid, ...ask }, client);
        })
    };
  }

  const context = (consumer = 'client') => ({
    environment: { config: { consumer } }
  });

  async function open(name: string, source: string, consumer?: string) {
    const file = join(root, name);

    writeFileSync(file, source);
    await plugin.transform.handler.call(context(consumer), source, file);
    modules.set(file, new Set([file]));

    return file;
  }

  const load = (file: string, consumer?: string) =>
    plugin.load.call(context(consumer), file);

  const remove = (file: string) => {
    rmSync(file);

    return plugin.hotUpdate.handler.call(context(), { type: 'delete', file });
  };

  function update(file: string, source: string, consumer?: string) {
    writeFileSync(file, source);

    return plugin.hotUpdate.handler.call(context(consumer), {
      file,
      modules: [{ file }, { file: 'other' }],
      read: () => readFileSync(file, 'utf8')
    });
  }

  return {
    connect,
    open,
    load,
    update,
    remove,
    events,
    clients,
    modules,
    reloadModule
  };
}

/** Opens a page and asks for its id. */
async function page(app: ReturnType<typeof start>, source = 'One.\n') {
  const file = await app.open('page.mdx', source);
  const { ask, told, client } = app.connect();

  await ask({ do: 'hello', pages: [] });
  expect(told('status')).toEqual([]);

  const { page } = await ask({
    do: 'apply',
    page: '',
    op: { type: 'text', run: 0, text: '' }
  });

  expect(page).toBeUndefined();

  const id = (await import('./ranges')).idOf('page.mdx', source);

  await ask({ do: 'hello', pages: [id] });
  expect(told('status')).toHaveLength(1);

  return { file, id, ask, told, client };
}

it('will serve a page as edited, and write it when saved', async () => {
  const app = start();
  const { file, id, ask } = await page(app);
  const reply = await ask({
    do: 'apply',
    page: id,
    op: { type: 'text', run: 0, text: 'Two.' }
  });

  expect(reply.page).not.toBe(id);
  expect(app.load(file)).toBe('Two.\n');
  expect(app.load(file, 'server')).toBeUndefined();
  expect(app.reloadModule).toBeCalledWith(file);
  expect(readFileSync(file, 'utf8')).toBe('One.\n');

  const stale = await ask({ do: 'travel', page: id, to: 0 });

  expect(stale.error).toBe('stale');
  expect(await ask({ do: 'save' })).toMatchObject({ error: undefined });
  expect(readFileSync(file, 'utf8')).toBe('Two.\n');

  const { page: first } = await ask({
    do: 'travel',
    page: reply.page!,
    to: 0
  });

  expect(first).toBe(id);
  expect(app.load(file)).toBe('One.\n');

  const { page: last } = await ask({ do: 'discard', page: id });

  expect(last).toBe(reply.page);
  expect(await ask({ do: 'tidy' })).toEqual({ rid: expect.any(Number) });
});

it('will say what it refuses', async () => {
  const app = start();
  const { file, id, ask } = await page(app, '`a`\n');
  const op = { type: 'text', run: 0, text: 'a ` b' } as const;
  const { error } = await ask({ do: 'apply', page: id, op });

  expect(error).toContain("Markdown can't hold this");

  const other = app.connect({});

  app.modules.clear();
  await ask({ do: 'apply', page: id, op: { ...op, text: 'b' } });
  expect(other.told('status')).toEqual([]);
  writeFileSync(file, 'Unseen.\n');
  expect((await ask({ do: 'save' })).error).toContain('page.mdx also changed');
});

it('will hold only pages a browser asks for', async () => {
  const app = start();

  expect(app.load(await app.open('a.mdx', 'One.\n', 'server'))).toBeUndefined();
  expect(app.load(await app.open('a.mdx', '<Broken\n'))).toBeUndefined();
  expect(app.load(await app.open('a.ts', 'One.\n'))).toBeUndefined();

  const file = await app.open('a.mdx', 'One.\n');

  await app.open('a.mdx', 'Two.\n');
  expect(app.load(file)).toBe('One.\n');
});

it('will update a page changed elsewhere, but not for its own save', async () => {
  const app = start();
  const file = await app.open('page.mdx', 'One.\n');

  expect(await app.update(file, 'Two.\n', 'server')).toBeUndefined();
  expect(await app.update(join(root, 'a.mdx'), 'One.\n')).toBeUndefined();
  expect(await app.update(file, 'One.\n')).toEqual([{ file: 'other' }]);
  expect(await app.update(file, 'Two.\n')).toHaveLength(2);
  expect(app.load(file)).toBe('Two.\n');
});

it('will answer only a browser here, or at EDIT_ORIGIN', async () => {
  vi.stubEnv('EDIT_ORIGIN', 'https://edit.example');

  const app = start();
  const { told } = app.connect();
  const isRefused = async (...args: Parameters<typeof app.connect>) => {
    const client = app.connect(...args);
    const { error } = await client.ask({ do: 'tidy' });

    expect(client.told('status')).toEqual([]);

    return !!error;
  };
  const remote = { origin: 'https://edit.example', host: 'edit.example' };
  const local = LOCAL;

  await app.open('page.mdx', 'One.\n');

  expect(await isRefused(local)).toBe(false);
  expect(
    await isRefused({ origin: 'http://[::1]:5173', host: '[::1]:5173' }, '::1')
  ).toBe(false);
  expect(await isRefused(remote)).toBe(false);
  expect(await isRefused({ ...remote, 'x-forwarded-for': '1.2.3.4' })).toBe(
    false
  );

  expect(await isRefused(local, '192.168.0.2')).toBe(true);
  expect(await isRefused(remote, '192.168.0.2')).toBe(true);
  expect(await isRefused({ ...local, 'x-forwarded-for': '1.2.3.4' })).toBe(
    true
  );
  expect(await isRefused({})).toBe(true);
  expect(await isRefused({ ...local, host: 'localhost:8080' })).toBe(true);
  expect(await isRefused({ origin: 'https://other.example' })).toBe(true);
  expect(await isRefused({ ...remote, host: 'other.example' })).toBe(true);
  expect(await isRefused({ ...remote, origin: 'http://edit.example' })).toBe(
    true
  );
  expect(told('reply')).toEqual([]);
});

it.each(['http://edit.example', 'https://edit.example/docs', 'https://'])(
  'will throw if EDIT_ORIGIN is %s',
  (origin) => {
    vi.stubEnv('EDIT_ORIGIN', origin);
    expect(start).toThrow('one https address');
  }
);

it('will survive a message it cannot read', async () => {
  const { connect, events } = start();

  for (const headers of [LOCAL, {}] as Record<string, string>[]) {
    const { client } = connect(headers);

    events.emit('expressive-edit:ask', undefined, client);
    await vi.waitFor(() =>
      expect(client.send).toBeCalledWith('expressive-edit:reply', {
        rid: undefined,
        error: expect.any(String)
      })
    );
  }
});

it('will keep unsaved work when the server restarts', async () => {
  const { file, id, ask } = await page(start(), 'One.\n\nTwo.\n');
  const op = { type: 'text', run: 0, text: 'Uno.' } as const;

  await ask({ do: 'apply', page: id, op });
  writeFileSync(file, 'One.\n\nDos.\n');

  const app = start();

  await app.connect().ask({ do: 'tidy' });
  expect(app.load(file)).toBe('Uno.\n\nDos.\n');

  rmSync(file);
  expect(start().load(file)).toBe('Uno.\n\nDos.\n');
});

it('will let go of a deleted page, unless it has changes to undo or redo', async () => {
  const app = start();
  const { file, id, ask } = await page(app);
  const op = { type: 'text', run: 0, text: 'Uno.' } as const;
  const other = await app.open('other.mdx', 'Two.\n');

  const { page: next } = await ask({ do: 'apply', page: id, op });

  await ask({ do: 'travel', page: next!, to: 0 });
  await app.remove(file);
  await app.remove(other);
  expect(app.load(file)).toBe('One.\n');
  expect(app.load(other)).toBeUndefined();
});

it('will add the editor to pages', () => {
  const plugin = edit() as any;

  plugin.configResolved({ root, base: '/x/', plugins: [] });

  const [{ attrs }] = plugin.transformIndexHtml();
  const id = plugin.resolveId(attrs.src.replace('/x/@id/', ''));

  expect(plugin.load(id)).toMatch(/^import \{ start \} from ".*client\.js"/);
  expect(plugin.resolveId('other')).toBeUndefined();
});

it('will know what components a page it edits is given', async () => {
  const plugin = edit() as any;
  const pages = mdx() as any;
  const config = { root, command: 'serve', plugins: [plugin, pages] };

  pages.configResolved(config);

  const { code } = await pages.transform.call(
    { environment: { config: { consumer: 'client' } } },
    'One.',
    join(root, 'page.mdx')
  );
  const [, id] = /useMDXComponents as \w+\} from "([^"]+)"/.exec(code)!;

  expect(plugin.load(plugin.resolveId(id))).toContain('provide(components())');
});

const compared = '<mdx-del>One</mdx-del>';

it('will show two versions in place of a page until closed', async () => {
  const app = start();
  const { file, id, ask, told } = await page(app, 'One. Two three.\n\nKept.\n');
  const op = { type: 'text', run: 0, text: 'Uno. Two three.' } as const;
  const state = () => told('compared').at(-1);
  const { page: next } = await ask({ do: 'apply', page: id, op });
  const reply = await ask({ do: 'compare', file: 'page.mdx' });

  expect(app.load(file)).toContain(compared);
  expect(app.load(file, 'server')).toBeUndefined();
  expect(state()).toMatchObject({ page: reply.page, count: 1 });
  expect(app.reloadModule).toBeCalledTimes(2);

  await ask({ do: 'hello', pages: [reply.page!] });
  expect(told('compared').length).toBe(1);
  await ask({ do: 'hello', pages: ['other'] });
  expect(told('compared').length).toBe(1);

  expect(await app.update(file, 'One. Two three.\n\nKept.\n\nMore.\n')).toEqual(
    [{ file: 'other' }]
  );
  expect(state()).toMatchObject({ to: 'version 2', count: 1 });
  expect(app.load(file)).toMatch(/<mdx-del>One.*More/s);

  const { page: latest } = told('status').at(-1);
  expect(await ask({ do: 'discard', page: latest })).toMatchObject({
    page: undefined
  });
  expect(state()).toMatchObject({ to: 'version 3', count: 0 });

  const closed = await ask({ do: 'close' });

  expect(next).not.toBe(closed.page);
  expect(closed.page).toBe(told('status').at(-1).page);
  expect(state()).toBe(null);
  expect(app.load(file)).toBe('One. Two three.\n\nKept.\n\nMore.\n');
  expect((await ask({ do: 'close' })).page).toBeUndefined();
});

it('will show versions of one page at a time', async () => {
  const app = start();
  const { file, id, ask, told } = await page(app, 'One. Two three.\n');
  const op = { type: 'text', run: 0, text: 'Uno. Two three.' } as const;

  await app.open('other.mdx', 'Two.\n');
  await ask({ do: 'apply', page: id, op });
  await ask({ do: 'compare', file: 'page.mdx' });
  await ask({ do: 'compare', file: 'other.mdx' });
  expect(app.load(file)).toBe('Uno. Two three.\n');
  expect(told('compared').map((x) => x?.file)).toEqual([
    'page.mdx',
    undefined,
    'other.mdx'
  ]);
  expect((await ask({ do: 'compare', file: '../x.mdx' })).error).toMatch(
    'out of date'
  );
});

it('will close what a page compares once it has been gone a while', async () => {
  const app = start();
  const { file, id, ask, told, client } = await page(app, 'One. Two three.\n');
  const op = { type: 'text', run: 0, text: 'Uno. Two three.' } as const;
  const leave = (x = client) =>
    app.events.emit('vite:client:disconnect', {}, x);

  await ask({ do: 'apply', page: id, op });
  await ask({ do: 'compare', file: 'page.mdx' });
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });

  leave(app.connect().client);
  vi.advanceTimersByTime(9000);
  leave();
  vi.advanceTimersByTime(3000);

  const again = app.connect();
  const { page: shown } = told('compared').at(-1);

  await again.ask({ do: 'hello', pages: [shown] });
  expect(again.told('compared')).toHaveLength(1);
  vi.advanceTimersByTime(9000);
  await again.ask({ do: 'tidy' });
  expect(app.load(file)).toContain(compared);

  await app.connect().ask({ do: 'hello', pages: [shown] });
  leave(again.client);
  vi.advanceTimersByTime(9000);
  await ask({ do: 'tidy' });
  expect(app.load(file)).toContain(compared);

  for (const other of app.clients) leave(other as any);
  vi.advanceTimersByTime(3900);
  await app.connect().ask({ do: 'hello', pages: [shown] });
  vi.advanceTimersByTime(200);
  await ask({ do: 'tidy' });
  expect(app.load(file)).toContain(compared);

  for (const other of app.clients) leave(other as any);
  vi.advanceTimersByTime(3900);

  const last = app.connect();

  const hello = last.ask({ do: 'hello', pages: [shown] });

  vi.advanceTimersByTime(200);
  await hello;
  expect(app.load(file)).toContain(compared);

  leave(last.client);
  vi.advanceTimersByTime(3900);

  const { client: viewer, ask: greet } = app.connect();

  await greet({ do: 'hello', pages: [shown] });
  leave(viewer);
  vi.advanceTimersByTime(200);
  await ask({ do: 'tidy' });
  expect(app.load(file)).toContain(compared);

  leave(last.client);
  await last.ask({ do: 'compare', file: 'page.mdx' });
  vi.advanceTimersByTime(5000);
  vi.useRealTimers();
  await vi.waitFor(() => expect(app.load(file)).toBe('Uno. Two three.\n'));
});

it('will say again what an unedited page has when its diff is loaded', async () => {
  const app = start();
  const git = (...args: string[]) => {
    const user = ['-c', 'user.name=a', '-c', 'user.email=a@localhost'];

    execFileSync('git', [...user, '-c', 'commit.gpgsign=false', ...args], {
      cwd: root
    });
  };

  git('init', '-q');
  writeFileSync(join(root, 'page.mdx'), 'Uno.\n');
  git('add', '-A');
  git('commit', '-qm', 'First');

  const { ask, told } = await page(app);

  await ask({ do: 'compare', file: 'page.mdx' });

  const [{ stops }] = told('compared');

  await ask({ do: 'compare', file: 'page.mdx', from: stops[0].id });
  expect(told('compared').at(-1).count).toBe(2);

  const again = app.connect();

  await again.ask({
    do: 'hello',
    pages: [told('compared').at(-1).page]
  });
  expect(again.told('status')).toHaveLength(1);
});

it('will not keep a page compared for who saw another', async () => {
  const app = start();
  const { ask } = await page(app, 'One.\n');
  const other = app.connect();
  const file = await app.open('other.mdx', 'Two.\n');

  await ask({ do: 'compare', file: 'page.mdx' });
  await other.ask({ do: 'compare', file: 'other.mdx' });
  await app.update(file, 'Three.\n');
  await other.ask({ do: 'compare', file: 'other.mdx', from: 'version 0' });
  expect(app.load(file)).toContain('Two');

  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  app.events.emit('vite:client:disconnect', {}, other.client);
  vi.advanceTimersByTime(5000);
  vi.useRealTimers();
  await vi.waitFor(() => expect(app.load(file)).toBe('Three.\n'));
});

it('will compare nothing after refusing to', async () => {
  const app = start();
  const { file, id, ask, told } = await page(app, 'One. Two three.\n');
  const op = { type: 'text', run: 0, text: 'Uno. Two three.' } as const;

  await ask({ do: 'compare', file: 'page.mdx', to: 'version 9' }).then((x) =>
    expect(x.error).toBe("That version can't be shown.")
  );
  await ask({ do: 'apply', page: id, op });
  expect(told('compared')).toEqual([]);
  expect(app.load(file)).toBe('Uno. Two three.\n');

  await ask({ do: 'compare', file: 'page.mdx' });
  app.reloadModule.mockClear();
  await ask({ do: 'compare', file: 'page.mdx', from: 'version 1' });
  expect(app.reloadModule).toBeCalledTimes(1);
  await ask({ do: 'compare', file: 'page.mdx', to: 'version 0' });
  expect(told('compared').at(-1)).toMatchObject({
    from: 'version 1',
    to: 'version 0'
  });
  expect(app.reloadModule).toBeCalledTimes(2);
});
