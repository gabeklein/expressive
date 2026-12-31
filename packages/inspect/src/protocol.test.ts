import { Model, set } from '@expressive/mvc';
import { Readable } from 'node:stream';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { attach, inspect, models } from './index';
import { answer, body, headers, local, parse } from './protocol';

describe('local', () => {
  it.each(['127.0.0.1', '127.0.0.2', '::1', '::ffff:127.0.0.1'])('will accept loopback %s', (ip) => {
    expect(local(ip, new Set())).toBe(true);
  });

  it.each([
    '192.168.1.4',
    '::ffff:192.168.1.4',
    '[::1]',
    'localhost',
    '127.0.0.1, 203.0.113.9',
    '1127.0.0.1',
    '',
    null,
    undefined
  ])('will refuse %s', (ip) => {
    expect(local(ip, new Set())).toBe(false);
  });

  it.each(['origin', 'sec-fetch-site', 'forwarded', 'x-forwarded-for', 'x-real-ip', 'cf-connecting-ip'])(
    'will refuse a request carrying %s',
    (header) => {
      expect(local('127.0.0.1', new Set(['accept', header]))).toBe(false);
    }
  );
});

describe('parse', () => {
  it('will split a dotted method into a path', () => {
    expect(parse('["journal.frames", { "since": 3 }]')).toEqual([['journal', 'frames'], [{ since: 3 }]]);
    expect(parse('["get"]')).toEqual([['get'], []]);
  });

  it.each(['', 'nope', '"get"', '{}', '[]', '[1]'])('will refuse %j', (text) => {
    expect(parse(text)).toBeUndefined();
  });
});

describe('answer', () => {
  beforeEach(() => {
    globalThis.__EXPRESSIVE_INSPECT__ = inspect;
    attach();
  });

  afterEach(() => {
    globalThis.__EXPRESSIVE_INSPECT__ = undefined;
  });

  it('will answer 404 for an unknown method', async () => {
    expect(await answer([['nope'], []])).toEqual({ error: 'No inspector method nope.', status: 404 });
  });

  describe('instances', () => {
    const total = vi.fn(() => 2);

    class Item extends Model {
      qty = 1;
    }

    class Cart extends Model {
      item = new Item();
      note = 'x'.repeat(1000);
      lazy = set(() => total());
    }

    beforeEach(() => total.mockClear());

    it('will answer rows, reading no values', async () => {
      Cart.new();
      const [cart, item] = models();

      expect(await answer([['find'], ['Cart']])).toEqual({ value: cart });
      expect(await answer([['find'], [' Cart ']])).toEqual({ value: cart });
      expect(await answer([['roots'], []])).toEqual({ value: [cart] });
      expect(await answer([['instances'], []])).toEqual({ value: [cart, item] });
      expect(await answer([['act'], [['find', 'Item']]])).toMatchObject({ value: { value: item } });
      expect(cart).toMatchObject({ type: 'Cart', absent: ['lazy'] });
      expect(total).not.toBeCalled();
    });

    it('will answer an error for an unknown name', async () => {
      const cart = Cart.new();

      expect(await answer([['get'], ['Nope.qty']])).toEqual({ error: 'No instance matches Nope - models lists them.' });
      expect(await answer([['find'], ['Nope']])).toEqual({ error: 'No instance matches Nope - models lists them.' });
      expect(await answer([['act'], [['get', 'Nope.qty']]])).toEqual({ error: 'No instance matches Nope - models lists them.' });
      expect(await answer([['act'], [['find', 'Nope']]])).toEqual({ error: 'No instance matches Nope - models lists them.' });
      expect(await answer([['get'], ['Cart.item.nope']])).toEqual({ error: `No nope on ${cart.item}.` });
    });

    it('will answer null for a value not there yet', async () => {
      Cart.new();

      expect(await answer([['get'], [' Cart.lazy']])).toEqual({ value: null });
      expect(total).not.toBeCalled();
    });
  });

  it('will not take a status from the error a call throws', async () => {
    globalThis.__EXPRESSIVE_INSPECT__ = {
      fail() {
        throw Object.assign(new Error('Unauthorized'), { status: 401 });
      }
    } as never;

    expect(await answer([['fail'], []])).toEqual({ error: 'Unauthorized', status: undefined });
  });

  it.each([
    ['an Error without a message', new Error()],
    ['an empty string', '']
  ])('will answer an error for %s', async (_, thrown) => {
    globalThis.__EXPRESSIVE_INSPECT__ = {
      fail() {
        throw thrown;
      }
    } as never;

    expect(await answer([['fail'], []])).toMatchObject({ error: 'Call failed.' });
  });
});

describe('headers', () => {
  it('will look up a node header object', () => {
    const lookup = headers({ headers: { origin: 'x' } } as never);
    expect([lookup.has('origin'), lookup.has('forwarded')]).toEqual([true, false]);
  });

  it('will look up a fetch Headers', () => {
    const lookup = headers({ headers: new Headers({ Origin: 'x' }) } as never);
    expect([lookup.has('origin'), lookup.has('forwarded')]).toEqual([true, false]);
  });
});

describe('body', () => {
  it('will decode a character split across chunks', async () => {
    const bytes = Buffer.from('["é"]');
    const chunks = [bytes.subarray(0, 3), bytes.subarray(3)];
    expect(await body(Readable.from(chunks) as never)).toBe('["é"]');
  });

  it('will take string chunks as they are', async () => {
    expect(await body(Readable.from(['["a"', ']']) as never)).toBe('["a"]');
  });
});
