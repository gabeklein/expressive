import './App.css';

import { Component, set } from '@expressive/mvc';

export default class Invoice extends Component {
  hours = 12;
  rate = 85;
  discount = 10;

  subtotal = set((self: Invoice) => self.hours * self.rate);
  due = set((self: Invoice) => self.subtotal * (1 - self.discount / 100));

  gross = money((self: Invoice) => self.subtotal);
  net = money((self: Invoice) => self.due);

  render() {
    const { hours, rate, discount, gross, net } = this;

    return (
      <section className="invoice">
        <label>
          Hours
          <input
            type="number"
            value={hours}
            onInput={(e) => (this.hours = +e.currentTarget.value)}
          />
        </label>

        <label>
          Rate
          <input
            type="number"
            value={rate}
            onInput={(e) => (this.rate = +e.currentTarget.value)}
          />
        </label>

        <label>
          Discount {discount}%
          <input
            type="range"
            max={50}
            value={discount}
            onInput={(e) => (this.discount = +e.currentTarget.value)}
          />
        </label>

        <footer>
          <span>{gross}</span>
          <b>{net}</b>
        </footer>
      </section>
    );
  }
}

function money<T>(pick: (self: T) => number) {
  return set((self: T) => `$${pick(self).toFixed(2)}`);
}
