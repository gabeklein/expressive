import { config as server, type Settings as ServerSettings } from '@expressive/dev';
import type { NativeScriptConfig } from '@nativescript/core';

/** Where `config` keeps the app's half, out of the server's sight. */
export const NATIVE = Symbol.for('@expressive/app#native');

/** NativeScript options this package sets itself. */
type Owned = 'id' | 'main' | 'appPath' | 'buildPath' | 'bundler' | 'bundlerConfigPath' | 'webpackConfigPath';

/** An app's settings - the default export of its `index.ts`. */
export interface Settings extends ServerSettings {
  /** The app's identifier in the stores, such as `com.example.app`. */
  id: string;
  /**
   * NativeScript's own options, passed on as they are. Plain values only.
   *
   * For what this package has no setting for. Tied to NativeScript, where every other setting is not.
   *
   * @example
   * config({ id: 'com.example.app', nativescript: { ios: { discardUncaughtJsExceptions: true } } });
   */
  nativescript?: Omit<NativeScriptConfig, Owned>;
}

/** Types the settings of an app and its server, for `index.ts` to default-export. */
export function config({ id, nativescript, ...rest }: Settings): ServerSettings {
  return Object.assign(server(rest), { [NATIVE]: { ...nativescript, id } });
}
