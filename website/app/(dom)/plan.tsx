import { Component } from "@expressive/mvc";
import { Css } from "@expressive/web";

const style = Css.use();

export class Plans extends Component {
  yearly = false;

  render() {
    return <Plan yearly={this.yearly} pick={(yearly) => (this.yearly = yearly)} />;
  }
}

interface Props {
  yearly: boolean;
  pick: (yearly: boolean) => void;
}

function Plan({ yearly, pick }: Props) {
  return (
    <section>
      <button _pick _on={!yearly} onClick={() => pick(false)}>
        Monthly
      </button>
      <button _pick _on={yearly} onClick={() => pick(true)}>
        Yearly
      </button>
      <strong>{yearly ? "$90" : "$9"}</strong>
    </section>
  );
}

style(Plan, {
  display: "flex",
  alignItems: "center",
  gap: 8,
  _pick: {
    padding: [6, 14],
    border: 0,
    borderRadius: 99,
    background: "none",
    ":hover": { background: "rgb(128 128 128 / 0.15)" }
  },
  _on: { color: "white", background: "rebeccapurple" },
  _strong: { marginLeft: "auto", fontSize: 24 }
});
