import type { Op } from './markdown';

/** From the page. `page` is the id its text was marked with. */
export type Ask =
  | { do: 'hello'; pages: string[] }
  | { do: 'apply'; page: string; op: Op }
  | { do: 'travel'; page: string; to: number }
  /** Takes out paragraphs left empty. */
  | { do: 'tidy' }
  | { do: 'save' }
  | { do: 'discard'; page: string };

export interface Reply {
  rid: number;
  /** Why it was refused, or `stale` if the page has changed since. */
  error?: string;
  /** The page's id now. */
  page?: string;
  /** Where the caret goes, if paragraphs were split or joined. */
  caret?: { block: number; offset: number };
  /** What was typed as the file has it, which can't end in a space everywhere. */
  text?: string;
}

/** The same runs and blocks in the next version of a page. */
export interface Moved {
  from: string;
  to: string;
  runs: [number, number][];
  blocks: [number, number][];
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
