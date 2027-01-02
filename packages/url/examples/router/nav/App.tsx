import './App.css';

import type { Component } from '@expressive/mvc';
import { Link, NavLinks, Route, Router } from '@expressive/url';

export default () => (
  <Router>
    <Route as={Frame}>
      <Route as={Home} label="Home" />
      <Route to="guides" label="Guides">
        <Route to="start" as={Page} label="Getting started" />
        <Route to="deploy" as={Page} label="Deploying" />
      </Route>
      <Route to="reference" label="Reference">
        <Route to="api" as={Page} label="API" />
      </Route>
    </Route>
  </Router>
);

const Frame = (props: { children?: Component.Node }) => (
  <div className="layout">
    <Menu />
    <div className="view">{props.children}</div>
  </div>
);

class Menu extends NavLinks {
  List(props: { children?: Component.Node }) {
    return <nav className="menu">{props.children}</nav>;
  }

  Item(props: { path: string; label?: string; children?: Component.Node }) {
    return (
      <>
        <Tab to={props.path}>{props.label}</Tab>
        {props.children}
      </>
    );
  }

  Group(props: { label?: string; children?: Component.Node }) {
    return (
      <section className="group">
        <h4>{props.label}</h4>
        {props.children}
      </section>
    );
  }
}

class Tab extends Link {
  render() {
    const { href, active, match, go } = this;

    return (
      <a
        href={href}
        onClick={go}
        className={match ? 'tab here' : active ? 'tab near' : 'tab'}>
        {this.props.children}
      </a>
    );
  }
}

const Home = () => <p>Pick anything in the menu.</p>;

const Page = () => {
  const { label, path } = Route.get();

  return (
    <p className="page">
      <b>{label}</b>
      <code>{path}</code>
    </p>
  );
};
