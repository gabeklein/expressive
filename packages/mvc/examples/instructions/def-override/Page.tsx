import App from './App';

export default () => (
  <div className="container">
    <h1>Redeclared Instruction</h1>
    <p>
      <code>Meter</code> records a peak through its <code>level</code>{' '}
      instruction. Each subclass redeclares <code>level</code>, and{' '}
      <code>def(this)</code> in the base constructor keeps the peak working.
    </p>
    <p>
      <code>Loud</code> gives a plain default. <code>Mixed</code> computes its
      level, which <code>Meter</code> then observes.
    </p>
    <App />
  </div>
);
