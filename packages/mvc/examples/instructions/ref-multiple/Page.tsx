import App from './App';

export default () => (
  <div className="container">
    <h1>Ref Proxy</h1>
    <p>
      <code>ref(this)</code> makes one handle per field, keyed by name. Given a
      factory, each key maps to whatever it returns - here the props for that
      field's input. Add <code>presence = 20</code> to <code>Bands</code> and a
      fifth fader appears, wired.
    </p>
    <p>
      The buttons use the plain form: <code>refs[band].current</code> reads and
      writes a field by name. Only <code>value</code> stays in{' '}
      <code>render</code>, since that read is the subscription.
    </p>
    <App />
  </div>
);
