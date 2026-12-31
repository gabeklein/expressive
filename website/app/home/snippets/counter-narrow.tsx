import React from 'react';
import { Component } from '@expressive/mvc';

class Counter extends Component {
  /*<field>*/count = /*<count>*/0/*</>*//*</>*/;

  /*<comment>*/// Try clicking below!/*</>*/
  increment() { /*<assignment>*/this.count++/*</>*/; }

  render() {
    const {
      /*<destructure>*/count/*</>*/,
      increment,
    } = this;

    return (
      <button onClick={/*<handler>*/increment/*</>*/}>
        /*<jsx>*/Clicked {count} times/*</>*/
      </button>
    );
  }
}
