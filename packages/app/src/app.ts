import { args, cmd, opt } from '@expressive/cli';
import { Platform } from '@expressive/dev/command';
import { Model } from '@expressive/mvc';
import type { PluginOption } from 'vite';

import { hot } from './hot';
import { native } from './native';
import { build, ns, run } from './run';

class NativeScript extends Model {
  static help = "NativeScript's own command line, with this app's config - its flags go after --";

  command = args();

  run() {
    return ns(this.command);
  }
}

/** Native apps: views rendered by NativeScript. */
export class App extends Platform {
  static help = 'App options';

  name = '@expressive/app';

  device = opt({ valid: (name) => name == 'ios' || name == 'android', help: 'ios or android - what dev runs on, ios unless given, or an app build makes after the server' });

  ns = cmd({ from: NativeScript });

  plugins(): PluginOption[] {
    return [native(), hot()];
  }

  dev({ port }: { port?: number }) {
    return run(this.device ?? 'ios', port);
  }

  async built() {
    if (this.device) await build(this.device);
  }
}
