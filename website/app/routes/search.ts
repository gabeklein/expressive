import { createSearchAPI } from 'fumadocs-core/search/server';
import { documentsOf } from '../../../docs/kit/search.vite';

export async function loader() {
  const pages = documentsOf('../docs/app/(docs)', '/docs');

  if (!pages.length) throw new Error('No docs pages to search, from ../docs/app/(docs)');

  const { staticGET } = createSearchAPI('advanced', {
    language: 'english',
    indexes: pages.map(({ path, title, passages }) => ({
      id: path,
      url: path,
      title,
      structuredData: {
        headings: passages.flatMap(({ id, heading: content }) => id ? { id, content } : []),
        contents: passages.flatMap(({ id, text: content }) => content ? { heading: id || undefined, content } : [])
      }
    }))
  });

  return staticGET();
}
