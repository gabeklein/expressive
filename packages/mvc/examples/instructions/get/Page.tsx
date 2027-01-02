import App from './App';

export default () => (
  <div className="container">
    <h1>Upstream</h1>
    <p>
      <code>get(Form)</code> finds the nearest form by class, not by prop. A
      Component is in context for everything it renders, so every field inside
      finds the form, however deep it sits.
    </p>
    <p>
      With <code>false</code> the lookup is optional, and typed{' '}
      <code>Form | undefined</code>. The last field is the same class outside
      any form: it finds nothing, says so, and still works.
    </p>
    <App />
  </div>
);
