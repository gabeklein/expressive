import App from './App';

export default () => (
  <div className="container">
    <h1>Context</h1>
    <p>
      <code>{'<Component for={Shop}>'}</code> puts state in context, and
      anything inside finds it by class with <code>.get()</code>. The shop owns
      its cart, so one element provides both.
    </p>
    <p>
      Subscriptions are per field: the badge tracks <code>count</code>, the
      total tracks <code>total</code>. The shelf takes only <code>add</code>, a
      method, so it writes to the cart without subscribing to it.
    </p>
    <App />
  </div>
);
