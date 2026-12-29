import { Platform } from '@expressive/dev/command';
import type { PluginOption } from 'vite';

import { hot } from './hot';
import { native } from './native';

/** Native apps: views rendered by NativeScript. */
export class App extends Platform {
  static help = 'App options';

  name = '@expressive/app';

  plugins(): PluginOption[] {
    return [native(), hot()];
  }
}
