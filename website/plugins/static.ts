import { cp, glob, mkdir, readFile, writeFile } from 'node:fs/promises';
import { readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { runnerImport, type Plugin } from 'vite';

import type { Directory } from '../../examples/tree';
import { isClient } from './output';

const at = (path: string) =>
  fileURLToPath(new URL(`../${path}`, import.meta.url));

const SITE = 'https://expressive.dev';
const PACKAGES = at('../packages');
const EXAMPLES_INDEX = 'examples/index.md';
const INVITE =
  'https://discord.com/api/v10/invites/EBWC7HyTBd?with_counts=true';

const leaves = (dirs: Directory[]): Directory[] =>
  dirs.flatMap((dir) => (dir.children ? leaves(dir.children) : dir));

async function examples() {
  const { module } = await runnerImport<{ tree: Directory[] }>(
    at('../examples/tree.ts')
  );

  return module.tree;
}

async function examplesIndex() {
  const tree = await examples();

  const sections = tree.map((group) =>
    [
      `## ${group.label}`,
      ...leaves(group.children ?? []).map(
        ({ label, path }) => `- [${label}](${SITE}/examples/${path})`
      )
    ].join('\n')
  );

  return (
    [
      '# Runnable Examples',
      'Each page below serves the full source of a working program - every file, ' +
        'no JavaScript required to read it. Groups appear in site navigation order. ' +
        'Generated at build from the example manifests.',
      ...sections
    ].join('\n\n') + '\n'
  );
}

async function sitemap() {
  const paths = ['/', '/examples'];

  /** Pages of a section, by the rules of `app/` - but `_` files are parts of others, and an example is listed below. */
  for await (const file of glob('(*)/**/{*.mdx,(*).tsx,index.tsx}', {
    cwd: at('app')
  }))
    if (!/(^|\/)_|^\(examples\)/.test(file))
      paths.push(
        `/${file.replace(/\.\w+$/, '').replace(/[()]/g, '').replace(/\/index$/, '')}`
      );

  for (const { path } of leaves(await examples()))
    paths.push(`/examples/${path}`);

  return (
    '<?xml version="1.0" encoding="UTF-8"?>\n' +
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' +
    paths
      .map(
        (path) =>
          `  <url><loc>${SITE}${path.replace(/(.)\/$/, '$1')}</loc></url>`
      )
      .join('\n') +
    '\n</urlset>'
  );
}

async function discordStats() {
  let members = 4;

  try {
    const reply = await fetch(INVITE);
    const invite = reply.ok ? await reply.json() : null;

    members = invite?.approximate_member_count ?? members;
  } catch {}

  return JSON.stringify({ members });
}

/** Where each package's skills, and the site's own additions, are under `/llm`. */
const mounts = (): [prefix: string, dir: string][] => [
  ...readdirSync(PACKAGES).flatMap((name) => {
    const skills = join(PACKAGES, name, 'skills');

    try {
      return readdirSync(skills).map((skill): [string, string] => [
        `/${skill}`,
        join(skills, skill)
      ]);
    } catch {
      return [];
    }
  }),
  ['', at('content/llm')]
];

/** What is served beside the pages: `/llm`, the sitemap and Discord's member count. */
export function files(): Plugin {
  let client = false;

  return {
    name: 'site:files',
    enforce: 'pre',
    configResolved(config) {
      client = isClient(config);
    },
    configureServer({ middlewares }) {
      middlewares.use('/api/discord-stats', async (_req, res) => {
        res.setHeader('Content-Type', 'application/json');
        res.end(await discordStats());
      });
      middlewares.use('/llm', async ({ url = '/' }, res) => {
        res.setHeader('Content-Type', 'text/plain');

        if (url == `/${EXAMPLES_INDEX}`) return res.end(await examplesIndex());

        for (const [prefix, dir] of mounts())
          if (url.startsWith(`${prefix}/`))
            try {
              return res.end(
                await readFile(join(dir, url.slice(prefix.length)))
              );
            } catch {}

        res.statusCode = 404;
        res.end('Not found');
      });
    },
    async writeBundle({ dir }) {
      if (!client || !dir) return;

      const write = async (path: string, content: string) => {
        await mkdir(dirname(join(dir, path)), { recursive: true });
        await writeFile(join(dir, path), content);
      };

      for (const [prefix, from] of mounts())
        await cp(from, join(dir, 'llm', prefix), { recursive: true });

      await write(`llm/${EXAMPLES_INDEX}`, await examplesIndex());
      await write('sitemap.xml', await sitemap());
      await write('api/discord-stats', await discordStats());
    }
  };
}
