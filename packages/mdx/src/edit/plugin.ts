import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import type { Duplex } from 'node:stream';
import { fileURLToPath } from 'node:url';
import type { Plugin, ViteDevServer, WebSocketClient } from 'vite';

import { Comparison } from './compare';
import { Refused } from './markdown';
import type { Ask, Reply } from './protocol';
import { PROVIDER, type Ranges } from './ranges';
import { Versions, type Host } from './versions';

type Provider = (source: string, id: string) => Promise<Ranges | undefined>;
type Answer = Omit<Reply, 'rid'>;

const START = 'virtual:expressive-edit';
const here = (file: string) =>
  JSON.stringify(
    join(dirname(fileURLToPath(import.meta.url)), file).replaceAll('\\', '/')
  );
const VIRTUAL = new Map([
  [
    START,
    `import { start } from ${here('client.js')};
start(import.meta.hot);`
  ],
  [
    PROVIDER,
    `import { useMDXComponents as components } from "@expressive/mdx";
import { provide } from ${here('components.js')};
export const useMDXComponents = () => provide(components());`
  ]
]);
const FORWARDED = [
  'forwarded',
  'via',
  'x-forwarded-for',
  'x-forwarded-host',
  'x-forwarded-proto',
  'x-real-ip',
  'cf-connecting-ip'
];
/** How long a page has to come back, as from a reload, before what it compares is closed. */
const GRACE = 4000;
const LOOPBACK = /^((::ffff:)?127(\.\d{1,3}){3}|::1)$/;
const LOCAL_HOST = /^(localhost|127(\.\d{1,3}){3}|\[::1\])$/;

/** Unsaved work by project, so that it outlives a restart of the dev server. */
const open = new Map<string, Map<string, Versions>>();

const originOf = (origin: string) =>
  URL.canParse(origin) ? new URL(origin) : undefined;

/** The one address besides this computer's own that may edit, for a proxy here that checks who is signed in. */
function trustedOrigin() {
  const origin = process.env.EDIT_ORIGIN;

  if (!origin) return;

  if (!/^https:/.test(origin) || originOf(origin)?.origin != origin)
    throw new Error(
      'EDIT_ORIGIN must be one https address with no path, such as https://edit.example.com'
    );

  return origin;
}

/**
 * Edit `.mdx` pages in the page itself under `expressive dev`.
 *
 * Experimental. Edits and formats text, and adds blocks; components and code blocks already there are left alone.
 * Changes wait in the dev server until saved to their files, and nothing of it is in a build.
 * Only a browser on this computer can edit, or one at `EDIT_ORIGIN` - a single `https` address, for a proxy here that checks who is signed in.
 *
 * @example
 * export default defineConfig({ plugins: [edit(), mdx()] });
 */
export default function edit(): Plugin {
  const trusted = new WeakSet<Duplex>();
  let pages: Map<string, Versions>;
  let server: ViteDevServer;
  let providers: Provider[] = [];
  let remote: string | undefined;
  let base = '/';
  let queue: Promise<unknown> = Promise.resolve();
  let comparison: Comparison | undefined;
  /** Browsers on the page compared, and those that disconnected. */
  const viewers = new Set<WebSocketClient>();
  const gone = new WeakSet<WebSocketClient>();
  let leaving: ReturnType<typeof setTimeout> | undefined;

  /** Whether a file's page shows two versions of it. */
  const isCompared = (file: string) =>
    comparison?.source != undefined && comparison.versions.file == file;

  const isTrusted = ({ socket }: WebSocketClient) =>
    trusted.has((socket as unknown as { _socket: Duplex })._socket);

  const host: Host = {
    root: '',
    async read(source, file) {
      for (const provider of providers) {
        const found = await provider(source, file);
        if (found) return found;
      }
    },
    tell(event, data) {
      if (event == 'status' && comparison) comparison.isStale = true;

      for (const client of server.ws.clients)
        if (isTrusted(client)) client.send(`expressive-edit:${event}`, data);
    },
    async reload(file) {
      if (!isCompared(file)) await reload(file);
    }
  };

  async function reload(file: string) {
    const { client } = server.environments;
    const modules = client.moduleGraph.getModulesByFile(file) ?? [];

    await Promise.all([...modules].map((x) => client.reloadModule(x)));
  }

  async function compare({ file, ...ends }: Extract<Ask, { do: 'compare' }>) {
    const page = [...pages.values()].find((x) => x.status.file == file);

    if (!page) throw new Refused('The page is out of date - reload it.');

    const isOpen = page == comparison?.versions;
    const next = isOpen
      ? comparison!
      : new Comparison(page, () => reload(page.file));

    await next.move(ends);
    if (!isOpen) await close();
    comparison = next;
    await update();
  }

  /** Keeps what is compared open for as long as a page is there. */
  function show(client: WebSocketClient) {
    if (!gone.has(client)) viewers.add(client);

    clearTimeout(leaving);
    if (!viewers.size) leaving = setTimeout(() => void inTurn(leave), GRACE);
  }

  async function leave() {
    if (!viewers.size) await close();
  }

  async function update() {
    host.tell('compared', await comparison!.update());
  }

  async function close() {
    const file = comparison?.versions.file;

    comparison = undefined;
    viewers.clear();

    if (!file) return;

    host.tell('compared', null);
    await reload(file);
  }

  /** One change at a time, whoever asks. */
  function inTurn<T>(run: () => Promise<T>) {
    const done = queue.then(async () => {
      try {
        return await run();
      } finally {
        if (comparison?.isStale) await update();
      }
    });
    queue = done.catch(() => {});
    return done;
  }

  async function answer(ask: Ask, client: WebSocketClient): Promise<Answer> {
    const all = [...pages.values()];

    if (ask.do == 'hello') {
      for (const { status, file } of all)
        if (
          status.versions.length > 1 ||
          ask.pages.includes(status.page) ||
          isCompared(file)
        )
          host.tell('status', status);

      if (comparison) {
        const { page } = comparison;
        const isNew = !viewers.has(client) && ask.pages.includes(page);

        if (isNew) show(client);
        comparison.isStale = isNew;
      }

      return {};
    }

    if (ask.do == 'tidy') {
      for (const page of all) await page.tidy();
      return {};
    }

    if (ask.do == 'save') {
      const saved = await Promise.allSettled(all.map((x) => x.save()));
      const errors = saved.flatMap((x) =>
        x.status == 'rejected' ? x.reason.message : []
      );

      return { error: errors.join('\n') || undefined };
    }

    if (ask.do == 'compare') {
      await compare(ask);
      show(client);

      return { page: comparison!.page };
    }

    if (ask.do == 'close') {
      const page = comparison?.versions.page.id;

      await close();

      return { page };
    }

    const page = all.find((x) => x.has(ask.page));

    if (!page) throw new Refused('The page is out of date - reload it.');
    if (page.page.id != ask.page) throw new Refused('stale');

    const made = ask.do == 'apply' ? await page.change(ask.op) : undefined;

    if (ask.do == 'travel') await page.travel(ask.to);
    if (ask.do == 'discard') await page.discard();

    return { page: isCompared(page.file) ? undefined : page.page.id, ...made };
  }

  return {
    name: 'expressive:edit',
    apply: 'serve',
    enforce: 'pre',
    api: { expressiveEditor: true },
    configResolved(config) {
      const { root, plugins } = config;

      base = config.base;
      host.root = root;
      providers = plugins.flatMap(({ api }) => api?.expressiveRanges ?? []);
    },
    resolveId: (id) => (VIRTUAL.has(id) ? '\0' + id : undefined),
    load(id) {
      const virtual = id[0] == '\0' && VIRTUAL.get(id.slice(1));

      if (virtual) return virtual;
      if (this.environment.config.consumer != 'client') return;

      return isCompared(id) ? comparison!.source : pages.get(id)?.source;
    },
    transform: {
      order: 'pre',
      async handler(code, id) {
        if (pages.has(id) || this.environment.config.consumer != 'client')
          return;

        const page = await host.read(code, id).catch(() => undefined);

        if (page && !pages.has(id))
          pages.set(id, new Versions(host, id, code, page));
      }
    },
    hotUpdate: {
      order: 'pre',
      async handler({ type, file, modules, read }) {
        const page = pages.get(file);

        if (type == 'delete') {
          if (page?.status.versions.length == 1) pages.delete(file);
          return;
        }

        if (!page || this.environment.config.consumer != 'client') return;

        const isChanged = await inTurn(async () => page.wrote(await read()));

        return isChanged && !isCompared(file)
          ? modules
          : modules.filter((x) => x.file != file);
      }
    },
    transformIndexHtml: () => [
      {
        tag: 'script',
        attrs: { type: 'module', src: `${base}@id/${START}` },
        injectTo: 'body'
      }
    ],
    configureServer(created) {
      server = created;
      remote = trustedOrigin();
      pages = open.get(host.root) ?? new Map();
      open.set(host.root, pages);

      for (const page of pages.values()) {
        page.host = host;
        inTurn(async () => page.wrote(readFileSync(page.file, 'utf8'))).catch(
          () => {}
        );
      }

      server.httpServer?.on('upgrade', ({ headers, socket }) => {
        const { origin = '', host } = headers;
        const isHere =
          !FORWARDED.some((name) => name in headers) &&
          LOCAL_HOST.test(originOf(origin)?.hostname ?? '') &&
          originOf(origin)!.host == host;
        const isRemote =
          !!remote && origin == remote && `https://${host}` == remote;

        if (LOOPBACK.test(socket.remoteAddress!) && (isHere || isRemote))
          trusted.add(socket);
      });

      server.ws.on(
        'expressive-edit:ask',
        async (ask: Ask & { rid: number }, client) => {
          const reply: Answer = isTrusted(client)
            ? await inTurn(() => answer(ask, client)).catch(({ message }) => ({
                error: message
              }))
            : { error: 'Only a browser on this computer can edit.' };

          client.send('expressive-edit:reply', { ...reply, rid: ask?.rid });
        }
      );

      server.ws.on('vite:client:disconnect', (_: unknown, client) => {
        gone.add(client);
        if (viewers.delete(client)) show(client);
      });
    }
  };
}
