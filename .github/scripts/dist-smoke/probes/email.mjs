import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import {
  Button,
  Container,
  Css,
  Email,
  Heading,
  Hr,
  Link,
  Text,
  render
} from '@expressive/email';
import { jsx } from '@expressive/dom/jsx-runtime';

for (const [name, value] of Object.entries({
  Button,
  Container,
  Css,
  Email,
  Heading,
  Hr,
  Link,
  Text
}))
  assert.equal(
    typeof value,
    'function',
    name + ' is not exported by the built dist'
  );

const row = jsx('div', {
  style: { display: 'flex', padding: 12 },
  children: jsx(Text, { children: 'Paid $20' })
});
const { html, text } = await render(
  jsx(Email, { preview: 'Receipt', children: row })
);

assert.match(html, /<table/);
assert.doesNotMatch(html, /display:\s*flex/);
assert.match(text, /Paid \$20/);
await assert.rejects(
  render(jsx('a', { href: '/order', children: 'Order' })),
  /absolute URL/
);

const dist = readFileSync(
  fileURLToPath(import.meta.resolve('@expressive/email')),
  'utf8'
);

assert.match(
  dist,
  /import\.meta\.hot\b/,
  'Vite connects a preview to hot updates only where it reads this text'
);

console.log('email: a template renders as tables and text');
