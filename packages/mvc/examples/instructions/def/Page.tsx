import App from './App';

export default () => (
  <div className="container">
    <h1>Custom Instruction</h1>
    <p>
      <code>def</code> is the primitive <code>set</code> and <code>get</code>{' '}
      are built on. Its factory runs at init and returns a property descriptor,
      where a <code>set</code> that returns a value rewrites each assignment.
    </p>
    <p>
      <code>clamped</code> keeps a number in range and <code>slug</code> makes
      text safe for a URL. Each is a plain function, reusable on any field.
    </p>
    <App />
  </div>
);
