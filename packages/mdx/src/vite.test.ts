import { expect, it, vi } from 'vitest';

import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import mdx from './vite';

const SOURCE =
  '---\ntitle: Hello\n---\n\nexport const paths = () => [];\n\n# Hi\n\n```ts\nconst a = 1;\n```\n';

async function transform(plugin: ReturnType<typeof mdx>, source = SOURCE) {
  (plugin.configResolved as any)({ root: '/' });

  const hook = plugin.transform as unknown as (
    code: string,
    id: string
  ) => Promise<{ code: string }>;
  return (await hook.call({}, source, '/app/page.mdx')).code;
}

it("will compile to the app's JSX runtime and Mdx's components", async () => {
  const code = await transform(mdx());

  expect(code).toContain(`from "@expressive/web/jsx-runtime"`);
  expect(code).toContain(`from "@expressive/mdx"`);
  expect(code).toContain(`export const frontmatter = {`);
  expect(code).toContain(`export const toc = [];`);
  expect(code).toContain('shiki');
  expect(code).toContain(
    `_contentJsx(_Compiled, { toc, file: "app/page.mdx", children: _contentJsx(MDXContent, props) })`
  );
  expect(code).not.toContain('export default function MDXContent');
});

it("will throw where the compiler's output has no page to wrap", async () => {
  const strip = () => (tree: any) => void (tree.body = []);

  await expect(transform(mdx({ recmaPlugins: [strip] }))).rejects.toThrow(
    "can't find the page"
  );
});

it('will skip files it does not compile', async () => {
  const hook = mdx().transform as unknown as (
    code: string,
    id: string
  ) => Promise<unknown>;

  expect(await hook.call({}, 'x', '/app/page.ts')).toBeUndefined();
  expect(await hook.call({}, '# Hi', '/app/page.mdx?raw')).toBeUndefined();
});

it('will leave code unhighlighted, and take extra plugins', async () => {
  const seen: string[] = [];
  const code = await transform(
    mdx({
      highlight: false,
      remarkPlugins: [() => () => void seen.push('remark')],
      rehypePlugins: [() => () => void seen.push('rehype')]
    })
  );

  expect(code).not.toContain('shiki');
  expect(seen).toEqual(['remark', 'rehype']);
});

it('will declare .mdx files as routes, described by their frontmatter', () => {
  const { extensions, describe } = mdx().api.expressiveRoutes;

  expect(extensions).toEqual(['.mdx']);
  expect(describe({ frontmatter: { title: 'Hi', order: 2 } })).toEqual({
    label: 'Hi',
    meta: { order: 2 }
  });
  expect(describe({ frontmatter: { title: 3 } })).toEqual({
    label: undefined,
    meta: undefined
  });
  expect(describe({ frontmatter: ['a', 'b'] })).toEqual({
    label: undefined,
    meta: undefined
  });
  expect(describe({})).toEqual({ label: undefined, meta: undefined });
});

it('will highlight a language as a page uses it, an unknown one as text', async () => {
  const code = await transform(
    mdx(),
    '```python\nimport os\n```\n\n```nonsense\nplain\n```\n'
  );

  expect(code).toMatch(/light-dark\(.*import/s);
  expect(code).toContain('plain');
  expect(code).toContain(
    'light-dark(var(--mdx-raised, #fff), var(--mdx-raised, #24292e))'
  );
});

it('will take a single highlight theme in place of the light and dark pair', async () => {
  const code = await transform(mdx({ highlight: { theme: 'nord' } }));

  expect(code).toContain('shiki nord');
  expect(code).toContain('#2e3440ff');
});

it('will take themes of other names, and replacements beside its own', async () => {
  const named = await transform(
    mdx({ highlight: { themes: { day: 'github-light', night: 'nord' } } })
  );
  const replaced = await transform(
    mdx({
      highlight: {
        themes: { light: 'github-light', dark: 'github-dark' },
        colorReplacements: { 'github-light': { '#d73a49': 'red' } }
      }
    })
  );

  expect(named).toContain('--shiki-night');
  expect(named).not.toContain('light-dark(');
  expect(replaced).toContain('light-dark(red');
  expect(replaced).toContain('light-dark(var(--mdx-raised, #fff)');
});

it("will refresh pages in place in a dev server's client, unless they export more", async () => {
  const run = async (command: string, consumer: string, source: string) => {
    const plugin = mdx({ highlight: false });
    const hook = plugin.transform as unknown as (
      code: string,
      id: string
    ) => Promise<{ code: string }>;

    (plugin.configResolved as unknown as (config: object) => void)({
      command,
      root: '/'
    });
    return (
      await hook.call(
        { environment: { config: { consumer } } },
        source,
        '/app/page.mdx'
      )
    ).code;
  };

  const plain = '---\ntitle: Hello\n---\n\n# Hi\n';

  expect(await run('serve', 'client', plain)).toContain(
    `_hot("/app/page.mdx", { MDXPage, MDXContent });`
  );
  expect(await run('serve', 'server', plain)).not.toContain('_hot');
  expect(await run('build', 'client', plain)).not.toContain('_hot');
  expect(await run('serve', 'client', SOURCE)).not.toContain('_hot');
});

it('will give a code block its title and mark its lines', async () => {
  const code = await transform(
    mdx(),
    '```ts title="app {2}.ts" {1, 3-4}\na;\nb;\nc;\nd;\n```\n'
  );
  const lines = [...code.matchAll(/className: "line",\s+(style)?/g)].map(
    ([, marked]) => !!marked
  );

  expect(code).toContain(`"data-title": "app {2}.ts"`);
  expect(lines).toEqual([true, false, true, true]);
  expect(
    await transform(
      mdx({ highlight: { theme: 'nord' } }),
      "```ts title='a.ts'\na;\n```\n"
    )
  ).toContain(`"data-title": "a.ts"`);
  expect(await transform(mdx(), '```ts\na;\n```\n')).not.toContain(
    'data-title'
  );
});

it('will run highlight transformers beside its own', async () => {
  const seen: string[] = [];
  const own = { name: 'own', pre: () => void seen.push('own') };

  await transform(
    mdx({
      highlight: {
        themes: { light: 'github-light', dark: 'github-dark' },
        transformers: [own]
      }
    }),
    '```ts\na;\n```\n'
  );
  expect(seen).toEqual(['own']);
});

it("will mark GitHub's alerts, their own line taken out", async () => {
  const plugins = { highlight: false } as const;
  const alert = await transform(
    mdx(plugins),
    '> [!WARNING]\n> Careful *now*\n'
  );

  expect(alert).toContain(`"data-callout": "warning"`);
  expect(alert).toContain(`"Careful "`);
  expect(alert).not.toContain('[!');
  expect(await transform(mdx(plugins), '> [!tip]\n>\n> - one\n')).toMatch(
    /"data-callout": "tip",\s+children: \["\\n", _jsxs\(_components.ul/
  );
  expect(await transform(mdx(plugins), '> [!NOTE]  \n> text\n')).not.toMatch(
    /_components\.br/
  );

  for (const quote of [
    '> plain',
    '> [!OTHER]\n> text',
    '> [!NOTE] beside',
    '> **bold**',
    '> - list',
    '>'
  ])
    expect(await transform(mdx(plugins), quote + '\n')).not.toContain(
      'data-callout'
    );
});

it("will serve what the app's pages say", () => {
  const root = mkdtempSync(join(tmpdir(), 'mdx-'));
  const id = 'virtual:expressive-mdx/documents';
  const plugin = mdx() as any;
  const addWatchFile = vi.fn();
  const file = join(root, 'app/(docs)/index.mdx');

  mkdirSync(join(root, 'app/(docs)'), { recursive: true });
  writeFileSync(file, 'Hello');
  plugin.configResolved({ command: 'build', root });

  expect(plugin.config({}, { mode: 'production' })).toMatchObject({
    optimizeDeps: { exclude: ['@expressive/mdx'] },
    build: { cssTarget: expect.arrayContaining(['safari17.5']) }
  });
  expect(plugin.config({ build: { target: 'es2022' } }, {}).build).toEqual({
    cssTarget: 'es2022'
  });
  expect(
    plugin.config({ build: { cssTarget: 'chrome111' } }, {}).build
  ).toEqual({ cssTarget: 'chrome111' });
  expect(plugin.resolveId('other')).toBeUndefined();
  expect(plugin.load('other')).toBeUndefined();
  expect(plugin.load.call({ addWatchFile }, plugin.resolveId(id))).toContain(
    `export default [{"path":"/docs","passages":[{"id":"","heading":"","text":"Hello"}]}];`
  );
  expect(addWatchFile).toHaveBeenCalledWith(file);
  rmSync(root, { recursive: true });
});

it('will wrap each h2 with what follows it, leaving out exports', async () => {
  const code = await transform(
    mdx({ highlight: false }),
    'Intro\n\n## One\n\ntext\n\nexport const a = 1;\n\n### Deep\n\n## Two\n'
  );
  const [intro, one, two, ...rest] = code.split(/_jsxs?\(_components\.section/);

  expect(rest).toEqual([]);
  expect(intro).toContain('"Intro"');
  expect(one).toMatch(/"One"[^]*"text"[^]*"Deep"/);
  expect(two).toContain('"Two"');
  expect(code).toContain('export const a = 1;');
});

it('will mark prose in the browser, where an editor is in the dev server', async () => {
  const code = async (
    command: string,
    consumer: string,
    plugins: unknown[]
  ) => {
    const plugin = mdx();
    (plugin.configResolved as any)({ root: '/', command, plugins });
    const context = { environment: { config: { consumer } } };
    const hook = plugin.transform as any;

    return (await hook.call(context, 'Hi **you**.\n', '/app/page.mdx')).code;
  };
  const editor = [{}, { api: { expressiveEditor: true } }];
  const marked = await code('serve', 'client', editor);

  expect(marked).toMatch(
    /"data-edit": "[\da-f]{16}:1:0",\s+"data-marks": "strong"/
  );
  expect(await code('serve', 'client', [])).not.toContain('mdx-text');
  expect(await code('serve', 'server', editor)).not.toContain('mdx-text');
  expect(await code('build', 'client', editor)).not.toContain('mdx-text');
});
