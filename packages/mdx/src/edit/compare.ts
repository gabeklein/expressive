import { execFile } from 'node:child_process';
import { dirname } from 'node:path';

import { diff, type Side } from './diff';
import type { Compared, Stop } from './protocol';
import type { Versions } from './versions';

type Known = Stop & { read(): Promise<string> };

const MOST = 60;

function git(cwd: string, ...args: string[]) {
  const options = [
    '-c',
    'core.quotePath=false',
    '-c',
    'log.showSignature=false'
  ];

  return new Promise<string>((done, fail) =>
    execFile(
      'git',
      [...options, ...args],
      { cwd, maxBuffer: 2 ** 26 },
      (error, out) => (error ? fail(error) : done(out))
    )
  );
}

/** The last commits of a file, oldest first, or none without a repository. */
async function commitsOf(file: string): Promise<Known[]> {
  const cwd = dirname(file);
  const log = await git(
    cwd,
    'log',
    '--follow',
    `-n${MOST}`,
    '--name-only',
    '--format=%x01%H%x00%ct%x00%s%x00',
    '--',
    file
  ).catch(() => '');

  return log
    .split('\x01')
    .slice(1)
    .reverse()
    .map((entry) => {
      const [id, time, label, path] = entry.split('\0') as [
        string,
        string,
        string,
        string
      ];

      return {
        id,
        label,
        commit: id.slice(0, 7),
        time: Number(time) * 1000,
        read: () => git(cwd, 'show', `${id}:${path.trim()}`)
      };
    });
}

/** Two stops of a file shown as one page, in place of the file. */
export class Comparison {
  /** What the page is rendered from meanwhile. */
  source?: string;
  /** A version was added, shown or saved since. */
  isStale = false;

  private stops: Known[] = [];
  /** Where each end is, unless it follows the last save, and the version shown. */
  private from?: string;
  private to?: string;
  /** When the first end was made, as another version can take its place. */
  private since?: number;
  private commits?: Promise<Known[]>;
  /** When the file was written, as of `commits`. */
  private written?: number;
  private shown = '';
  private pair = '';
  private count = 0;
  private isSame = false;

  constructor(
    readonly versions: Versions,
    private reload: () => Promise<void>
  ) {}

  /** The page's id while it is compared. */
  get page() {
    return this.shown || this.versions.page.id;
  }

  /** Moves either end. The second goes to a version by undoing to it. */
  async move(ends: { from?: string; to?: string }) {
    const { from = this.from, to = this.to } = ends;
    const [, version] = /^version (\d+)$/.exec(to ?? '') ?? [];

    if (version) await this.versions.travel(Number(version));

    if (ends.from) this.since = undefined;
    if (!ends.from && !ends.to) this.commits = undefined;

    this.from = from;
    this.to = version ? undefined : to;
  }

  /** Compares again what there is now, leaving the page as it was if that can't be shown. */
  async update(): Promise<Compared> {
    const { versions, source: before } = this;
    const { at, saved: index, file } = versions.status;
    const now = `version ${at}`;
    const saved = index < 0 ? 'disk' : `version ${index}`;

    this.isStale = false;
    this.stops = await this.find();

    const timeOf = (id?: string) => this.stops.find((x) => x.id == id)?.time;
    const { since = timeOf(this.from) } = this;
    const isThere = since != undefined && timeOf(this.from) == since;

    this.since = since;
    if (!isThere || this.from == saved) this.from = undefined;
    if (timeOf(this.to) == undefined) this.to = undefined;

    const { from = saved, to = now } = this;
    const error = await this.show(from, to);

    if (this.source != before) await this.reload();

    return {
      file,
      page: this.page,
      stops: this.stops.map(({ read: _, ...stop }) => stop),
      from,
      to,
      saved,
      count: this.count,
      same: this.isSame,
      error
    };
  }

  private async show(...ids: [string, string]) {
    try {
      const [from, to] = (await Promise.all(
        ids.map((id) => this.side(id))
      )) as [Side, Side];
      const pair = `${from.page.id} ${to.page.id}`;

      if (pair == this.pair) return;

      const isSame = from.source == to.source;
      const { source, page, count } = isSame
        ? { ...to, count: 0 }
        : await diff(from, to, (x) => this.read(x));

      if (!page) return "These can't be shown together.";

      Object.assign(this, { source, count, pair, isSame, shown: page.id });
    } catch (error) {
      return (error as Error).message;
    }
  }

  private async side(id: string): Promise<Side> {
    const { label, read } = this.stops.find((x) => x.id == id)!;
    const source = await read().catch(() => undefined);
    const page = source == undefined ? undefined : await this.read(source);

    if (!page) throw new Error(`“${label}” can't be read as a page.`);

    return { source: source!, page };
  }

  private read(source: string) {
    const { host, file } = this.versions;
    return host.read(source, file).catch(() => undefined);
  }

  /** Commits, versions and the last save if it is neither, by time. */
  private async find(): Promise<Known[]> {
    const { file, history, status } = this.versions;
    const { disk, versions } = history;
    const stops = versions.map(({ source, ...version }, i): Known => ({
      ...version,
      id: `version ${i}`,
      read: async () => source
    }));
    const put = (stop: Known) => {
      const next = stops.findIndex((x) => x.time > stop.time);
      stops.splice(next < 0 ? stops.length : next, 0, stop);
    };

    if (status.saved < 0)
      put({
        id: 'disk',
        label: 'Last save',
        time: disk.time,
        read: async () => disk.source
      });

    if (this.written != disk.time) this.commits = undefined;

    this.written = disk.time;

    const commits = await (this.commits ??= commitsOf(file));
    const opened = versions[0]!.time;

    for (const commit of commits) if (commit.time > opened) put(commit);

    return [...commits.filter((x) => x.time <= opened), ...stops];
  }
}
