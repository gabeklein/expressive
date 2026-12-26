import { vi, describe, it, expect, expectTypeOf } from 'vitest';
import { mockPromise } from '../../test.setup';
import { Model } from '../model';
import { def } from './def';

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
