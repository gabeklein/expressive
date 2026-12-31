import { Context, Model, get, has } from '@expressive/mvc';
import { beforeEach, describe, expect, it } from 'vitest';

import { flushMicrotasks } from '../test.setup';

import { attach, find, Instance, instances, label, models, resolve, roots } from './index';

class Child extends Model {
  name = 'kid';
}

class Parent extends Model {
  child = new Child();
  kids = has(Child);
  title = 'root';

  rename(next: string) {
    this.title = next;
  }
}

describe('Instance', () => {
  beforeEach(() => void attach());

  it('will navigate ownership', () => {
    const parent = Parent.new();
    const kid = parent.kids.add();
    const loose = Child.new();

    expect(roots().map((h) => h.id)).toEqual([String(parent), String(loose)]);
    expect(instances().length).toBe(4);

    const root = find('Parent')!;
    expect(root.type).toBe('Parent');
    expect(root.parent).toBeUndefined();
    expect(root.children.map((h) => h.id)).toEqual([String(parent.child), String(kid)]);
    expect(find(String(kid))!.parent!.id).toBe(String(parent));
    expect(root.find('Child')!.id).toBe(String(parent.child));
    expect(root.find((h) => h.id === String(kid))!.id).toBe(String(kid));
    expect(root.find('Nope')).toBeUndefined();
  });

  it('will keep one Instance per state and reflect ownership changes', () => {
    const parent = Parent.new();
    const root = find('Parent')!;
    expect(find(String(parent))).toBe(root);
    expect(root.children[0]).toBe(root.children[0]);
    expect(root.children[0]).toBe(Instance.of(parent.child));

    parent.kids.add();
    expect(root.children.length).toBe(2);

    parent.title = 'primitive write';
    expect(root.children.length).toBe(2);
  });

  it('will outlive destruction with alive, since, and until', () => {
    const parent = Parent.new();
    const child = Instance.of(parent.child);
    expect(child.alive).toBe(true);
    expect(child.since).toBeLessThanOrEqual(Date.now());
    expect(child.until).toBeUndefined();

    const seen: Array<string | null> = [];
    child.watch((key) => seen.push(key));
    parent.set(null);

    expect(child.alive).toBe(false);
    expect(child.until).toBeGreaterThanOrEqual(child.since);
    expect(seen).toEqual([null]);
    expect(find('Child')).toBeUndefined();
    expect(child.parent).toBeUndefined();
  });

  it('will not treat a context reference as ownership', () => {
    class Consumer extends Model {
      theme = get(Theme);
      own = new Child();
    }
    class Theme extends Model {
      mode = 'dark';
    }
    const theme = Theme.new(Context.root);
    const consumer = Consumer.new();
    expect(consumer.theme).toBe(theme);
    expect(Instance.of(theme).parent).toBeUndefined();
    expect(Instance.of(consumer.own).parent!.id).toBe(String(consumer));
    expect(roots().map((r) => r.type)).toEqual(['Theme', 'Consumer']);
    Context.root.pop();
  });

  it('will keep unowned instances on the mainline without a host', async () => {
    const loose = Child.new();
    await flushMicrotasks();
    expect(models().map((m) => m.id)).toEqual([String(loose)]);
    expect(Instance.of(loose).claimed).toBe(true);
  });

  it('will find deep descendants', () => {
    class Grand extends Model {
      parent = new Parent();
    }
    const grand = Grand.new();
    expect(find('Grand')!.find('Child')!.id).toBe(String(grand.parent.child));
  });

  it('will read and describe', () => {
    Parent.new();
    const instance = find('Parent')!;
    expect(instance.get('title')).toBe('root');
    expect((instance.get() as any).$type).toBe('Parent');
    expect(instance.model()).toMatchObject({ type: 'Parent', absent: [] });
    expect(instance.model().keys.sort()).toEqual(['child', 'kids', 'title']);
    expect(find('Nope')).toBeUndefined();
  });

  it('will act and return the frames produced', async () => {
    const parent = Parent.new();
    const instance = find('Parent')!;
    const frames = await instance.act((state) => (state as Parent).rename('acted'));
    expect(parent.title).toBe('acted');
    expect(frames.length).toBe(1);
    expect(frames[0].events[0]).toMatchObject({ key: 'title', value: 'acted' });
    expect(instance.frames().length).toBe(1);
    expect(instance.frames({ since: 1 })).toEqual([]);
  });

  it('will watch updates with optional key filter', async () => {
    const parent = Parent.new();
    const instance = find('Parent')!;
    const all: Array<string | null> = [];
    const some: Array<string | null> = [];
    const stopAll = instance.watch((key) => all.push(key));
    const stopSome = instance.watch((key) => some.push(key), ['title']);
    parent.title = 'a';
    parent.child = Child.new();
    parent.set('custom');
    stopAll();
    stopSome();
    parent.title = 'b';
    expect(all).toEqual(['title', 'child', 'custom']);
    expect(some).toEqual(['title']);
  });
});

describe('type labels', () => {
  const anonymous = () => {
    const T = class extends Model {
      value = 1;
    };
    Object.defineProperty(T, 'name', { value: 't' });
    return T;
  };

  beforeEach(() => void attach());

  it('will assign a stable typeId and capture a site', () => {
    Child.new();
    Child.new();
    const rows = models();
    expect(rows[0].typeId).toBe(rows[1].typeId);
    expect(rows[0].typeId).toMatch(/^T\d+$/);
    expect(rows[0].site).toContain('at ');
  });

  it('will start a site at the class, without library frames', () => {
    class Base extends Model {
      value = 1;
    }

    class Leaf extends Base {
      extra = 1;
    }

    class Owner extends Model {
      leaf = new Leaf();
    }

    const owner = Owner.new();
    const [leaf] = models().filter((row) => row.id === String(owner.leaf));
    const rows = leaf.site.split('\n');

    expect(rows[0]).toMatch(/new Leaf .*instance\.test\.ts/);
    expect(rows[1]).toMatch(/Owner.*instance\.test\.ts/);
    expect(leaf.site).not.toContain('node_modules');
  });

  it('will reach the constructor of a class far below Model', () => {
    const { stackTraceLimit } = Error;
    let Base: typeof Model = Model;

    for (let i = 0; i < 12; i++) {
      const Parent = Base;
      Base = class Level extends Parent {
        value = i;
      };
    }

    class Deep extends Base {
      extra = 1;
    }

    Deep.new();
    expect(models()[0].site).toMatch(/^ +at new Deep .*instance\.test\.ts/);
    expect(Error.stackTraceLimit).toBe(stackTraceLimit);
  });

  it('will not add a stack limit to an engine without one', () => {
    const { stackTraceLimit } = Error;

    delete (Error as Partial<typeof Error>).stackTraceLimit;

    try {
      class Thing extends Model {}

      Thing.new();
      expect('stackTraceLimit' in Error).toBe(false);
    } finally {
      Error.stackTraceLimit = stackTraceLimit;
    }
  });

  it.each([
    ['only the constructor of a library class', 'Library', '    at new Library (/node_modules/lib/index.js:1:1)'],
    [
      'every frame where none names the class',
      'Other',
      '    at new Library (/node_modules/lib/index.js:1:1)\n    at render (/node_modules/react/index.js:1:1)'
    ]
  ])('will keep %s', (_, name, site) => {
    const { prepareStackTrace } = Error;

    class Library extends Model {}

    Object.defineProperty(Library, 'name', { value: name });
    Error.prepareStackTrace = () =>
      'Error\n    at new Library (/node_modules/lib/index.js:1:1)\n    at render (/node_modules/react/index.js:1:1)';

    try {
      Library.new();
    } finally {
      Error.prepareStackTrace = prepareStackTrace;
    }

    expect(models()[0].site).toBe(site);
  });

  it('will prefer an explicit label, then a resolved name, then a readable class name', () => {
    const T = anonymous();
    T.new();
    const row = models()[0];
    expect(row.type).toBe(row.typeId);

    resolve({ [row.typeId]: 'FromTable' });
    expect(models()[0].type).toBe('FromTable');
    expect(find('FromTable')).toBeDefined();

    resolve({ [row.site]: 'FromSite' });
    expect(models()[0].type).toBe('FromTable');

    label(T, 'Explicit');
    expect(models()[0].type).toBe('Explicit');
  });

  it('will resolve by site and displayName', () => {
    const T = anonymous();
    T.new();
    const row = models()[0];
    resolve({ [row.site]: 'FromSite' });
    expect(models()[0].type).toBe('FromSite');

    const D = class extends Model {
      static displayName = 'Display';
      value = 1;
    };
    D.new();
    expect(find('Display')).toBeDefined();
  });
});
