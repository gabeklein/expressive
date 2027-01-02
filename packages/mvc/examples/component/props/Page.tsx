import App from './App';

export default () => (
  <div className="container">
    <h1>Props</h1>
    <p>
      Every state field is an optional JSX prop, reapplied on each render - so
      whoever passes one owns it. <code>unit</code> is declared on{' '}
      <code>render</code> instead, which keeps it out of state and makes it
      required.
    </p>
    <p>
      CPU takes its value from above, so its own buttons hold only until the
      preset is reapplied. Disk keeps its own, seeded once by <code>is</code> at
      construction.
    </p>
    <App />
  </div>
);
