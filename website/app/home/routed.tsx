import { NavLinks, Route, Router } from '@expressive/url';
import { Component } from '@expressive/mvc';

import { style } from './style';

interface Props {
  children?: Component.Node;
}

/** The routes written beside it, running in memory, with the menu they make. */
export class Routed extends Component {
  /** Leaves the first page by its path, as one from a file is. */
  files = false;
  more = false;

  render() {
    const { files, is, more } = this;

    return (
      <div _stage>
        <Router>
          <Route as={Frame}>
            <Route as={Page} label={files ? '/' : 'Home'} />
            <Route to="guides" as={Section} label="Guides">
              <Route to="start" as={Page} label="Start" />
              <Route to="deploy" as={Page} label="Deploy" />
              {more && <Route to="test" as={Page} label="Test" />}
            </Route>
          </Route>
        </Router>
        <button
          _add
          _on={more}
          type="button"
          aria-pressed={more}
          onClick={() => (is.more = !more)}>
          {more ? '−' : '+'}{' '}
          {files ? 'app/(guides)/(test).tsx' : '<Route to="test" label="Test" />'}
        </button>
      </div>
    );
  }
}

style(Routed, ($) => ({
  _stage: {
    display: 'grid',
    alignContent: 'center',
    justifyItems: 'center',
    gap: 16,
    height: '100%',
    padding: [20, 16]
  },
  _add: {
    maxWidth: '100%',
    padding: [8, 14],
    fontFamily: $.mono,
    fontSize: '12px',
    lineHeight: '20px',
    background: $.paper,
    edge: true,
    borderRadius: 99,
    $coarse: { minHeight: 44 },
    transition: { background: 150 },
    ':hover': { background: $.fill }
  },
  _on: { color: $.accent, borderColor: $.accent }
}));

function Frame({ children }: Props) {
  const { path } = Router.get();

  return (
    <div _window>
      <div _address>{path}</div>
      <nav aria-label="Example">
        <Menu />
      </nav>
      <div _page>{children}</div>
    </div>
  );
}

style(Frame, ($) => ({
  _window: {
    display: 'grid',
    gridTemplateColumns: '120px minmax(0, 1fr)',
    width: '100%',
    maxWidth: 380,
    minHeight: 200,
    gridTemplateRows: 'auto 1fr',
    background: $.paper,
    edge: true,
    borderRadius: 12
  },
  _address: {
    gridColumn: '1 / -1',
    padding: [8, 14],
    fontFamily: $.mono,
    fontSize: '0.75rem',
    color: $.soft,
    edge: 'Bottom'
  },
  _nav: { padding: 8, borderRight: `1px solid ${$.line}` },
  _page: { padding: [16, 18] }
}));

/** Buttons, for an address which is not one of the site's. */
class Menu extends NavLinks {
  List({ children }: Props) {
    return <ul _list>{children}</ul>;
  }

  Item({
    path: to,
    label,
    children
  }: Props & { path: string; label?: string }) {
    const { go, path: at } = Router.get();
    const path = to || '/';

    return (
      <li _deep={path.lastIndexOf('/') > 0}>
        <button
          _link
          _here={path == at}
          type="button"
          aria-current={path == at ? 'page' : undefined}
          onClick={() => go(path)}>
          {label}
        </button>
        {children}
      </li>
    );
  }
}

style(Menu, ($) => ({
  _List: { _list: { margin: 0, padding: 0, listStyle: 'none' } },
  _Item: {
    _deep: { paddingLeft: 12 },
    _link: {
      width: '100%',
      padding: [5, 10],
      fontSize: '0.875rem',
      textAlign: 'start',
      color: $.soft,
      borderRadius: 7,
      $coarse: { minHeight: 36 },
      ':hover': { color: $.ink }
    },
    _here: { color: $.ink, background: $.fill }
  }
}));

const Section = ({ children }: Props) => children ?? <Page />;

function Page() {
  const { label } = Route.get();

  return <strong>{label == '/' ? 'Home' : label}</strong>;
}
