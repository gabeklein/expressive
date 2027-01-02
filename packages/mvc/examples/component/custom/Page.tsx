import App from './App';

export default () => (
  <div className="container">
    <h1>Custom Control</h1>
    <p>
      Drag the arc, or focus it and use the arrow keys. The arc, the slider and
      the input are three views of one field, and none of them knows the others
      exist.
    </p>
    <p>
      <code>Arc</code> keeps pointer capture, keyboard stepping and geometry to
      itself. It reads the <code>Scale</code> above it and writes through{' '}
      <code>to()</code>, so it works under any <code>Scale</code>.
    </p>
    <App />
  </div>
);
