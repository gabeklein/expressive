import { readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { relative, sep } from 'node:path';

import { BLANK, clean } from './blank';
import { apply, flatsOf, Refused, type Applied, type Op } from './markdown';
import { match, merge } from './merge';
import { restructure, type Restructured } from './paragraphs';
import type { Moved, Status } from './protocol';
import type { Ranges } from './ranges';

/** The dev server, as a page's versions need it. */
export interface Host {
  root: string;
  read(source: string, file: string): Promise<Ranges | undefined>;
  tell(event: 'moved', data: Moved): void;
  tell(event: 'status', data: Status): void;
  /** Renders the page again from its current version. */
  reload(file: string): Promise<void>;
}

type Pairs = [number, number][];

interface Version {
  source: string;
  /** Set by typing, so that more of it in the same place adds to this version. */
  typed?: { block: number; time: number };
}

const PAUSE = 1500;

const runsIn = ({ blocks }: Ranges, block: number) =>
  blocks[block]!.pieces.flatMap((x) => x.run ?? []);

/** What a page's file has been since it was opened, the version shown and what is on disk. */
export class Versions {
  private all: Version[];
  private at = 0;
  private conflict = false;
  /** What was on disk before it conflicted, to merge from once it can be. */
  private base?: string;
  private ids: Set<string>;

  constructor(
    private host: Host,
    readonly file: string,
    private disk: string,
    public page: Ranges
  ) {
    this.all = [{ source: disk }];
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
      count: all.length,
      at,
      saved: isSaved ? at : all.findLastIndex((x) => clean(x.source) == disk),
      conflict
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
        : await apply(op, page, before, read);

    if (next.source != before) {
      const { block, source } = next;
      const isTyping = op.type == 'text' || op.type == 'replace';
      const typed = isTyping ? { block, time: Date.now() } : undefined;
      const last = this.all[this.at]!.typed;
      const goesOn =
        typed &&
        last?.block == block &&
        typed.time - last.time < PAUSE &&
        !this.isSaved;

      this.add({ source, typed }, this.at + (goesOn ? 0 : 1));
      this.show(next.page, before, next.blocks, op);
      await host.reload(file);
    }

    return next.caret;
  }

  async travel(to: number) {
    const version = this.all[to];
    const page = version && to != this.at && (await this.read(version.source));

    if (!page) return;

    const before = this.source;

    this.at = to;
    if (this.isSaved) this.settle();
    this.show(page, before, this.nearest(page, before));
    await this.host.reload(this.file);
  }

  async tidy() {
    const { source: before, all, at } = this;
    const next = before.includes(BLANK) && (await this.cleaned());

    if (!next) return;

    this.all = all.with(at, { source: next.source });

    if (at && at == all.length - 1 && all[at - 1]!.source == next.source)
      this.all = all.slice(0, this.at--);

    this.show(next.page, before, this.nearest(next.page, before));
    await this.host.reload(this.file);
  }

  async save() {
    const { conflict, disk, file, host } = this;
    const source = clean(this.source);

    if (source == disk) return;

    if (!realpathSync(file).startsWith(realpathSync(host.root) + sep))
      throw new Refused('The file is outside the project.');

    if (source != this.source && !(await this.cleaned()))
      throw new Refused(
        "There is an empty paragraph here that can't be left out - type in it, or undo it."
      );

    if (conflict || readFileSync(file, 'utf8') != disk)
      throw new Refused(
        `${this.status.file} also changed on disk, in the same place - discard, or undo your change.`
      );

    writeFileSync(file, source);
    this.disk = source;
    host.tell('status', this.status);
  }

  /** Goes back to what is on disk, as a version that can be undone. */
  async discard() {
    const { source: before, disk, host, file } = this;

    if (before == disk) return;

    const page = await this.read(disk);

    this.add({ source: disk });
    this.settle();

    if (page) this.show(page, before);
    else host.tell('status', this.status);

    await host.reload(file);
  }

  /** Takes in what another program wrote, and tells whether the page is different for it. */
  async wrote(disk: string) {
    if (disk == this.disk) return false;

    const { source: before, isSaved, host } = this;
    const next = isSaved
      ? disk
      : await merge(before, this.base ?? this.disk, disk);
    const page = next == undefined ? undefined : await this.read(next);
    const isTaken = next != undefined && (!!page || isSaved);

    if (isTaken) this.settle();
    else {
      this.base ??= this.disk;
      this.conflict = true;
    }

    this.disk = disk;

    const isChanged = isTaken && next != before;

    if (isChanged) this.add({ source: next });
    if (isChanged && page) this.show(page, before);
    else host.tell('status', this.status);

    return isChanged;
  }

  private read(source: string) {
    return this.host.read(source, this.file).catch(() => undefined);
  }

  private add(version: Version, at = this.at + 1) {
    this.all = [...this.all.slice(0, at), version];
    this.at = at;
  }

  private settle() {
    this.conflict = false;
    this.base = undefined;
  }

  /** The page without its empty paragraphs, if only they would go. */
  private async cleaned() {
    const { page, source: before } = this;
    const source = clean(before);
    const found = await this.read(source);
    const wanted = flatsOf(page, before).filter((x) => !x.includes(BLANK));

    if (found && flatsOf(found, source).join('\n') == wanted.join('\n'))
      return { source, page: found };
  }

  /** Where each block went, or the one nearest where it was. */
  private nearest(page: Ranges, before: string): Pairs {
    const kept = new Map(
      match(flatsOf(this.page, before), flatsOf(page, this.source))
    );
    let last = 0;

    return this.page.blocks.map((_, i) => [i, (last = kept.get(i) ?? last)]);
  }

  /** Shows a page's current version, telling it where its text went. */
  private show(page: Ranges, before: string, blocks?: Pairs, op?: Op) {
    const { host, page: old } = this;
    const isSame =
      old.shape == page.shape && old.blocks.length == page.blocks.length;

    blocks ??= isSame
      ? old.blocks.map((_, i) => [i, i])
      : match(flatsOf(old, before), flatsOf(page, this.source));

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

    this.page = page;
    this.ids.add(page.id);
    host.tell('moved', { from: old.id, to: page.id, runs, blocks });
    host.tell('status', this.status);
  }
}
