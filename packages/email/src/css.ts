import { Css as Web } from '@expressive/dom';

type Length = number | string;

/**
 * The web `Css` pack with the `mso-*` properties Outlook on Windows reads.
 *
 * A number gets `px`, as in the web pack.
 */
export class Css extends Web {
  msoPaddingAlt(value: Length | readonly Length[]) {
    return { msoPaddingAlt: value };
  }

  msoTextRaise(value: Length) {
    return { msoTextRaise: value };
  }

  msoLineHeightRule(value: 'exactly' | 'at-least') {
    return { msoLineHeightRule: value };
  }

  /** `'all'` keeps an element out of Outlook. */
  msoHide(value: 'all' | 'none') {
    return { msoHide: value };
  }
}

export const style = Css.use();
