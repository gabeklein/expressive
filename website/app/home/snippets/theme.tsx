import React from 'react';
import { Component, Model } from '@expressive/mvc';

class Theme extends Model {
  /*<field>*/mode = /*<mode>*/'light'/*</>*//*</>*/;

  toggle() {
    /*<assignment>*/this.mode = this.mode === 'light' ? 'dark' : 'light'/*</>*/;
  }
}

const Toggle = () => {
  const { /*<destructure>*/mode/*</>*/, toggle } = Theme.get();

  return <button onClick={/*<handler>*/toggle/*</>*/}>/*<jsx>*/{mode} mode/*</>*/</button>;
}

const App = () => (
  <Component for={Theme}>
    <Toggle />
  </Component>
);
