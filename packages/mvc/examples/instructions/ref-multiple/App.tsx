import './App.css';

import { Model, Component, ref } from '@expressive/mvc';

class Bands extends Model {
  bass = 40;
  mids = 65;
  treble = 30;
  air = 55;

  fader = ref(this, (key, bands) => {
    const band = key as Band;

    return {
      type: 'range',
      min: 0,
      max: 100,
      onInput: (event: { currentTarget: HTMLInputElement }) => {
        bands[band] = event.currentTarget.valueAsNumber;
      }
    };
  });

  refs = ref(this);
}

type Band = Exclude<Model.Field<Bands>, 'fader' | 'refs'>;

export default class Desk extends Component {
  bands = new Bands();

  nudge(by: number) {
    const { refs } = this.bands;

    for (const band of faders(this.bands))
      refs[band].current = clamp(refs[band].current + by);
  }

  flatten() {
    const { refs } = this.bands;

    for (const band of faders(this.bands)) refs[band].current = 50;
  }

  render() {
    const { bands } = this;

    return (
      <section className="desk">
        {faders(bands).map((band) => (
          <label key={band}>
            <span>{band}</span>
            <input {...bands.fader[band]} value={bands[band]} />
            <output>{bands[band]}</output>
          </label>
        ))}

        <footer>
          <button onClick={() => this.nudge(-10)}>−10 all</button>
          <button onClick={() => this.flatten()}>Flatten</button>
          <button onClick={() => this.nudge(10)}>+10 all</button>
        </footer>
      </section>
    );
  }
}

// Instruction fields such as `refs` and `fader` are non-enumerable, so a
// state's own keys are exactly its faders. Read them off `is`: the tracking proxy a render sees
// forwards property access, not enumeration.
const faders = (bands: Bands) => Object.keys(bands.is) as Band[];

const clamp = (value: number) => Math.max(0, Math.min(100, value));
