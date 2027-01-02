const Plan = ({ yearly }: { yearly: boolean }) => (
  <div>
    <b _on={!yearly}>Monthly</b>
    <b _on={yearly}>Yearly</b>
  </div>
);

style(Plan, {
  display: 'flex',
  _b: { padding: [6, 14], borderRadius: 99 },
  _on: { color: 'white', background: 'rebeccapurple' }
});
