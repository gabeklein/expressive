import { Component, set } from '@expressive/mvc';

export class Picker extends Component {
  name = '';
  names = [] as string[];
  selected = 0;

  className = set(() => this.name.toLowerCase());

  choose(index: number) {
    this.selected = index;
  }

  render() {
    const { name, names, selected, className, choose } = this;

    return (
      <div className={`pane picker ${className}`}>
        {name && <h2>Choose {name}</h2>}
        <ul>
          {names.map((item, i) => (
            <li
              key={item}
              className={i === selected ? 'active' : ''}
              onClick={() => choose(i)}>
              <this.Item index={i} />
            </li>
          ))}
        </ul>
        <this.Summary />
      </div>
    );
  }

  protected Item({ index }: { index: number }) {
    return <>{this.names[index]}</>;
  }

  protected Summary() {
    const { names, selected } = this;

    return <small>Selected: {names[selected]}</small>;
  }
}
