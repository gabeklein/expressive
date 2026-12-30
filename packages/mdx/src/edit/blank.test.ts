import { expect, it } from 'vitest';

import { BLANK, clean } from './blank';

it.each([
  ['One.\n\nTwo.\n', 'One.\n\nTwo.\n'],
  [`${BLANK}\n\nOne.\n`, 'One.\n'],
  [`One.\n\n${BLANK}\n\nTwo.\n`, 'One.\n\nTwo.\n'],
  [`One.\n\n${BLANK}`, 'One.'],
  [`- one\n- ${BLANK}\n- two\n`, '- one\n- two\n'],
  [`> one\n>\n> ${BLANK}\n`, '> one\n'],
  [`One.\n${BLANK}\n\nTwo.\n`, 'One.\n\nTwo.\n'],
  [`One ${BLANK}two.\n`, 'One two.\n']
])('will take empty paragraphs out of %j', (source, expected) => {
  expect(clean(source)).toBe(expected);
});
