import App from './App';

export default () => (
  <div className="container">
    <h1>Headless</h1>
    <p>
      A Component without <code>render()</code> draws nothing and passes its
      children through. It still owns a lifecycle, provides itself as context,
      and hosts the suspense and error boundaries for everything inside it.
    </p>
    <p>
      Same <code>Readout</code>, same class, two scopes - each finds the{' '}
      <code>Ticker</code> above it.
    </p>
    <App />
  </div>
);
