export interface GroupModule {
  default: string[] | Record<string, string>;
  label?: string;
}

export interface Directory {
  slug: string;
  label: string;
  path: string;
  children?: Directory[];
  file?: string;
}

const manifests = import.meta.glob<GroupModule>(
  ['./pages/**/index.ts', '../packages/*/examples/*/index.ts'],
  { eager: true }
);

const titleCase = (s: string) =>
  s.split(/[-/]/).map((w) => w[0].toUpperCase() + w.slice(1)).join(' ');

/** Where a page is within `pages/`, or within the `examples/` of a package. */
const strip = (key: string) =>
  key.replace(/^.*?\/(pages|examples)\//, '').replace(/\/?index\.ts$/, '');

/**
 * Ordered tree of examples, keyed off directory manifests (root = '').
 * A directory is a branch when it has a manifest, otherwise a leaf; each leaf's
 * App.tsx module key is attached as `file`.
 */
export const tree = (() => {
  const dirs: Record<string, GroupModule> = {};
  const folders: Record<string, string> = {};

  for (const key in manifests) {
    dirs[strip(key)] = manifests[key];
    folders[strip(key)] = key.replace(/index\.ts$/, '');
  }

  const build = (dir: string): Directory[] => {
    const manifest = dirs[dir]?.default ?? [];
    const entries = Array.isArray(manifest)
      ? manifest.map((slug) => [slug, undefined] as [string, string?])
      : Object.entries(manifest);

    return entries.map(([slug, name]): Directory => {
      const path = dir ? `${dir}/${slug}` : slug;
      const label = name ?? dirs[path]?.label ?? titleCase(slug);
      const children = dirs[path] && build(path);

      return {
        slug,
        label,
        path,
        children,
        file: children ? undefined : `${folders[dir]}${slug}/App.tsx`,
      };
    });
  };

  return build('');
})();

export const leaves = (dirs: Directory[]): Directory[] =>
  dirs.flatMap((d) => (d.children ? leaves(d.children) : d));

/** Landing example. Featured leads the nav, but the counter is the better
 *  first read - until an index page takes over the job. */
const LANDING = 'essentials/counter';

const paths = leaves(tree).map((d) => d.path);

export const home = paths.find((p) => p === LANDING) ?? paths[0];
