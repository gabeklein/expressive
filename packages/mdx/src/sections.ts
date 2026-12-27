import type { ElementContent, Root } from 'hast';

/** Wraps each `h2` of a page and what follows it, up to the next, in a `section`. */
export function rehypeSections() {
  return (tree: Root) => {
    const children: Root['children'] = [];
    let section: ElementContent[] | undefined;

    for (const node of tree.children) {
      if (node.type == 'element' && node.tagName == 'h2') {
        section = [];
        children.push({
          type: 'element',
          tagName: 'section',
          properties: {},
          children: section
        });
      }

      if ((node.type as string) == 'mdxjsEsm') children.push(node);
      else (section ?? children).push(node as ElementContent);
    }

    tree.children = children;
  };
}
