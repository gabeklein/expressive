import './App.css';

import { Component, def, Model, set } from '@expressive/mvc';

export default () => (
  <div className="meters">
    <Meter />
    <Loud />
    <Mixed />
  </div>
);

function peaking(value: number) {
  return def<number>((key, self: Meter, state) => {
    const record = (next: number) => {
      self.peak = Math.max(self.peak, next);
    };

    record(key in state ? state[key] : value);

    return { value, set: record };
  });
}

class Meter extends Component {
  label = 'Meter';
  peak = 0;
  level = peaking(2);

  constructor(...args: Model.Args) {
    super(...args);
    def(this);
  }

  change(by: number) {
    this.level += by;
  }

  render() {
    const { label, level, peak, change } = this;

    return (
      <section aria-label={label}>
        <b>{label}</b>
        <output>{level}</output>
        <small>peak {peak}</small>
        <div>
          <button onClick={() => change(-1)}>−</button>
          <button onClick={() => change(1)}>+</button>
        </div>
      </section>
    );
  }
}

class Loud extends Meter {
  label = 'Loud';
  level = 8;
}

class Mixed extends Meter {
  label = 'Mixed';
  voice = 3;
  music = 4;
  level = set((self: this) => self.voice + self.music);

  change(by: number) {
    this.voice += by;
  }
}
