import { Component } from "@expressive/mvc";
import { style } from "@expressive/web";

export class Plan extends Component {
  yearly = false;

  render() {
    const { is, yearly } = this;

    return (
      <section>
        <button _pick _on={!yearly} onClick={() => (is.yearly = false)}>
          Monthly
        </button>
        <button _pick _on={yearly} onClick={() => (is.yearly = true)}>
          Yearly
        </button>
        <strong>{yearly ? "$90" : "$9"}</strong>
      </section>
    );
  }
}

style(Plan, {
  display: "flex",
  alignItems: "center",
  gap: "8px",
  _pick: {
    padding: "6px 14px",
    border: "0",
    borderRadius: "99px",
    background: "none",
    ":hover": { background: "rgb(128 128 128 / 0.15)" }
  },
  _on: { color: "white", background: "rebeccapurple" },
  _strong: { marginLeft: "auto", fontSize: "1.5rem" }
});
