import { Route } from '@expressive/web';
import { Model, get, type Component } from '@expressive/mvc';

import { Stats } from './community';
import { Header } from './header';
import { NotFound } from './not-found';
import { canonical, framing, trim } from './sections';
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

  Frame({ children }: { children?: Component.Node }) {
    const { path } = this.router;

    return (
      <html lang="en">
        <head>
          <title>Expressive MVC</title>
          <link
            rel="canonical"
            href={`https://expressive.dev${canonical(path)}`}
          />
          <link rel="icon" href="/favicon.ico" sizes="48x48 32x32 16x16" />
          <link rel="icon" type="image/svg+xml" href="/favicon.svg" />
          <link rel="apple-touch-icon" href="/brand/icon-touch.png" />
          <link rel="preconnect" href="https://fonts.googleapis.com" />
          <link
            rel="preconnect"
            href="https://fonts.gstatic.com"
            crossOrigin="anonymous"
          />
          <link
            rel="stylesheet"
            href="https://fonts.googleapis.com/css2?family=Nunito:wght@700&family=Rubik:wght@600;700&display=swap"
          />
        </head>
        <body>
          <Header />
          {children}
        </body>
      </html>
    );
  }

  Index() {
    return <Home />;
  }

  Default() {
    return <NotFound />;
  }
}
