import './App.css';

import { Component } from '@expressive/mvc';

export default class TipCalculator extends Component {
  bill = 50;
  tipPercent = 18;

  get tip() {
    return (this.bill * this.tipPercent) / 100;
  }

  get total() {
    return this.bill + this.tip;
  }

  render() {
    const { bill, tipPercent, tip, total } = this;

    return (
      <>
        <label>
          Bill
          <input
            type="number"
            value={bill}
            onInput={(e) => (this.bill = +e.currentTarget.value)}
          />
        </label>

        <label>
          Tip: {tipPercent}%
          <input
            type="range"
            min={0}
            max={30}
            value={tipPercent}
            onInput={(e) => (this.tipPercent = +e.currentTarget.value)}
          />
        </label>

        <p className="result">
          Tip <b>${tip.toFixed(2)}</b> · Total <b>${total.toFixed(2)}</b>
        </p>
      </>
    );
  }
}
