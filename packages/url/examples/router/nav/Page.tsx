import App from './App';

export default () => (
  <div className="container">
    <h1>Navigation</h1>
    <p>
      <code>NavLinks</code> renders the menu from the route tree itself, so what
      matches and what is listed cannot drift. Override <code>List</code>,{' '}
      <code>Item</code> and <code>Group</code> to say how each layer looks; a
      scope with no page of its own arrives as a group.
    </p>
    <p>
      A <code>Link</code> that reads <code>active</code> subscribes to
      navigation, so an active tab is just a subclass that renders its own
      anchor.
    </p>
    <App />
  </div>
);
