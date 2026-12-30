import type { Op } from './markdown';

/** From the page. `page` is the id its text was marked with. */
export type Ask =
  | { do: 'hello'; pages: string[] }
  | { do: 'apply'; page: string; op: Op }
  | { do: 'travel'; page: string; to: number }
  /** Takes out paragraphs left empty. */
  | { do: 'tidy' }
  | { do: 'save' }
  | { do: 'discard'; page: string }
  /** Shows two stops of a file as one page, or moves either while it does: the last save and the current version unless given. */
  | { do: 'compare'; file: string; from?: string; to?: string }
  /** Shows the page itself again. */
  | { do: 'close' };

export interface Reply {
  rid: number;
  /** Why it was refused, or `stale` if the page has changed since. */
  error?: string;
  /** The page's id now. */
  page?: string;
  /** Where the caret goes, if blocks were split, joined or added, and what it selects up to. */
  caret?: { block: number; offset: number; to?: number };
  /** What was typed as the file has it, which can't end in a space everywhere. */
  text?: string;
}

/** The same runs and blocks in the next version of a page. */
export interface Moved {
  from: string;
  to: string;
  runs: [number, number][];
  blocks: [number, number][];
  /** Blocks that are gone, and only sent to one nearby. */
  lost: number[];
}

export interface Version {
  /** What made it. */
  label: string;
  time: number;
}

export interface Status {
  page: string;
  file: string;
  versions: Version[];
  /** The version shown. */
  at: number;
  /** The version on disk, or -1 if it is none of these. */
  saved: number;
  conflict: boolean;
}

/** Something to compare: a commit, a version, or the last save if it is neither. */
export interface Stop extends Version {
  id: string;
  /** A commit's short name. */
  commit?: string;
}

/** Two stops of a file, shown as one page. */
export interface Compared {
  file: string;
  /** The page's id while it shows them. */
  page: string;
  /** In order of time. */
  stops: Stop[];
  from: string;
  to: string;
  /** The stop on disk. */
  saved: string;
  /** Changes marked in the page. */
  count: number;
  /** Nothing differs, even what can't be marked. */
  same: boolean;
  /** Why the page still shows what was compared before. */
  error?: string;
}
