import { Link, Route } from "@expressive/dev";

export default function Notes() {
  const { parent } = Route.get();

  return (
    <>
      <h1>{parent?.label}</h1>
      <Link to="/room/2">Room 2</Link>
    </>
  );
}
