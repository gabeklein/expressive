import './App.css';

import { Arc } from './Arc';
import { Scale } from './Scale';

export default class Manuscript extends Scale {
  value = 14;
  max = 100;

  get volume() {
    return roman(this.value);
  }

  render() {
    const { volume } = this;

    return (
      <form className="volume" onSubmit={(e) => e.preventDefault()}>
        <Arc>{volume}</Arc>

        <div className="row">
          <Slider />
          <Digits />
        </div>

        <footer>
          <small>Manuscript, Volume {volume}</small>
        </footer>
      </form>
    );
  }
}

const Slider = () => {
  const { value, min, max, to } = Scale.get();

  return (
    <input
      type="range"
      min={min}
      max={max}
      value={value}
      onInput={(e) => to(e.currentTarget.valueAsNumber)}
    />
  );
};

const Digits = () => {
  const { value, min, max, to } = Scale.get();

  return (
    <input
      type="number"
      min={min}
      max={max}
      value={value}
      onInput={(e) => to(e.currentTarget.valueAsNumber)}
    />
  );
};

const NUMERALS = [
  [100, 'C'],
  [90, 'XC'],
  [50, 'L'],
  [40, 'XL'],
  [10, 'X'],
  [9, 'IX'],
  [5, 'V'],
  [4, 'IV'],
  [1, 'I']
] as const;

function roman(value: number) {
  let out = '';

  for (const [size, glyph] of NUMERALS)
    while (value >= size) {
      out += glyph;
      value -= size;
    }

  return out;
}
