import { createSearchAPI } from 'fumadocs-core/search/server';
import { readFileSync } from 'node:fs';
import { documentsOf } from '../../../packages/mdx/src/documents';

const titleOf = (file: string) => /^title:\s*["']?(.+?)["']?$/m.exec(readFileSync(file, 'utf8'))?.[1] ?? '';

export async function loader() {
  const pages = documentsOf('../docs/app');

  if (!pages.length) throw new Error('No docs pages to search, from ../docs/app');

  const { staticGET } = createSearchAPI('advanced', {
    language: 'english',
    indexes: pages.map(({ path, file, passages }) => ({
      id: path,
      url: path,
      title: titleOf(file),
      structuredData: {
        headings: passages.flatMap(({ id, heading: content }) => id ? { id, content } : []),
        contents: passages.flatMap(({ id, text: content }) => content ? { heading: id || undefined, content } : [])
      }
    }))
  });

  return staticGET();
}
