import { opt } from '@expressive/cli';
import { Platform } from '@expressive/dev/command';
import type { PluginOption } from 'vite';

import { hot } from './hot';
import { native } from './native';
import { run } from './run';

/** Native apps: views rendered by NativeScript. */
export class App extends Platform {
  static help = 'App options';

  name = '@expressive/app';

  device = opt({ default: 'ios', valid: (name) => name == 'ios' || name == 'android', help: 'simulator dev runs on - ios or android' });

  plugins(): PluginOption[] {
    return [native(), hot()];
  }

  dev({ port }: { port?: number }) {
    return run(this.device, port);
  }
}
