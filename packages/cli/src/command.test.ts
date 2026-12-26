import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import { pathToFileURL } from 'node:url';

import { get, Model } from '@expressive/mvc';
import { Steps } from '@expressive/steps';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { command, main, type Family } from './command';
import { arg, args, flag, list, opt, cmd } from './input';

let lines: string[];

const out = {
  log: (line: unknown) => void lines.push(String(line)),
  error: (line: unknown) => void lines.push('! ' + line)
};

const call = (Type: Model.Type, ...argv: string[]) => command(Type)(argv, out);

const LIST = { method: 'tools/list' };

const use = (name: string, given?: object) => ({ method: 'tools/call', params: { name, arguments: given } });

async function served(run: () => Promise<unknown>, ...requests: (object | string)[]) {
  const stdin = Object.getOwnPropertyDescriptor(process, 'stdin')!;
  const sent = vi.spyOn(process.stdout, 'write').mockReturnValue(true);
  const logged = vi.spyOn(process.stderr, 'write').mockReturnValue(true);
  const text = requests.map((item, id) => (typeof item == 'string' ? item : JSON.stringify({ id, ...item })) + '\n');

  Object.defineProperty(process, 'stdin', { value: Readable.from(text), configurable: true });

  try {
    const code = await run();
    const replies = sent.mock.calls.map(([line]) => JSON.parse(String(line)));

    return { code, replies: replies.sort((a, b) => a.id - b.id), logged: logged.mock.calls.map(([line]) => String(line)).join('') };
  } finally {
    Object.defineProperty(process, 'stdin', stdin);
    sent.mockRestore();
    logged.mockRestore();
  }
}

const serving = (Type: Model.Type, ...argv: string[]) => served(() => call(Type, ...argv, '--mcp'), LIST);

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

it('will reserve --mcp', async () => {
  class Test extends Leaf {
    mcp = flag();
  }

  expect(await call(Test)).toBe(1);
  expect(lines).toEqual(['! --mcp is reserved - rename the mcp field.']);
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
      expect(lines).toEqual(['Usage: empty [options]\n\nOptions:\n  -h, --help  show this help\n  --mcp       serve as MCP tools over stdio - for agents']);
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
      await serving(Test);
      lines.splice(1, 1);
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

describe('mcp', () => {
  class Add extends Model {
    static help = 'add a note';

    text = arg({ required: true, help: 'body' });
    files = args({ type: 'file', ext: ['.js', '.mjs'], min: 1, max: 3 });
    pin = flag();
    tags = list({ default: ['x'] });

    run() {
      console.log(this.text, this.files.length, this.pin, `${this.tags}`);
    }
  }

  class Notes extends Model {
    static help = 'Keep notes.';

    dir = opt({ required: true });
    text = opt();
    cache = flag({ default: true });
    retries = opt({ default: 2 });
    tags = list({ min: 1, default: ['x'] });
    size = opt({ parse: BigInt, default: 0n });
    add = cmd({ from: Add });
    later = cmd({ lazy: async () => ({ default: Add }), help: 'lazily' });
    broken = cmd({ lazy: () => Promise.reject(new Error('missing')), help: 'broken' });
    absent = cmd({ peer: '@none/here', help: 'absent' });
    again = cmd({ from: Notes });
    where = cmd({
      help: 'print dir',
      run(this: Notes) {
        console.log(this.dir, this.cache, this.tags);
      }
    });
  }

  it('will list the routed command and every command below it', async () => {
    const { code, replies, logged } = await serving(Notes);
    const [where, add] = [replies[0].result.tools.at(-1), replies[0].result.tools[0]];

    expect(code).toBe(0);
    expect(logged).toBe('notes broken: missing\n');
    expect(replies[0].result.tools.map((tool: any) => [tool.name, tool.description])).toEqual([
      ['add', 'add a note'],
      ['later', 'lazily'],
      ['where', 'print dir']
    ]);
    expect(where.inputSchema).toEqual({
      type: 'object',
      properties: {
        dir: { type: 'string' },
        text: { type: 'string' },
        cache: { type: 'boolean', default: true },
        retries: { type: 'number', default: 2 },
        tags: { type: 'array', items: { type: 'string' }, minItems: 1, default: ['x'] },
        size: { type: 'string' }
      },
      required: ['dir'],
      additionalProperties: false
    });
    expect(add.inputSchema.required).toEqual(['text', 'files', 'dir']);
    expect(Object.keys(add.inputSchema.properties)).toEqual(['text', 'files', 'pin', 'tags', 'dir', '--text', 'cache', 'retries', 'size']);
    expect(add.inputSchema.properties).toMatchObject({
      text: { type: 'string', description: 'body' },
      files: { type: 'array', items: { type: 'string', format: 'file', pattern: '(\\.js|\\.mjs)$' }, minItems: 1, maxItems: 3 }
    });
  });

  it('will fix options given at launch', async () => {
    const { replies } = await served(() => call(Notes, '--dir', 'a', '--no-cache', 'where', '--mcp'), LIST, use('where', { tags: ['--b', 'c'] }), use('where', { dir: 'b' }));

    expect(replies.map(({ result }) => (result.tools ? Object.keys(result.tools[0].inputSchema.properties) : result))).toEqual([
      ['text', 'retries', 'tags', 'size'],
      { content: [{ type: 'text', text: "a false [ '--b', 'c' ]\n" }], isError: false },
      { content: [{ type: 'text', text: 'Unknown input "dir".\n' }], isError: true }
    ]);
  });

  it('will turn inputs into argv, or refuse them', async () => {
    const given = [
      { text: '--mcp', files: ['a.js', 'b.js'], pin: true },
      { text: 5, files: ['a.js'], pin: false },
      { text: null, files: ['a.js'] },
      { text: 'a', files: 'a.js' },
      { text: {}, files: ['a.js'] },
      { text: 'a', files: ['a.js'], pin: 'yes' },
      { text: 'a', files: ['a.txt'] },
      { text: 'a\u2028b', files: ['a.js'], tags: ['c'] },
      { text: 'a', files: ['a.js'], tags: [] }
    ];
    const { replies } = await served(() => call(Add, '--mcp'), ...given.map((item) => use('add', item)), use('add'));

    expect(replies.map(({ result }) => [result.isError, result.content[0].text])).toEqual([
      [false, '--mcp 2 true x\n'],
      [false, '5 1 false x\n'],
      [true, '"files" needs "text" as well.\n'],
      [true, '"files" must be an array.\n'],
      [true, '"text" must be a string.\n'],
      [true, '"pin" must be a boolean.\n'],
      [true, '<files>: "a.txt" must end in .js, .mjs.\nUsage: add [options] <text> <files...>\n'],
      [false, 'a\u2028b 1 false c\n'],
      [true, '"tags" cannot be empty.\n'],
      [true, 'Missing <text>.\nUsage: add [options] <text> <files...>\n']
    ]);
  });

  it('will keep what each call prints apart', async () => {
    const { log } = console;

    delete (process.stdout as Partial<typeof process.stdout>).isTTY;

    class Say extends Model {
      word = arg();

      async run() {
        console.log(this.word, process.stdout.isTTY);
        await new Promise((resolve) => setTimeout(resolve, 1));
        process.stdout.write('w7Y=', 'base64');
        process.stderr.write(Buffer.from('!\n'), () => console.warn('flushed'));
        for await (const _ of process.stdin) lines.push('read');
      }
    }

    class Quiet extends Model {
      static help = 'q';

      say = cmd({ from: Say });
      noisy = cmd({
        help: 'n',
        lazy: async () => {
          console.log('imported');
          return { default: Leaf };
        }
      });
    }

    class Outer extends Model {
      quiet = cmd({
        lazy: async () => {
          console.log('routed');
          return { default: Quiet };
        }
      });
    }

    const { replies, logged } = await served(() => call(Outer, 'quiet', '--mcp'), use('say', { word: 'a' }), use('say', { word: 'b' }), use('noisy', {}));

    expect(replies.map(({ result }) => result.content[0].text)).toEqual(['a false\n\u00f6!\nflushed\n', 'b false\n\u00f6!\nflushed\n', 'Exit code 0.']);
    expect(logged).toBe('routed\nimported\n');
    expect(lines).toEqual([]);
    expect(console.log).toBe(log);
    expect(process.stdout).not.toHaveProperty('isTTY');
  });

  it('will speak the protocol', async () => {
    const hello = (protocolVersion?: string) => ({ method: 'initialize', params: { protocolVersion } });
    const { replies } = await served(
      () => call(Notes, '--mcp'),
      hello('2024-11-05'),
      hello('1999-01-01'),
      { method: 'ping' },
      { method: 'resources/list' },
      use('nope'),
      { id: undefined, method: 'notifications/initialized' },
      { method: 'tools/call' },
      { id: 7, result: {} },
      'null',
      '',
      '{'
    );

    expect(replies).toEqual([
      {
        jsonrpc: '2.0',
        id: 0,
        result: { protocolVersion: '2024-11-05', capabilities: { tools: {} }, serverInfo: { name: 'notes', version: '0.0.0' }, instructions: 'Keep notes.' }
      },
      { jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Not JSON.' } },
      expect.objectContaining({ id: 1, result: expect.objectContaining({ protocolVersion: '2025-11-25' }) }),
      { jsonrpc: '2.0', id: 2, result: {} },
      { jsonrpc: '2.0', id: 3, error: { code: -32601, message: 'Unknown method: resources/list' } },
      { jsonrpc: '2.0', id: 4, error: { code: -32602, message: 'Unknown tool: nope' } },
      { jsonrpc: '2.0', id: 6, error: { code: -32602, message: 'Unknown tool: undefined' } }
    ]);
  });

  it('will tell clashing names apart', async () => {
    class Tag extends Model {
      dir = arg();
      outer = get(Kit);

      run() {
        console.log(this.dir, this.outer.dir);
      }
    }

    class Kit extends Model {
      dir = opt();
      more = list();
      kit = cmd({ from: Tag });

      run() {
        throw 'root';
      }
    }

    const { replies } = await served(() => call(Kit, '--mcp'), LIST, use('kit_kit', { dir: 'a', '--dir': 'b' }), use('kit'));

    expect(replies[0].result.tools.map((tool: any) => tool.name)).toEqual(['kit', 'kit_kit']);
    expect(replies.slice(1).map(({ result }) => result.content[0].text)).toEqual(['a b\n', 'root\n']);
  });

  it('will not serve with arguments or for help', async () => {
    expect(await call(Add, 'x', '--mcp')).toBe(2);
    expect(await call(Notes, 'where', '--help', '--mcp')).toBe(0);
    expect(lines).toEqual([
      '! --mcp takes no arguments - each call gives its own.\nUsage: add [options] <text> <files...>',
      expect.stringMatching(/^Usage: notes where \[options\]\n\nprint dir/)
    ]);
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
      'Usage: kit [options] <command>\n\nCommands:\n  sql  sync your schema\n  dev  dev server (not installed)\n\nOptions:\n  -h, --help  show this help\n  --mcp       serve as MCP tools over stdio - for agents\n\nRun "kit help <command>" for a command\'s inputs.',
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

    it('will attach a runner a root of another copy can call', async () => {
      main({ url: 'file:///nowhere.mjs', main: false }, Sql, { as: 'kit', priority: 2 });

      expect((Sql as any)[RUNNER].priority).toBe(2);
      expect(await (Sql as any)[RUNNER].run(['db.ts'], out, 'kit sql')).toBe(0);
      expect(await (Sql as any)[RUNNER].tools()).toMatchObject([{ path: [], inputs: [{ name: 'entry' }] }]);
      expect(lines).toEqual(['sql db.ts']);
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

      async function run(url: string, family: Family, ...args: string[]) {
        process.argv = [argv[0], '', ...args];
        process.exitCode = undefined;
        main({ url, main: true }, Env, family);
        await settled();

        return process.exitCode;
      }

      it('will list itself and its scope by static help and priority', async () => {
        install('@kit/dev', { kit: 'bin.mjs' }, runner('dev', "static help = 'dev server'").replace('{ run:', '{ priority: 1, run:'));
        install('@kit/env', { kit: 'bin.mjs' }, 'throw new Error("imported");');
        install('@kit/sql', { kit: 'bin.mjs' }, 'export default class {}', { description: 'schema' });
        install('@kit/bad', { kit: 'bin.mjs' }, 'throw new Error("broken");');
        install('@kit/mvc', undefined, '');
        install('@other/cli', { kit: 'bin.mjs' }, '');

        expect(await run(own(), { as: 'kit' })).toBe(0);
        expect(await run(own(), { as: 'kit', priority: 2 })).toBe(0);
        expect(lines.map((line) => line.split('\n\n')[1])).toEqual([
          'Commands:\n  dev  dev server\n  bad  (failed to load: broken)\n  env  env files\n  sql  schema',
          'Commands:\n  env  env files\n  dev  dev server\n  bad  (failed to load: broken)\n  sql  schema'
        ]);
      });

      it('will import only the bin it runs', async () => {
        install('@kit/dev', { kit: 'bin.mjs' }, runner('dev'));
        install('@kit/sql', { kit: 'bin.mjs' }, 'throw new Error("imported");');

        expect(await run(own(), { as: 'kit' }, 'env', 'PORT')).toBe(0);
        expect(await run(own(), { as: 'kit' }, 'dev', 'build', '--out', 'dist')).toBe(3);
        expect(await run(own(), { as: 'kit' }, 'help', 'dev')).toBe(3);
        expect(lines).toEqual(['env PORT', 'dev kit dev build --out dist', 'dev kit dev --help']);
      });

      it('will serve members through their runners', async () => {
        const tools = "tools: async () => [{ path: [], inputs: [] }, { path: ['build'], help: 'bundle', inputs: [] }], run:";

        install('@kit/dev', { kit: 'bin.mjs' }, runner('dev').replace('{ run:', `{ ${tools}`));
        install('@kit/sql', { kit: 'bin.mjs' }, runner('sql'));

        const { replies, logged } = await served(() => run(own(), { as: 'kit' }, '--mcp'), LIST, use('dev_build', {}));

        expect(replies[0].result.tools.map((tool: any) => [tool.name, tool.description])).toEqual([
          ['dev', undefined],
          ['dev_build', 'bundle'],
          ['env', 'env files']
        ]);
        expect(replies[1].result).toEqual({ content: [{ type: 'text', text: 'dev kit dev build --\n' }], isError: true });
        expect(logged).toBe('kit sql: its @expressive/cli is too old to serve - update it.\n');
      });

      it('will hand --mcp to the member it names', async () => {
        install('@kit/dev', { kit: 'bin.mjs' }, runner('dev'));

        expect(await run(own(), { as: 'kit' }, 'dev', '--x', '--mcp', '--', 'y')).toBe(3);
        expect(lines).toEqual(['dev kit dev --mcp --x -- y']);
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

        main({ url: 'file:///nowhere.mjs', main: false }, Base, { as: 'kit', priority: 5 });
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
          'Commands:\n  kit-env  env files'
        ]);
      });
    });
  });
});
