import App from './App';

export default () => (
  <div className="container">
    <h1>Suspense</h1>
    <p>
      An async <code>set</code> factory resolves straight into its field, and
      reading it while pending suspends the render. Every Component carries a
      boundary for that, so <code>fallback</code> is all the wiring. A factory
      resolves once, so <strong>Ask again</strong> changes a <code>key</code> to
      get a fresh instance.
    </p>
    <p>
      The second card declines its boundary with{' '}
      <code>{'fallback={false}'}</code>, so <code>Panel</code> covers it.{' '}
      <code>Panel</code> must own the pending value: a boundary rebuilds what is
      inside it on retry, and state owned there would be requested again
      forever.
    </p>
    <App />
  </div>
);
