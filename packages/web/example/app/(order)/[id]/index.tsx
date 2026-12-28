import { Link } from "@expressive/dev";

export default function Order({ id }: { id: string }) {
  return (
    <>
      <h1>Order {id}</h1>
      <Link to="/order">All orders</Link>
      <Link to={`/order/${id}/items`}>Items</Link>
    </>
  );
}
