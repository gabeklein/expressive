import { Link } from '@expressive/dev';
import { Docs, Search, ThemeToggle } from '@expressive/mdx';

import { Community } from '../community';
import { Compare } from '../compare';
import { Brand } from '../header';
import { Playground } from '../playground';
import { style } from '../style';

export default class ExpressiveDocs extends Docs {
  site = 'Expressive MVC';
  edit = 'https://github.com/gabeklein/expressive/edit/main/website';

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
    return <Brand />;
  }

  protected Links() {
    return (
      <>
        <div _tools>
          <Search />
          <ThemeToggle />
        </div>
        <div _links>
          <Link _link _here aria-current="true" to="/docs">
            Docs
          </Link>
          <Link _link to="/examples">
            Playground
          </Link>
        </div>
      </>
    );
  }

  protected Foot() {
    return (
      <div _community>
        <Community _link />
      </div>
    );
  }
}

style(ExpressiveDocs, ($) => ({
  _Foot: {
    _community: {
      display: 'grid',
      gap: 2,
      marginTop: 4,
      paddingTop: 8,
      edge: 'Top'
    },
    _link: {
      padding: [6, 10],
      color: $.soft,
      borderRadius: 8,
      ':hover': { color: $.ink, background: $.fill }
    }
  },
  _Links: {
    _tools: { row: 8 },
    _links: { display: 'grid', gap: 2 },
    _link: {
      padding: [6, 10],
      borderRadius: 7,
      color: $.soft,
      ':hover': { color: $.ink, background: $.fill }
    },
    _here: { color: $.ink, fontWeight: 500 }
  }
}));
