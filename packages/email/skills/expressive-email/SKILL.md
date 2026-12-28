---
name: expressive-email
description: Build and render emails with @expressive/email - ordinary JSX and styles, rewritten as tables with inlined styles and a plain-text part. Use when writing email templates on @expressive/dom.
---

# @expressive/email

Templates are function components on the `@expressive/dom` JSX runtime (`jsxImportSource`). Styling is `style()` as in `expressive-dom`. `render` rewrites the result for email clients.

```tsx
import { Button, Container, Css, Email, Text, render } from '@expressive/email';

class Pack extends Css {
  readonly $small = '@media (max-width: 480px)';
}

const style = Pack.use();

const Receipt = ({ total, url }: { total: string; url: string }) => (
  <Email preview={`You paid ${total}`}>
    <title>Receipt</title>
    <Container>
      <div _line>
        <b>Total</b>
        <span>{total}</span>
      </div>
      <Text>Thank you.</Text>
      <Button href={url}>View order</Button>
    </Container>
  </Email>
);

style(Receipt, {
  _line: {
    display: 'flex',
    justifyContent: 'space-between',
    padding: [12, 0],
    $small: { flexDirection: 'column' }
  }
});

const { html, text } = await render(<Receipt total="$20" url="https://example.com" />);
```

`render` needs a whole document and rejects on any error. Sending is the app's.

## Components

Each takes its element's attributes; `style` and `_rule` override its defaults.

- `Email` - the document. `preview` is the inbox text beside the subject; `style` applies to the body. A `<title>` or `<meta>` anywhere inside goes to the head.
- `Container` - centered, 600px wide at most; `style={{ maxWidth: 480 }}` for another width.
- `Heading` (`level`, default 1), `Text`, `Hr`, `Link` (opens a new tab), `Button`.

Plain tags work the same way.

## What becomes a table

- A block or text element with padding, a background, a border or a size. Its margin and width go on the table, the rest on the cell.
- `display: flex` - `gap`, `flex` growth, widths, `alignItems`, `alignSelf`, and `justifyContent` of start, center, end or `space-between`.
- `display: grid` with `gridTemplateColumns` of `fr`, `px`, `%`, `auto` and `repeat(n, …)`. Items fill in order.

`rem`, variables and logical properties are written out as px, values and sides. A variable set under a condition is ignored, so a dark mode built on variables does nothing.

## What throws

`render` rejects, naming the property, element and component:

- `position`, `float`, `transform`, `order`, multi-column text, masks and clips
- `flexWrap: 'wrap'`, reversed directions, `space-around` and `space-evenly`, an `auto` margin in a row
- grid placement, `auto-fit` and `minmax()`
- `calc()`, `min()`, `max()`, `clamp()`, `light-dark()` and viewport units
- a `gap` in units other than px and `rem`

Transitions, animations and `zIndex` are dropped. Everything else passes through: rounded corners, shadows and opacity show where a client has them.

## Conditions

States and media queries go in a `<style>` in the head, marked `!important` over the inlined styles. Outlook on Windows and some others ignore them - the email must read without them.

`flexDirection: 'column'` stacks a row. No other layout change is allowed in a condition.

## Notes

- Image and link URLs must be absolute.
- `Css` adds `msoPaddingAlt`, `msoTextRaise`, `msoLineHeightRule` and `msoHide` to the web pack.
- `text` is read from the output: links as `label (url)`, lists marked, images by `alt`. Hidden and `aria-hidden` elements are left out.
