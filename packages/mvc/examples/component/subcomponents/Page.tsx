import App from './App';

export default () => (
  <div className="container">
    <h1>Subcomponents</h1>
    <p>
      <code>Picker</code> owns the data and the selection logic; its PascalCase
      methods are seams a subclass overrides to change only how things look.
    </p>
    <p>
      Fruit replaces <code>Item</code> alone and inherits the rest. Color
      replaces <code>Summary</code> too, adding a readout.
    </p>
    <App />
  </div>
);
