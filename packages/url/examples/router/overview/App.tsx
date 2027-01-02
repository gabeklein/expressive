import './App.css';

import type { Component } from '@expressive/mvc';
import { Link, Route, Router } from '@expressive/url';

export default () => (
  <Router>
    <Route as={Frame}>
      <Route as={Home} />
      <Route to="about" as={About} />
      <Route to="user/new" as={NewUser} />
      <Route to="user/:name" as={User} />
      <Route none as={NotFound} />
    </Route>
  </Router>
);

const Frame = (props: { children?: Component.Node }) => (
  <>
    <nav className="nav">
      <Link to="/">Home</Link>
      <Link to="/about">About</Link>
      <Link to="/user/new">New user</Link>
      <Link to="/user/ada">User</Link>
      <Link to="/missing">Missing</Link>
    </nav>
    <div className="view">{props.children}</div>
  </>
);

const Home = () => <p>Welcome. Pick a link - navigation is in-memory here.</p>;

const About = () => <p>Each view is its own component, matched by its Route.</p>;

const NewUser = () => <p>Create a user.</p>;

const NotFound = () => <p>No page matches this URL.</p>;

const User = () => {
  const { match } = Route.get();

  return (
    <p>
      Param <code>name</code> = <b>{match?.name}</b>
    </p>
  );
};
