import { Component } from "@expressive/mvc";
import { render } from "@expressive/dom";

export class Counter extends Component {
  count = 0;

  render() {
    const { count, is } = this;

    return (
      <button onClick={() => is.count++}>
        Clicked {count} times
      </button>
    );
  }
}

render(<Counter />, document.body);
