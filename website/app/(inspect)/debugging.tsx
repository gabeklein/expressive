import { Component } from '@expressive/mvc';

import { style } from '../home/style';
import { Exchange } from './exchange';

const ITEMS = { mug: 12, print: 30 };

const ASKS = [
  'What am I looking at?',
  'The total looks wrong.',
  'Fix it, and keep my cart.'
];

type Item = keyof typeof ITEMS;

interface Answer {
  /** What the agent ran, and what came back. */
  ran: [command: string, answer: string][];
  say: string;
}

const pause = (ms: number) => new Promise((done) => setTimeout(done, ms));

/** A cart with a bug, and an agent asked about it. What it says is written here, from the cart as it stands. */
export class Debugging extends Component {
  mug = true;
  print = true;
  /** What was taken out last. */
  last: Item = 'print';
  off = 10;
  fixed = false;
  busy = false;
  asked = 0;
  answer?: Answer = undefined;
  said = false;

  get subtotal() {
    return (this.mug ? ITEMS.mug : 0) + (this.print ? ITEMS.print : 0);
  }

  toggle(item: Item) {
    this[item] = !this[item];
    if (!this[item]) this.last = item;
    if (this.fixed) this.check();
  }

  check() {
    if (this.subtotal < 40) this.off = 0;
  }

  coupon() {
    this.off = 10;
  }

  reset() {
    this.mug = this.print = true;
    this.off = 10;
    this.fixed = false;
    this.asked = 0;
    this.answer = undefined;
  }

  look(): Answer {
    const { mug, off, print, subtotal } = this;
    const held = [mug && 'a mug', print && 'a print'].filter(Boolean);
    const less = off ? `, less $${off} for SAVE10` : '';

    return {
      ran: [['get Cart', `subtotal ${subtotal}, off ${off}`]],
      say: `Your cart, with ${held.join(' and ') || 'nothing in it'}. It comes to $${subtotal}${less}.`
    };
  }

  find(): Answer {
    const replay = this.subtotal >= 40;

    this.off = 10;
    if (replay) this.print = false;

    const { off, subtotal } = this;

    const held = `subtotal ${subtotal}, off ${off}`;

    return {
      ran: replay
        ? [['act Cart.remove("print")', held]]
        : [
            ['journal.frames', `${this.last}, subtotal`],
            ['get Cart', held]
          ],
      say: `${replay ? 'I took the print out to see' : `You took the ${this.last} out`}, and the discount stayed. SAVE10 needs $40, the cart is at $${subtotal}, and remove() never checks again.`
    };
  }

  fix(): Answer {
    this.fixed = true;
    this.check();

    const { off, subtotal } = this;

    return {
      ran: [
        ['edit app/cart.tsx', 'updated in place'],
        ['act Cart.check()', `off ${off}`]
      ],
      say: `Fixed. The page didn’t reload, so your cart is still here, and the total is $${subtotal - off}.`
    };
  }

  async send() {
    const { asked, busy, find, fix, look } = this;

    if (busy || asked == ASKS.length) return;

    this.busy = true;
    this.asked = asked + 1;
    this.answer = undefined;
    this.said = false;
    await pause(500);
    this.answer = [look, find, fix][asked]();
    await pause(700);
    this.said = true;
    this.busy = false;
  }

  render() {
    const { answer, asked, busy, coupon, off, reset, said, send, subtotal } =
      this;
    const next = ASKS[asked];

    return (
      <div _both>
        <div _app>
          <div _bar>
            <i />
            <i />
            <i />
            <span>
              <mark>localhost</mark>:5173
            </span>
            <small>your dev server</small>
          </div>
          <div _cart>
            {this.item('mug', 'Mug')}
            {this.item('print', 'Print')}
            <div _row>
              {off ? (
                <span>
                  SAVE10 <small>-${off}</small>
                </span>
              ) : (
                <button
                  _pick
                  type="button"
                  disabled={busy || subtotal < 40}
                  onClick={coupon}>
                  Use SAVE10
                </button>
              )}
              <strong>Total ${subtotal - off}</strong>
            </div>
          </div>
        </div>
        <div _chat>
          <div _turn aria-live="polite">
            {asked ? (
              <Exchange
                ask={ASKS[asked - 1]}
                ran={answer?.ran}
                say={answer && said ? answer.say : '…'}
              />
            ) : (
              <p _hint>Change the cart, or just ask your agent.</p>
            )}
          </div>
          <button
            _send
            type="button"
            disabled={busy}
            onClick={next ? send : reset}>
            {next || 'Start over'}
            <span aria-hidden="true">{next ? '↑' : '↺'}</span>
          </button>
        </div>
        <small _note>
          The cart is live. Conversations on this page are written examples.
        </small>
      </div>
    );
  }

  item(item: Item, label: string) {
    const { busy, toggle } = this;
    const held = this[item];

    return (
      <div _row>
        <span _gone={!held}>
          {label} <small>${ITEMS[item]}</small>
        </span>
        <button
          _pick
          type="button"
          disabled={busy}
          aria-label={`${held ? 'Remove' : 'Add'} the ${item}`}
          onClick={() => toggle(item)}>
          {held ? 'Remove' : 'Add'}
        </button>
      </div>
    );
  }
}

style(Debugging, ($) => ({
  _both: { display: 'grid', gap: 16 },
  _app: {
    overflow: 'hidden',
    background: $.raised,
    edge: true,
    borderRadius: $.radius
  },
  _bar: {
    row: 6,
    padding: [10, 14],
    fontFamily: $.mono,
    fontSize: '12px',
    color: $.soft,
    background: $.fill,
    _i: {
      width: 9,
      height: 9,
      borderRadius: 99,
      background: 'currentColor',
      opacity: 0.3
    },
    _span: { marginInlineStart: 8 },
    _mark: {
      padding: [2, 6],
      fontWeight: 600,
      color: $.accent,
      background: `color-mix(in oklab, ${$.accent} 14%, transparent)`,
      borderRadius: 5
    },
    _small: { marginInlineStart: 'auto', fontSize: '12px' }
  },
  _cart: { padding: [6, 20, 10] },
  _row: {
    row: 12,
    justifyContent: 'space-between',
    minHeight: 46,
    _small: { color: $.soft }
  },
  _gone: { opacity: 0.45, textDecoration: 'line-through' },
  _pick: {
    padding: [4, 12],
    fontSize: '13px',
    background: $.paper,
    edge: true,
    borderRadius: 99,
    $coarse: { minHeight: 40 },
    ':hover': { background: $.fill },
    ':disabled': { opacity: 0.5 }
  },
  _chat: {
    padding: 16,
    background: $.raised,
    edge: true,
    borderRadius: $.radius
  },
  _turn: { minHeight: 188, fontSize: '0.9375rem', lineHeight: 1.5 },
  _note: {
    textAlign: 'center',
    textWrap: 'balance',
    fontSize: '0.8125rem',
    color: $.soft
  },
  _hint: { margin: 0, color: $.soft },
  _send: {
    row: 12,
    justifyContent: 'space-between',
    width: '100%',
    padding: [10, 16],
    textAlign: 'start',
    background: $.paper,
    edge: true,
    borderRadius: 99,
    $coarse: { minHeight: 44 },
    transition: { background: 150 },
    ':hover': { background: $.fill }
  }
}));
