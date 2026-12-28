import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createProcessor } from '@mdx-js/mdx';
import GithubSlugger from 'github-slugger';
import { toString } from 'mdast-util-to-string';
import remarkFrontmatter from 'remark-frontmatter';
import remarkGfm from 'remark-gfm';

import { remarkAlerts } from './alerts';

/** What is under a heading - `id` and `heading` empty above the first. */
export interface Passage {
  id: string;
  heading: string;
  text: string;
}

export interface Document {
  /** Its URL. */
  path: string;
  passages: Passage[];
}

interface Node {
  type: string;
  value?: string;
  children?: Node[];
}

const SKIPPED = new Set([
  'code',
  'yaml',
  'toml',
  'mdxjsEsm',
  'mdxFlowExpression',
  'mdxTextExpression'
]);
const INLINE = new Set([
  'paragraph',
  'emphasis',
  'strong',
  'delete',
  'link',
  'tableCell',
  'mdxJsxTextElement'
]);

const processor = createProcessor({
  remarkPlugins: [remarkFrontmatter, remarkGfm]
});

function read(source: string): Passage[] {
  const slugger = new GithubSlugger();
  const passages: Passage[] = [{ id: '', heading: '', text: '' }];

  const walk = ({ type, value = '', children = [] }: Node) => {
    if (SKIPPED.has(type)) return;

    if (type == 'heading') {
      const heading = toString({ type, children });
      passages.push({ id: slugger.slug(heading), heading, text: '' });
      return;
    }

    passages.at(-1)!.text += value;
    children.forEach(walk);
    if (!INLINE.has(type) || type == 'paragraph' || type == 'tableCell')
      passages.at(-1)!.text += value ? '' : ' ';
  };

  const tree = processor.parse(source);

  remarkAlerts()(tree);
  walk(tree as Node);

  return passages.map((each) => ({
    ...each,
    text: each.text.replace(/\s+/g, ' ').trim()
  }));
}

/** The text of each `.mdx` page below `app`, a passage per heading, by the URL its file name gives it. */
export function documentsOf(app: string): (Document & { file: string })[] {
  return readdirSync(app, { recursive: true, encoding: 'utf8' })
    .map((file) => file.replaceAll('\\', '/'))
    .filter((file) => file.endsWith('.mdx') && !/(^|\/)_|\[/.test(file))
    .sort()
    .map((name) => {
      const file = join(app, name);
      const path =
        '/' +
        name
          .replace(/\.mdx$/, '')
          .replace(/[()]/g, '')
          .replace(/(^|\/)index$/, '');

      return { path, file, passages: read(readFileSync(file, 'utf8')) };
    });
}
