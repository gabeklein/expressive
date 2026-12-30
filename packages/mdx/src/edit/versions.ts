import { existsSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { relative, sep } from 'node:path';

import { BLANK, clean } from './blank';
import {
  apply,
  flatsOf,
  Refused,
  type Applied,
  type Op,
  type Tag
} from './markdown';
import { insert } from './insert';
import { match, merge } from './merge';
import { restructure, type Restructured } from './paragraphs';
import type { Compared, Moved, Status, Version as Entry } from './protocol';
import type { Ranges } from './ranges';

/** The dev server, as a page's versions need it. */
export interface Host {
  root: string;
  read(source: string, file: string): Promise<Ranges | undefined>;
  tell(event: 'moved', data: Moved): void;
  tell(event: 'status', data: Status): void;
  tell(event: 'compared', data: Compared | null): void;
  /** Renders the page again from its current version. */
  reload(file: string): Promise<void>;
}

type Pairs = [number, number][];

interface Version extends Entry {
  source: string;
  /** How many of the changes made elsewhere are in it. */
  seen: number;
  /** Set by typing, so that more of it in the same place adds to this version. */
  typed?: { block: number; time: number };
}

const PAUSE = 1500;
const TAGS: Record<Tag, string> = {
  strong: 'Bold',
  em: 'Italic',
  del: 'Strikethrough',
  code: 'Code',
  a: 'Link'
};
const LABELS = {
  text: 'Typing',
  replace: 'Typing',
  split: 'New paragraph',
  join: 'Joined paragraphs',
  insert: 'New block'
};

const labelOf = (op: Op) =>
  op.type == 'format' ? TAGS[op.tag] : LABELS[op.type];

const runsIn = ({ blocks }: Ranges, block: number) =>
  blocks[block]!.pieces.flatMap((x) => x.run ?? []);

/** What a page's file has been since it was opened, the version shown and what is on disk. */
export class Versions {
  private all: Version[];
  private at = 0;
  private conflict = false;
  private elsewhere: { from: string; to: string }[] = [];
  /** What `page` was read from. */
  private shown: string;
  /** When the file was last read or written. */
  private written = Date.now();
  private ids: Set<string>;

  constructor(
    public host: Host,
    readonly file: string,
    private disk: string,
    public page: Ranges
  ) {
    this.all = [
      { source: disk, seen: 0, label: 'Page opened', time: Date.now() }
    ];
    this.shown = disk;
    this.ids = new Set([page.id]);
  }

  get source() {
    return this.all[this.at]!.source;
  }

  get isSaved() {
    return clean(this.source) == this.disk;
  }

  get status(): Status {
    const { all, at, conflict, disk, host, isSaved, file, page } = this;

    return {
      page: page.id,
      file: relative(host.root, file).replaceAll('\\', '/'),
      versions: all.map(({ label, time }) => ({ label, time })),
      at,
      saved: isSaved ? at : all.findLastIndex((x) => clean(x.source) == disk),
      conflict
    };
  }

  /** Its versions as they would be saved, and the file as it is. */
  get history() {
    const { all, disk, written } = this;

    return {
      versions: all.map(({ label, time, source }) => ({
        label,
        time,
        source: clean(source)
      })),
      disk: { source: disk, time: written }
    };
  }

  /** Whether an id is this page's, now or before. */
  has(id: string) {
    return this.ids.has(id);
  }

  async change(op: Op) {
    const { source: before, page, host, file } = this;
    const read = (source: string) => host.read(source, file);
    const next: Applied & Partial<Restructured> =
      op.type == 'split' || op.type == 'join'
        ? await restructure(op, page, before, read)
        : op.type == 'insert'
          ? await insert(op, page, before, read)
          : await apply(op, page, before, read);

    if (next.source != before) {
      const { block, source } = next;
      const isTyping = op.type == 'text' || op.type == 'replace';
      const time = Date.now();
      const typed = isTyping ? { block, time } : undefined;
      const { seen, typed: last } = this.all[this.at]!;
      const goesOn =
        typed &&
        last?.block == block &&
        time - last.time < PAUSE &&
        !this.isSaved;

      this.add(
        { source, seen, typed, time, label: labelOf(op) },
        this.at + (goesOn ? 0 : 1)
      );
      await this.check();
      this.show(next.page, next.blocks ?? this.pairs(next.page), op);
      await host.reload(file);
    }

    return { caret: next.caret, text: next.text };
  }

  async travel(to: number) {
    if (to == this.at) return;

    const version = this.all[to];
    const page = version && (await this.read(version.source));

    if (!page) throw new Refused("That version can't be shown.");

    this.at = to;
    await this.check();
    this.show(page, this.nearest(page));
    await this.host.reload(this.file);
  }

  async tidy() {
    const { source: before, all, at } = this;
    const next = before.includes(BLANK) && (await this.cleaned());

    if (!next) return;

    this.all = all.with(at, {
      ...all[at]!,
      source: next.source,
      typed: undefined
    });

    if (at && at == all.length - 1 && all[at - 1]!.source == next.source)
      this.all = all.slice(0, this.at--);

    this.show(next.page, this.nearest(next.page));
    await this.host.reload(this.file);
  }

  async save() {
    const { file, host } = this;
    const { file: name } = this.status;

    if (this.isSaved) return;
    if (!existsSync(file))
      throw new Refused(`${name} was deleted - restore it to save this.`);

    if (!realpathSync(file).startsWith(realpathSync(host.root) + sep))
      throw new Refused('The file is outside the project.');

    if (readFileSync(file, 'utf8') == this.disk && (await this.catchUp()))
      await host.reload(file);

    if (this.conflict || readFileSync(file, 'utf8') != this.disk)
      throw new Refused(
        `${name} also changed on disk, in the same place - discard, or undo your change.`
      );

    const source = clean(this.source);

    if (source != this.source && !(await this.cleaned()))
      throw new Refused(
        "There is an empty paragraph here that can't be left out - type in it, or undo it."
      );

    if (source != this.disk) writeFileSync(file, source);
    this.disk = source;
    this.written = Date.now();
    host.tell('status', this.status);
  }

  /** Goes back to what is on disk, as a version that can be undone. */
  async discard() {
    const { source: before, disk, host, file } = this;

    if (before == disk) return;

    const page = await this.read(disk);

    this.add({
      source: disk,
      seen: this.elsewhere.length,
      label: 'Discarded',
      time: Date.now()
    });
    this.conflict = false;

    if (page) this.show(page);
    else host.tell('status', this.status);

    await host.reload(file);
  }

  /** Takes in what another program wrote, and tells whether the page is different for it. */
  async wrote(disk: string) {
    if (disk == this.disk) return false;

    const { all, elsewhere } = this;
    const last = elsewhere.at(-1);

    if (last?.to == this.disk && all.every((x) => x.seen < elsewhere.length))
      last.to = disk;
    else elsewhere.push({ from: this.disk, to: disk });

    this.disk = disk;
    this.written = Date.now();

    const isChanged = await this.catchUp();

    this.host.tell('status', this.status);

    return isChanged;
  }

  /** Adds a version with what changed elsewhere, after any that were undone. */
  private async catchUp() {
    const { all, at, elsewhere, source: before } = this;
    const next = await this.merged();

    this.conflict = !next;

    if (!next) return false;

    const seen = elsewhere.length;

    if (next.source == before) {
      this.all = all.with(at, { ...all[at]!, seen });
      return false;
    }

    this.add(
      {
        source: next.source,
        seen,
        label: 'Changed on disk',
        time: Date.now()
      },
      all.length
    );
    if (next.page) this.show(next.page);

    return true;
  }

  private async check() {
    this.conflict = !(await this.merged());
  }

  /** The version shown with what changed elsewhere since, unless they conflict. */
  private async merged() {
    const { all, at, disk, elsewhere, isSaved, page } = this;
    let source: string | undefined = this.source;
    const missed = elsewhere.slice(all[at]!.seen);

    if (isSaved || !missed.length) return { source, page };

    for (const { from, to } of missed) {
      source = clean(source) == from ? to : await merge(source, from, to);

      if (source == undefined) return;
    }

    const found = await this.read(source);

    if (found || source == disk) return { source, page: found };
  }

  private read(source: string) {
    return this.host.read(source, this.file).catch(() => undefined);
  }

  private add(version: Version, at = this.at + 1) {
    this.all = [...this.all.slice(0, at), version];
    this.at = at;
  }

  /** The page without its empty paragraphs, if only they would go. */
  private async cleaned() {
    const { page, shown } = this;
    const source = clean(shown);
    const found = await this.read(source);
    const wanted = flatsOf(page, shown).filter((x) => !x.includes(BLANK));

    if (found && flatsOf(found, source).join('\n') == wanted.join('\n'))
      return { source, page: found };
  }

  /** Where each block went: the same text, or as many in a row between those. */
  private pairs(page: Ranges): Pairs {
    const [from, to] = [
      flatsOf(this.page, this.shown),
      flatsOf(page, this.source)
    ];
    const same = [...match(from, to), [from.length, to.length] as const];
    let [a, b] = [0, 0];

    return same.flatMap(([x, y]) => {
      const pairs: Pairs =
        x - a == y - b ? from.slice(a, x).map((_, i) => [a + i, b + i]) : [];

      if (x < from.length) pairs.push([x, y]);
      [a, b] = [x + 1, y + 1];

      return pairs;
    });
  }

  /** Where each block went, or the one nearest where it was. */
  private nearest(page: Ranges): Pairs {
    const kept = new Map(this.pairs(page));
    let last = 0;

    return this.page.blocks.map((_, i) => [i, (last = kept.get(i) ?? last)]);
  }

  /** Shows a page's current version, telling it where its text went. */
  private show(page: Ranges, blocks = this.pairs(page), op?: Op) {
    const { host, page: old } = this;
    const runs = blocks.flatMap(([a, b]): Pairs => {
      const [from, to] = [runsIn(old, a), runsIn(page, b)];
      const isKept =
        from.length == to.length &&
        from.every((x, i) => {
          const isTyped = op?.type == 'text' && op.run == x;
          const { text } = isTyped ? op : old.runs[x]!;

          return text.trim() == page.runs[to[i]!]!.text.trim();
        });

      return isKept ? from.map((x, i) => [x, to[i]!]) : [];
    });

    const kept = new Map(this.pairs(page));
    const lost = blocks.flatMap(([a]) => (kept.has(a) ? [] : a));

    this.page = page;
    this.shown = this.source;
    this.ids.add(page.id);
    if (page.id != old.id)
      host.tell('moved', { from: old.id, to: page.id, runs, blocks, lost });
    host.tell('status', this.status);
  }
}
