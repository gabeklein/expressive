import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { execFileSync } from 'node:child_process';
import {
  mkdtempSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import mdx from '../vite';
import { Comparison } from './compare';
import type { Op } from './markdown';
import type { Compared } from './protocol';
import { Versions, type Host } from './versions';

const KEPT = 'A paragraph that is the same in each of them.\n';

let root: string;
let file: string;

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'compare-'));
  file = join(root, 'pagé.mdx');
});

afterEach(() => {
  vi.useRealTimers();
  rmSync(root, { recursive: true });
});

function git(...args: string[]) {
  const names = ['-c', 'user.name=test', '-c', 'user.email=test@localhost'];
  const options = { cwd: root, encoding: 'utf8' } as const;

  return execFileSync(
    'git',
    [...names, '-c', 'commit.gpgsign=false', ...args],
    options
  ).trim();
}

/** Commits a source, a number of minutes from now. */
function commit(message: string, source: string, minutes: number) {
  const date = new Date(Date.now() + minutes * 60_000).toISOString();

  writeFileSync(file, source);
  git('add', '-A');
  vi.stubEnv('GIT_COMMITTER_DATE', date);
  git('commit', '-qm', message);
  vi.unstubAllEnvs();
}

async function open() {
  const plugin = mdx() as any;
  const source = readFileSync(file, 'utf8');
  const reload = vi.fn(async () => {});

  plugin.configResolved({ root, command: 'build' });

  const read = vi.fn<Host['read']>(plugin.api.expressiveRanges);
  const versions = new Versions(
    { root, read, tell: () => {}, reload: async () => {} } as any,
    file,
    source,
    await plugin.api.expressiveRanges(source, file)
  );
  const comparison = new Comparison(versions, reload);
  const label = ({ stops }: Compared, id: string) =>
    stops.find((x) => x.id == id)!.label;

  return {
    versions,
    comparison,
    reload,
    read,
    /** The stops, those compared, and how much is different. */
    async is(
      ...wanted: [stops: string[], from: string, to: string, n: number]
    ) {
      const now = await comparison.update();

      expect([
        now.stops.map((x) => x.label),
        label(now, now.from),
        label(now, now.to),
        now.count
      ]).toEqual(wanted);

      return now;
    }
  };
}

const typing = (text: string): Op => ({ type: 'text', run: 0, text });

it('will compare with the last save, whatever that is', async () => {
  writeFileSync(file, 'One.\n');

  const { versions, comparison, reload, is } = await open();

  expect(await is(['Page opened'], 'Page opened', 'Page opened', 0)).toEqual({
    file: 'pagé.mdx',
    page: versions.page.id,
    stops: [
      { id: 'version 0', label: 'Page opened', time: expect.any(Number) }
    ],
    from: 'version 0',
    to: 'version 0',
    saved: 'version 0',
    count: 0,
    same: true,
    error: undefined
  });
  expect(comparison.source).toBe('One.\n');
  expect(reload).toBeCalledTimes(1);

  await versions.change(typing('One. Two.'));

  const both = ['Page opened', 'Typing'];
  const { page, same } = await is(both, 'Page opened', 'Typing', 1);

  expect(same).toBe(false);
  expect(page).toBe(comparison.page);
  expect(page).not.toBe(versions.page.id);
  expect(comparison.source).toContain('One.<mdx-ins> Two.</mdx-ins>');
  await is(both, 'Page opened', 'Typing', 1);
  expect(reload).toBeCalledTimes(2);

  await versions.save();
  await is(both, 'Typing', 'Typing', 0);
  await versions.travel(0);
  await is(both, 'Typing', 'Page opened', 1);
  await versions.change(typing('Three.'));
  await is(['Page opened', 'Last save', 'Typing'], 'Last save', 'Typing', 2);
});

it('will compare commits, by the names the file had', async () => {
  const now = file;

  git('init', '-q');
  file = join(root, 'old.mdx');
  commit('First', `One two three.\n\n${KEPT}`, -9);
  renameSync(file, now);
  file = now;
  commit('Second', `One two four.\n\n${KEPT}`, -5);

  const { versions, comparison, is } = await open();
  const stops = ['First', 'Second', 'Page opened'];
  const { stops: found } = await is(stops, 'Page opened', 'Page opened', 0);
  const [first, second] = found;

  expect(first!.commit).toBe(first!.id.slice(0, 7));
  expect(first!.id).toMatch(/^\w{40}$/);

  await comparison.move({ from: first!.id });
  await is(stops, 'First', 'Page opened', 1);
  await comparison.move({ from: second!.id });
  await is(stops, 'Second', 'Page opened', 0);
  await comparison.move({ from: first!.id });
  await comparison.move({ to: second!.id });
  await is(stops, 'First', 'Second', 1);
  await comparison.move({ to: first!.id });
  await is(stops, 'First', 'First', 0);

  await versions.change(typing('Mine.'));
  stops.push('Typing');
  await comparison.move({ from: 'version 0' });
  await is(stops, 'Page opened', 'First', 1);
  commit('Third', `One two four.\n\n${KEPT}\nMore.\n`, 5);
  await is(stops, 'Page opened', 'First', 1);
  stops.push('Third');
  await comparison.move({});
  await is(stops, 'Page opened', 'First', 1);

  await comparison.move({ to: 'version 1' });
  await is(stops, 'Page opened', 'Typing', 2);
  await comparison.move({ to: 'version 0' });
  await is(stops, 'Page opened', 'Page opened', 0);
  expect(versions.status.at).toBe(0);
  await expect(comparison.move({ to: 'version 9' })).rejects.toThrow(
    "That version can't be shown."
  );
  await comparison.move({ from: 'gone', to: 'gone' });
  await is(stops, 'Page opened', 'Page opened', 0);
});

it('will follow the last save and the version shown, unless told otherwise', async () => {
  writeFileSync(file, 'One.\n');

  const { versions, comparison, is } = await open();
  const both = ['Page opened', 'Typing'];
  const now = vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 1000);

  await versions.change(typing('Two.'));
  await comparison.move({ from: 'version 0', to: 'version 1' });
  await is(both, 'Page opened', 'Typing', 2);
  await versions.travel(0);
  await is(both, 'Page opened', 'Page opened', 0);
  await versions.travel(1);
  await versions.save();
  await is(both, 'Typing', 'Typing', 0);

  await comparison.move({ from: 'version 0' });
  await is(both, 'Page opened', 'Typing', 2);
  await comparison.move({ from: 'version 1' });
  await versions.travel(0);
  await is(both, 'Typing', 'Page opened', 2);

  now.mockRestore();
});

it('will put the last save where it was made', async () => {
  writeFileSync(file, 'One.\n');

  const { versions, is } = await open();
  const start = Date.now();
  const now = vi.spyOn(Date, 'now');
  const at = (time: number) => now.mockReturnValue(start + time);

  at(10_000);
  await versions.change(typing('Two.'));
  at(20_000);
  await versions.change(typing('Three.'));
  at(30_000);
  await versions.save();
  await versions.travel(1);
  at(40_000);
  await versions.change(typing('Four.'));
  await is(
    ['Page opened', 'Typing', 'Last save', 'Typing'],
    'Last save',
    'Typing',
    2
  );

  at(50_000);
  await versions.wrote('Five.\n');
  await is(
    ['Page opened', 'Typing', 'Typing', 'Last save'],
    'Last save',
    'Typing',
    2
  );
  now.mockRestore();
});

it('will let go of a version once another takes its place', async () => {
  writeFileSync(file, 'One.\n');

  const { versions, comparison, is } = await open();
  const now = vi.spyOn(Date, 'now');
  const time = Date.now();

  now.mockReturnValue(time + 1000);
  await versions.change(typing('Two.'));
  await comparison.move({ from: 'version 1' });
  await is(['Page opened', 'Typing'], 'Typing', 'Typing', 0);
  await versions.travel(0);
  await is(['Page opened', 'Typing'], 'Typing', 'Page opened', 2);
  now.mockReturnValue(time + 9000);
  await versions.change(typing('Three.'));
  await is(['Page opened', 'Typing'], 'Page opened', 'Typing', 2);

  await versions.save();
  now.mockReturnValue(time + 20000);
  await versions.travel(0);
  await versions.change(typing('Four.'));
  await is(['Page opened', 'Last save', 'Typing'], 'Last save', 'Typing', 2);
  now.mockRestore();
});

it('will tell when only what is not shown differs', async () => {
  git('init', '-q');
  commit('First', '---\ntitle: One\n---\n\nText.\n', -5);
  commit('Second', '---\ntitle: Two\n---\n\nText.\n', -1);

  const { versions, comparison, is } = await open();

  await comparison.move({ from: git('rev-list', '--max-parents=0', 'HEAD') });

  const stops = ['First', 'Second', 'Page opened'];
  expect((await is(stops, 'First', 'Page opened', 0)).same).toBe(false);

  commit('Third', 'More.\n', 5);
  await versions.wrote('More.\n');
  await is(
    [...stops, 'Changed on disk', 'Third'],
    'First',
    'Changed on disk',
    2
  );
});

it('will leave the page as it was if two cannot be shown', async () => {
  git('init', '-q');
  commit('Broken', '<Oops\n', -5);
  commit('Fixed', 'One two.\n', -1);

  const { comparison, versions, reload, read, is } = await open();
  const stops = ['Broken', 'Fixed', 'Page opened'];

  await is(stops, 'Page opened', 'Page opened', 0);
  await comparison.move({ from: git('rev-list', '--max-parents=0', 'HEAD') });

  const { error } = await is(stops, 'Broken', 'Page opened', 0);

  expect(error).toBe("“Broken” can't be read as a page.");
  expect(comparison.source).toBe('One two.\n');
  expect(reload).toBeCalledTimes(1);

  await versions.change(typing('One 2.'));
  await comparison.move({ from: 'version 0' });
  read.mockImplementation(async (source: string) => {
    if (source.includes('mdx-')) return;
    return versions.page;
  });
  read.mockImplementationOnce(async () => ({ ...versions.page, id: 'other' }));
  expect((await comparison.update()).error).toBe(
    "These can't be shown together."
  );
});

it('will name a commit that has no page', async () => {
  git('init', '-q');
  commit('First', 'One.\n', -9);
  rmSync(file);
  git('commit', '-qam', 'Removed');
  commit('Again', 'One.\n', 5);

  const { comparison, is } = await open();
  const id = git('log', '--format=%H', '--grep=Removed');

  await comparison.move({ from: id });

  const { error } = await comparison.update();
  expect(error).toBe("“Removed” can't be read as a page.");

  rmSync(join(root, '.git'), { recursive: true });
  await comparison.move({});
  await is(['Page opened'], 'Page opened', 'Page opened', 0);
});
