import { Component } from '@expressive/mvc';

// A behavior-complete base: owns data and selection,
// leaves appearance to overrideable subcomponents.
class Picker extends Component {
  items = [] as string[];
  selected = 0;

  choose(index: number) {
    this.selected = index;
  }

  // A visual seam - override the look, keep the wiring.
  Item({ index }: { index: number }) {
    return <>{this.items[index]}</>;
  }

  render() {
    return (
      <ul>
        {this.items.map((item, i) => (
          <li key={item} onClick={() => this.choose(i)}>
            <this.Item index={i} />
          </li>
        ))}
      </ul>
    );
  }
}

// Subclass fills in appearance; behavior is inherited.
class FruitPicker extends Picker {
  items = ['Apple', 'Banana', 'Cherry'];

  Item({ index }: { index: number }) {
    const active = index === this.selected;
    return <>{active ? '🍎' : '🍏'} {this.items[index]}</>;
  }
}
