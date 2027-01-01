import { vi, describe, it, expect, expectTypeOf } from 'vitest';
import { mockPromise, mockWarn, flushMicrotasks } from '../../test.setup';
import { Model } from '../model';
import { set } from './set';

const warn = mockWarn();

function attempt(fn: () => unknown): Promise<unknown> {
  try {
    fn();
  } catch (thrown) {
    return thrown as Promise<unknown>;
  }
  throw new Error('did not suspend');
}

describe('property descriptors', () => {
  it('will not be enumerable', () => {
    class Test extends Model {
      value = set('foo');
      factory = set(() => 'foo');
    }

    expect(Object.keys(Test.new())).toEqual([]);
  });

  it.each([
    ['will be writable with factory', () => set(() => 'foo')],
    ['will be writable with required factory', () => set(() => 'foo', true)],
    ['will be writable with optional factory', () => set(() => 'foo', false) as string]
  ])('%s', async (_, field) => {
    class Test extends Model {
      value = field();
    }

    const test = Test.new();

    expect(test.value).toBe('foo');
    test.value = 'bar';
    expect(test.value).toBe('bar');
    await expect(test).toHaveUpdated('value');
  });

  it('will be read-only to TypeScript if declared readonly', () => {
    class Test extends Model {
      readonly value = set(() => 'foo');
    }

    const test = Test.new();

    // @ts-expect-error
    test.value = 'bar';
  });

  it.each<[string, (callback: () => void) => string, unknown[] | undefined]>([
    ['will be writable with value', () => set('foo'), undefined],
    ['will be writable with factory and callback', (cb) => set(() => 'foo', cb), ['bar', 'foo']],
    ['will be writable with placeholder and callback', (cb) => set<string>(undefined, cb), ['bar', undefined]]
  ])('%s', (_, field, called) => {
    const callback = vi.fn();

    class Test extends Model {
      value = field(callback);
    }

    const test = Test.new();

    test.value = 'bar';
    expect(test.value).toBe('bar');

    if (called) expect(callback).toBeCalledWith(...called);
  });
});

describe('placeholder', () => {
  class Test extends Model {
    foobar = set<string>();
  }

  it('will suspend if value is accessed before assign', async () => {
    const instance = Test.new();
    const promise = mockPromise<string>();
    const mockEffect = vi.fn((state: Test) => {
      promise.resolve(state.foobar);
    });

    instance.get(mockEffect);
    instance.foobar = 'foo!';

    const result = await promise;

    expect(mockEffect).toBeCalledTimes(2);
    expect(result).toBe('foo!');
  });

  it('will resolve suspense after latest value', async () => {
    const test = Test.new();
    const foobar = vi.fn();
    const effect = vi.fn((state: Test) => {
      foobar(state.foobar);
    });

    test.get(effect);

    expect(foobar).not.toBeCalled();

    test.foobar = 'foo';
    test.foobar = 'bar';

    await expect(test).toHaveUpdated('foobar');

    expect(effect).toBeCalledTimes(2);
    expect(foobar).not.toBeCalledWith('foo');
    expect(foobar).toBeCalledWith('bar');
  });

  it('will not suspend if value is defined', async () => {
    const instance = Test.new();

    instance.foobar = 'bar!';

    const mockEffect = vi.fn((state: Test) => {
      expect(state.foobar).toBe('bar!');
    });

    instance.get(mockEffect);
    expect(mockEffect).toBeCalledTimes(1);
  });
});

describe('callback', () => {
  it('will invoke callback on property assign', async () => {
    class Subject extends Model {
      test = set<number>(1, (value) => {
        didAssign(value + 1);
      });
    }

    const state = Subject.new();
    const didAssign = vi.fn();
    const didUpdate = vi.fn();

    state.set('test', didUpdate);
    state.test = 2;

    expect(didUpdate).toBeCalledTimes(1);
    expect(didAssign).toBeCalledWith(3);
  });

  // TODO: this is not implemented yet
  it.skip('will invoke callback on set assignment', async () => {
    const didAssign = vi.fn();

    class Subject extends Model {
      test = set<number>(1, didAssign);
    }

    const state = Subject.new();

    state.set({ test: 2 });

    expect(didAssign).toBeCalledWith(1);
  });

  it('will invoke return-callback on overwrite', async () => {
    class Subject extends Model {
      test = set<number>(1, () => {
        return () => {
          callback(true);
        };
      });
    }

    const callback = vi.fn();
    const state = Subject.new();

    state.test = 2;

    await expect(state).toHaveUpdated();
    expect(callback).not.toBeCalled();
    state.test = 3;

    await expect(state).toHaveUpdated();
    expect(callback).toBeCalledWith(true);
  });

  it('will invoke return-callback on destroy', () => {
    const cleanup = vi.fn();
    const effect = vi.fn();

    class Subject extends Model {
      value = set('', () => {
        this.get(() => effect);
        return cleanup;
      });
    }

    const state = Subject.new({ value: 'foo' });

    state.set(null);

    expect(cleanup.mock.calls).toEqual([[null]]);
    expect(effect.mock.calls).toEqual([[null]]);
  });

  it('will release an effect on another instance on destroy', async () => {
    class Other extends Model {
      count = 0;
    }

    const effect = vi.fn();
    const other = Other.new();

    class Subject extends Model {
      value = set('', () => {
        other.get(({ count }) => effect(count));
      });
    }

    const state = Subject.new({ value: 'foo' });

    state.set(null);
    other.count++;

    await expect(other).toHaveUpdated();
    expect(effect.mock.calls).toEqual([[0]]);
  });

  it('will invoke return-callback if callback destroys instance', () => {
    const cleanup = vi.fn();

    class Subject extends Model {
      value = set('', () => {
        this.set(null);
        return cleanup;
      });
    }

    Subject.new().value = 'foo';

    expect(cleanup.mock.calls).toEqual([[null]]);
  });

  it('will reject a write once destroyed, ignoring a return-callback', () => {
    const cleanup = vi.fn();
    const callback = vi.fn((value: string) => {
      if (value == 'bad') throw false;
      return cleanup;
    });

    class Subject extends Model {
      value = set('', callback);
    }

    const state = Subject.new();

    state.set(null);
    state.value = 'foo';
    state.value = 'bad';

    expect(state.value).toBe('foo');
    expect(callback).toBeCalledTimes(2);
    expect(cleanup).not.toBeCalled();
  });

  it('will invoke return-callback once if it writes its own field', () => {
    const cleanup = vi.fn();

    class Subject extends Model {
      value = set('', (value) => (next) => {
        cleanup(value, next);
        this.value = 'reset';
      });
    }

    const state = Subject.new({ value: 'foo' });

    state.value = 'bar';
    expect(cleanup.mock.calls).toEqual([['foo', 'bar']]);

    state.set(null);
    expect(cleanup.mock.calls).toEqual([['foo', 'bar'], ['bar', null]]);
  });

  it('will assign a default value', async () => {
    class Subject extends Model {
      test = set('foo', (value) => {
        callback(value);
      });
    }

    const callback = vi.fn();
    const state = Subject.new();

    expect(state.test).toBe('foo');
    state.test = 'bar';

    await expect(state).toHaveUpdated();
    expect(callback).toBeCalledWith('bar');
  });

  it('will ignore effect promise', () => {
    class Subject extends Model {
      property = set<any>(undefined, async () => {});
    }

    const state = Subject.new();

    expect(() => (state.property = 'bar')).not.toThrow();
  });

  it('will not suspend own property access', () => {
    class Subject extends Model {
      property = set<string>(undefined, (_, previous) => {
        propertyWas = previous;
      });
    }

    const state = Subject.new();
    let propertyWas: string | undefined;

    state.property = 'bar';
    expect(propertyWas).toBe(undefined);

    state.property = 'foo';
    expect(propertyWas).toBe('bar');
  });

  it('will reset nested effects', async () => {
    class Subject extends Model {
      name = 'World';

      hello = set('Hello', async (value) => {
        this.get(({ name }) => {
          effect(`${value} ${name}!`);
        });
      });
    }

    const effect = vi.fn();
    const state = Subject.new();

    state.hello = 'Hola';
    await expect(state).toHaveUpdated();

    expect(effect).toBeCalledWith('Hola World!');

    state.hello = 'Bonjour';
    await expect(state).toHaveUpdated();

    expect(effect).toBeCalledWith('Bonjour World!');

    state.name = 'Earth';
    await expect(state).toHaveUpdated();

    expect(effect).toBeCalledWith('Bonjour Earth!');
    expect(effect).not.toBeCalledWith('Hola Earth!');
  });
});

describe('intercept', () => {
  it('will prevent update if callback returns false', async () => {
    class Subject extends Model {
      test = set('foo', (value) => {
        callback(value);
        throw false;
      });
    }

    const callback = vi.fn();
    const state = Subject.new();

    expect(state.test).toBe('foo');
    state.test = 'bar';

    await expect(state).not.toHaveUpdated();
    expect(callback).toBeCalledWith('bar');
    expect(state.test).toBe('foo');
  });

  it('will rethrow real errors from callback', () => {
    class Subject extends Model {
      test = set('foo', () => {
        throw new Error('bad value');
      });
    }

    const state = Subject.new();

    expect(() => {
      state.test = 'bar';
    }).toThrow('bad value');
    expect(state.test).toBe('foo');
  });
});

describe('factory', () => {
  it('will throw for a direct Promise initializer', () => {
    const pending = mockPromise<string>();

    class Test extends Model {
      // @ts-expect-error
      value = set(pending);
    }

    expect(() => Test.new()).toThrow(
      /Direct promises and thenables are not supported in set\([\w-]+\.value\)\. Use a factory - its result is awaited\./
    );
  });

  it.each<[string, (pending: ReturnType<typeof mockPromise<string>>) => void]>([
    ['will drop a promise resolved after destroy', (pending) => pending.resolve('late')],
    ['will drop a promise rejected after destroy', (pending) => pending.reject(new Error('late'))]
  ])('%s', async (_, settle) => {
    const pending = mockPromise<string>();

    class Test extends Model {
      value = set(() => pending);
    }

    const test = Test.new();
    const suspense = attempt(() => test.value);

    expect(suspense).toBeInstanceOf(Promise);
    suspense.catch(() => {});

    test.set(null);
    settle(pending);

    await flushMicrotasks();
  });

  it.each([
    ['will compute when accessed', undefined],
    ['will compute lazily if not required', false as const]
  ])('%s', (_, required) => {
    const factory = vi.fn(() => 'Hello World');

    class Test extends Model {
      value = set(factory, required as boolean);
    }

    const test = Test.new();

    expect(factory).not.toBeCalled();
    expect(test.value).toBe('Hello World');
    expect(factory).toBeCalledTimes(1);
  });

  it('will bind factory function to self', () => {
    const seen = vi.fn();

    class Test extends Model {
      value = set(this.method);

      method() {
        seen(this);
        return 1;
      }
    }

    const instance = Test.new();

    expect(instance.value).toBe(1);
    expect(seen).toBeCalledWith(instance);
  });

  it('will rethrow error from factory without warning', () => {
    class Test extends Model {
      memoized = set(this.failToGetSomething);

      failToGetSomething() {
        throw new Error('Foobar');
      }
    }

    const test = Test.new();

    expect(() => test.memoized).toThrow('Foobar');
    expect(warn).not.toBeCalled();
  });
});

describe('compute', () => {
  it('will recompute when dependency updates', async () => {
    class Test extends Model {
      first = 'John';
      last = 'Doe';
      full = set((self: Test) => `${self.first} ${self.last}`);
    }

    const test = Test.new();

    expect(test.full).toBe('John Doe');

    test.first = 'Jane';

    await expect(test).toHaveUpdated('first', 'full');
    expect(test.full).toBe('Jane Doe');
  });

  it('will receive instance as this and argument', () => {
    const seen = vi.fn();

    class Test extends Model {
      value = 1;
      double = set(function (this: Test, self: Test) {
        seen(this === self);
        return self.value * 2;
      });
    }

    const test = Test.new();

    expect(test.double).toBe(2);
    expect(seen).toBeCalledWith(true);
  });

  it('will be enumerable like a getter', () => {
    class Test extends Model {
      value = 1;
      double = set((self: Test) => self.value * 2);
    }

    const test = Test.new();

    expect(Object.keys(test)).toContain('double');

    void test.double;

    expect(test.get()).toMatchObject({ value: 1, double: 2 });
  });

  it('will be read-only', () => {
    class Test extends Model {
      value = 1;
      double = set((self: Test) => self.value * 2);
    }

    const test = Test.new();

    expect(() => {
      (test as any).double = 5;
    }).toThrow(/read-only/);
  });

  it('will throw if computed returns a thenable, silencing the dropped rejection', async () => {
    class Test extends Model {
      result: unknown = 1;
      value = set((self: Test) => self.result);
    }

    const handler = vi.fn();

    Test.on({ catch: handler });

    const test = Test.new();
    const error = /^.+\.value is a computed and returned a Promise - a computed can't be async\. Use a factory set\(\(\) => \.\.\.\) or an effect\.$/;

    expect(test.value).toBe(1);

    test.result = Promise.reject(new Error('dropped'));
    await expect(test).toHaveUpdated();

    expect(handler).toBeCalledWith(expect.objectContaining({ message: expect.stringMatching(error) }), 'getter', 'value');
    expect(test.value).toBeUndefined();

    expect(() => Test.new({ result: { then() {} } }).value).toThrow(error);
    expect(warn).toBeCalledWith(expect.stringMatching(/^An exception was thrown while initializing .+\.value\.$/));
  });

  it('will return a thenable Model from a computed', () => {
    class Job extends Model {
      then() {}
    }

    class Test extends Model {
      job = new Job();
      value = set((self: Test) => self.job);
    }

    const test = Test.new();

    expect(test.value).toBeInstanceOf(Job);
  });

  it('will not recompute for unrelated update', async () => {
    const factory = vi.fn((self: Test) => self.value * 2);

    class Test extends Model {
      value = 1;
      other = 'foo';
      double = set(factory);
    }

    const test = Test.new();

    void test.double;
    test.other = 'bar';
    await expect(test).toHaveUpdated('other');

    void test.double;
    expect(factory).toBeCalledTimes(1);
  });

  it('will allow subclass to refine type via declare', () => {
    class Base extends Model {
      source = 1;
      derived = set((self: Base) => self.source as unknown);
    }

    class Sub extends Base {
      declare derived: number;
    }

    const sub = Sub.new();

    expect(sub.derived).toBe(1);
  });
});

describe('suspense', () => {
  it('will throw suspense-promise resembling an error', () => {
    const promise = mockPromise();

    class Test extends Model {
      value = set(() => promise);
    }

    const instance = Test.new();

    expect(() => instance.value).toThrow(
      /[\w-]+\.value is not yet available\./
    );
    expect(() => instance.value).toThrow(expect.any(Promise));

    try {
      void instance.value;
    } catch (thrown) {
      expect(String(thrown)).toMatch(/[\w-]+\.value is not yet available\./);
    }

    promise.resolve();
  });

  it('will suspend on another pending set', async () => {
    const didEvaluate = vi.fn(function (this: Test) {
      return this.value + ' world!';
    });

    class Test extends Model {
      value = set<string>();
      greet = set(didEvaluate);
    }

    const test = Test.new();
    expect(() => test.greet).toThrow(expect.any(Promise));
    expect(didEvaluate).toBeCalled();

    await test.set({ value: 'hello' });

    expect(didEvaluate).toBeCalledTimes(2);
    expect(test.greet).toBe('hello world!');
  });

  it('will suspend other set factories', async () => {
    const promise = mockPromise<string>();
    const didEvaluate = vi.fn(function (this: Test) {
      return this.value + ' world!';
    });

    class Test extends Model {
      value = set(() => promise);
      greet = set(didEvaluate);
    }

    const test = Test.new();
    expect(() => test.greet).toThrow(expect.any(Promise));
    expect(didEvaluate).toBeCalled();

    promise.resolve('hello');
    await expect(test).toHaveUpdated();

    expect(didEvaluate).toBeCalledTimes(2);
    expect(test.greet).toBe('hello world!');
  });

  it('will resolve when factory does', async () => {
    class Test extends Model {
      value = set(async () => 'foobar');
    }

    const test = Test.new();

    expect(() => test.value).toThrow(expect.any(Promise));

    await expect(test).toHaveUpdated();

    expect(test.value).toBe('foobar');
  });

  it('will not suspend where already resolved', async () => {
    class Test extends Model {
      greet = set(async () => 'Hello');
      name = set(async () => 'World');

      value = set(() => this.greet + ' ' + this.name);
    }

    const test = Test.new();

    await attempt(() => test.value);

    expect(() => test.value).not.toThrow();
  });

  it('will be undefined if not required', async () => {
    const promise = mockPromise<string>();
    const cb = vi.fn();

    class Test extends Model {
      value = set(() => promise, false);
    }

    const test = Test.new();

    test.get(($) => cb($.value));
    expect(cb).toBeCalledWith(undefined);

    promise.resolve('foobar');
    await expect(test).toHaveUpdated();

    expect(cb).toBeCalledWith('foobar');
  });

  it.each([
    ['will suspend another factory', false],
    ['will suspend another factory (async)', true]
  ])('%s', async (_, async) => {
    const greet = mockPromise<string>();
    const name = mockPromise<string>();
    const didEvaluate = vi.fn();

    class Test extends Model {
      greet = set(async ? async () => greet : () => greet);
      name = set(() => name);
      value = set(() => {
        didEvaluate();
        return this.greet + ' ' + this.name;
      });
    }

    const test = Test.new();

    test.get(($) => void $.value);

    greet.resolve('Hello');
    await expect(test).toHaveUpdated();

    name.resolve('World');
    await expect(test).toHaveUpdated();

    expect(didEvaluate).toBeCalledTimes(3);
    expect(test.value).toBe('Hello World');
  });

  it('will nest suspense', async () => {
    const promise = mockPromise<string>();
    const didUpdate = mockPromise<string>();

    class Child extends Model {
      value = set(() => promise);
    }

    class Test extends Model {
      child = new Child();

      childValue = set(() => {
        return this.child.value + ' world!';
      });
    }

    const test = Test.new();
    const effect = vi.fn((state: Test) => {
      didUpdate.resolve(state.childValue);
    });

    test.get(effect);

    expect(effect).not.toHaveReturned();

    promise.resolve('hello');

    await expect(didUpdate).resolves.toBe('hello world!');
    expect(effect).toBeCalledTimes(2);
  });

  it('will return undefined on nested suspense', async () => {
    const promise = mockPromise<string>();

    class Test extends Model {
      asyncValue = set(() => promise);

      value = set(() => `Hello ${this.asyncValue}`, false);
    }

    const test = Test.new();

    expect(test.value).toBeUndefined();

    promise.resolve('World');
    await expect(test).toHaveUpdated();

    expect(test.value).toBe('Hello World');
  });

  it('will squash repeating suspense', async () => {
    let pending = mockPromise();
    let suspend = true;

    const compute = vi.fn(() => {
      if (suspend) throw pending;

      return `OK I'm unblocked.`;
    });

    class Test extends Model {
      message = set(compute);
    }

    const test = Test.new();
    const didEvaluate = mockPromise<string>();

    const effect = vi.fn((state: Test) => {
      didEvaluate.resolve(state.message);
    });

    test.get(effect);

    expect(effect).not.toHaveReturned();

    pending.resolve();
    pending = mockPromise();

    // TODO: why does this not work when `.set(0)` is used?
    await test.set();

    expect(compute).toBeCalledTimes(2);

    suspend = false;
    pending.resolve();
    await didEvaluate;

    expect(test.message).toBe("OK I'm unblocked.");
    expect(compute).toBeCalledTimes(3);
    expect(effect).toBeCalledTimes(2);
    expect(effect).toHaveReturnedTimes(1);
  });

  it('will squash multiple dependancies', async () => {
    const promise = mockPromise<number>();
    const promise2 = mockPromise<number>();

    class Test extends Model {
      a = set(() => promise);
      b = set(() => promise2);

      sum = set(this.getSum);

      getSum() {
        didAttemptSum();
        const { a, b } = this;

        return `Answer is ${a + b}.`;
      }
    }

    const test = Test.new();

    const didAttemptSum = vi.fn();
    const didAttemptEffect = vi.fn();
    const didCompleteEffect = vi.fn();

    test.get((self) => {
      didAttemptEffect();
      didCompleteEffect(self.sum);
    });

    promise.resolve(10);
    await expect(test).toHaveUpdated();

    expect(didAttemptSum).toBeCalledTimes(2);
    expect(didAttemptEffect).toBeCalled();
    expect(didCompleteEffect).not.toBeCalled();

    promise2.resolve(20);
    await expect(test).toHaveUpdated();

    expect(didAttemptSum).toBeCalledTimes(3);
    expect(test.sum).toBe('Answer is 30.');

    await flushMicrotasks();
    expect(didAttemptEffect).toBeCalledTimes(2);
    expect(didCompleteEffect).toBeCalledWith('Answer is 30.');
  });

  it('will refresh and throw if async rejects', async () => {
    const promise = mockPromise();

    class Test extends Model {
      value = set(() => promise);
    }

    const instance = Test.new();
    let didThrow: Promise<unknown> | undefined;

    instance.get((state) => {
      try {
        void state.value;
      } catch (err: any) {
        didThrow = err;

        if (err instanceof Promise) throw err;
      }
    });

    expect(didThrow).toBeInstanceOf(Promise);

    promise.reject('oh no');
    await flushMicrotasks();

    expect(await didThrow).toBe('oh no');
  });
});

describe('factory returning undefined', () => {
  it.each<[string, () => unknown]>([
    ['async', () => set(async () => undefined)],
    ['async with callback', () => set(async () => undefined, () => {})],
    ['required', () => set(async () => undefined, true)],
    ['sync', () => set(() => undefined)]
  ])('will settle where %s', async (_, field) => {
    class Test extends Model {
      value = field();
    }

    const test = Test.new();
    const seen = vi.fn();

    test.get(({ value }) => seen(value));
    await flushMicrotasks();

    expect(seen).toBeCalledTimes(1);
    expect(seen).toBeCalledWith(undefined);
    expect(test.value).toBeUndefined();
  });
});

describe('write to factory', () => {
  it('will skip the factory if written before first read', () => {
    const factory = vi.fn(() => 'foo');

    class Test extends Model {
      value = set(factory);
    }

    const test = Test.new();

    test.value = 'bar';

    expect(test.value).toBe('bar');
    expect(factory).not.toBeCalled();
  });

  it('will skip a required factory seeded by arguments', () => {
    const factory = vi.fn(() => 'foo');

    class Test extends Model {
      value = set(factory, true);
    }

    expect(Test.new({ value: 'bar' }).value).toBe('bar');
    expect(factory).not.toBeCalled();
  });

  it('will resolve suspense to a value written while pending', async () => {
    const promise = mockPromise<string>();

    class Test extends Model {
      value = set(() => promise);
    }

    const test = Test.new();
    const suspense = attempt(() => test.value);

    test.value = 'bar';

    await expect(suspense).resolves.toBe('bar');

    promise.resolve('foo');
    await flushMicrotasks();

    expect(test.value).toBe('bar');
  });

  it('will drop a rejection after a write', async () => {
    const promise = mockPromise<string>();

    class Test extends Model {
      value = set(() => promise, false);
    }

    const test = Test.new();

    expect(test.value).toBeUndefined();
    test.value = 'bar';

    promise.reject(new Error('nope'));
    await flushMicrotasks();

    expect(test.value).toBe('bar');
  });

  it('will recover from a rejection when written', async () => {
    const promise = mockPromise<string>();
    const error = new Error('nope');

    class Test extends Model {
      value = set(() => promise);
    }

    const test = Test.new();

    const suspense = attempt(() => test.value);

    promise.reject(error);
    await suspense;

    expect(() => test.value).toThrow(error);

    test.value = 'bar';
    expect(test.value).toBe('bar');
  });

  it('will not re-run a suspended factory after a write', async () => {
    const factory = vi.fn(function (this: Test) {
      return this.source + '!';
    });

    class Test extends Model {
      source = set<string>();
      value = set(factory);
    }

    const test = Test.new();
    const suspense = attempt(() => test.value);

    test.value = 'bar';
    await suspense;
    test.source = 'foo';
    await flushMicrotasks();

    expect(factory).toBeCalledTimes(1);
    expect(test.value).toBe('bar');
  });

  it('will keep a value the factory writes while running', async () => {
    const promise = mockPromise<string | undefined>();

    class Test extends Model {
      value = set(async function (this: Test) {
        this.value = undefined;
        return promise;
      });
    }

    const test = Test.new();

    expect(test.value).toBeUndefined();

    promise.resolve('foo');
    await flushMicrotasks();

    expect(test.value).toBeUndefined();
  });

  it('will release ready when a required factory writes itself', async () => {
    const ready = vi.fn();

    class Test extends Model {
      value = set(async function (this: Test) {
        this.value = 'bar';
        return mockPromise<string>();
      }, true);
    }

    Test.on({ ready });

    const test = Test.new();

    await test.set();

    expect(ready).toBeCalledTimes(1);
    expect(test.value).toBe('bar');
  });

  it('will release ready for a value written while pending', async () => {
    const promise = mockPromise<string>();
    const ready = vi.fn();
    const caught = vi.fn();

    class Test extends Model {
      value = set(() => promise, true);
    }

    Test.on({ ready, catch: caught });

    const test = Test.new();

    await flushMicrotasks();
    expect(ready).not.toBeCalled();

    test.value = 'bar';
    await test.set();

    expect(ready).toBeCalledTimes(1);
    expect(test.value).toBe('bar');

    promise.reject(new Error('nope'));
    await flushMicrotasks();

    expect(caught).not.toBeCalled();
    expect(test.value).toBe('bar');
  });
});

describe('factory with callback overload', () => {
  it('will callback after factory resolves', () => {
    const callback = vi.fn();
    const factory = vi.fn(() => 'computed');

    class Test extends Model {
      value = set(factory, callback);
    }

    const test = Test.new();

    expect(test.value).toBe('computed');
    test.value = 'manual';
    expect(callback).toBeCalledWith('computed', undefined);
    expect(factory).toBeCalledTimes(1);
  });

  it('will callback after async factory resolves', async () => {
    const callback = vi.fn();

    class Test extends Model {
      value = set(async () => 'asyncValue', callback);
    }

    const test = Test.new();

    await attempt(() => test.value);

    expect(test.value).toBe('asyncValue');
    expect(callback).toBeCalledWith('asyncValue', undefined);
  });

  it('will callback if set before factory run', () => {
    const callback = vi.fn();

    class Test extends Model {
      value = set(async () => 'something', callback);
    }

    const test = Test.new();

    test.value = 'setBefore';
    expect(test.value).toBe('setBefore');
    expect(callback).toBeCalledWith('setBefore', undefined);

    test.value = 'setAfter';
    expect(test.value).toBe('setAfter');
    expect(callback).toBeCalledWith('setAfter', 'setBefore');
  });
});

describe('required factory', () => {
  function pending() {
    const promise = mockPromise<string>();
    const ready = vi.fn();
    const caught = vi.fn();

    class Test extends Model {
      value = set(() => promise, true);
    }

    Test.on({ ready, catch: caught });

    return { promise, ready, caught, test: Test.new() };
  }

  it('will hold ready until resolved', async () => {
    const { promise, ready, test } = pending();
    const effect = vi.fn();
    const settled = test.set();

    test.get(effect);
    await flushMicrotasks();

    expect(ready).not.toBeCalled();
    expect(effect).not.toBeCalled();

    promise.resolve('foo');
    await settled;

    expect(ready).toBeCalledTimes(1);
    expect(effect).toBeCalledTimes(1);
    expect(test.value).toBe('foo');
  });

  it('will release ready and report as setup if rejected', async () => {
    const { promise, ready, caught, test } = pending();
    const error = new Error('nope');

    promise.reject(error);
    await test.set();

    expect(ready).toBeCalledTimes(1);
    expect(caught).toBeCalledWith(error, 'setup', 'value');
    expect(() => test.value).toThrow(error);
  });

  it('will not report a rejection once destroyed', async () => {
    const { promise, caught, test } = pending();

    test.set(null);
    promise.reject(new Error('nope'));
    await flushMicrotasks();

    expect(caught).not.toBeCalled();
  });

  it('will run after arguments apply', () => {
    class Test extends Model {
      id = 0;
      value = set(() => this.id * 2, true);
    }

    expect(Test.new({ id: 2 }).value).toBe(4);
  });

  it('will not hold ready for a seeded factory', async () => {
    const ready = vi.fn();
    class Test extends Model {
      value = set(() => mockPromise<string>(), () => {});
    }

    Test.on({ ready });
    Test.new();
    await flushMicrotasks();

    expect(ready).toBeCalledTimes(1);
  });

  it('will hold until a required factory it depends on resolves', async () => {
    const ready = vi.fn();
    const promise = mockPromise<string>();

    class Test extends Model {
      greet = set(() => this.name + '!', true);
      name = set(() => promise, true);
    }

    Test.on({ ready });

    const test = Test.new();
    await flushMicrotasks();
    expect(ready).not.toBeCalled();

    promise.resolve('foo');
    await test.set();

    expect(ready).toBeCalledTimes(1);
    expect(test.greet).toBe('foo!');
  });

  it('will hold a parent until a child resolves', async () => {
    const ready = vi.fn();
    const promise = mockPromise<string>();

    class Child extends Model {
      value = set(() => promise, true);
    }

    class Parent extends Model {
      child = new Child();
    }

    Parent.on({ ready });

    const parent = Parent.new();
    await flushMicrotasks();
    expect(ready).not.toBeCalled();

    promise.resolve('foo');
    await parent.set();

    expect(ready).toBeCalledTimes(1);
  });

  it('will not hold children of a pending parent', async () => {
    const ready = vi.fn();
    class Child extends Model {}

    class Parent extends Model {
      value = set(() => mockPromise<string>(), true);
      child = new Child();
    }

    Child.on({ ready });
    Parent.new();
    await flushMicrotasks();

    expect(ready).toBeCalledTimes(1);
  });
});

it('will support Promise objects as factory return', async () => {
  const resolve = new Promise<string>((resolve) => setTimeout(() => resolve('foobar')));

  class Test extends Model {
    value = set(() => resolve);
  }

  const test = Test.new();

  await expect(attempt(() => test.value)).resolves.toBe('foobar');
  expect(test.value).toBe('foobar');
});

describe('thenable', () => {
  class Handle<V> {
    resolve!: (value: V) => void;
    reject!: (reason: unknown) => void;

    then(resolve: (value: V) => void, reject?: (reason: unknown) => void) {
      this.resolve = resolve;
      this.reject = reject!;
    }
  }

  it('will resolve a thenable factory return', async () => {
    const handle = new Handle<string>();

    class Test extends Model {
      value = set(() => handle);
    }

    const test = Test.new();
    const suspense = attempt(() => test.value);
    const read = (): string => test.value;

    expect(suspense).toBeInstanceOf(Promise);

    await flushMicrotasks();
    handle.resolve('foobar');

    await expect(suspense).resolves.toBe('foobar');
    expect(read()).toBe('foobar');
  });

  it('will rethrow a rejected thenable', async () => {
    const handle = new Handle<string>();
    const error = new Error('nope');

    class Test extends Model {
      value = set(() => handle);
    }

    const test = Test.new();
    const suspense = attempt(() => test.value);

    suspense.catch(() => {});

    await flushMicrotasks();
    handle.reject(error);

    await expect(test).toHaveUpdated();
    expect(() => test.value).toThrow(error);
  });

  it('will retry before resolving a thenable', async () => {
    const handle = new Handle<string>();
    const factory = vi.fn(function (this: Test) {
      return this.ready && handle;
    });

    class Test extends Model {
      ready = set<boolean>();
      value = set(factory);
    }

    const test = Test.new();
    const suspense = attempt(() => test.value);

    expect(factory).toBeCalledTimes(1);

    test.ready = true;
    await flushMicrotasks();

    expect(factory).toBeCalledTimes(2);

    await flushMicrotasks();
    handle.resolve('foobar');

    await expect(suspense).resolves.toBe('foobar');
    expect(test.value).toBe('foobar');
  });

  it('will await a Model which defines then', async () => {
    class Entity extends Model {
      name = 'foo';
      then? = (resolve: (self: Entity) => void) => {
        delete this.then;
        resolve(this);
      };
    }

    const entity = Entity.new();

    class Test extends Model {
      value = set(() => entity);
    }

    const test = Test.new();

    await attempt(() => test.value);
    expect(test.value).toBe(entity);
    expect(entity.then).toBeUndefined();
  });

  describe('Model', () => {
    class Job extends Model {
      gate = mockPromise<string>();

      then(resolve: (value: string) => void, reject: (reason: unknown) => void) {
        this.gate.then(resolve, reject);
      }
    }

    it('will activate under the owner and destroy once resolved', async () => {
      let job!: Job;

      class Test extends Model {
        value = set(() => (job = new Job()));
      }

      const test = Test.new();
      const suspense = attempt(() => test.value);

      expect(job.get(Model)).toBe(test);
      expect(job.get(null)).toBe(false);

      job.gate.resolve('foo');
      await suspense;

      expect(test.value).toBe('foo');
      expect(job.get(null)).toBe(true);
      expect(warn).not.toBeCalled();
    });

    it('will destroy once rejected', async () => {
      let job!: Job;

      class Test extends Model {
        value = set(() => (job = new Job()));
      }

      const test = Test.new();
      const suspense = attempt(() => test.value);

      job.gate.reject(new Error('nope'));
      await suspense;

      expect(job.get(null)).toBe(true);
      expect(() => test.value).toThrow('nope');
    });

    it('will destroy with the owner while pending', () => {
      let job!: Job;

      class Test extends Model {
        value = set(() => (job = new Job()));
      }

      const test = Test.new();

      attempt(() => test.value).catch(() => {});
      test.set(null);

      expect(job.get(null)).toBe(true);
    });

    it('will keep a Model resolving to itself until the owner is destroyed', async () => {
      let entity!: Entity;

      class Entity extends Model {
        then? = (resolve: (self: Entity) => void) => {
          delete this.then;
          resolve(this);
        };
      }

      class Test extends Model {
        value = set(() => (entity = new Entity()));
      }

      const test = Test.new();

      await attempt(() => test.value);

      expect(test.value).toBe(entity);
      expect(entity.get(null)).toBe(false);

      test.set(null);

      expect(entity.get(null)).toBe(true);
    });

    it('will not claim an active entity resolving to itself', async () => {
      class Entity extends Model {
        then? = (resolve: (self: Entity) => void) => {
          delete this.then;
          resolve(this);
        };
      }

      const entity = Entity.new();

      class Test extends Model {
        value = set(() => entity);
      }

      const test = Test.new();

      await attempt(() => test.value);

      expect(test.value).toBe(entity);
      test.set(null);

      expect(entity.get(null)).toBe(false);
      entity.set(null);
    });

    it('will not claim a Model already active', async () => {
      const job = Job.new();

      class Test extends Model {
        value = set(() => job);
      }

      const test = Test.new();
      const suspense = attempt(() => test.value);

      job.gate.resolve('foo');
      await suspense;

      expect(job.get(null)).toBe(false);
      job.set(null);
    });
  });

  it('will suspend a thenable resolving synchronously', async () => {
    class Test extends Model {
      value = set(() => ({ then: (resolve: (value: string) => void) => resolve('foo') }));
    }

    const test = Test.new();

    await expect(attempt(() => test.value)).resolves.toBe('foo');
    expect(test.value).toBe('foo');
  });

  it('will rethrow from a then which throws', async () => {
    const error = new Error('nope');

    class Test extends Model {
      value = set(() => ({ then(): void { throw error } }));
    }

    const test = Test.new();

    await attempt(() => test.value);
    expect(() => test.value).toThrow(error);
  });

  it('will flatten a thenable resolving to a thenable', async () => {
    const inner = { then: (resolve: (value: string) => void) => resolve('foo') };

    class Test extends Model {
      value = set(() => ({ then: (resolve: (value: typeof inner) => void) => resolve(inner) }));
    }

    const test = Test.new();

    await attempt(() => test.value);
    expect(test.value).toBe('foo');
  });

  it('will read undefined while a lazy thenable is pending', async () => {
    const handle = new Handle<string>();

    class Test extends Model {
      value = set(() => handle, false);
    }

    const test = Test.new();

    expect(test.value).toBeUndefined();

    await flushMicrotasks();
    handle.resolve('foo');
    await expect(test).toHaveUpdated();

    expect(test.value).toBe('foo');
  });

  it('will seed a callback with the resolved thenable', async () => {
    const handle = new Handle<string>();
    const callback = vi.fn((next: string) => {
      expectTypeOf(next).toEqualTypeOf<string>();
    });

    class Test extends Model {
      value = set(() => handle, callback);
    }

    Test.new();

    await flushMicrotasks();
    handle.resolve('foo');
    await flushMicrotasks();

    expect(callback).toBeCalledWith('foo', undefined);
  });

  it('will type explicit async factories', () => {
    class Test extends Model {
      value = set<string>(async () => 'foo');
      // @ts-expect-error
      wrong = set<number>(async () => 'foo');
    }

    expectTypeOf<Test['value']>().toEqualTypeOf<string>();
  });

  it('will assign an object without then synchronously', () => {
    const object = { foo: 'bar' };

    class Test extends Model {
      value = set(() => object);
    }

    expect(Test.new().value).toBe(object);
  });

  it('will throw for a direct thenable', () => {
    class Test extends Model {
      // @ts-expect-error
      value = set(new Handle<string>());
    }

    expect(() => Test.new()).toThrow(/Direct promises and thenables are not supported/);
  });
});

it('will call callback with the instance as this', () => {
  let self: unknown;

  class Subject extends Model {
    value = set(1, function (this: Subject) {
      self = this;
    });
  }

  const subject = Subject.new();
  subject.value = 2;

  expect(self).toBe(subject);
});
