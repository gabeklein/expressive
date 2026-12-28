---
name: expressive-email
description: Build and render emails with @expressive/email - table layout components, an Outlook-safe button, inlined styles and a plain-text part. Use when writing email templates on @expressive/dom.
---

# @expressive/email

Templates are function components on the `@expressive/dom` JSX runtime (`jsxImportSource`). Styling is `style()` as in `expressive-dom`.

```tsx
import { Button, Column, Container, Css, Email, Row, Text, render } from '@expressive/email';

const style = Css.use();

const Receipt = ({ total, url }: { total: string; url: string }) => (
  <Email preview={`You paid ${total}`}>
    <title>Receipt</title>
    <Container>
      <Row>
        <Column _label>Total</Column>
        <Column>{total}</Column>
      </Row>
      <Text>Thank you.</Text>
      <Button href={url}>View order</Button>
    </Container>
  </Email>
);

style(Receipt, {
  _label: { padding: [8, 0], fontWeight: 700 }
});

const { html, text } = await render(<Receipt total="$20" url="https://example.com" />);
```

`render` needs a whole document and rejects on any error. Sending is the app's.

## Components

Each takes its element's attributes; `style` and `_rule` override its defaults.

- `Email` - the document. `preview` is the inbox text beside the subject; `style` applies to the body. A `<title>` or `<meta>` anywhere inside goes to the head.
- `Container` - centered, 600px at most; `style={{ maxWidth: 480 }}` for another width.
- `Section` - a full-width block.
- `Row` holds `Column`s only. Clients move anything else out of the table; `render` warns of it.
- `Heading` (`level`, default 1), `Text`, `Hr`, `Link` (opens a new tab).
- `Button` - set space with `padding={[block, inline]}`, not `style`.

## Styles

- Rules are inlined. Media queries and states go in a `<style>` in the head, which some clients drop - the email must read without them.
- An inlined declaration outranks them, so mark theirs: `$small: { padding: '8px !important' }`.
- Use numbers (px). Avoid `rem`, flex and grid.
- `var()` is not resolved: write values, not `$variables`.
- Pad a `Column`. Outlook on Windows ignores padding on a table.
- `Css` adds `msoPaddingAlt`, `msoTextRaise`, `msoLineHeightRule` and `msoHide`.
- Image and link URLs must be absolute.

## Text

`text` is read from the markup: links as `label (url)`, lists marked, images by `alt`. Hidden elements are left out.
