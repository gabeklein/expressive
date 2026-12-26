import { Component } from '@expressive/mvc';
import {
  childrenOf,
  isElement,
  propsOf,
  typeOf
} from '@expressive/dev/jsx-runtime';

import { Jump } from './elements';
import { style } from './theme';

/**
 * Blocks shown one at a time, each under a tab named in `labels` - a `<div>` holds several as one.
 *
 * What is around it may pad the row of tabs with `--mdx-tabs`.
 */
export class Tabs extends Component {
  labels: string[] = [];
  /** Index of the tab shown. */
  active = 0;

  /** Arrow keys move between tabs, as a tablist's do. */
  protected move(event: KeyboardEvent & { currentTarget: HTMLElement }) {
    const step = { ArrowLeft: -1, ArrowRight: 1 }[event.key];

    if (!step) return;

    const { length } = this.labels;

    this.active = (this.active + step + length) % length;
    (event.currentTarget.children[this.active] as HTMLElement).focus();
  }

  render() {
    const { active, is, labels, move, props } = this;
    const panels = childrenOf(props.children).filter(isElement);

    return (
      <div _tabs>
        <div role="tablist" onKeyDown={move} _bar>
          {labels.map((label, i) => (
            <button
              key={i}
              type="button"
              role="tab"
              tabIndex={i == active ? 0 : -1}
              aria-selected={i == active}
              onClick={() => (is.active = i)}
              _tab
              _selected={i == active}>
              {label}
            </button>
          ))}
        </div>
        {panels.map((panel, i) => (
          <div
            key={i}
            role="tabpanel"
            aria-label={labels[i]}
            hidden={i != active}>
            {panel}
          </div>
        ))}
      </div>
    );
  }
}

style(Tabs, ($) => ({
  _tabs: { margin: [$.gap, 0] },
  _bar: {
    display: 'flex',
    alignItems: 'center',
    gap: 4,
    overflowX: 'auto',
    padding: 'var(--mdx-tabs, 0)'
  },
  _tab: {
    bare: true,
    padding: [4, 10],
    borderRadius: 99,
    fontSize: '0.8rem',
    color: $.soft,
    whiteSpace: 'nowrap',
    ':hover': { color: $.ink }
  },
  _selected: { background: $.fill, color: $.ink }
}));

/** A grid of `Card`s, two across where there is room. */
export function Cards({ children }: { children?: Component.Node }) {
  return <div>{children}</div>;
}

style(Cards, ($) => ({
  display: 'grid',
  gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 240px), 1fr))',
  gap: 12,
  margin: [$.gap, 0]
}));

/** A link with a title, over its `description` or children. */
export function Card({
  title,
  href,
  description,
  children
}: {
  title: string;
  href: string;
  description?: string;
  children?: Component.Node;
}) {
  return (
    <Jump href={href} _card>
      <strong>{title}</strong>
      <div _about>
        {description}
        {children}
      </div>
    </Jump>
  );
}

style(Card, ($) => ({
  _card: {
    display: 'grid',
    alignContent: 'start',
    gap: 4,
    padding: 16,
    fontSize: '0.875rem',
    lineHeight: '20px',
    color: $.ink,
    textDecoration: 'none',
    background: $.raised,
    edge: true,
    borderRadius: $.radius,
    ':hover': { background: $.fill }
  },
  _strong: { fontWeight: 500 },
  _about: { color: $.soft }
}));

const KINDS = {
  note: ['Note', 'light-dark(#2563c9, #7db4ff)'],
  tip: ['Tip', 'light-dark(#16803c, #6bd68b)'],
  important: ['Important', 'light-dark(#7a45d6, #bd9bff)'],
  warning: ['Warning', 'light-dark(#96640a, #e5b454)'],
  caution: ['Caution', 'light-dark(#c42b32, #ff8f8f)']
};

/**
 * A remark set apart from the text, named for its `type` or by a `title`. An unknown type is a note.
 *
 * GitHub's `> [!NOTE]` renders as one, for each of its five types.
 */
export function Callout({
  type = 'note',
  title,
  children
}: {
  type?: keyof typeof KINDS;
  title?: string;
  children?: Component.Node;
}) {
  const [name, color] = KINDS[type] ?? KINDS.note;

  return (
    <div role="note" style={{ '--mdx-callout': color }} _callout>
      <strong>{title ?? name}</strong>
      <div _body>{children}</div>
    </div>
  );
}

style(Callout, ($) => ({
  _callout: {
    margin: [$.gap, 0],
    padding: [14, 16],
    background: 'color-mix(in oklab, var(--mdx-callout) 7%, transparent)',
    border: [
      '1px',
      'solid',
      'color-mix(in oklab, var(--mdx-callout) 28%, transparent)'
    ],
    borderRadius: $.radius
  },
  _strong: {
    display: 'block',
    fontSize: '0.875rem',
    lineHeight: '20px',
    fontWeight: 600,
    color: 'var(--mdx-callout)'
  },
  _body: { $gap: '8px' }
}));

/** Content under headings as numbered steps, one for each heading like the first. */
export function Steps({ children }: { children?: Component.Node }) {
  const nodes = childrenOf(children);
  const heading = nodes.find((node) => isElement(node) && propsOf(node).id);
  const steps: Component.Node[][] = [[]];

  for (const node of nodes) {
    if (heading && isElement(node) && typeOf(node) == typeOf(heading))
      steps.push([]);
    steps.at(-1)!.push(node);
  }

  const [before, ...rest] = steps;

  return (
    <>
      {before}
      {heading && (
        <ol>
          {rest.map((step, i) => (
            <li key={i}>{step}</li>
          ))}
        </ol>
      )}
    </>
  );
}

style(Steps, ($) => ({
  _ol: {
    listStyle: 'none',
    margin: [$.gap, 0],
    padding: 0,
    counterReset: 'step'
  },
  _li: {
    position: 'relative',
    counterIncrement: 'step',
    margin: 0,
    paddingInlineStart: 44,
    '::before': {
      content: 'counter(step)',
      position: 'absolute',
      insetInlineStart: 0,
      top: 0,
      display: 'grid',
      placeItems: 'center',
      width: 27,
      height: 27,
      fontSize: '0.8rem',
      fontWeight: 600,
      color: $.ink,
      background: $.fill,
      borderRadius: 99
    },
    ':not(:last-child)::after': {
      content: "''",
      position: 'absolute',
      insetInlineStart: 13,
      top: 35,
      bottom: -24,
      borderInlineStart: ['1px', 'solid', $.line]
    }
  }
}));
