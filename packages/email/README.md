# @expressive/email

Write emails as ordinary [`@expressive/dom`](https://www.npmjs.com/package/@expressive/dom) JSX and styles. `render` turns the layout into tables with inlined styles, and adds a plain-text part.

> Experimental, not published. Layout is checked in Gmail (web and iOS) and Apple's Mail on iOS - not yet in Outlook, Yahoo, AOL or Proton.

```tsx
import { Button, Container, Css, Email, Heading, render } from "@expressive/email";

const style = Css.use();

const Receipt = ({ total, url }: { total: string; url: string }) => (
  <Email preview={`You paid ${total}`}>
    <title>Receipt</title>
    <Container>
      <Heading>Thank you</Heading>
      <div _line>
        <b>Total</b>
        <span>{total}</span>
      </div>
      <Button href={url}>View order</Button>
    </Container>
  </Email>
);

style(Receipt, {
  _line: { display: "flex", justifyContent: "space-between", padding: [12, 0] }
});

const { html, text } = await render(<Receipt total="$20" url="https://example.com" />);
```

What cannot work in an email, such as `position`, a `<form>` or a relative link, makes `render` reject and name the element. What some clients show badly, such as an image with no `alt`, warns in development.

`<Email>` is optional: `render` takes any component. Use it to set the inbox preview text, language or body style.

On a page, `<Email>` shows its children as they will be sent, so a template is its own preview:

```tsx
export default () => <Receipt total="$20" url="https://example.com" />;
```

Sending is yours: pass `html` and `text` to any mail service.

The full guide is `skills/expressive-email/SKILL.md` in this package.
