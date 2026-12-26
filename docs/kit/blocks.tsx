import { Component } from "@expressive/mvc";
import { Link } from "@expressive/dev";
import { childrenOf } from "@expressive/dev/jsx-runtime";

import { style } from "./style";

/** Blocks shown one at a time, a tab for each. What is around it may set `--tabs-padding`. */
export class Tabs extends Component {
  labels: string[] = [];
  active = 0;

  /** Arrow keys move between tabs, as a tablist's do. */
  move(event: KeyboardEvent & { currentTarget: HTMLElement }) {
    const step = { ArrowLeft: -1, ArrowRight: 1 }[event.key];

    if (!step) return;

    const { length } = this.labels;

    this.active = (this.active + step + length) % length;
    (event.currentTarget.children[this.active] as HTMLElement).focus();
  }

  render() {
    const { active, is, labels, move, props } = this;

    return (
      <div _tabs>
        <div role="tablist" onKeyDown={move} _bar>
          {labels.map((label, i) => (
            <button key={i} type="button" role="tab" tabIndex={i == active ? 0 : -1} aria-selected={i == active} onClick={() => (is.active = i)} _tab _selected={i == active}>
              {label}
            </button>
          ))}
        </div>
        {childrenOf(props.children).map((panel, i) => <div key={i} role="tabpanel" aria-label={labels[i]} hidden={i != active} _panel>{panel}</div>)}
      </div>
    );
  }
}

style(Tabs, $ => ({
  _tabs: { margin: [$.gap, 0] },
  _bar: { row: 4, overflowX: "auto", padding: "var(--tabs-padding, 0)" },
  _tab: { bare: true, padding: [4, 10], borderRadius: 99, fontSize: "0.8rem", color: $.soft, whiteSpace: "nowrap", ":hover": { color: $.ink } },
  _selected: { background: $.fill, color: $.ink },
}));

export function Cards({ children }: { children?: Component.Node }) {
  return <div _cards>{children}</div>;
}

style(Cards, $ => ({
  _cards: { display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12, margin: [$.gap, 0], $narrow: { gridTemplateColumns: "1fr" } },
}));

export function Card({ title, href, description }: { title: string; href: string; description?: string }) {
  return (
    <Link to={href} _card>
      <strong>{title}</strong>
      <span _about>{description}</span>
    </Link>
  );
}

style(Card, $ => ({
  _card: {
    display: "grid",
    alignContent: "start",
    gap: 4,
    padding: 16,
    fontSize: "0.875rem",
    lineHeight: "20px",
    color: $.ink,
    textDecoration: "none",
    background: $.raised,
    edge: true,
    borderRadius: $.radius,
    ":hover": { background: $.fill },
  },
  _strong: { fontWeight: 500 },
  _about: { color: $.soft },
}));
