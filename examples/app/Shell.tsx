import { render } from '@expressive/dom';
import { Component, get, Model, ref } from '@expressive/mvc';
import {
  BrowserRouter,
  Link,
  NavLinks,
  Route,
  Router
} from '@expressive/router';

import { home, tree, type Directory } from '../tree';
import Code from './Code';
import { Icon } from './Icon';
import Logo from './Logo';
import { style } from './style';
import Theme, { Toggle } from './Theme';

class Root extends Model {
  theme = new Theme();
  router = new BrowserRouter();
}

const Shell = () => (
  <Component for={Root}>
    <Route as={Window}>
      <Route redirect={`/${home}`} />
      {tree.map(renderDirectory)}
      <Route none as={NotFound} />
    </Route>
  </Component>
);

const renderDirectory = (d: Directory): Component.Node =>
  d.children ? (
    <Route key={d.slug} to={d.slug} label={d.label}>
      {d.children.map(renderDirectory)}
    </Route>
  ) : (
    <Route key={d.slug} to={d.slug} as={Outlet} label={d.label} meta={d} />
  );

function Window({ children }: { children?: Component.Node }) {
  return (
    <main>
      <header>
        <Logo />
        <Toggle />
      </header>
      <nav>
        <Navigation />
      </nav>
      <section>{children}</section>
    </main>
  );
}

style(Window, ($) => ({
  _main: {
    display: 'grid',
    gridTemplate: `
      "header header" auto
      "nav example" minmax(0, 1fr) / 10rem minmax(0, 1fr)
    `,
    gap: 'var(--s4)',
    width: 'min(100% - 2rem, 1400px)',
    height: '100vh',
    margin: '0 auto',
    padding: 'var(--s2) 0 var(--s5)',
    $small: {
      display: 'flex',
      flexDirection: 'column',
      width: 'calc(100% - 1rem)',
      padding: 'var(--s3) 0'
    }
  },
  _header: {
    gridArea: 'header',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: 'var(--s2) 0 var(--s4)',
    edge: 'Bottom'
  },
  _nav: {
    gridArea: 'nav',
    marginTop: 'var(--s3)',
    paddingLeft: 'var(--s3)',
    overflowY: 'auto',
    $small: { flex: 0.3 }
  },
  _section: {
    gridArea: 'example',
    position: 'relative',
    minWidth: 0,
    minHeight: 0,
    overflow: 'hidden',
    background: $.surface,
    edge: true,
    borderRadius: 'var(--r-lg)',
    $small: { flex: 1 }
  }
}));

/** A label whose backticks set off code. */
const renderLabel = (label: string) =>
  label
    .split('`')
    .map((part, i) => (i % 2 ? <code key={i}>{part}</code> : part));

class Navigation extends NavLinks {
  List({ children }: { children?: Component.Node }) {
    return <div>{children}</div>;
  }

  Item(props: { path: string; active: boolean; label?: string }) {
    const { path, active, label = path } = props;

    return (
      <Link
        _link
        _active={active}
        to={path}
        aria-current={active ? 'page' : undefined}>
        {renderLabel(label)}
      </Link>
    );
  }

  Group({ label, children }: { label?: string; children?: Component.Node }) {
    return (
      <div>
        <h4>{label}</h4>
        <div _items>{children}</div>
      </div>
    );
  }
}

style(Navigation, ($) => ({
  _Group: {
    _h4: {
      position: 'sticky',
      top: 0,
      zIndex: 1,
      margin: 0,
      padding: 'var(--s2)',
      fontSize: 'var(--t-xs)',
      fontWeight: 600,
      textTransform: 'uppercase',
      letterSpacing: '0.07em',
      color: $.muted,
      background: $.bg
    },
    _items: {
      margin: 'var(--s2) 0 var(--s1) var(--s2)',
      borderLeft: `1px solid ${$.rule}`
    }
  },
  _Item: {
    _link: {
      display: 'block',
      margin: '0 0 2px -1px',
      padding: '5px var(--s3)',
      fontSize: 'var(--t-sm)',
      fontWeight: 500,
      color: $.soft,
      borderLeft: '2px solid transparent',
      borderRadius: '0 var(--r-sm) var(--r-sm) 0',
      ':hover': {
        color: $.fg,
        textDecoration: 'none',
        background: $.hover,
        borderLeftColor: $.rule
      }
    },
    _active: {
      fontWeight: 600,
      color: $.accent,
      background: $.tint,
      borderLeftColor: $.accent,
      ':hover': {
        color: $.accent,
        background: $.tint,
        borderLeftColor: $.accent
      },
      _code: { color: $.accent, background: $.tint, borderColor: 'transparent' }
    },
    _code: {
      marginRight: 3,
      padding: [1, 4],
      fontSize: '0.85em',
      background: $.hover,
      edge: true,
      borderRadius: 'var(--r-sm)'
    }
  }
}));

function Outlet() {
  const { label, meta } = Route.get();
  const { path, file } = meta as Directory;

  return (
    <Code key={path} path={path}>
      <Frame file={file} label={label?.replace(/`/g, '')} />
    </Code>
  );
}

/** An example running in a document of its own, unseen until it posts `example:ready` or a while passes. */
class Frame extends Component {
  file = '';
  label?: string = undefined;
  ready = false;

  theme = get(Theme);
  frame = ref<HTMLIFrameElement>();

  protected new() {
    this.get(({ theme: { mode } }) => {
      if (mode) this.paint();
    });

    this.get(({ ready }) => {
      if (ready) return;

      const settle = () => (this.ready = true);
      const heard = ({ data, source }: MessageEvent) => {
        if (
          data == 'example:ready' &&
          source == this.frame.current?.contentWindow
        )
          settle();
      };
      const timer = setTimeout(settle, 2000);

      addEventListener('message', heard);

      return () => {
        removeEventListener('message', heard);
        clearTimeout(timer);
      };
    });
  }

  paint() {
    this.theme.apply(this.frame.current?.contentDocument?.documentElement);
  }

  restart() {
    this.ready = false;
    this.frame.current!.contentWindow!.location.replace('/');
  }

  render() {
    const { file, frame, label, paint, ready, restart } = this;

    return (
      <>
        <iframe
          _ready={ready}
          ref={frame}
          title={label}
          src="/"
          data-example={file}
          onLoad={paint}
        />
        <button
          type="button"
          aria-label="Restart example"
          title="Restart example"
          onClick={restart}>
          <Icon of="restart" />
        </button>
      </>
    );
  }
}

style(Frame, ($) => ({
  _iframe: {
    display: 'block',
    width: '100%',
    height: '100%',
    border: 0,
    opacity: 0
  },
  _ready: { opacity: 1 },
  _button: {
    display: 'flex',
    position: 'absolute',
    right: 'var(--s2)',
    bottom: 'var(--s2)',
    padding: 'var(--s2)',
    color: $.muted,
    edge: true,
    ':hover': { color: $.fg }
  }
}));

function NotFound() {
  const { path } = Router.get();

  return (
    <div>
      <h1>404</h1>
      <p>
        No example matches <code>{path}</code>.
      </p>
    </div>
  );
}

style(NotFound, { padding: '4rem 2rem', textAlign: 'center' });

render(<Shell />, document.getElementById('root')!);
