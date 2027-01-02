// server.ts
process.on("SIGTERM", async () => {
  server.close();

  // undo what is halfway, before the server stops
  await trips.close();

  process.exit();
});
