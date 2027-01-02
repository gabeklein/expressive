import './App.css';

import { Picker } from './Picker';

export default () => (
  <div className="container">
    <h1>Subcomponents</h1>
    <p>
      Picker owns the data and the selection logic; its PascalCase methods are
      seams a subclass overrides to change only how things look. Fruit replaces{' '}
      <code>Item</code> alone and inherits the rest. Color replaces{' '}
      <code>Summary</code> too, adding a readout Fruit has no use for.
    </p>
    <div className="pair">
      <FruitPicker />
      <PalettePicker />
    </div>
  </div>
);

class FruitPicker extends Picker {
  name = 'Fruit';
  names = ['Apple', 'Banana', 'Cherry'];

  protected Item({ index }: { index: number }) {
    const { names, selected } = this;

    return (
      <>
        {index === selected ? '🍎 ' : '🍏 '}
        {names[index]}
      </>
    );
  }
}

class PalettePicker extends Picker {
  name = 'Color';
  className = 'palette';

  colors: Record<string, string> = {
    Coral: '#ff6f61',
    Sky: '#4dabf7',
    Mint: '#51cf66'
  };

  names = Object.keys(this.colors);

  protected Item({ index }: { index: number }) {
    const { names, colors } = this;

    return <span className="swatch" style={{ background: colors[names[index]] }} />;
  }

  protected Summary() {
    const { names, colors, selected } = this;
    const name = names[selected];

    return (
      <small>
        {name} <code>{colors[name]}</code>
      </small>
    );
  }
}
