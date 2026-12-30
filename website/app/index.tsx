import { Route } from '@expressive/web';
import { Model, get, type Component } from '@expressive/mvc';

import { Stats } from './community';
import { Header } from './header';
import { NotFound } from './not-found';
import { framing, trim } from './sections';
import './theme.css';

const Home = () => import('./home');

/** Names an entry of the browser's history, where it has the Navigation API. */
const entry = () =>
  (window as { navigation?: { currentEntry?: { key: string } } }).navigation
    ?.currentEntry?.key;

/** Puts a page at the top, or on Back where it was left. A section does so between its own docs. */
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

        const within = framing(last) && framing(last) == framing(shown);

        if (last && last != shown && !within && !hash) place(back ?? 0);

        traveled = false;
      })
    );
  }
}

export default class Site extends Route {
  stats = new Stats();
  scroll = new Scroll();

  Layout({ children }: { children?: Component.Node }) {
    const { path } = this.router;

    return (
      <>
        <link rel="canonical" href={`https://expressive.dev${trim(path)}`} />
        {!framing(path) && <Header />}
        {children}
      </>
    );
  }

  Index() {
    return <Home />;
  }

  Default() {
    return <NotFound />;
  }
}
