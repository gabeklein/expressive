import App from './App';

export default () => (
  <div className="container">
    <h1>Wizard</h1>
    <p>
      Steps are sibling routes, not a counter. Each entry guard names the first
      missing step, so direct navigation, Back and Continue obey the same rules.
    </p>
    <p>
      The parent Route exposes its children in order and which one is active, so
      progress and controls derive from the route tree.
    </p>
    <App />
  </div>
);
