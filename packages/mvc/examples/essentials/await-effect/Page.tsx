import App from './App';

export default () => (
  <div className="container">
    <h1>Await an Effect</h1>
    <p>
      The function an effect returns can also be awaited: it stops the effect
      and yields the latest value. <code>send()</code> awaits <code>link</code>,
      which has no value until assigned - before that the await waits, after it
      resolves at once.
    </p>
    <p>
      Only an async effect yields a value. A sync effect's return stays a
      cleanup, so awaiting one resolves <code>undefined</code>.
    </p>
    <App />
  </div>
);
