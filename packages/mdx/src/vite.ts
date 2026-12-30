import { join, relative } from 'node:path';
import { createProcessor, type CompileOptions } from '@mdx-js/mdx';
import rollup, { type Options as MdxOptions } from '@mdx-js/rollup';
import rehypeShiki, { type RehypeShikiOptions } from '@shikijs/rehype';
import remarkFrontmatter from 'remark-frontmatter';
import remarkGfm from 'remark-gfm';
import remarkMdxFrontmatter from 'remark-mdx-frontmatter';
import type { RouteType } from '@expressive/web/vite';
import type { Plugin } from 'vite';

import { documentsOf } from './documents';
import { remarkAlerts } from './alerts';
import { rehypeRanges, type Ranges } from './edit/ranges';
import { rehypeSections } from './sections';
import { remarkToc, type Options as TocOptions } from './toc';

export interface Options extends Omit<
  MdxOptions,
  'jsxImportSource' | 'providerImportSource'
> {
  toc?: TocOptions;
  /** Shiki's rehype options, over light and dark GitHub themes, which follow the page's `color-scheme`; `false` leaves code blocks unhighlighted. */
  highlight?: false | RehypeShikiOptions;
}

/** A block's `title="app.ts"` and `{1,3-5}`. */
const TITLE = /(?:^|\s)title=(?:"([^"]*)"|'([^']*)')/;
const LINES = /(?:^|\s)\{([\d,\s-]+)\}/;

const MARKED = [
  'display: inline-block',
  'box-sizing: content-box',
  'min-width: 100%',
  'margin-inline: calc(-1 * var(--mdx-inset, 0px))',
  'padding-inline: var(--mdx-inset, 0px)',
  'background: var(--mdx-fill, light-dark(#eaecef, #262626))'
].join('; ');

const raw = ({ options }: { options: { meta?: { __raw?: string } } }) =>
  options.meta!.__raw!;

const fence: NonNullable<RehypeShikiOptions['transformers']>[number] = {
  name: 'expressive:mdx',
  pre(node) {
    const [, double, single] = TITLE.exec(raw(this)) ?? [];
    const title = double ?? single;

    if (title) node.properties['data-title'] = title;
  },
  line(node, line) {
    const [, lines = ''] = LINES.exec(raw(this).replace(TITLE, '')) ?? [];
    const marked = lines.split(',').some((range) => {
      const [from, to = from] = range.split('-').map(Number);
      return line >= from && line <= to;
    });

    if (marked) node.properties.style = MARKED;
  }
};

const SHIKI = { langs: [], lazy: true, fallbackLanguage: 'text' };
const THEMES = { light: 'github-light', dark: 'github-dark' };

/** Those themes' backgrounds, which `Prose` sets with the rest of its colors. */
const SURFACES = {
  'github-light': { '#fff': 'var(--mdx-raised, #fff)' },
  'github-dark': { '#24292e': 'var(--mdx-raised, #24292e)' }
};

function highlighting(
  options: Options['highlight']
): NonNullable<CompileOptions['rehypePlugins']> {
  if (options === false) return [];

  const transformers = [fence, ...((options && options.transformers) || [])];

  if (options && 'theme' in options)
    return [[rehypeShiki, { ...SHIKI, ...options, transformers }]];

  const {
    themes = THEMES,
    colorReplacements: replaced = {},
    ...rest
  } = options ?? {};
  const paired = 'light' in themes && 'dark' in themes;
  const colorReplacements = { ...replaced };

  for (const [theme, surface] of Object.entries(SURFACES)) {
    const own = replaced[theme];
    colorReplacements[theme] = {
      ...surface,
      ...(typeof own == 'object' && own)
    };
  }

  return [
    [
      rehypeShiki,
      {
        ...SHIKI,
        defaultColor: paired && 'light-dark()',
        ...rest,
        themes,
        colorReplacements,
        transformers
      }
    ]
  ];
}

/** Browsers with `light-dark()`, which Vite would otherwise rewrite to follow the system alone. */
const CSS_TARGET = ['chrome123', 'edge123', 'firefox120', 'safari17.5'];

const DOCUMENTS = 'virtual:expressive-mdx/documents';
const CONTENT = 'export default function MDXContent(';

function publish(code: string, file: string) {
  if (!code.includes(CONTENT))
    throw new Error(
      "@expressive/mdx can't find the page in @mdx-js/mdx's output - this version isn't supported."
    );

  return (
    code.replace(CONTENT, 'function MDXContent(') +
    [
      `import { Compiled as _Compiled } from "@expressive/mdx";`,
      `import { jsx as _contentJsx } from "@expressive/web/jsx-runtime";`,
      `export default function MDXPage(props) {`,
      `  return _contentJsx(_Compiled, { toc, file: ${JSON.stringify(file)}, children: _contentJsx(MDXContent, props) });`,
      `}`
    ].join('\n')
  );
}

const EXPORT =
  /^export (?:const|let|var|class|function\*?|async function\*?) (?!frontmatter\b|toc\b)|^export [{*]/m;

/** Refresh the page where it is mounted; changed frontmatter, or a module with exports of its own, updates its importers. */
const refresh = (id: string) => `
import { hot as _hot } from "@expressive/web/jsx-dev-runtime";
if (import.meta.hot) {
  _hot(${JSON.stringify(id)}, { MDXPage, MDXContent });
  import.meta.hot.accept(next => {
    if (next && JSON.stringify(next.frontmatter) !== JSON.stringify(frontmatter)) import.meta.hot.invalidate("frontmatter changed");
  });
}`;

function describe({ frontmatter }: Record<string, unknown>) {
  const { title, ...meta } = (
    Array.isArray(frontmatter) ? {} : (frontmatter ?? {})
  ) as Record<string, unknown>;

  return {
    label: typeof title == 'string' ? title : undefined,
    meta: Object.keys(meta).length ? meta : undefined
  };
}

/**
 * Compiles `.mdx` for an `@expressive/web` app - its JSX runtime, `Mdx` as the provider.
 *
 * After its language, a code block takes a title and lines to mark: ```` ```ts title="app.ts" {2,4-6} ````. `> [!NOTE]` and GitHub's other alerts are callouts.
 * Each module exports `frontmatter`, `toc` and its content as `default`. Headings get slug ids, and an `h2` with what follows it is a `section`.
 * CSS keeps `light-dark()`, unless the config sets a `build.target`.
 * `Search` finds what the pages below `app/` say.
 * In a route folder of `app/`, `name.mdx` is a page and `_name.mdx` a partial to import, a page's frontmatter the route's `label` (from `title`) and `meta`.
 */
export default function mdx({
  toc,
  highlight,
  remarkPlugins,
  rehypePlugins,
  ...options
}: Options = {}): Plugin {
  const remark: CompileOptions['remarkPlugins'] = [
    remarkFrontmatter,
    remarkMdxFrontmatter,
    remarkGfm,
    remarkAlerts,
    [remarkToc, toc],
    ...(remarkPlugins ?? [])
  ];
  const rehype = [
    ...highlighting(highlight),
    ...(rehypePlugins ?? []),
    rehypeSections
  ];

  const settings = {
    mdExtensions: [],
    ...options,
    jsxImportSource: '@expressive/web',
    providerImportSource: '@expressive/mdx',
    remarkPlugins: remark,
    rehypePlugins: rehype
  };
  const base = rollup(settings) as Plugin & {
    config: (...args: unknown[]) => void;
    transform(
      this: unknown,
      code: string,
      id: string
    ): Promise<{ code: string } | undefined>;
  };

  let hot = false;
  let root = '';
  let marks = false;

  const pathOf = (id: string) => relative(root, id).replaceAll('\\', '/');

  /** The prose of an `.mdx` source, as its page marks it for an editor. */
  async function ranges(source: string, id: string): Promise<Ranges | undefined> {
    if (!id.endsWith('.mdx')) return;

    let found: Ranges | undefined;
    const collect = [
      rehypeRanges,
      { file: pathOf(id), source, mark: false, done: (x: Ranges) => (found = x) }
    ];
    const processor = createProcessor({
      ...(options as object),
      remarkPlugins: remark,
      rehypePlugins: [collect as any]
    });

    await processor.run(processor.parse(source) as any);

    return found;
  }

  return {
    ...base,
    config(user, env) {
      base.config(user, env);

      const { cssTarget = user.build?.target ?? CSS_TARGET } = user.build ?? {};

      return {
        optimizeDeps: { exclude: ['@expressive/mdx'] },
        build: { cssTarget }
      };
    },
    configResolved(config) {
      hot = config.command == 'serve';
      root = config.root;
      marks = hot && !!config.plugins?.some(({ api }) => api?.expressiveEditor);
    },
    resolveId: (id) => (id == DOCUMENTS ? '\0' + DOCUMENTS : undefined),
    load(id) {
      if (id != '\0' + DOCUMENTS) return;

      const documents = documentsOf(join(root, 'app')).map(
        ({ file, ...document }) => {
          this.addWatchFile(file);
          return document;
        }
      );

      return `export default ${JSON.stringify(documents)};\nif (import.meta.hot) import.meta.hot.accept();`;
    },
    async transform(
      this: { environment?: { config: { consumer: string } } },
      code: string,
      id: string
    ) {
      if (id.includes('?')) return;

      const inClient = this.environment?.config.consumer == 'client';
      const source =
        marks && inClient
          ? (rollup({
              ...settings,
              rehypePlugins: [
                [rehypeRanges, { file: pathOf(id), source: code, mark: true }],
                ...rehype
              ]
            }) as typeof base)
          : base;

      if (source != base) source.config({}, { command: 'serve', mode: 'development' });

      const out = await source.transform.call(this, code, id);
      if (!out) return;

      const page = publish(out.code, pathOf(id));
      const ownExports = EXPORT.test(out.code.replace(CONTENT, ''));
      const refreshes = hot && inClient && !ownExports;

      return { ...out, code: refreshes ? page + refresh(id) : page };
    },
    name: 'expressive:mdx',
    enforce: 'pre',
    api: {
      expressiveRoutes: { extensions: ['.mdx'], describe } satisfies RouteType,
      expressiveRanges: ranges
    }
  };
}
