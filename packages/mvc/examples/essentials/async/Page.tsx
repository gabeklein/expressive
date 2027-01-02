import App from './App';

export default () => (
  <div className="container">
    <h1>Async</h1>
    <p>
      <code>Control</code> is a Model holding the countdown and the request;{' '}
      <code>Bomb</code> only presents them.{' '}
      <code>{'<Component for={Control}>'}</code> provides the instance, and{' '}
      <code>Control.get()</code> reads it.
    </p>
    <p>
      Async methods assign to <code>this</code> when the data arrives. The timer
      starts in an effect, so it waits for mount, and the function the effect
      returns clears it.
    </p>
    <App />
  </div>
);
