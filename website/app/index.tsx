import { Route } from '@expressive/dev';
import type { Component } from '@expressive/mvc';

import { Stats } from './community';
import { Header } from './header';
import { NotFound } from './not-found';
import './theme.css';

const Home = () => import('./home');

/** Without the slash a static host adds to a folder. */
const trim = (path: string) => path.replace(/(.)\/$/, '$1');
const inDocs = (path: string) => /^\/docs(\/|$)/.test(path);

export default class Site extends Route {
  stats = new Stats();

  protected new() {
    const { router } = this;
    let shown = '';
    let traveled = false;

    this.get(() => {
      const travel = () => (traveled = true);

      addEventListener('popstate', travel);
      return () => removeEventListener('popstate', travel);
    });

    this.get(() =>
      router.get(({ navigating, path }) => {
        if (navigating) return;

        const last = shown;

        shown = trim(path);

        /** The docs place their own pages. */
        if (
          last &&
          last != shown &&
          !traveled &&
          !(inDocs(last) && inDocs(shown))
        )
          scrollTo(0, 0);

        traveled = false;
      })
    );
  }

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
