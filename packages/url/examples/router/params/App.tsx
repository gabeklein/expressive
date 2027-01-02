import './App.css';

import { Component, get } from '@expressive/mvc';
import { Link, Route, Router } from '@expressive/url';

const PAGES = ['intro', 'install', 'api'];

let SEEN = 0;

export default () => (
  <Router>
    <Route as={Frame}>
      <Route as={Index} />
      <Route to="docs" as={Section}>
        <Route to=":page" as={Page} />
      </Route>
    </Route>
  </Router>
);

const Frame = (props: { children?: Component.Node }) => (
  <>
    <nav className="nav">
      <Link to="/">Home</Link>
      <Link to="/docs/intro">Docs</Link>
    </nav>
    <div className="view">{props.children}</div>
  </>
);

const Index = () => <p>Pick Docs above to enter a section with a param.</p>;

const Section = (props: { children?: Component.Node }) => (
  <div className="section">
    <header>docs section</header>
    {props.children}
  </div>
);

class Page extends Component {
  route = get(Route);
  instance = ++SEEN;

  render() {
    const { route, instance } = this;

    return (
      <>
        <h2>{route.match?.page}</h2>

        <div className="row">
          {PAGES.map((page) => (
            <button key={page} onClick={() => route.go({ page })}>
              {page}
            </button>
          ))}
        </div>

        <small>page instance #{instance}</small>
      </>
    );
  }
}
