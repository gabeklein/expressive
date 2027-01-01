const Receipt = ({ total }: { total: string }) => (
  <Email preview={`You paid ${total}`}>
    <title>Receipt</title>
    <Container>
      <Heading>Thank you</Heading>
      <p>You paid {total}.</p>
      <Button href="https://example.com">View order</Button>
    </Container>
  </Email>
);

const { html, text } = await render(<Receipt total="$20" />);
