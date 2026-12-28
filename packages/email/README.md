# @expressive/email

Email components and rendering for [`@expressive/dom`](https://www.npmjs.com/package/@expressive/dom): table layouts, inlined styles and a plain-text part.

> Experimental, not published. Its output has not been checked in real mail clients yet - Outlook on Windows and Gmail first.

```tsx
import {
  Button,
  Container,
  Email,
  Heading,
  Text,
  render
} from '@expressive/email';

const Welcome = ({ name, url }: { name: string; url: string }) => (
  <Email preview="Confirm your address to get started">
    <title>Welcome</title>
    <Container>
      <Heading>Welcome, {name}</Heading>
      <Text>Confirm your address to get started.</Text>
      <Button href={url}>Confirm</Button>
    </Container>
  </Email>
);

const { html, text } = await render(
  <Welcome name="Ada" url="https://example.com" />
);
```

Sending is yours: pass `html` and `text` to any mail service.

The full guide is `skills/expressive-email/SKILL.md` in this package.
