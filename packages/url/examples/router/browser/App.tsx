import './App.css';
import type { Component } from '@expressive/mvc';

import { BrowserRouter, Link, Route } from '@expressive/url';

export default () => (
  <BrowserRouter>
    <Route as={Frame}>
      <Route as={Home} />
      <Route to="projects" as={Projects}>
        <Route as={ProjectIndex} />
        <Route to=":id" as={Project} />
        <Route none as={ProjectNotFound} />
      </Route>
      <Route none as={NotFound} />
    </Route>
  </BrowserRouter>
);

const Frame = (props: { children?: Component.Node }) => {
  const { url } = BrowserRouter.get();

  return (
    <section className="browser">
      <code className="address">{url}</code>
      <nav className="nav">
        <Link to="/">Home</Link>
        <Link to="/projects">Projects</Link>
        <Link to="/projects/ada">Ada</Link>
        <Link to="/projects/ada/files">Section miss</Link>
        <Link to="/elsewhere">App miss</Link>
      </nav>
      <div className="view">{props.children}</div>
    </section>
  );
};

const Home = () => <p>Choose a destination.</p>;

const Projects = (props: { children?: Component.Node }) => (
  <section className="project">
    <b>Projects</b>
    {props.children}
  </section>
);

const ProjectIndex = () => <p>Select a project.</p>;

const Project = () => {
  const { match } = Route.get();

  if (match) return <p>Project: {match.id}</p>;
};

const ProjectNotFound = () => <p>No project page matches this URL.</p>;

const NotFound = () => <p>No application page matches this URL.</p>;
