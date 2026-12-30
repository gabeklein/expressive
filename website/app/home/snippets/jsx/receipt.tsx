import {
  Button, Container, Css, Email, Heading, render
} from "@expressive/email";

const style = Css.use();

function Receipt({ total, url }: { total: string; url: string }) {
  return (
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
}

style(Receipt, {
  _line: {
    display: "flex",
    justifyContent: "space-between",
    padding: [12, 0]
  }
});

export const { html, text } = await render(
  <Receipt total="$20" url="https://example.com" />
);
