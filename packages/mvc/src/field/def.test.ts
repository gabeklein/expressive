import { vi, describe, it, expect, expectTypeOf } from 'vitest';
import { flushMicrotasks, mockPromise, mockWarn } from '../../test.setup';
import { Model } from '../model';
import { def } from './def';
import { get } from './get';
import { has } from './has';
import { map } from './map';
import { ref } from './ref';
import { set } from './set';

describe('instruction', () => {
  it('will run on create', () => {
    class Test extends Model {
      property = def((key) => {
        didApply(key);
      });
    }

    const didApply = vi.fn();

    Test.new();

    expect(didApply).toBeCalledWith('property');
  });

  it('will skip enumerable properties inherited from prototype', () => {
    class Test extends Model {
      property = def(() => ({ value: 'hello' }));
    }

    Object.defineProperty(Test.prototype, 'legacy', {
      value: 'world',
      enumerable: true,
      writable: true,
      configurable: true
    });

    const test = Test.new();

    expect(test.property).toBe('hello');
    expect((test as any).legacy).toBe('world');
  });

  describe('symbol', () => {
    it('will use unique symbol as placeholder', async () => {
      class Test extends Model {
        value = def(() => ({ value: 1 })) as unknown;
      }

      const test = new Test();

      if (typeof test.value !== 'symbol')
        throw new Error('value is not a symbol');
      else expect(test.value.description).toMatch(/field-\w{6}/);

      await test.set();

      expect(test.value as any).toBe(1);
    });

    it('will be deleted prior to instruction', () => {
      class Test extends Model {
        value = def(() => {
          expect('value' in this).toBe(false);
        });
      }

      Test.new();
    });

    it('will ignore normal symbol', () => {
      const symbol = Symbol('hello');

      class Test extends Model {
        value = symbol;
      }

      expect(Test.new().value).toBe(symbol);
    });
  });

  describe('getter', () => {
    it('will run upon access', () => {
      const mockAccess = vi.fn((_subscriber: Model) => 'foobar');

      class Test extends Model {
        property = def(() => ({ get: mockAccess }));
      }

      const instance = Test.new();

      expect(mockAccess).not.toBeCalled();
      expect(instance.property).toBe('foobar');
      expect(mockAccess).toBeCalledWith(instance, expect.any(Function));
    });

    it('will pass subscriber if within one', () => {
      const didGetValue = vi.fn();

      class Test extends Model {
        property = def(() => ({ get: didGetValue }));
      }

      const state = Test.new();

      state.get((own) => {
        void own.property;
      });

      expect(didGetValue).toBeCalledWith(expect.any(Test), expect.any(Function));
    });

    it('will not throw suspense if get (required) is false', async () => {
      class Test extends Model {
        value = def(() => ({ get: false }));
      }

      const test = Test.new();
      const effect = vi.fn((test: Test) => void test.value);

      test.get(effect);
      test.value = 'foo';

      await expect(test).toHaveUpdated();
      expect(effect).toBeCalledTimes(2);
    });

    it('will read get (required) on each access', () => {
      const config = { get: true };

      class Test extends Model {
        value = def(() => config);
      }

      const test = Test.new();

      expect(() => test.value).toThrow(expect.any(Promise));

      config.get = false;
      expect(test.value).toBeUndefined();

      config.get = true;
      expect(() => test.value).toThrow(expect.any(Promise));
    });

    describe('read', () => {
      it('will return the value once set', () => {
        const effect = vi.fn();

        class Test extends Model {
          value = def<string>(() => ({
            value: 'foo',
            get: (_, read) => {
              effect();
              return read();
            }
          }));
        }

        const test = Test.new();

        expect(test.value).toBe('foo');
        expect(effect).toBeCalledTimes(1);
      });

      it('will suspend until assigned', async () => {
        const effect = vi.fn();

        class Test extends Model {
          value = def<string>(() => ({
            get: (_, read) => {
              effect();
              return read();
            }
          }));
        }

        const test = Test.new();
        let pending: unknown;

        try {
          void test.value;
        } catch (err) {
          pending = err;
        }

        expect(pending).toBeInstanceOf(Promise);
        expect(effect).toBeCalledTimes(1);

        test.value = 'foo';

        await expect(pending).resolves.toBe('foo');
        expect(test.value).toBe('foo');
      });

      it('will reject with the destroy cause', async () => {
        const error = new Error('failed');
        const gate = mockPromise<void>();
        let pending: unknown;

        class Test extends Model {
          value = def<string>(() => ({ get: (_, read) => read() }));

          protected async new() {
            try {
              void this.value;
            } catch (err) {
              pending = err;
            }

            await gate;
            throw error;
          }
        }

        const stop = Model.on({ catch: () => {} });

        Test.new();
        gate.resolve();

        await expect(pending).rejects.toBe(error);
        stop();
      });
    });
  });

  describe('setter', () => {
    describe('boolean', () => {
      it('will reject update if false', () => {
        class Test extends Model {
          value = def(() => ({ set: false }));
        }

        const test = Test.new();
        const assign = () => (test.value = 'foo');

        expect(assign).toThrow(/[\w-]+\.value is read-only\./);
      });
    });

    describe('function', () => {
      it('will ignore update if callback throws false', async () => {
        const setValue = vi.fn((value) => {
          if (value == 'ignore') throw false;
        });

        class Test extends Model {
          property = def(() => ({
            value: 'foobar',
            set: setValue
          }));
        }

        const test = Test.new();

        expect(test.property).toBe('foobar');

        test.property = 'test';
        expect(setValue).toBeCalledWith('test', 'foobar');
        expect(test.property).toBe('test');
        await expect(test).toHaveUpdated();

        test.property = 'ignore';
        expect(setValue).toBeCalledWith('ignore', 'test');
        expect(test.property).toBe('test');
        await expect(test).not.toHaveUpdated();
      });

      it('will update silently if callback throws true', async () => {
        class Test extends Model {
          property = def(() => ({
            value: 'foo',
            set: () => {
              throw true;
            }
          }));
        }

        const test = Test.new();

        expect(test.property).toBe('foo');

        test.property = 'bar';
        expect(test.property).toBe('bar');
        await expect(test).not.toHaveUpdated();
      });

      it('will not update twice on reassignment', () => {
        class Test extends Model {
          property = def<string>(() => ({
            value: 'foobar',
            set: (value) => value + '!'
          }));
        }

        const test = Test.new();
        const didUpdate = vi.fn();

        test.set(didUpdate);

        expect(test.property).toBe('foobar');

        test.property = 'test';

        expect(test.property).toBe('test!');
        expect(didUpdate).toBeCalledTimes(1);
      });
    });
  });

  describe('init', () => {
    it('will run after arguments and hold ready', async () => {
      const promise = mockPromise<void>();
      const ready = vi.fn();
      let seen: number | undefined;

      class Test extends Model {
        id = 0;
        property = def((_, self) => ({
          value: 0,
          init: () => {
            seen = self.id;
            return promise;
          }
        }));
      }

      Test.on({ ready });

      const test = Test.new({ id: 2 });
      await Promise.resolve();

      expect(seen).toBe(2);
      expect(ready).not.toBeCalled();

      promise.resolve();
      await test.set();

      expect(ready).toBeCalledTimes(1);
    });

    it('will fail activation if it throws', () => {
      class Test extends Model {
        property = def(() => ({
          init() {
            throw new Error('nope');
          }
        }));
      }

      expect(() => Test.new()).toThrow('nope');
    });
  });

  describe('cleanup', () => {
    it.each<[string, (done: () => void) => unknown]>([
      ['will call cleanup function on destroy', (done) => done],
      ['will call config destroy on destroy', (destroy) => ({ value: 'hello', destroy })]
    ])('%s', (_, config) => {
      const done = vi.fn();

      class Test extends Model {
        property = def(() => config(done) as any);
      }

      const test = Test.new();
      expect(done).not.toBeCalled();

      test.set(null);
      expect(done).toBeCalled();
    });
  });
});

describe('unmanaged keys', () => {
  it('will throw if applied to _ key', () => {
    class Test extends Model {
      _property = def(() => ({ value: 'hello' }));
    }

    expect(() => Test.new()).toThrow(/is unmanaged/);
  });
});

describe('reuse', () => {
  it('will throw if instruction already applied elsewhere', () => {
    let stolen: any;

    class Source extends Model {
      value: any = (stolen = def(() => ({ value: 42 })));
    }

    expect(Source.new().value).toBe(42);

    class Thief extends Model {
      value: any = stolen;
    }

    expect(() => Thief.new()).toThrowError(
      /has an instruction applied to another Model/
    );
  });

  it('will throw outside or after a construction', () => {
    class Test extends Model {
      value: any = def(() => ({ value: 1 }));
    }

    expect(() => def(() => ({ value: 1 }))).toThrowError(/no Model under construction/);
    expect(Test.new().value).toBe(1);
    expect(() => def(() => ({ value: 2 }))).toThrowError(/no Model under construction/);
  });
});

describe('def(this)', () => {
  const warn = mockWarn();

  function base(factory: def.Factory, options?: def.Options) {
    return class Base extends Model {
      value: any = def(factory, options);

      constructor(...args: Model.Args) {
        super(...args);
        def(this);
      }
    };
  }

  it('will not change a field left alone', () => {
    const overridden = vi.fn();
    class Test extends base(() => ({ value: 'base' }), { overridden }) {}

    expect(Test.new().value).toBe('base');
    expect(overridden).not.toBeCalled();
  });

  it('will replace an instruction where not claimed', () => {
    const factory = vi.fn();
    class Base extends Model {
      value: any = def(factory);
    }
    class Test extends Base {
      value = 5;
    }

    expect(Test.new().value).toBe(5);
    expect(factory).not.toBeCalled();
  });

  it('will throw once active', () => {
    class Test extends Model {}
    const test = Test.new();

    expect(() => def(test)).toThrowError(/must be called in a constructor - Test-\w+ is already active/);
  });

  describe('plain value', () => {
    it('will stand in for the config value', () => {
      const update = vi.fn();
      class Test extends base(() => ({ value: 'base', set: update })) {
        value = 'sub';
      }
      const test = Test.new();

      expect(test.value).toBe('sub');
      expect(update).not.toBeCalled();

      test.value = 'next';
      expect(update).toBeCalledWith('next', 'sub');
    });

    it('will reach the factory, which may replace it', () => {
      class Test extends base((key, _self, state: any) => {
        state[key] = state[key] * 2;
        return {};
      }) {
        value = 5;
      }

      expect(Test.new().value).toBe(10);
    });

    it('will not be stored where the factory takes it', () => {
      const object = { value: 0 };
      class Test extends base((key, _self, state: any) => {
        object.value = state[key];
        delete state[key];
        return { get: () => object.value };
      }) {
        value = 5;
      }
      const test = Test.new();

      expect(test.value).toBe(5);
      expect([...test]).toEqual([]);
    });

    it('will stay reactive where the factory returns nothing', async () => {
      class Test extends base(() => {}) {
        value = 5;
      }
      const test = Test.new();

      expect(test.value).toBe(5);
      test.value = 6;
      await expect(test).toHaveUpdated('value');
    });

    it('will adopt a child Model', () => {
      const child = vi.fn();
      class Child extends Model {
        protected new() {
          child(this.get(Model, false));
        }
      }
      class Test extends base(() => ({})) {
        value = new Child();
      }
      const test = Test.new();

      expect(child).toBeCalledWith(test);
    });

    it('will ignore a field redeclared as undefined', () => {
      const overridden = vi.fn();
      class Test extends base(() => ({ value: 'base' }), { overridden }) {
        value = undefined;
      }

      expect(Test.new().value).toBe('base');
      expect(overridden).not.toBeCalled();
    });
  });

  describe('instruction', () => {
    it('will be observed by the one it replaced', async () => {
      const object = { value: undefined as any };
      const destroy = vi.fn();
      class Test extends base(() => ({
        value: 'unused',
        set: (next) => void (object.value = next),
        destroy
      })) {
        value = set('sub');
      }
      const test = Test.new();

      expect(test.value).toBe('sub');
      expect(object.value).toBe('sub');

      test.value = 'next';
      await flushMicrotasks();
      expect(object.value).toBe('next');

      test.set(null);
      expect(destroy).toBeCalledTimes(1);
    });

    it('will be observed once its value resolves', async () => {
      const promise = mockPromise<string>();
      const update = vi.fn();
      class Test extends base(() => ({ set: update })) {
        value = set(() => promise, false);
      }
      const test = Test.new();

      expect(test.value).toBe(undefined);
      expect(update).not.toBeCalled();

      promise.resolve('loaded');
      await flushMicrotasks();
      expect(update).toBeCalledTimes(1);
      expect(update).toBeCalledWith('loaded', undefined);
    });

    it('will pass the Model itself, not a tracking proxy', () => {
      class Child extends Model {}
      const child = Child.new();
      const update = vi.fn();
      class Test extends base(() => ({ set: update })) {
        value = def(() => ({ get: () => child }));
      }

      Test.new();
      expect(update.mock.calls[0][0]).toBe(child);
    });

    it('will keep the value where a setter throws a boolean', () => {
      class Test extends base(() => ({
        set() {
          throw false;
        }
      })) {
        value = set('sub');
      }

      expect(Test.new().value).toBe('sub');
    });

    it('will fail activation where a setter throws', () => {
      class Test extends base(() => ({
        set() {
          throw new Error('bad value');
        }
      })) {
        value = set('sub');
      }

      expect(() => Test.new()).toThrowError('bad value');
    });

    it('will stop where the setter is removed', async () => {
      const update = vi.fn();
      const config: def.Config = { set: update };
      class Test extends base(() => config) {
        value = set('sub');
      }
      const test = Test.new();

      config.set = undefined;
      test.value = 'next';
      await flushMicrotasks();
      expect(update).toBeCalledTimes(1);
    });

    it('will run a replaced factory which defines nothing', () => {
      const factory = vi.fn();
      class Test extends base(factory) {
        value = set('sub');
      }

      expect(Test.new().value).toBe('sub');
      expect(factory).toBeCalledTimes(1);
    });
  });

  describe('overridden', () => {
    it('will receive the field and its replacement', () => {
      const overridden = vi.fn();
      class Plain extends base(() => ({}), { overridden }) {
        value = 5;
      }
      class Other extends base(() => ({}), { overridden }) {
        value = set(5);
      }
      const plain = Plain.new();

      expect(overridden).toBeCalledWith('value', 5);
      expect(overridden.mock.contexts[0]).toBe(plain);

      Other.new();
      expect(overridden).toHaveBeenLastCalledWith('value', expect.any(Symbol));
    });

    it('will discard the override on true', () => {
      const replaced = vi.fn();
      class Test extends base(() => ({ value: 'base' }), { overridden: () => true }) {
        value = def(replaced);
      }

      expect(Test.new().value).toBe('base');
      expect(replaced).not.toBeCalled();
      expect(warn).toBeCalledWith(expect.stringMatching(/Test-\w+\.value is kept by its base class/));
    });

    it('will give up the field on false', () => {
      const factory = vi.fn();
      class Test extends base(factory, { overridden: () => false }) {
        value = 5;
      }

      expect(Test.new().value).toBe(5);
      expect(factory).not.toBeCalled();
    });

    it('will fail activation where it throws', () => {
      class Test extends base(() => ({}), {
        overridden(key) {
          throw new Error(`${key} is final`);
        }
      }) {
        value = 5;
      }

      expect(() => Test.new()).toThrowError('value is final');
    });
  });

  describe('inheritance', () => {
    function levels(order: string[], keep?: boolean) {
      class Top extends Model {
        value: any = def(() => ({ set: (x) => void order.push(`top set ${x}`) }), {
          overridden(_key, next) {
            order.push(`top asked ${typeof next}`);
            return keep;
          }
        });
        constructor(...args: Model.Args) {
          super(...args);
          def(this);
        }
      }
      class Middle extends Top {
        value: any = def(() => ({ value: 'middle' }), {
          overridden(_key, next) {
            order.push(`middle asked ${typeof next}`);
          }
        });
        constructor(...args: Model.Args) {
          super(...args);
          def(this);
          def(this);
        }
      }
      return class Bottom extends Middle {
        value = 'bottom';
      };
    }

    it('will settle from the most derived down', () => {
      const order: string[] = [];

      expect(levels(order).new().value).toBe('bottom');
      expect(order).toEqual(['middle asked string', 'top asked symbol', 'top set bottom']);
    });

    it('will give the base class the last word', () => {
      const order: string[] = [];
      const test = levels(order, true).new();

      test.value = 'next';
      expect(order).toEqual(['middle asked string', 'top asked symbol', 'top set next']);
      expect(warn).toBeCalledTimes(1);
    });
  });

  describe('built-in instructions', () => {
    function claimed(make: () => any) {
      return class Base extends Model {
        value: any = make();
        constructor(...args: Model.Args) {
          super(...args);
          def(this);
        }
      };
    }

    it('will keep a set callback for a plain value', () => {
      const update = vi.fn();
      class Test extends claimed(() => set('base', update)) {
        value = 'sub';
      }
      const test = Test.new();

      expect(test.value).toBe('sub');
      test.value = 'next';
      expect(update).toBeCalledWith('next', 'sub');
    });

    it('will not run a set factory given a value', () => {
      const factory = vi.fn(() => 'base');
      class Test extends claimed(() => set(factory)) {
        value = 'sub';
      }

      expect(Test.new().value).toBe('sub');
      expect(factory).not.toBeCalled();
    });

    it('will keep a set callback for a replacing instruction', async () => {
      const update = vi.fn();
      const factory = vi.fn(() => 'base');
      class Test extends claimed(() => set(factory, update)) {
        value = set('sub');
      }
      const test = Test.new();

      expect(update).toBeCalledWith('sub', undefined);
      test.value = 'next';
      await flushMicrotasks();
      expect(update).toBeCalledWith('next', 'sub');
      expect(factory).not.toBeCalled();
    });

    it('will let an instruction replace set without a callback', () => {
      const factory = vi.fn(() => 'base');
      class Test extends claimed(() => set(factory)) {
        value = set(() => 'sub');
      }

      expect(Test.new().value).toBe('sub');
      expect(factory).not.toBeCalled();
    });

    it.each<[string, () => any]>([
      ['a computed', () => set((_: any) => 1)],
      ['ref', () => ref()],
      ['has', () => has()],
      ['map', () => map()],
      ['get', () => get(Model, false)]
    ])('will throw where a plain value replaces %s', (_, make) => {
      class Test extends claimed(make) {
        value = 5;
      }

      expect(() => Test.new()).toThrowError(/Test-\w+\.value is claimed by its base class and cannot be redeclared/);
    });
  });
});

describe('types', () => {
  it('will keep a union including undefined', () => {
    class Test extends Model {
      maybe = def<string | undefined>(() => ({ get: () => undefined }));
    }

    expectTypeOf(Test.new().maybe).toEqualTypeOf<string | undefined>();
  });

  it('will type a factory returning nothing as unknown', () => {
    class Test extends Model {
      value = def(() => {});
    }

    expectTypeOf(Test.new().value).toEqualTypeOf<unknown>();
  });
});
