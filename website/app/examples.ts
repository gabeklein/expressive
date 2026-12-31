import { home, leaves, tree } from '@examples/tree';

export const GROUPS = tree;

/** What each example is called, backticks around code. */
export const LABELS = Object.fromEntries(
  leaves(tree).map(({ path, label }) => [path, label])
);

export const LANDING = home;

/** Paths since renamed, which published docs and skills still cite. */
export const MOVED: Record<string, string> = {
  'apps/forms': 'featured/forms',
  'apps/kanban': 'featured/kanban',
  'apps/spreadsheet': 'featured/spreadsheet',
  'apps/stopwatch': 'featured/stopwatch',
  'apps/tictactoe': 'featured/tictactoe',
  'component/dial': 'component/custom',
  'component/instances': 'component/injection'
};

export const plainly = (label: string) => label.replace(/`/g, '');
