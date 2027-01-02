it("will refuse to greet nobody", async () => {
  const errors: string[] = [];
  const code = await command(Greet)([], {
    log: () => {},
    error: (line) => errors.push(line)
  });

  expect(code).toBe(2);
  expect(errors[0]).toContain("Missing <name>.");
});
