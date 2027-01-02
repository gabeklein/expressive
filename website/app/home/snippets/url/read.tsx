// <Route to="guides/:name" as={Guide} />
function Guide() {
  const { match, query, go } = Route.get();

  if (!match) return null;

  return (
    <article>
      <h1>{match.name}</h1>
      <p>Page {query.get("page") ?? "1"}</p>
      <button onClick={() => query.set("page", "2")}>
        Page 2
      </button>
      <button onClick={() => go({ name: "deploy" })}>
        Next guide
      </button>
    </article>
  );
}
