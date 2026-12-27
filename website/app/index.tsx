import { Route } from '@expressive/dev';
import { Model, get, type Component } from '@expressive/mvc';

import { Stats } from './community';
import { Header } from './header';
import { NotFound } from './not-found';
import './theme.css';

const Home = () => import('./home');

/** Without the slash a static host adds to a folder. */
const trim = (path: string) => path.replace(/(.)\/$/, '$1');
const inDocs = (path: string) => /^\/docs(\/|$)/.test(path);

/** Names an entry of the browser's history, where it has the Navigation API. */
const entry = () =>
  (window as { navigation?: { currentEntry?: { key: string } } }).navigation
    ?.currentEntry?.key;

/** Puts a page at the top, or on Back where it was left. The docs do so between their own pages. */
class Scroll extends Model {
  site = get(Site);

  protected new() {
    const { router } = this.site;
    const left = new Map<string | undefined, number>();
    let shown = '';
    let traveled = false;

    const place = (y: number) => {
      scrollTo(0, y);
      requestAnimationFrame(() => {
        if (scrollY != y) scrollTo(0, y);
      });
    };

    this.get(() => {
      const travel = () => (traveled = trim(location.pathname) != shown);
      const keep = () => {
        /** A page on its way out can shrink first. */
        if (!traveled && !router.is.navigating) left.set(entry(), scrollY);
      };

      addEventListener('popstate', travel);
      addEventListener('scroll', keep, { passive: true });

      return () => {
        removeEventListener('popstate', travel);
        removeEventListener('scroll', keep);
      };
    });

    this.get(() =>
      router.get(({ hash, navigating, path }) => {
        if (navigating) return;

        const last = shown;
        const back = traveled ? left.get(entry()) : undefined;
        shown = trim(path);

        const within = inDocs(last) && inDocs(shown);

        if (last && last != shown && !within && !hash) place(back ?? 0);

        traveled = false;
      })
    );
  }
}

export default class Site extends Route {
  stats = new Stats();
  scroll = new Scroll();

  protected Layout({ children }: { children?: Component.Node }) {
    const { path } = this.router;

    return (
      <>
        <link rel="canonical" href={`https://expressive.dev${trim(path)}`} />
        {!inDocs(path) && <Header />}
        {children}
      </>
    );
  }

  protected Index() {
    return <Home />;
  }

  protected Default() {
    return <NotFound />;
  }
}
