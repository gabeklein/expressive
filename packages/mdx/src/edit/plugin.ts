import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import type { Duplex } from 'node:stream';
import { fileURLToPath } from 'node:url';
import type { Plugin, ViteDevServer, WebSocketClient } from 'vite';

import { Refused } from './markdown';
import type { Ask, Reply } from './protocol';
import type { Ranges } from './ranges';
import { Versions, type Host } from './versions';

type Provider = (source: string, id: string) => Promise<Ranges | undefined>;
type Answer = Omit<Reply, 'rid'>;

const START = 'virtual:expressive-edit';
const CLIENT = join(
  dirname(fileURLToPath(import.meta.url)),
  'client.js'
).replaceAll('\\', '/');
const FORWARDED = [
  'forwarded',
  'via',
  'x-forwarded-for',
  'x-forwarded-host',
  'x-forwarded-proto',
  'x-real-ip',
  'cf-connecting-ip'
];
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
 * Experimental. Edits, formats, and starts paragraphs and list items; components and code blocks are left alone.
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
      for (const client of server.ws.clients)
        if (isTrusted(client)) client.send(`expressive-edit:${event}`, data);
    },
    async reload(file) {
      const { client } = server.environments;
      const modules = client.moduleGraph.getModulesByFile(file) ?? [];

      await Promise.all([...modules].map((x) => client.reloadModule(x)));
    }
  };

  /** One change at a time, whoever asks. */
  function inTurn<T>(run: () => Promise<T>) {
    const done = queue.then(run);
    queue = done.catch(() => {});
    return done;
  }

  async function answer(ask: Ask): Promise<Answer> {
    const all = [...pages.values()];

    if (ask.do == 'hello') {
      for (const { status } of all)
        if (status.versions.length > 1 || ask.pages.includes(status.page))
          host.tell('status', status);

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

    const page = all.find((x) => x.has(ask.page));

    if (!page) throw new Refused('The page is out of date - reload it.');
    if (page.page.id != ask.page) throw new Refused('stale');

    const made = ask.do == 'apply' ? await page.change(ask.op) : undefined;

    if (ask.do == 'travel') await page.travel(ask.to);
    if (ask.do == 'discard') await page.discard();

    return { page: page.page.id, ...made };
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
    resolveId: (id) => (id == START ? '\0' + START : undefined),
    load(id) {
      if (id == '\0' + START)
        return `import { start } from ${JSON.stringify(CLIENT)};\nstart(import.meta.hot);`;

      if (this.environment.config.consumer == 'client')
        return pages.get(id)?.source;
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

        return isChanged ? modules : modules.filter((x) => x.file != file);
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
            ? await inTurn(() => answer(ask)).catch(({ message }) => ({
                error: message
              }))
            : { error: 'Only a browser on this computer can edit.' };

          client.send('expressive-edit:reply', { ...reply, rid: ask?.rid });
        }
      );
    }
  };
}
