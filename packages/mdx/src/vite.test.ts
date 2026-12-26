import { expect, it } from 'vitest';

import mdx from './vite';

const SOURCE =
  '---\ntitle: Hello\n---\n\nexport const paths = () => [];\n\n# Hi\n\n```ts\nconst a = 1;\n```\n';

async function transform(plugin: ReturnType<typeof mdx>, source = SOURCE) {
  const hook = plugin.transform as unknown as (
    code: string,
    id: string
  ) => Promise<{ code: string }>;
  return (await hook.call({}, source, '/app/page.mdx')).code;
}

it("will compile to the app's JSX runtime and Mdx's components", async () => {
  const code = await transform(mdx());

  expect(code).toContain(`from "@expressive/dev/jsx-runtime"`);
  expect(code).toContain(`from "@expressive/mdx"`);
  expect(code).toContain(`export const frontmatter = {`);
  expect(code).toContain(`export const toc = [];`);
  expect(code).toContain('shiki');
  expect(code).toContain(
    '_contentJsx(_Compiled, { toc, children: _contentJsx(MDXContent, props) })'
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

    (plugin.configResolved as unknown as (config: object) => void)({ command });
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
