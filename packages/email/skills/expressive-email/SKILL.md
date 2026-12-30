---
name: expressive-email
description: Build and render emails with @expressive/email - ordinary JSX and styles, rewritten as tables with inlined styles and a plain-text part, previewed on a page as they will be sent. Use when writing, previewing, testing or rendering email templates on @expressive/dom or @expressive/web.
---

# @expressive/email

Templates are function components on the `@expressive/dom` JSX runtime (`jsxImportSource`). Styling is `style()` as in `expressive-dom`. `render` rewrites the result for email clients, on a server or in a browser. Layout is checked in Gmail (web and iOS) and Apple's Mail on iOS - not yet in Outlook, Yahoo, AOL or Proton.

```bash
npm install @expressive/email @expressive/dom @expressive/mvc
```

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

`render` takes any component and rejects on any error. A component cannot be async: load the data first and pass it as props, or load it in a `set(async …)` field. Sending is the app's.

`<Email>` is optional in `render`: without one the document has the defaults, and an inbox shows the body's first words beside the subject.

## Components

Each takes its element's attributes; `style` and `_rule` override its defaults.

- `Email` - sets the document: `preview` is the inbox text beside the subject, `lang`, `dir`, and `style` for the body. Nests: an inner one overrides only what it sets. On a page it shows a preview instead, see below. A `<title>` or `<meta>` anywhere in an email goes to the head.
- `Container` - centered, 600px wide at most; `style={{ maxWidth: 480 }}` for another width.
- `Heading` (`level`, default 1), `Text`, `Hr`, `Link` (opens a new tab), `Button`.

Plain tags work the same way. Prop types are exported: `ButtonProps`, `TextProps` and so on.

Defaults to override:

| | |
| --- | --- |
| body | `Helvetica, Arial, sans-serif`, 16px, white, no margin |
| `Heading` | margin 24 0 16, line height 1.3 |
| `Text` | margin 16 0, 16px, line height 24px |
| `Hr` | margin 24 0, a 1px `#eaeaea` line |
| `Link` | `#067df7`, no underline |
| `Button` | inline-block, padding 12 20, white on black, radius 4 |

## A brand

Set the body once, around every email, and wrap a component to change its defaults:

```tsx
import { Button as Base, type ButtonProps, Css, Email, render } from '@expressive/email';
import type { Component } from '@expressive/mvc';

const style = Css.use();

export const Button = (props: ButtonProps) => <Base {...props} />;

style(Button, { backgroundColor: '#6e1e29', padding: [12, 24] });

export const compose = (email: Component.Node) =>
  render(<Email style={{ fontFamily: 'Georgia, serif' }}>{email}</Email>);
```

An `<Email>` in the template still sets its own `preview`, and overrides the rest.

## What becomes a table

- A block or text element with padding, a background, a border or a size. Its margin and width go on the table, the rest on the cell.
- `display: flex` - `gap`, `flex` growth, widths, `alignItems`, `alignSelf`, and `justifyContent` of start, center, end or `space-between`.
- `display: grid` with `gridTemplateColumns` of `fr`, `px`, `%`, `auto` and `repeat(n, …)`. Items fill in order.

A `<table>` of your own is kept, for data. Its cells take padding, borders and backgrounds as they are; `borderCollapse` and the table's width are yours to set.

`rem`, variables and logical properties are written out as px, values and sides. A variable set under a condition is ignored, so a dark mode built on variables does nothing.

## What throws

`render` rejects, naming the element, its component and what is wrong:

- `<script>`, `<form>` and its fields, `<button>`, `<svg>`, `<video>`, `<audio>`, `<iframe>`, `<canvas>`, `<object>`. JSON-LD in a `<script type="application/ld+json">` is kept
- a link with no `href`, and a relative or empty URL in `href`, `src` or `url()`. `localhost:3000/a` needs its `http://`. A placeholder such as `{{unsubscribe}}` passes
- `position`, `float`, `transform`, `order`, multi-column text, masks and clips
- `flexWrap: 'wrap'`, reversed directions, `space-around` and `space-evenly`, an `auto` margin in a row
- grid placement, `auto-fit` and `minmax()`
- `calc()`, `min()`, `max()`, `clamp()`, `light-dark()` and viewport units
- a list of sizes in an inline `style`: `padding: [12, 24]` works in `style()`, an attribute needs `'12px 24px'`
- a `gap` in units other than px and `rem`

Transitions, animations and `zIndex` are dropped. Everything else passes through: rounded corners, shadows and opacity show where a client has them.

Under `NODE_ENV` `development` or `test`, and on a page, these warn once in the console: an `<img>` with no `alt`, colors such as `oklch()` and `color-mix()`, and HTML over 102 KB, which Gmail cuts off.

Text with a word of 30 characters or more, such as a printed URL, gets `wordBreak: 'break-word'` so it fits a phone. Not in a row or a cell, where it would collapse, nor under a `wordBreak`, `overflowWrap` or `whiteSpace` of your own.

## Conditions

States and media queries go in a `<style>` in the head, marked `!important` over the inlined styles. Outlook on Windows and some others ignore them - the email must read without them.

`flexDirection: 'column'` stacks a row. No other layout change is allowed in a condition.

## Preview

On a page rendered by `@expressive/dom`, `<Email>` shows its children as `render` writes them, in an `<iframe>` that runs no scripts. A component on a page with no `<Email>` around it is the web version, not the email.

```tsx
<Email fallback="Rendering…" catch={(error, self) => { self.fallback = error.message; }}>
  <Receipt total="$20" url="https://example.com" />
</Email>
```

- Renders again when a prop changes, and in Vite after a hot update, keeping its scroll position.
- What `render` rejects goes to its `catch`, or the nearest above.
- The frame fills an element with a height, else is as tall as the window. `style` is the email's body, not the frame.
- Models above it are available to the email. The email is not live - a Model changing later does not render it again. Pass what changes as props, or change `key`.

In an `@expressive/web` app, a template can be a route. Its default export is the email with sample props; the template is a named export for sending:

```tsx
// emails/app/(receipt).tsx - /receipt
export function Receipt({ total }: { total: string }) {
  return <Email preview={`You paid ${total}`}>…</Email>;
}

export default () => <Receipt total="$20" />;
```

For templates without their own `<Email>`, wrap them once in the parent route:

```tsx
// emails/app/index.tsx
import { NavLinks, Route } from '@expressive/web';
import { Email } from '@expressive/email';
import type { Component } from '@expressive/mvc';

export default class Emails extends Route {
  Frame({ children }: { children?: Component.Node }) {
    const { path } = this.router;

    return (
      <>
        <NavLinks />
        {path !== '/' && <Email key={path}>{children}</Email>}
      </>
    );
  }

  Catch({ error }: { error: Error }) {
    return <pre>{error.message}</pre>;
  }
}
```

- `key` renders the next email on navigation.
- Run it as its own app: `cd emails && expressive dev`. Under the main `app/`, a build ships the templates and prerenders each as a public page.
- Server code imports `Receipt` and passes real props.

Keep loading out of the template, in the function that sends. A template of plain props previews and tests with sample data, without a server or database:

```tsx
// server
export async function sendReceipt(id: string) {
  const order = await loadOrder(id);

  return send(order.email, await render(<Receipt total={order.total} />));
}
```

A previewed template, and all it imports, runs in the browser: no database modules, and `process.env` only through Vite's `define`.

## Testing

Render every sample. It rejects for a style email has no form for:

```tsx
const samples = import.meta.glob<{ default: () => any }>('./app/\\(*\\).tsx', { eager: true });

it.each(Object.entries(samples))('%s', async (_, { default: Sample }) => {
  const { html, text } = await render(<Sample />);

  expect(Buffer.byteLength(html)).toBeLessThan(102_000); // Gmail clips a longer message
  expect(text).toMatchSnapshot();
});
```

## Notes

- A whole `<html>` of your own is kept, and needs a `<head>`. Options of an `<Email>` around it are ignored.
- An imported image has a relative URL. Put the site's origin before it.
- Margins of neighbors collapse as on the web, though not across a box that becomes a table.
- Event handlers are dropped without an error.
- `Css` adds `msoPaddingAlt`, `msoTextRaise`, `msoLineHeightRule` and `msoHide` to the web pack.
- `text` is read from the output: links as `label (url)`, lists marked, images by `alt`. Hidden and `aria-hidden` elements are left out.
