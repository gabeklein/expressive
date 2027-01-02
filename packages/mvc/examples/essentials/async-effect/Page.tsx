import App from './App';

export default () => (
  <div className="container">
    <h1>Async Effect</h1>
    <p>
      An effect that returns a promise runs one at a time. Typing during a
      lookup starts nothing - the changes queue a single re-run with the latest{' '}
      <code>query</code>, so results never arrive out of order.
    </p>
    <p>
      Destructuring <code>query</code> subscribes the effect to it. Writes to{' '}
      <code>this</code> after the <code>await</code> land on the live instance.
    </p>
    <App />
  </div>
);
