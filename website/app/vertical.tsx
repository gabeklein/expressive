import { Docs } from '@expressive/mdx';
import type { Component } from '@expressive/mvc';

import { Compare } from './compare';
import { Playground } from './playground';
import { framing } from './sections';
import './vertical.css';

/** A section of the site: its `Index` is a home page of its own, and the rest are its docs, below the site's header. */
export class Vertical extends Docs {
  label = 'Overview';
  edit = 'https://github.com/gabeklein/expressive/edit/main/website';

  Compare = Compare;
  Playground = Playground;

  protected Brand() {
    return null;
  }

  protected Links() {
    return null;
  }

  Index(): Component.Node {
    return null;
  }

  render(): Component.Node {
    return framing(this.router.path) ? (
      <div id="docs">
        <this.Layout>{this.children}</this.Layout>
      </div>
    ) : (
      <this.Index />
    );
  }
}
