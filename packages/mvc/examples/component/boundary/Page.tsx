import App from './App';

export default () => (
  <div className="container">
    <h1>Error Boundary</h1>
    <p>
      Override <code>catch()</code> and a Component becomes the boundary for
      everything it renders. <code>Boundary</code> has no <code>render()</code>{' '}
      at all; it exists to sit in the tree and catch.
    </p>
    <p>
      The first card keeps its error, so only it swaps to a fallback. The second
      declines - its <code>catch()</code> rejects, so the boundary above takes
      the whole group.
    </p>
    <App />
  </div>
);
