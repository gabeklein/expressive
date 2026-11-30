export const Params = { number: 0 };

export function Page() {
  const { number } = Params;

  return <h1>Issue {number} is a {typeof number}</h1>;
}
