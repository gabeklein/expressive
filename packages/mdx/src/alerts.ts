import type { Blockquote, Root } from 'mdast';
import { visit } from 'unist-util-visit';

const ALERT = /^\[!(NOTE|TIP|IMPORTANT|WARNING|CAUTION)\][^\S\n]*(\n|$)/i;

/** Marks GitHub's `> [!NOTE]` quotes with `data-callout`, for `Prose` to show as a `Callout`. */
export function remarkAlerts() {
  return (tree: Root) =>
    visit(tree, 'blockquote', (node: Blockquote) => {
      const [first] = node.children;
      const text = first?.type == 'paragraph' && first.children[0];
      const [mark, type] =
        (text && text.type == 'text' && ALERT.exec(text.value)) || [];

      if (!type || first?.type != 'paragraph' || !text || text.type != 'text')
        return;

      text.value = text.value.slice(mark!.length);
      if (!text.value) first.children.shift();
      if (first.children[0]?.type == 'break') first.children.shift();
      if (!first.children.length) node.children.shift();

      node.data = {
        ...node.data,
        hProperties: {
          ...node.data?.hProperties,
          'data-callout': type.toLowerCase()
        }
      };
    });
}
