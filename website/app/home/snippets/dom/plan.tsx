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
  _pick: {
    borderRadius: 99,
    ":hover": { background: "rgb(128 128 128 / 0.15)" }
  },
  _on: { color: "white", background: "rebeccapurple" }
});
