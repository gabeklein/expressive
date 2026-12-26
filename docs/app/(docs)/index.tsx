import { Docs, Search, ThemeToggle } from '@expressive/mdx';

import { Community } from '../community';
import { Compare } from '../compare';
import { Logo } from '../logo';
import { Playground } from '../playground';
import { style } from '../style';

export default class ExpressiveDocs extends Docs {
  site = 'Expressive MVC';
  edit = 'https://github.com/gabeklein/expressive/edit/main/docs';

  pages = [
    'getting-started',
    'why-classes',
    'migrating-from-hooks',
    'comparisons',
    'guides',
    'api'
  ];

  Compare = Compare;
  Playground = Playground;

  protected Brand() {
    return (
      <a href="/" _home>
        <Logo />
        Expressive MVC
      </a>
    );
  }

  protected Links() {
    return (
      <>
        <div _tools>
          <Search />
          <ThemeToggle />
        </div>
        <div _links>
          <a href="/docs" _link _here>
            Docs
          </a>
          <a href="/examples" _link>
            Playground
          </a>
        </div>
      </>
    );
  }

  protected Foot() {
    const { page, router } = this;

    return (
      <>
        {page.label && (
          <link
            rel="canonical"
            href={`https://expressive.dev${router.path.replace(/\/$/, '')}`}
          />
        )}
        <Community />
      </>
    );
  }
}

style(ExpressiveDocs, ($) => ({
  _Brand: {
    _home: {
      row: 8,
      color: $.ink,
      textDecoration: 'none',
      fontFamily: 'Nunito, sans-serif',
      fontWeight: 700,
      fontSize: '1rem'
    }
  },
  _Links: {
    _tools: { row: 8 },
    _links: { display: 'grid', gap: 2 },
    _link: {
      padding: [6, 10],
      borderRadius: 7,
      color: $.soft,
      textDecoration: 'none',
      ':hover': { color: $.ink, background: $.fill }
    },
    _here: { color: $.ink, fontWeight: 500 }
  }
}));
