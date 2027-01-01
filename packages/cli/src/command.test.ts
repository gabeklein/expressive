import { mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

import { get, Model } from '@expressive/mvc';
import { Steps } from '@expressive/steps';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { command, main, type Family } from './command';
import { add, arg, args, flag, list, opt, cmd } from './input';

let lines: string[];

const out = {
  log: (line: unknown) => void lines.push(String(line)),
  error: (line: unknown) => void lines.push('! ' + line)
};

const call = (Type: Model.Type, ...argv: string[]) => command(Type)(argv, out);

class Leaf extends Model {
  run() {}
}

beforeEach(() => {
  lines = [];
});

class Lint extends Model {
  config = arg({ required: true, help: 'rules to apply' });
  files = args({ min: 1 });
  fix = flag({ short: 'f' });
  level = opt({ default: 'warn' });

  run() {
    lines.push(`${this.config} ${this.files.join(' ')} fix=${this.fix} level=${this.level}`);
  }
}

it('will run with values from argv', async () => {
  expect(await call(Lint, 'rules', 'a.ts', 'b.ts', '-f', '--level=error')).toBe(0);
  expect(lines).toEqual(['rules a.ts b.ts fix=true level=error']);
});

it('will fill fields before new()', async () => {
  class Test extends Model {
    name = opt();
    seen?: string;

    new() {
      this.seen = this.name;
    }

    run() {
      lines.push(this.seen!);
    }
  }

  expect(await call(Test, '--name', 'x')).toBe(0);
  expect(lines).toEqual(['x']);
});

it('will print usage and return 2 on bad input', async () => {
  expect(await call(Lint, 'rules')).toBe(2);
  expect(lines).toEqual(['! <files> needs at least 1 value.\nUsage: lint [options] <config> <files...>']);
});

it('will print help and return 0', async () => {
  expect(await call(Lint, '--help')).toBe(0);
  expect(lines[0]).toMatch(/^Usage: lint \[options\] <config> <files\.\.\.>\n\nArguments:\n {2}<config> {4}rules to apply/);
});

it('will name the command from its class', async () => {
  class SqlSync extends Leaf {}

  await call(SqlSync, '-h');

  expect(lines[0]).toMatch(/^Usage: sql-sync \[options\]/);
});

it('will map results to exit codes', async () => {
  const returns = (value: unknown) =>
    class Test extends Model {
      run() {
        return value;
      }
    };

  expect(await command(returns(undefined))([], out)).toBe(0);
  expect(await command(returns(true))([], out)).toBe(0);
  expect(await command(returns(false))([], out)).toBe(1);
  expect(await command(returns(7))([], out)).toBe(7);
  expect(await command(returns(Promise.resolve(3)))([], out)).toBe(3);
  expect(await command(returns('done'))([], out)).toBe(1);
  expect(await command(returns(null))([], out)).toBe(1);
  expect(lines).toEqual([
    '! Test run() returned string - print output and return a status.',
    '! Test run() returned null - print output and return a status.'
  ]);
});

it('will print a throw and return 1', async () => {
  class Test extends Model {
    async run() {
      throw new Error('broke');
    }
  }

  class Odd extends Model {
    run() {
      throw 'odd';
    }
  }

  expect(await call(Test)).toBe(1);
  expect(await call(Odd)).toBe(1);
  expect(lines).toEqual(['! broke', '! odd']);
});

it('will report inputs declared in an unfillable order', async () => {
  class Test extends Leaf {
    files = args();
    last = arg();
  }

  expect(await call(Test)).toBe(1);
  expect(lines).toEqual(['! <files> takes the remaining arguments - <last> cannot follow it.']);
});

it('will destroy the instance after', async () => {
  const created = vi.fn();
  const destroyed = vi.fn();

  class Test extends Leaf {
    new() {
      created();
      return destroyed;
    }
  }

  await call(Test);
  expect(destroyed).toHaveBeenCalledTimes(1);

  await call(Test, '--nope');
  expect(created).toHaveBeenCalledTimes(1);
});

it('will pass other reports through while reading a class', async () => {
  class Box extends Model {
    value = 0;
  }

  const gone = Box.new();
  const caught = vi.fn();

  gone.set(null);

  const stop = Model.on({ catch: (_error, kind) => void caught(kind) });

  class Test extends Leaf {
    touched = ((gone.value = 1), true);
  }

  await call(Test, '--help');
  stop();

  expect(caught).toHaveBeenCalledWith('dead');
});

it('will fail for a class without run', async () => {
  class Test extends Model {}

  expect(await call(Test)).toBe(1);
  expect(lines).toEqual(['! Test has no run() method.']);
});

it('will run a Steps class', async () => {
  class Deploy extends Steps {
    version = arg({ required: true });
    hosts: string[] = [];

    async run() {
      this.build();
      this.release();

      await this;

      return this.hosts.length;
    }

    build() {
      this.hosts = ['a', 'b'];
    }

    release() {
      lines.push(`released ${this.version} to ${this.hosts.join(', ')}`);
    }
  }

  expect(await call(Deploy, '1.4.0')).toBe(2);
  expect(lines).toEqual(['released 1.4.0 to a, b']);
});

describe('cmd', () => {
  class Sync extends Model {
    entry = arg({ required: true });
    force = flag({ help: 'rebuild drifted columns' });

    run() {
      lines.push(`sync ${this.entry} force=${this.force}`);
    }
  }

  class Sql extends Model {
    entry = arg({ required: true });

    check = cmd({
      help: 'list what sync would change',
      run: () => void lines.push(`check ${this.entry}`)
    });

    sync = cmd({ from: Sync, help: 'apply schema changes' });
  }

  describe('routing', () => {
    it('will route to a class sub', async () => {
      expect(await call(Sql, 'sync', 'db.ts', '--force')).toBe(0);
      expect(lines).toEqual(['sync db.ts force=true']);
    });

    it('will run an inline sub with the parent inputs', async () => {
      expect(await call(Sql, 'check', 'db.ts')).toBe(0);
      expect(lines).toEqual(['check db.ts']);
    });

    it('will route a kebab-cased inline sub, called on the parent', async () => {
      class Test extends Model {
        name = arg();

        dryRun = cmd({
          run() {
            lines.push((this as unknown as Test).name!);
          }
        });
      }

      expect(await call(Test, 'dry-run', 'x')).toBe(0);
      expect(lines).toEqual(['x']);
    });

    it('will refuse an option outside its owner', async () => {
      expect(await call(Sql, '--force', 'sync', 'db.ts')).toBe(2);
      expect(await call(Sql, 'check', 'db.ts', '--force')).toBe(2);
      expect(lines).toEqual([
        '! Unknown option --force.\nUsage: sql [options] <command> <entry>',
        '! Unknown option --force.\nUsage: sql check [options] <entry>'
      ]);
    });

    it('will fail on an unknown command', async () => {
      class Group extends Model {
        sync = cmd({ from: Sync });
      }

      expect(await call(Group, 'nope')).toBe(2);
      expect(await call(Sql, 'drop', 'db.ts')).toBe(2);
      expect(lines).toEqual([
        '! Unknown command "nope".\nUsage: group [options] <command>',
        '! Unknown command "drop".\nUsage: sql [options] <command> <entry>'
      ]);
    });

    it('will fill args once routing ends', async () => {
      class Test extends Model {
        name = arg();
        sync = cmd({ from: Sync });

        run() {
          lines.push(`run ${this.name} ${this.sync}`);
        }
      }

      await call(Test, 'other');
      await call(Test, '--', 'sync');
      await call(Test);

      expect(lines).toEqual(['run other undefined', 'run sync undefined', 'run undefined undefined']);
    });

    it('will not route a group after --', async () => {
      expect(await call(Sql, '--', 'sync')).toBe(2);
      expect(lines).toEqual(['! Unexpected argument "sync".\nUsage: sql [options] <command> <entry>']);
    });

    it('will leave parent args unfilled when routed to a class sub', async () => {
      class Child extends Model {
        parent = get(Parent);
        name = arg();

        run() {
          lines.push(`${this.parent.entry} ${this.name}`);
        }
      }

      class Parent extends Model {
        entry = arg({ required: true });
        child = cmd({ from: Child });
      }

      expect(await call(Parent, 'child', 'x')).toBe(0);
      expect(lines).toEqual(['undefined x']);
    });

    it('will fail a sub with no run', async () => {
      class Empty extends Model {}

      class Test extends Model {
        empty = cmd({ from: Empty });
      }

      expect(await call(Test, 'empty')).toBe(1);
      expect(lines).toEqual(['! Empty has no run() method.']);
    });
  });

  describe('help', () => {
    it('will print help for a group run alone, and return 0', async () => {
      expect(await call(Sql)).toBe(0);
      expect(lines[0]).toMatch(
        /^Usage: sql \[options\] <command> <entry>\n\nArguments:\n {2}<entry>\n\nCommands:\n {2}check {2}list what sync would change\n {2}sync {3}apply schema changes/
      );
    });

    it('will print help for a group when asked, before other errors', async () => {
      expect(await call(Sql, '--help')).toBe(0);
      expect(await call(Sql, '-h', 'nope')).toBe(0);
      expect(lines[0]).toMatch(/^Usage: sql \[options\] <command> <entry>\n[^]*Commands:/);
      expect(lines[1]).toBe(lines[0]);
    });

    it('will print help for the routed path', async () => {
      expect(await call(Sql, 'sync', '--help')).toBe(0);
      expect(await call(Sql, 'check', '--help')).toBe(0);
      expect(lines[0]).toMatch(/^Usage: sql sync \[options\] <entry>\n[^]*--force +rebuild drifted columns/);
      expect(lines[1]).toMatch(/^Usage: sql check \[options\] <entry>/);
      expect(lines[1]).not.toMatch(/Commands:/);
    });

    it('will print help for help in place of a command', async () => {
      expect(await call(Sql, 'help')).toBe(0);
      expect(await call(Sql, 'help', 'sync')).toBe(0);
      expect(lines[0]).toMatch(/^Usage: sql \[options\] <command> <entry>/);
      expect(lines[1]).toMatch(/^Usage: sql sync \[options\] <entry>\n\napply schema changes\n\nArguments:/);
    });

    it('will name help after the invoked path', async () => {
      expect(await command(Sql)(['sync', '--help'], out, 'kit sql')).toBe(0);
      expect(lines[0]).toMatch(/^Usage: kit sql sync \[options\] <entry>/);
    });

    it('will print help for a class with no run', async () => {
      class Empty extends Model {}

      expect(await call(Empty, '--help')).toBe(0);
      expect(lines).toEqual(['Usage: empty [options]\n\nOptions:\n  -h, --help  show this help']);
    });
  });

  describe('options', () => {
    it('will float options over the path, filled before any new()', async () => {
      const seen: string[] = [];

      class Last extends Model {
        root = get(Root);
        deep = flag();

        new() {
          seen.push(`last new: entry=${this.root.entry} deep=${this.deep}`);
        }

        run() {
          lines.push(`last ${this.root.entry} ${this.root.middle?.depth}`);
        }
      }

      class Middle extends Model {
        depth = opt({ type: 'number' });
        last = cmd({ from: Last });

        new() {
          seen.push(`middle new: depth=${this.depth}`);
        }
      }

      class Root extends Model {
        entry = opt();
        middle = cmd({ from: Middle });

        new() {
          seen.push(`root new: middle=${!!this.middle}`);
        }
      }

      expect(await call(Root, 'middle', 'last', '--entry', 'x', '--deep', '--depth', '2')).toBe(0);
      expect(lines).toEqual(['last x 2']);
      expect(seen).toEqual(['last new: entry=x deep=true', 'middle new: depth=2', 'root new: middle=true']);
    });

    it('will share an option across levels, read by the deepest definition', async () => {
      class Child extends Model {
        size = opt({ parse: (value) => value.length });
        quiet = flag();
        level = opt({ default: 'child' });

        run() {
          lines.push(`child ${this.size} ${this.quiet} ${this.level}`);
        }
      }

      class Parent extends Model {
        size = opt({ parse: (value) => ({ value }) });
        quiet = flag({ short: 'q' });
        level = opt({ default: 'parent' });
        child = cmd({ from: Child });

        new() {
          return () => lines.push(`parent ${this.size} ${this.quiet} ${this.level}`);
        }
      }

      await call(Parent, 'child');
      await call(Parent, '--size', 'abc', '-q', 'child', '--level', 'x');
      await call(Parent, '--quiet', 'child', '--no-quiet');

      expect(lines).toEqual([
        'child undefined false child',
        'parent undefined false parent',
        'child 3 true x',
        'parent 3 true x',
        'child undefined false child',
        'parent undefined false parent'
      ]);
    });

    it('will check counts and required per level', async () => {
      class Child extends Leaf {
        tags = list({ default: ['d'] });
        name = opt({ default: 'child' });
      }

      class Parent extends Model {
        tags = list({ min: 1 });
        name = opt({ required: true });
        child = cmd({ from: Child });
      }

      expect(await call(Parent, 'child', '--name', 'x')).toBe(2);
      expect(await call(Parent, 'child', '--tags', 'a')).toBe(2);
      expect(await call(Parent, 'child', '--tags', 'a', '--name', 'x')).toBe(0);
      expect(lines).toEqual([
        '! --tags needs at least 1 value.\nUsage: parent child [options]',
        '! Missing --name.\nUsage: parent child [options]'
      ]);
    });

    it('will fail options declared inconsistently across levels', async () => {
      class Kind extends Leaf {
        port = list();
      }

      class Type extends Leaf {
        size = opt();
      }

      class Split extends Leaf {
        tags = list({ split: ',' });
      }

      class Short extends Leaf {
        fix = flag({ short: 'f' });
      }

      class Parent extends Model {
        port = opt();
        size = opt({ type: 'number' });
        tags = list();
        force = flag({ short: 'f' });
        kind = cmd({ from: Kind });
        type = cmd({ from: Type });
        split = cmd({ from: Split });
        short = cmd({ from: Short });
      }

      for (const name of ['kind', 'type', 'split', 'short']) expect(await call(Parent, name)).toBe(1);

      expect(lines).toEqual([
        '! --port is declared differently by Parent (opt) and Kind (list).',
        '! --size is declared differently by Parent (number) and Type (string).',
        '! --tags is declared differently by Parent (no split) and Split (split ",").',
        '! -f is declared by both --force and --fix.'
      ]);
    });
  });

  describe('lazy', () => {
    it('will load a lazy sub once, when routed', async () => {
      const created = vi.fn();

      class Late extends Model {
        run() {
          lines.push('late');
        }
      }

      const load = vi.fn(async () => ({ default: Late }));

      class Test extends Leaf {
        late = cmd({ lazy: load, help: 'late' });

        new() {
          created();
        }
      }

      const run = command(Test);

      await run([], out);
      expect(load).not.toHaveBeenCalled();

      await run(['late'], out);
      await run(['late'], out);

      expect(load).toHaveBeenCalledTimes(1);
      expect(created).toHaveBeenCalledTimes(3);
      expect(lines).toEqual(['late', 'late']);
    });

    it('will load each lazy level of a path', async () => {
      let loads = 0;

      class Last extends Model {
        run() {
          lines.push('last');
        }
      }

      class Middle extends Model {
        last = cmd({ lazy: async () => (loads++, { default: Last }), help: 'last' });
      }

      class Root extends Model {
        middle = cmd({ lazy: async () => (loads++, { default: Middle }), help: 'middle' });
      }

      const run = command(Root);

      expect(await run(['middle', 'last'], out)).toBe(0);
      expect(await run(['middle', 'last'], out)).toBe(0);
      expect(loads).toBe(2);
      expect(lines).toEqual(['last', 'last']);
    });

    it('will fail a lazy command whose module has no default class', async () => {
      class Test extends Model {
        thrown = cmd({
          help: 'thrown',
          lazy: async () => {
            throw new Error('not found');
          }
        });
        named = cmd({ lazy: async () => ({ Late: class {} }) as any, help: 'named' });
        empty = cmd({ lazy: async () => 0 as any, help: 'empty' });
        bare = cmd({ lazy: async () => Test as any, help: 'bare' });
      }

      for (const name of ['thrown', 'named', 'empty', 'bare']) expect(await call(Test, name)).toBe(1);

      expect(lines).toEqual([
        '! not found',
        '! Command "named" did not load a Model class.',
        '! Command "empty" did not load a Model class.',
        '! Command "bare" did not load a Model class.'
      ]);
    });
  });

  describe('lifecycle', () => {
    it('will destroy the path, child first', async () => {
      class Child extends Leaf {
        new() {
          return () => lines.push('child destroyed');
        }
      }

      class Parent extends Model {
        child = cmd({ from: Child });

        new() {
          return () => lines.push('parent destroyed');
        }
      }

      await call(Parent, 'child');

      expect(lines).toEqual(['child destroyed', 'parent destroyed']);
    });

    it('will start field children only for a build that completes', async () => {
      class Logger extends Model {
        new() {
          lines.push('logger new');
          return () => lines.push('logger destroyed');
        }
      }

      class Late extends Leaf {
        logger = new Logger();
      }

      class Plain extends Model {}

      class Side extends Leaf {
        kid = new Plain();
      }

      const shared = Plain.new();

      class Test extends Model {
        logger = new Logger();
        shared = shared;
        late = cmd({ lazy: async () => ({ default: Late }), help: 'late' });
        side = cmd({ from: Side });
      }

      const caught = vi.fn();
      const stop = Model.on({ catch: (error) => void caught(error) });

      expect(await call(Test, '--nope')).toBe(2);
      expect(await call(Test, 'late', '--help')).toBe(0);
      expect(await call(Test, '--help')).toBe(0);
      lines.splice(1, 2);
      expect(await call(Test, 'late')).toBe(0);
      stop();

      expect(caught).not.toHaveBeenCalled();
      expect(shared.get(null)).toBe(false);
      expect(lines).toEqual([
        '! Unknown option --nope.\nUsage: test [options] <command>',
        'logger new',
        'logger new',
        'logger destroyed',
        'logger destroyed'
      ]);
    });

    it('will start field children after argv fills the path', async () => {
      class Logger extends Model {
        parent = get(Test);

        new() {
          lines.push(`verbose=${this.parent.verbose}`);
        }
      }

      class Test extends Model {
        verbose = flag();
        logger = new Logger();
        child = cmd({ from: Leaf });
      }

      expect(await call(Test, '--verbose', 'child')).toBe(0);
      expect(lines).toEqual(['verbose=true']);
    });

    it('will wait for async new() on the path before run', async () => {
      class Child extends Model {
        ready = false;

        async new() {
          await new Promise((resolve) => setTimeout(resolve, 1));
          this.ready = true;
        }

        run() {
          lines.push(`ready ${this.ready}`);
        }
      }

      class Parent extends Model {
        child = cmd({ from: Child });
      }

      expect(await call(Parent, 'child')).toBe(0);
      expect(lines).toEqual(['ready true']);
    });

    it('will fail when an async new() rejects', async () => {
      const ran = vi.fn();

      class Test extends Model {
        async new() {
          throw new Error('no connection');
        }

        run() {
          ran();
        }
      }

      expect(await call(Test)).toBe(1);
      expect(lines).toEqual(['! no connection']);
      expect(ran).not.toHaveBeenCalled();
    });

    it('will pass on setup errors from Models off the path', async () => {
      const caught = vi.fn();
      const stop = Model.on({ catch: (error) => void caught(error) });

      class Other extends Model {
        async new() {
          throw new Error('elsewhere');
        }
      }

      class Test extends Model {
        async run() {
          Other.new();
          await new Promise((resolve) => setTimeout(resolve, 1));
        }
      }

      expect(await call(Test)).toBe(0);
      stop();

      expect(caught).toHaveBeenCalledWith(new Error('elsewhere'));
    });
  });
});

describe('add', () => {
  class Web extends Model {
    static help = 'Web options';

    html = flag({ default: true, help: 'skip static pages' });
    preview = cmd({ help: 'serve the last build', run: () => void lines.push(`preview html=${this.html}`) });
  }

  it('will fill the added Model, not the parent', async () => {
    class Dev extends Model {
      port = opt({ type: 'number' });
      web = add(Web);

      run() {
        lines.push(`port=${this.port} html=${this.web.html} own=${'html' in this}`);
      }
    }

    expect(await call(Dev, '--no-html', '--port', '1')).toBe(0);
    expect(await call(Dev)).toBe(0);
    expect(lines).toEqual(['port=1 html=false own=false', 'port=undefined html=true own=false']);
  });

  it('will run a command it adds, called on the added Model', async () => {
    class Dev extends Leaf {
      web = add(Web);
    }

    expect(await call(Dev, 'preview', '--no-html')).toBe(0);
    expect(lines).toEqual(['preview html=false']);
  });

  it('will route to a class it adds, whose parent is the added Model', async () => {
    class Sign extends Model {
      app = get(App);

      run() {
        lines.push(`sign ${this.app.key} ${this.app.sign === this}`);
      }
    }

    class App extends Model {
      key = opt();
      sign = cmd({ lazy: async () => ({ default: Sign }) });
    }

    class Dev extends Model {
      app = add(App);
    }

    expect(await call(Dev, 'sign', '--key', 'x')).toBe(0);
    expect(lines).toEqual(['sign x true']);
  });

  it('will keep added values for a command below', async () => {
    class Build extends Model {
      dev = get(Dev);

      run() {
        lines.push(`html=${this.dev.web.html}`);
      }
    }

    class Dev extends Model {
      web: Web = add(Web);
      build = cmd({ from: Build });
    }

    expect(await call(Dev, 'build', '--no-html')).toBe(0);
    expect(lines).toEqual(['html=false']);
  });

  it('will share an option the parent declares too', async () => {
    class Server extends Model {
      port = opt({ type: 'number' });
    }

    class Dev extends Model {
      port = opt({ type: 'number' });
      server = add(Server);

      run() {
        lines.push(`${this.port} ${this.server.port}`);
      }
    }

    expect(await call(Dev, '--port', '1')).toBe(0);
    expect(await call(Dev, '--help')).toBe(0);
    expect(lines[0]).toBe('1 1');
    expect(lines[1].match(/--port/g)).toHaveLength(1);
  });

  it('will add what an added Model adds', async () => {
    class Tls extends Model {
      cert = opt();
    }

    class Server extends Model {
      tls = add(Tls);
    }

    class Dev extends Model {
      server = add(Server);

      run() {
        lines.push(this.server.tls.cert!);
      }
    }

    expect(await call(Dev, '--cert', 'x')).toBe(0);
    expect(lines).toEqual(['x']);
  });

  it('will start each once, after argv fills it and before run', async () => {
    class Server extends Model {
      port = opt();
      ready = false;

      async new() {
        lines.push(`new ${this.port}`);
        await new Promise((resolve) => setTimeout(resolve, 1));
        this.ready = true;
      }

      run() {
        lines.push('server run');
      }
    }

    class Dev extends Model {
      server = add(Server);

      run() {
        lines.push(`run ${this.server.ready}`);
        this.server.get(() => () => void lines.push('server destroyed'));
      }
    }

    expect(await call(Dev, '--port', '1')).toBe(0);
    expect(lines).toEqual(['new 1', 'run true', 'server destroyed']);
  });

  it('will construct one no more often than a command', async () => {
    const built = vi.fn();

    class Server extends Model {
      built = built();
    }

    class Dev extends Leaf {
      server = add(Server);
    }

    expect(await call(Dev)).toBe(0);
    expect(built).toHaveBeenCalledTimes(2);
  });

  it('will see the command from what it adds', async () => {
    class Server extends Model {
      dev = get(Dev);

      new() {
        lines.push(`port=${this.dev.port}`);
      }
    }

    class Dev extends Leaf {
      port = opt();
      server: Server = add(Server);
    }

    expect(await call(Dev, '--port', '1')).toBe(0);
    expect(lines).toEqual(['port=1']);
  });

  it('will run a command of a nested add, below another command', async () => {
    class Tls extends Model {
      cert = opt();
      renew = cmd({ run: () => void lines.push(`renew ${this.cert}`) });
    }

    class Server extends Model {
      tls = add(Tls);
    }

    class Build extends Model {
      server = add(Server);
    }

    class Dev extends Model {
      build = cmd({ from: Build });
    }

    expect(await call(Dev, 'build', 'renew', '--cert', 'x')).toBe(0);
    expect(lines).toEqual(['renew x']);
  });

  it('will check added options as its own', async () => {
    class Auth extends Model {
      token = opt({ required: true });
      host = flag({ short: 'h' });
      proxy = opt({ short: 'p' });
    }

    class Dev extends Leaf {
      auth = add(Auth);
    }

    class Short extends Leaf {
      port = opt({ short: 'p' });
      auth = add(Auth);
    }

    class Kind extends Leaf {
      token = flag();
      auth = add(Auth);
    }

    expect(await call(Dev)).toBe(2);
    expect(await call(Short)).toBe(1);
    expect(await call(Kind)).toBe(1);
    expect(await call(Dev, '-h', '--token', 'x')).toBe(0);
    expect(await call(Dev, '--help')).toBe(0);
    expect(lines.slice(0, 3)).toEqual([
      '! Missing --token.\nUsage: dev [options]',
      '! -p is declared by both --port and --proxy.',
      '! --token is declared differently by Kind (flag) and Auth (opt).'
    ]);
    expect(lines[3]).toContain('\n  --help  show this help\n\nAuth options:\n');
  });

  it('will head an unnamed class by its field', async () => {
    class Dev extends Leaf {
      server = add(
        class extends Model {
          port = opt();
        }
      );
    }

    await call(Dev, '--help');
    expect(lines[0]).toContain('server options:\n  --port <value>');
  });

  it('will refuse inputs from another copy of this package', async () => {
    const copy: typeof import('./input') = await import('./input?copy' as string);

    class Server extends Model {
      port = copy.opt();
    }

    class Dev extends Leaf {
      server = add(Server);
    }

    expect(copy.opt).not.toBe(opt);
    expect(await call(Dev, '--port', '1')).toBe(1);
    expect(lines).toEqual(['! Server declares inputs with another copy of @expressive/cli - install one version.']);
  });

  it('will refuse operands and a command declared twice', async () => {
    class Entry extends Model {
      entry = arg();
    }

    class Taken extends Leaf {
      entry = add(Entry);
    }

    class Twice extends Leaf {
      preview = cmd({ from: Leaf });
      web = add(Web);
    }

    class Both extends Leaf {
      web = add(Web);
      other = add(class Other extends Model {
        preview = cmd({ from: Leaf });
      });
    }

    for (const Type of [Taken, Twice, Both]) expect(await call(Type)).toBe(1);

    expect(lines).toEqual([
      "! Entry is added to Taken, so it can't take <entry>.",
      '! Command "preview" is declared by both Twice and Web.',
      '! Command "preview" is declared by both Web and Other.'
    ]);
  });

  it('will give added options their own help section, on the path below too', async () => {
    class Cache extends Model {
      cache = opt({ help: 'where to keep files' });
    }

    class Dev extends Model {
      port = opt({ type: 'number' });
      web = add(Web);
      cache = add(Cache);
      build = cmd({ from: Leaf, help: 'build it' });
    }

    const added = [
      'Options:',
      '  --port <number>',
      '  -h, --help       show this help',
      '',
      'Web options:',
      '  --no-html  skip static pages',
      '',
      'Cache options:',
      '  --cache <value>  where to keep files'
    ];

    await call(Dev, '--help');
    await call(Dev, 'build', '--help');

    expect(lines[0].split('\n')).toEqual([
      'Usage: dev [options] <command>',
      '',
      'Commands:',
      '  build    build it',
      '  preview  serve the last build',
      '',
      ...added,
      '',
      'Run "dev help <command>" for a command\'s inputs.'
    ]);

    expect(lines[1].split('\n')).toEqual(['Usage: dev build [options]', '', 'build it', '', ...added]);
  });

  describe('loaded', () => {
    it('will load once, only when its command is reached', async () => {
      const load = vi.fn(async () => ({ default: Web }));

      class Dev extends Model {
        web = add(load);

        run() {
          lines.push(`html=${this.web.html}`);
        }
      }

      class Root extends Model {
        dev = cmd({ from: Dev });
        other = cmd({ from: Leaf });
      }

      const run = command(Root);

      await run(['other'], out);
      expect(load).not.toHaveBeenCalled();

      await Promise.all([run(['dev', '--no-html'], out), run(['dev'], out)]);
      await run(['dev'], out);
      expect(load).toHaveBeenCalledTimes(1);
      expect(lines).toEqual(['html=false', 'html=true', 'html=true']);
    });

    it('will load for a command below, which takes its options too', async () => {
      const load = vi.fn(async () => ({ default: Web }));

      class Build extends Model {
        dev = get(Dev);

        run() {
          lines.push(`html=${this.dev.web.html}`);
        }
      }

      class Dev extends Model {
        web: Web = add(load);
        build = cmd({ from: Build });
      }

      expect(await call(Dev, 'build', '--no-html')).toBe(0);
      expect(load).toHaveBeenCalledTimes(1);
      expect(lines).toEqual(['html=false']);
    });

    it('will add nothing when it finds none', async () => {
      const load = vi.fn(async () => undefined);

      class Dev extends Model {
        web = add<Web>(load);

        run() {
          lines.push(`${this.web}`);
        }
      }

      const run = command(Dev);

      expect(await run([], out)).toBe(0);
      expect(await run(['--no-html'], out)).toBe(2);
      expect(await run(['--help'], out)).toBe(0);
      expect(load).toHaveBeenCalledTimes(1);
      expect(lines).toEqual([
        'undefined',
        '! Unknown option --no-html.\nUsage: dev [options]',
        'Usage: dev [options]\n\nOptions:\n  -h, --help  show this help'
      ]);
    });

    it('will fail when loading does, over the usage error it causes, but still print help', async () => {
      const ran = vi.fn();

      class Dev extends Model {
        web = add<Web>(async () => {
          throw new Error('no such module');
        });
        app = add(async () => ({}) as { default: typeof Web });
        run = ran;
      }

      expect(await call(Dev)).toBe(1);
      expect(await call(Dev, '--no-html')).toBe(1);
      expect(await call(Dev, '--help')).toBe(0);
      expect(ran).not.toHaveBeenCalled();
      expect(lines.slice(0, 2)).toEqual(['! no such module', '! no such module']);
      expect(lines[2]).toMatch(/\n\nweb: \(failed to load: no such module\)\n\napp: \(failed to load: Dev\.app did not load a Model class\.\)$/);
    });
  });
});

describe('peer', () => {
  let root: string;
  const { argv } = process;

  beforeEach(() => {
    root = realpathSync(mkdtempSync(join(tmpdir(), 'expressive-cmd-')));
    vi.spyOn(process, 'cwd').mockReturnValue(root);
    process.argv = [argv[0], ''];
  });

  afterEach(() => {
    process.argv = argv;
    vi.restoreAllMocks();
    rmSync(root, { recursive: true });
  });

  function install(name: string, bin: unknown, source: string, extra?: object) {
    const dir = join(root, 'node_modules', name);

    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, 'package.json'), JSON.stringify({ name, bin, ...extra }));
    writeFileSync(join(dir, 'bin.mjs'), source);
  }

  class Sql extends Model {
    entry = arg();

    run() {
      lines.push(`sql ${this.entry}`);
    }
  }

  class Kit extends Model {
    sql = cmd({ peer: '@kit/sql', help: 'sync your schema' });
    dev = cmd({ peer: '@kit/dev', help: 'dev server' });
  }

  it('will run the default export of its bin named after the root', async () => {
    (globalThis as any).kitSql = Sql;
    install('@kit/sql', { kit: 'bin.mjs' }, 'export default globalThis.kitSql;');

    expect(await call(Kit, 'sql', 'db.ts')).toBe(0);
    expect(await call(Kit, 'sql', '--help')).toBe(0);
    expect(lines[0]).toBe('sql db.ts');
    expect(lines[1]).toMatch(/^Usage: kit sql \[options\] \[entry\]/);
  });

  it('will mark a missing peer in help and hint how to install it', async () => {
    install('@kit/sql', { kit: 'bin.mjs' }, '');

    expect(await call(Kit)).toBe(0);
    expect(await call(Kit, 'dev', '--port', '1')).toBe(2);
    expect(lines).toEqual([
      'Usage: kit [options] <command>\n\nCommands:\n  sql  sync your schema\n  dev  dev server (not installed)\n\nOptions:\n  -h, --help  show this help\n\nRun "kit help <command>" for a command\'s inputs.',
      '! "kit dev" is not installed - npm i -D @kit/dev'
    ]);
  });

  it('will fail a peer without the bin', async () => {
    install('@kit/sql', { other: 'bin.mjs' }, '');

    expect(await call(Kit, 'sql')).toBe(1);
    expect(lines).toEqual(['! @kit/sql has no "kit" bin.']);
  });

  const RUNNER = Symbol.for('@expressive/cli');

  const runner = (tag: string, statics = '') =>
    `const C = class { ${statics} }; C[Symbol.for('@expressive/cli')] = { run: async (argv, out, name) => { out.log(${JSON.stringify(tag)} + ' ' + name + ' ' + argv.join(' ')); return 3; } }; export default C;`;

  it('will route a named peer in this process even with a runner', async () => {
    class Owned extends Sql {}

    Object.defineProperty(Owned, RUNNER, { value: { run: async () => 3 } });
    (globalThis as any).kitSql = Owned;
    install('@kit/sql', { kit: 'bin.mjs' }, 'export default globalThis.kitSql;');

    const Parent = class Kit extends Model {
      verbose = flag();
      sql = cmd({ peer: '@kit/sql' });

      run() {}
    };

    expect(await call(Parent, 'sql', '--verbose', 'db.ts')).toBe(0);
    expect(lines).toEqual(['sql db.ts']);
  });

  describe('static help', () => {
    class Build extends Model {
      static help = 'build for production';

      run() {}
    }

    class Watch extends Build {}

    it('will list commands by their static help', async () => {
      (globalThis as any).kitBuild = Build;
      install('@kit/sql', { kit: 'bin.mjs' }, runner('sql', "static help = 'sync your schema'"));
      install('@kit/dev', { kit: 'bin.mjs' }, 'export default class {}', { description: 'dev server' });

      const Tool = class Kit extends Model {
        build = cmd({ from: Build });
        watch = cmd({ from: Watch });
        lazy = cmd({ lazy: async () => ({ default: Build }) });
        broken = cmd({ lazy: () => Promise.reject(new Error('missing module')) });
        thrown = cmd({ lazy: () => Promise.reject('nope') });
        sql = cmd({ peer: '@kit/sql' });
        dev = cmd({ peer: '@kit/dev' });
        gone = cmd({ peer: '@kit/gone' });
      };

      expect(await call(Tool)).toBe(0);
      expect(lines[0]).toContain(
        [
          'Commands:',
          '  build   build for production',
          '  watch',
          '  lazy    build for production',
          '  broken  (failed to load: missing module)',
          '  thrown  (failed to load: nope)',
          '  sql     sync your schema',
          '  dev     dev server',
          '  gone    (not installed)'
        ].join('\n')
      );
    });

    it('will ignore a static help that is not a string', async () => {
      class Odd extends Model {
        static help() {}

        run() {}
      }

      class Tool extends Model {
        odd = cmd({ from: Odd });
      }

      expect(await call(Tool)).toBe(0);
      expect(lines[0]).toContain('Commands:\n  odd\n');
    });

    it('will show a command its static help', async () => {
      class Tool extends Model {
        build = cmd({ from: Build });
        other = cmd({ from: Build, help: 'given' });
      }

      expect(await call(Tool, 'build', '--help')).toBe(0);
      expect(await call(Tool, 'other', '--help')).toBe(0);
      expect(await call(Build, '--help')).toBe(0);
      expect(lines.map((line) => line.split('\n\n')[1])).toEqual(['build for production', 'given', 'build for production']);
    });
  });

  describe('main', () => {
    let exitCode: typeof process.exitCode;

    beforeEach(() => {
      exitCode = process.exitCode;
      vi.spyOn(console, 'log').mockImplementation(out.log);
      vi.spyOn(console, 'error').mockImplementation(out.error);
    });

    afterEach(() => {
      process.exitCode = exitCode;
    });

    const settled = () => vi.waitFor(() => expect(process.exitCode).toBeDefined());

    it('will run only as the entry', async () => {
      const script = join(root, 'bin.mjs');
      const url = pathToFileURL(script).href;

      writeFileSync(script, '');
      writeFileSync(join(root, 'other.mjs'), '');
      process.argv = [argv[0], script, 'db.ts'];
      process.exitCode = undefined;

      expect(main({ url, main: false }, Sql)).toBe(Sql);
      main({ url: pathToFileURL(join(root, 'other.mjs')).href }, Sql);
      await Promise.resolve();
      expect(lines).toEqual([]);

      main({ url }, Sql);
      await settled();
      expect(lines).toEqual(['sql db.ts']);
      expect(process.exitCode).toBe(0);

      process.argv = [argv[0]];
      process.exitCode = undefined;
      main({ url: 'file:///nowhere.mjs', main: false }, Sql);
      main({ url }, Sql);
      await Promise.resolve();
      expect(lines).toHaveLength(1);
    });

    it("will be called what its package's bin calls it, whatever a bundler named the class", async () => {
      let script = join(root, 'dist/cli.mjs');

      class Sql$1 extends Leaf {}

      const usage = async (pkg?: object) => {
        if (pkg) writeFileSync(join(root, 'package.json'), JSON.stringify(pkg));

        lines.length = 0;
        process.argv = [argv[0], script, '--help'];
        process.exitCode = undefined;
        main({ url: pathToFileURL(script).href }, Sql$1);
        await settled();

        return lines.join('\n').match(/Usage: (\S+)/)![1];
      };

      mkdirSync(join(root, 'dist'));
      writeFileSync(script, '');
      writeFileSync(join(root, 'dist/package.json'), '{}');

      expect(await usage()).toBe('sql$1');
      expect(await usage({ name: 'kit' })).toBe('sql$1');
      expect(await usage({ name: 'kit', bin: { other: './other.mjs', sql: './dist/cli.mjs' } })).toBe('sql');
      expect(await usage({ name: '@scope/sql', bin: 'dist/cli.mjs' })).toBe('sql');

      symlinkSync(script, join(root, 'db'));
      script = join(root, 'db');
      expect(await usage({ name: 'kit', bin: { sql: 'dist/cli.mjs', db: 'dist/cli.mjs' } })).toBe('db');
    });

    it('will exit five seconds after a command that says so, with its code', async () => {
      const EXITS = Symbol.for('@expressive/cli#exits');
      const exit = vi.spyOn(process, 'exit').mockImplementation((() => {}) as any);
      const tick = () => new Promise(setImmediate);
      const url = 'file:///nowhere.mjs';

      class Build extends Sql {
        [EXITS] = true;

        run() {
          super.run();
          return false;
        }
      }

      vi.useFakeTimers({ toFake: ['setTimeout'] });

      try {
        for (const Type of [Sql, Build]) {
          process.argv = [argv[0], '', 'db.ts'];
          process.exitCode = undefined;
          main({ url, main: true }, Type);
          while (process.exitCode === undefined) await tick();
          expect(process.exitCode).toBe(Type == Sql ? 0 : 1);
          expect(vi.getTimerCount()).toBe(Type == Sql ? 0 : 1);
        }

        expect(await command(Build)(['db.ts'], out)).toBe(1);
        expect(vi.getTimerCount()).toBe(1);

        vi.advanceTimersByTime(4999);
        expect(exit).not.toHaveBeenCalled();
        lines.length = 0;
        vi.advanceTimersByTime(1);
        expect(lines).toEqual(['! The build is done, but something a module started, such as a timer, was still running - exiting.']);
        while (!exit.mock.calls.length) await tick();
        expect(exit).toHaveBeenCalledExactlyOnceWith();
      } finally {
        vi.useRealTimers();
      }
    });

    it('will attach a runner a root of another copy can call', async () => {
      class Schema extends Sql {}

      main({ url: 'file:///nowhere.mjs', main: false }, Schema, { as: 'kit', name: 'schema', priority: 2 });

      expect((Schema as any)[RUNNER]).toMatchObject({ name: 'schema', priority: 2 });
      expect(await (Schema as any)[RUNNER].run(['db.ts'], out, 'kit sql')).toBe(0);
      expect(lines).toEqual(['sql db.ts']);
    });

    it('will refuse a name it can not route to, or a second one', () => {
      const meta = { url: 'file:///nowhere.mjs', main: false };

      for (const name of ['help', 'get', 'devServer', undefined as any])
        expect(() => main(meta, class Tool extends Leaf {}, { as: 'kit', name })).toThrow(`Tool can't be a command named "${name}".`);

      class Dev extends Leaf {}

      main(meta, Dev, { as: 'kit', name: 'dev', priority: 5 });
      main(meta, Dev, { as: 'kit', name: 'dev' });
      main(meta, Dev);

      expect((Dev as any)[RUNNER]).toMatchObject({ name: 'dev', priority: 5 });
      expect(() => main(meta, Dev, { as: 'kit', name: 'web' })).toThrow('Dev is already the command "dev", so it can\'t also be "web".');
    });

    describe('family', () => {
      class Env extends Model {
        static help = 'env files';

        key = arg();

        run() {
          lines.push(`env ${this.key}`);
        }
      }

      function own(name = '@kit/env') {
        const dir = join(root, 'packages', 'env');

        mkdirSync(join(dir, 'dist'), { recursive: true });
        writeFileSync(join(dir, 'package.json'), JSON.stringify({ name }));

        return pathToFileURL(join(dir, 'dist', 'bin.mjs')).href;
      }

      async function run(url: string, { name = 'env', ...family }: Omit<Family, 'name'> & { name?: string }, ...args: string[]) {
        process.argv = [argv[0], '', ...args];
        process.exitCode = undefined;
        main({ url, main: true }, class extends Env { static help = Env.help; }, { name, ...family });
        await settled();

        return process.exitCode;
      }

      it('will list itself and its scope by static help and priority', async () => {
        install('@kit/dev', { kit: 'bin.mjs' }, runner('dev', "static help = 'dev server'").replace('{ run:', '{ priority: 1, run:'));
        install('@kit/sql', { kit: 'bin.mjs' }, 'export default class {}', { description: 'schema' });
        install('@kit/bad', { kit: 'bin.mjs' }, 'throw new Error("broken");');
        install('@kit/mvc', undefined, '');
        install('@other/cli', { kit: 'bin.mjs' }, '');

        expect(await run(own(), { as: 'kit' })).toBe(0);
        expect(await run(own(), { as: 'kit', priority: 2 })).toBe(0);
        expect(lines.filter((line) => line[0] == '!')).toEqual(Array(2).fill('! @kit/bad failed to load: broken'));
        expect(lines.filter((line) => line[0] != '!').map((line) => line.split('\n\n')[1])).toEqual([
          'Commands:\n  dev  dev server\n  bad  (failed to load: broken)\n  env  env files\n  sql  schema',
          'Commands:\n  env  env files\n  dev  dev server\n  bad  (failed to load: broken)\n  sql  schema'
        ]);
      });

      it('will hand argv to the bin that runs, warning of one that fails to load', async () => {
        install('@kit/dev', { kit: 'bin.mjs' }, runner('dev'));
        install('@kit/sql', { kit: 'bin.mjs' }, 'throw new Error("broken");');

        expect(await run(own(), { as: 'kit' }, 'env', 'PORT')).toBe(0);
        expect(await run(own(), { as: 'kit' }, 'dev', 'build', '--out', 'dist')).toBe(3);
        expect(await run(own(), { as: 'kit' }, 'help', 'dev', '--', 'x')).toBe(3);
        expect(await run(own(), { as: 'kit' }, 'sql')).toBe(1);

        const warning = '! @kit/sql failed to load: broken';

        expect(lines).toEqual([
          warning,
          'env PORT',
          warning,
          'dev kit dev build --out dist',
          warning,
          'dev kit dev --help -- x',
          warning,
          '! broken'
        ]);
      });

      it('will call a command what its package names it', async () => {
        install('@kit/web', { kit: 'bin.mjs' }, runner('web').replace('{ run:', "{ name: 'dev', run:"));

        expect(await run(own(), { as: 'kit', name: 'vars' }, 'vars', 'PORT')).toBe(0);
        expect(await run(own(), { as: 'kit', name: 'vars' }, 'dev')).toBe(3);
        expect(await run(own(), { as: 'kit', name: 'vars' }, 'web')).toBe(2);
        expect(lines.slice(0, 2)).toEqual(['env PORT', 'web kit dev ']);
        expect(lines[2]).toContain('! Unknown command "web".');
      });

      it('will mention members that failed to load for an unknown command', async () => {
        install('@kit/site', { kit: 'bin.mjs' }, 'throw new Error("broken");');
        install('@kit/app', { kit: 'bin.mjs' }, 'throw new Error("broken");');

        expect(await run(own(), { as: 'kit' }, 'serve')).toBe(2);
        expect(await run(own(), { as: 'kit' }, '--nope')).toBe(2);
        expect(lines[2]).toContain('! Unknown command "serve". Not loaded, and may provide it: @kit/app, @kit/site.\n');
        expect(lines[5]).not.toContain('Not loaded');
      });

      it('will keep a command another package names after one that fails to load', async () => {
        install('@kit/app', { kit: 'bin.mjs' }, runner('app').replace('{ run:', "{ name: 'web', run:"));
        install('@kit/web', { kit: 'bin.mjs' }, 'throw new Error("broken");');
        install('@kit/help', { kit: 'bin.mjs' }, 'throw new Error("broken");');

        expect(await run(own(), { as: 'kit' }, 'web')).toBe(3);
        expect(await run(own(), { as: 'kit' })).toBe(0);
        expect(lines[2]).toBe('app kit web ');
        expect(lines[5]).toContain('Commands:\n  env  env files\n  web\n\n');
      });

      it('will print what stops it from starting', async () => {
        const url = own();

        writeFileSync(join(root, 'packages', 'env', 'package.json'), '{');
        expect(await run(url, { as: 'kit' })).toBe(1);
        expect(lines).toEqual([expect.stringMatching(/^! .*JSON/)]);
      });

      it('will take one class from several packages, set up by each before it runs', async () => {
        class Dev extends Model {
          static hosts: string[] = [];

          run() {
            lines.push(`dev ${Dev.hosts}`);
          }
        }

        main({ url: 'file:///nowhere.mjs', main: false }, Dev, { as: 'kit', name: 'dev' });
        (globalThis as any).kitDev = Dev;
        install('@kit/dev', { kit: 'bin.mjs' }, 'export default globalThis.kitDev;');
        install('@kit/web', { kit: 'bin.mjs' }, 'globalThis.kitDev.hosts.push("web"); export default globalThis.kitDev;');

        expect(await run(own(), { as: 'kit' }, 'dev')).toBe(0);
        expect(lines).toEqual(['dev web']);
      });

      it('will fail a name given to different classes, but no other', async () => {
        const named = (tag: string) => runner(tag).replace('{ run:', "{ name: 'dev', run:");

        for (const name of ['app', 'dev', 'web']) install(`@kit/${name}`, { kit: 'bin.mjs' }, named(name));

        expect(await run(own(), { as: 'kit' }, 'env', 'PORT')).toBe(0);
        expect(await run(own(), { as: 'kit' }, 'dev')).toBe(1);
        expect(await run(own(), { as: 'kit' })).toBe(0);
        expect(lines[0]).toBe('env PORT');
        expect(lines[1]).toBe(
          '! "kit dev" is a different class in each of @kit/app, @kit/dev, @kit/web - remove one, or dedupe the package they share.'
        );
        expect(lines[2]).toContain('  dev  (provided by @kit/app, @kit/dev, @kit/web)\n');
      });

      describe('with a parent folder', () => {
        const named = (tag: string) => runner(tag).replace('{ run:', "{ name: 'dev', run:");
        const app = (pkg: string, tag: string) => install(`../app/node_modules/${pkg}`, { kit: 'bin.mjs' }, named(tag));

        beforeEach(() => {
          app('@kit/web', 'own');
          vi.mocked(process.cwd).mockReturnValue(join(root, 'app'));
        });

        it('will run the nearest of different classes, and what only the parent has', async () => {
          install('@kit/dev', { kit: 'bin.mjs' }, named('above'));
          install('@kit/app', { kit: 'bin.mjs' }, named('also above'));
          install('@kit/sql', { kit: 'bin.mjs' }, runner('sql'));

          expect(await run(own(), { as: 'kit' }, 'dev')).toBe(3);
          expect(await run(own(), { as: 'kit' }, 'sql')).toBe(3);
          expect(lines).toEqual(['own kit dev ', 'sql kit sql ']);
        });

        it("will run the nearest where the parent's own bin starts it", async () => {
          const url = own('@kit/dev');

          mkdirSync(join(root, 'node_modules', '@kit'), { recursive: true });
          symlinkSync(join(root, 'packages', 'env'), join(root, 'node_modules', '@kit', 'dev'));

          expect(await run(url, { as: 'kit', name: 'dev' }, 'dev')).toBe(3);

          rmSync(join(root, 'app', 'node_modules', '@kit', 'web'), { recursive: true });
          app('@kit/dev', 'own copy');

          expect(await run(url, { as: 'kit', name: 'dev' }, 'dev')).toBe(3);
          expect(lines).toEqual(['own kit dev ', 'own copy kit dev ']);
        });

        it('will fail itself and another in one folder', async () => {
          const url = own('@kit/dev');

          symlinkSync(join(root, 'packages', 'env'), join(root, 'app', 'node_modules', '@kit', 'dev'));

          expect(await run(url, { as: 'kit', name: 'dev' }, 'dev')).toBe(1);
          expect(lines[0]).toContain('in each of @kit/dev, @kit/web');
        });
      });

      it('will route to a package without a runner in this process', async () => {
        const family = { as: 'kit', filter: /^@kit\// };

        (globalThis as any).kitSql = Sql;
        install('@kit/sql', { kit: 'bin.mjs' }, 'export default globalThis.kitSql;');
        install('@kit/none', { kit: 'bin.mjs' }, 'export const other = 1;');

        expect(await run('file:///nowhere/bin.mjs', family, 'sql', 'db.ts')).toBe(0);
        expect(await run('file:///nowhere/bin.mjs', family, 'none')).toBe(1);
        expect(await run('file:///nowhere/bin.mjs', family, 'env', 'KEY')).toBe(0);
        expect(lines).toEqual(['sql db.ts', '! Command "none" did not load a Model class.', 'env KEY']);
      });

      it('will hand argv only to a runner of its own', async () => {
        class Base extends Model {
          run() {
            lines.push('base');
          }
        }

        main({ url: 'file:///nowhere.mjs', main: false }, Base, { as: 'kit', name: 'base', priority: 5 });
        (globalThis as any).kitSub = class Sub extends Base {};
        install('@kit/sub', { kit: 'bin.mjs' }, 'export default globalThis.kitSub;');

        expect(await run(own(), { as: 'kit' })).toBe(0);
        expect(await run(own(), { as: 'kit' }, 'sub')).toBe(0);
        expect(lines[0]).toContain('Commands:\n  env  env files\n  sub\n');
        expect(lines[1]).toBe('base');
      });

      it('will skip packages named help or after a Model member', async () => {
        for (const name of ['set', 'help', 'constructor', 'dev'])
          install(`@kit/${name}`, { kit: 'bin.mjs' }, 'export default class {}', { description: name });

        expect(await run(own(), { as: 'kit' })).toBe(0);
        expect(lines[0]).toContain('Commands:\n  dev  dev\n  env  env files\n\n');
      });

      it('will resolve members under an exact as', async () => {
        install('@kit/dev', { myTool: 'bin.mjs' }, runner('dev', "static help = 'dev server'"));

        expect(await run(own(), { as: 'myTool' })).toBe(0);
        expect(await run(own(), { as: 'myTool' }, 'dev', 'x')).toBe(3);
        expect(lines).toEqual([expect.stringContaining('  dev  dev server\n'), 'dev myTool dev x']);
      });

      it('will escape every dot of its scope', async () => {
        install('@my.org.x/dev', { kit: 'bin.mjs' }, 'export default class {}', { description: 'dev' });
        install('@my.orgZx/sql', { kit: 'bin.mjs' }, 'export default class {}', { description: 'sql' });

        expect(await run(own('@my.org.x/env'), { as: 'kit' })).toBe(0);
        expect(lines[0]).toContain('Commands:\n  dev  dev\n  env  env files\n\n');
      });

      it('will discover nothing without a scope or filter', async () => {
        install('@kit/dev', { kit: 'bin.mjs' }, '');
        install('kit-dev', { kit: 'bin.mjs' }, '');

        expect(await run('file:///nowhere/bin.mjs', { as: 'kit' }, '--help')).toBe(0);
        expect(await run(own('kit-env'), { as: 'kit' }, '--help')).toBe(0);
        expect(lines.map((line) => line.split('\n\n')[1])).toEqual([
          'Commands:\n  env  env files',
          'Commands:\n  env  env files'
        ]);
      });
    });
  });
});
