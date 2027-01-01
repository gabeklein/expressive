import type { Plugin } from 'vite';

const CORE = /(^|[\\/])@nativescript[\\/]core([\\/]|$)/;
/** What a route module may import that has to reach `resolveId`, where Vite would leave it to Node. An alias does that, even to the same name. */
const NATIVE = ['@nativescript/core', '@expressive/app/nativescript'];
const EMPTY = '\0expressive:nativescript';
const BUNDLE = '@expressive/app:bundle';
const ENTRY = 'virtual:entry-with-polyfills';

/** Whether the dev server is to answer a device on the network, by NativeScript's own variables. */
export function lan() {
  const { NS_HMR_HOST, NS_HMR_PREFER_LAN_HOST } = process.env;

  return !/^(0|false|off|no)?$/i.test(NS_HMR_PREFER_LAN_HOST?.trim() ?? '') || !!NS_HMR_HOST?.trim();
}

/**
 * Fits the host to NativeScript, whose own Vite config builds the client from its entry.
 *
 * Its dev server answers this machine alone, and no other origin, unless `NS_HMR_HOST` or `NS_HMR_PREFER_LAN_HOST` asks for a device on the network.
 *
 * A build outside it only checks the client and records the calls it makes, for the server build. Where route modules load in Node, NativeScript is empty.
 */
export function native(): Plugin {
  let bundled = false;

  return {
    name: '@expressive/app:native',
    enforce: 'pre',
    config(config, { command, isSsrBuild }) {
      const { rolldownOptions, rollupOptions } = config.build ?? {};

      bundled = (config.plugins as Plugin[]).flat(Infinity as 1).some((plugin) => plugin && plugin.name == BUNDLE);

      if (bundled) for (const options of [rolldownOptions, rollupOptions]) if (options) options.input = ENTRY;

      const scan = !bundled && command == 'build' && !isSsrBuild;

      return {
        resolve: { alias: NATIVE.slice(+bundled).map((name) => ({ find: name, replacement: name })) },
        define: { __API_URL__: JSON.stringify(process.env.API_URL ?? '') },
        ...(bundled && command == 'serve' && { server: { host: lan() || '127.0.0.1', cors: false } }),
        ...(scan && { build: { rolldownOptions: { external: [/^@nativescript\//] } } })
      };
    },
    resolveId(id) {
      if (this.environment.config.consumer == 'server' && CORE.test(id)) return EMPTY;
    },
    load(id) {
      if (id == EMPTY) return 'export {};';
    },
    generateBundle: {
      order: 'post',
      handler(_, bundle) {
        if (!bundled && this.environment.config.consumer == 'client') for (const file in bundle) delete bundle[file];
      }
    }
  };
}

/**
 * Marks NativeScript's own Vite config, whose build is the app.
 *
 * A build loads `index.ts`, and NativeScript waits for its process to end - so it is ended where something that file opened, such as a database, still runs. Not one that writes nothing, which NativeScript's dev server makes within itself.
 */
export function bundle(): Plugin {
  let once = false;

  return {
    name: BUNDLE,
    configResolved({ command, build }) {
      once = command == 'build' && build.write && !build.watch;
    },
    closeBundle: {
      order: 'post',
      handler() {
        if (once) setTimeout(() => process.exit(), 2000).unref();
      }
    }
  };
}
