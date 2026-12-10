import { Component } from "@expressive/mvc";
import { Link, NotFound } from "@expressive/dev";

export function Layout(props: { children?: Component.Node }) {
  return (
    <section>
      <Link to="/convoy">All convoys</Link>
      {props.children}
    </section>
  );
}

export function Page() {
  return (
    <>
      <h1>Convoys</h1>
      <Link to="/convoy/7">Convoy 7</Link>
      <Link to="/convoy/maker/3">Maker 3</Link>
    </>
  );
}

export function Catch({ error }: { error: Error }) {
  return <h1>{error instanceof NotFound ? "No such convoy" : error.message}</h1>;
}
