import App from './App';

export default () => (
  <div className="container">
    <h1>Refs</h1>
    <p>
      Drag the box. Its position is plain <code>x</code> and <code>y</code>{' '}
      state, so the box just follows the numbers.
    </p>
    <p>
      <code>ref</code> is a slot for a value outside that state - here the DOM
      node. Passing it as <code>ref</code> captures the node, and{' '}
      <code>.current</code> lets the handler measure it.
    </p>
    <App />
  </div>
);
