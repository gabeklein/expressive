/** What an empty paragraph holds until something is typed in it, as Markdown has no way to write one. Never saved. */
export const BLANK = '\u200b\u2060';

const LINE = new RegExp(
  `^[ \\t>]*(?:(?:[-*+]|\\d+[.)])[ \\t]+(?:\\[[ xX]\\][ \\t]+)?)?(?:#{1,6}[ \\t]+)?${BLANK}[ \\t\\r]*$`
);

const isGap = (line?: string) => line == undefined || /^[ \t>\r]*$/.test(line);

/** A source without its empty paragraphs, nor the line that set each apart. */
export function clean(source: string) {
  if (!source.includes(BLANK)) return source;

  const lines = source.split('\n');
  const out: string[] = [];

  for (let i = 0; i < lines.length; i++)
    if (!LINE.test(lines[i]!)) out.push(lines[i]!);
    else if (isGap(lines[i + 1]))
      if (!out.length) i++;
      else if (isGap(out.at(-1))) out.pop();

  return out.join('\n').replaceAll(BLANK, '');
}
