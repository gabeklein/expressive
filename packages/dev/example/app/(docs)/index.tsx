export const Params = { path: [] as string[] };

export function Page() {
  const { path } = Params;

  return <h1>{path.length ? `Docs page ${path.join("/")}` : "Docs"}</h1>;
}
