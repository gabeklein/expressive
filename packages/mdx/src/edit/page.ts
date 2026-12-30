/** The prose a page has marked, as elements. */
export const TAG = 'mdx-text';

/** Elements whose text is edited as one. */
export const BLOCK =
  'p, h1, h2, h3, h4, h5, h6, li, td, th, dt, dd, figcaption';

/** A place in a block: characters from its start, and which side of a boundary between runs. */
export interface Place {
  offset: number;
  after?: boolean;
}

export interface Spot {
  el: HTMLElement;
  offset: number;
}

export const idOf = (el: HTMLElement) => {
  const [page, run, block] = el.dataset.edit!.split(':') as [
    string,
    string,
    string
  ];
  return { page, run: Number(run), block: `${page}:${block}` };
};

export const all = () => [
  ...document.querySelectorAll<HTMLElement>(`${TAG}[data-edit]`)
];
export const nodeOf = (el: HTMLElement) =>
  [...el.childNodes].find((x) => x instanceof Text)!;
export const textOf = (el: HTMLElement) =>
  el.textContent!.replaceAll('\u00a0', ' ');

/** Spaces a browser would collapse, as ones it won't. */
export const visible = (text: string) =>
  text.replace(/^ | $/g, '\u00a0').replace(/ {2}/g, ' \u00a0');

/** The element to make editable for a block: all of its runs are in it. */
export function hostOf(runs: HTMLElement[]) {
  let host = runs[0]!.closest<HTMLElement>(BLOCK) ?? runs[0]!.parentElement!;

  while (!runs.every((el) => host.contains(el))) host = host.parentElement!;

  return host;
}

/** What is in a host but isn't the block's text: components, and nested lists. */
export function lockedIn(
  host: HTMLElement,
  runs: HTMLElement[]
): HTMLElement[] {
  return [...host.children].flatMap((el) => {
    if (!(el instanceof HTMLElement) || runs.includes(el)) return [];
    return runs.some((run) => el.contains(run)) ? lockedIn(el, runs) : [el];
  });
}

/** The place in a run nearest a point in the page, looking forward for where a range starts. */
export function spotOf(
  runs: HTMLElement[],
  node: Node,
  offset: number,
  forward: boolean
): Spot {
  const inside = runs.find((el) => el.contains(node));

  if (inside)
    return {
      el: inside,
      offset:
        node instanceof Text ? offset : offset ? inside.textContent!.length : 0
    };

  const point = document.createRange();
  point.setStart(node, offset);

  const compare = (el: HTMLElement) => point.comparePoint(el, 0);
  const next = runs.find((el) => compare(el) >= 0);
  const last = runs.findLast((el) => compare(el) < 0);

  if ((forward && next) || !last) return { el: next!, offset: 0 };

  return { el: last, offset: last.textContent!.length };
}

export function placeOf(runs: HTMLElement[], { el, offset }: Spot): Place {
  const before = runs
    .slice(0, runs.indexOf(el))
    .reduce((sum, x) => sum + x.textContent!.length, 0);

  return { offset: before + offset, after: !offset };
}

export function spotAt(runs: HTMLElement[], { offset, after }: Place): Spot {
  for (const [i, el] of runs.entries()) {
    const { length } = el.textContent!;

    if (offset < length || (offset == length && !(after && runs[i + 1])))
      return { el, offset };
    offset -= length;
  }

  const el = runs.at(-1)!;
  return { el, offset: el.textContent!.length };
}
