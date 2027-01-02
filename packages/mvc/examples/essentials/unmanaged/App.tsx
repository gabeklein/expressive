import './App.css';

import Button from '@common/Button';
import { Component } from '@expressive/mvc';

export default class Draft extends Component {
  text = '';
  saved = '';
  delay = 600;

  _timer?: ReturnType<typeof setTimeout>;

  get status() {
    const { text, saved } = this;

    if (text !== saved) return 'Unsaved changes';

    return saved ? 'Saved' : 'Nothing to save';
  }

  protected new() {
    this.get((current) => {
      const { text, saved, is } = current;

      clearTimeout(current._timer);

      if (text !== saved)
        current._timer = setTimeout(this.save, is.delay);

      return () => clearTimeout(current._timer);
    });
  }

  save() {
    clearTimeout(this._timer);
    this.saved = this.text;
  }

  render() {
    const { text, saved, delay, status } = this;

    return (
      <div className="draft">
        <textarea
          aria-label="Draft"
          value={text}
          onInput={(e) => (this.text = e.currentTarget.value)}
        />
        <label>
          Delay: {delay}ms
          <input
            type="range"
            min={200}
            max={2000}
            step={100}
            value={delay}
            onInput={(e) => (this.delay = +e.currentTarget.value)}
          />
        </label>
        <p className="status">{status}</p>
        <Button onClick={this.save} disabled={text === saved}>
          Save now
        </Button>
      </div>
    );
  }
}
