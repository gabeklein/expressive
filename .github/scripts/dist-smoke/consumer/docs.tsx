/** @jsxImportSource @expressive/dev */
import { Docs, Search, Theme } from '@expressive/mdx';

import Page, { toc } from './page.mdx';

const style = Theme.use();

export class Guide extends Docs {
  site = 'Acme';

  protected Brand() {
    return 'Acme';
  }

  protected Links() {
    return <Search />;
  }

  protected Foot() {
    return <b>{toc[0].title}</b>;
  }

  protected Default() {
    return <Page />;
  }
}

style(Guide, ($) => ({ _Foot: { color: $.accent, edge: true } }));
