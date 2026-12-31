import React from 'react';
import { Component } from '@expressive/mvc';

class TipCalculator extends Component {
  /*<bill-field>*/bill = /*<bill>*/50/*</>*//*</>*/;
  /*<tipPercent-field>*/tipPercent = /*<tipPercent>*/18/*</>*//*</>*/;

  get tip() {
    /*<tip>*/return (this.bill * this.tipPercent) / 100;/*<note-tip>*/ // -> 9.00/*</>*//*</>*/
  }

  get total() {
    /*<total>*/return this.bill + this.tip;/*<note-total>*/ // -> 59.00/*</>*//*</>*/
  }

  render() {
    const { /*<destructure>*/bill, tipPercent, tip, total/*</>*/ } = this;

    return (
      <div>
        <input type="number" value={bill}
          onFocus={(e) => e.currentTarget.select()}
          onChange={(e) => (/*<bill-input>*/this.bill = +e.target.value/*</>*/)}
        />
        <input type="range" min={0} max={30} value={tipPercent}
          onChange={(e) => (/*<tipPercent-input>*/this.tipPercent = +e.target.value/*</>*/)}
        />
        <p>
          /*<jsx>*/Tip {tip.toFixed(2)} · Total {total.toFixed(2)}/*</>*/
        </p>
      </div>
    );
  }
}
