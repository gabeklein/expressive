import './App.css';
import type { Component } from '@expressive/mvc';

import { Link, Route, Router } from '@expressive/url';

class Museum extends Router {
  deferred = true;

  toggle() {
    this.deferred = !this.deferred;
  }

  protected navigate(work: () => void) {
    if (this.deferred) return super.navigate(work);

    work();
    return Promise.resolve();
  }
}

const unlock = async () => {
  await new Promise((resolve) => setTimeout(resolve, 700));
};

export default () => (
  <Museum>
    <Route as={Frame}>
      <Route as={Foyer} />
      <Route to="paintings" label="Paintings" meta={{ tone: 'rose' }} as={Wing} redirect={unlock} fallback={<Opening />} />
      <Route to="sculpture" label="Sculpture" meta={{ tone: 'gold' }} as={Wing} redirect={unlock} fallback={<Opening />} />
      <Route to="archives" label="Archives" meta={{ tone: 'teal' }} as={Wing} redirect={unlock} fallback={<Opening />} />
    </Route>
  </Museum>
);

const Frame = (props: { children?: Component.Node }) => (
  <>
    <Address />
    <Progress />
    <nav className="nav">
      <Link to="/">Foyer</Link>
      <Link to="/paintings">Paintings</Link>
      <Link to="/sculpture">Sculpture</Link>
      <Link to="/archives">Archives</Link>
    </nav>
    <div className="view">{props.children}</div>
    <Deferral />
  </>
);

const Address = () => {
  const { path } = Museum.get();

  return <code className="address">museum.example{path}</code>;
};

const Progress = () => (
  <div className="bar" data-busy={Museum.get().navigating || undefined} />
);

const Deferral = () => {
  const { deferred, toggle } = Museum.get();

  return (
    <label className="mode">
      <input type="checkbox" checked={deferred} onChange={toggle} />
      hold the screen while the next page loads (default)
    </label>
  );
};

const Foyer = () => (
  <section className="room">
    <h2>Foyer</h2>
    <p>Pick a wing. Each one is behind a slow door.</p>
  </section>
);

const Wing = () => {
  const { label, meta } = Route.get();

  return (
    <section className={`room ${meta!.tone}`}>
      <h2>{label}</h2>
      <p>The {label!.toLowerCase()} wing, fully loaded.</p>
    </section>
  );
};

const Opening = () => <p className="gate">unlocking…</p>;
