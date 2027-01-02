import { Component, Model } from '@expressive/mvc';

import { style } from './home/style';

/** Holds what runs below a snippet. */
export function Panel({ children }: { children?: Component.Node }) {
  return <div>{children}</div>;
}

style(Panel, ($) => ({
  _div: {
    minHeight: 56,
    marginTop: 16,
    padding: [10, 16, 10, 10],
    background: $.raised,
    edge: true,
    borderRadius: $.radius
  }
}));

/** Acts out the snippet above it, whose class is written again here. */
function Result({
  of,
  children
}: {
  of: Component.Node;
  children?: Component.Node;
}) {
  return (
    <div>
      <span _act>{children}</span>
      <output>{of}</output>
    </div>
  );
}

style(Result, ($) => ({
  _div: {
    row: 12,
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    minHeight: 56,
    marginTop: 16,
    padding: [10, 16, 10, 10],
    fontFamily: $.mono,
    fontSize: '13px',
    background: $.raised,
    edge: true,
    borderRadius: $.radius
  },
  _act: { display: 'flex', flexWrap: 'wrap', gap: 6 },
  _output: { marginInlineStart: 'auto', textAlign: 'end' }
}));

function Press({
  on,
  children,
  onClick
}: {
  on?: boolean;
  children?: Component.Node;
  onClick: () => void;
}) {
  return (
    <button _on={on} type="button" aria-pressed={on} onClick={onClick}>
      {children}
    </button>
  );
}

style(Press, ($) => ({
  _button: {
    padding: [6, 12],
    fontFamily: $.mono,
    fontSize: '13px',
    lineHeight: '20px',
    whiteSpace: 'nowrap',
    background: $.paper,
    edge: true,
    borderRadius: 99,
    $coarse: { minHeight: 44 },
    transition: { background: 150 },
    ':hover': { background: $.fill }
  },
  _on: { color: $.accent, borderColor: $.accent }
}));

class Cart extends Model {
  items: string[] = [];

  get count() {
    return this.items.length;
  }

  add(item: string) {
    this.items = [...this.items, item];
  }
}

export class CartResult extends Component {
  cart = new Cart();

  render() {
    const { add, count } = this.cart;

    return (
      <Result of={`count: ${count}`}>
        <Press onClick={() => add('Tea')}>cart.add('Tea')</Press>
      </Result>
    );
  }
}

export class CounterResult extends Component {
  count = 0;

  render() {
    const { count, is } = this;

    return (
      <Result of={`Clicked ${count} times`}>
        <Press onClick={() => is.count++}>is.count++</Press>
      </Result>
    );
  }
}

export class UserResult extends Component {
  name = 'Ann';
  admin = false;

  label() {
    const { admin, name } = this;

    return admin ? `${name} (admin)` : name;
  }

  render() {
    const { admin, is } = this;

    return (
      <Result of={`label(): "${this.label()}"`}>
        <Press on={admin} onClick={() => (is.admin = !admin)}>
          user.set({`{ admin: ${!admin} }`})
        </Press>
      </Result>
    );
  }
}

const POSTS: Record<string, string> = {
  hello: 'Hello, world.',
  classes: 'Classes are fine.'
};

export class PostResult extends Component {
  slug = 'hello';

  render() {
    const { is, slug } = this;

    return (
      <Result of={POSTS[slug]}>
        {Object.keys(POSTS).map((each) => (
          <Press
            key={each}
            on={each == slug}
            onClick={() => (is.slug = each)}>
            /blog/{each}
          </Press>
        ))}
      </Result>
    );
  }
}

const CITIES = ['Lisbon', 'London', 'Lima', 'Oslo', 'Osaka'];

export class SearchResult extends Component {
  query = 'Li';

  get found() {
    return CITIES.filter((city) => city.includes(this.query));
  }

  render() {
    const { found, is, query } = this;

    return (
      <Result of={found.join(', ') || 'None'}>
        <input
          _query
          aria-label="Search"
          value={query}
          onInput={(event) => (is.query = event.currentTarget.value)}
        />
      </Result>
    );
  }
}

style(SearchResult, ($) => ({
  _query: {
    width: 120,
    padding: [6, 12],
    font: 'inherit',
    color: 'inherit',
    background: $.paper,
    edge: true,
    borderRadius: 8
  }
}));
