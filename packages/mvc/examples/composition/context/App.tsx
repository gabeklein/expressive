import './App.css';

import { Component, Model } from '@expressive/mvc';

const SHELF = [
  { name: 'Espresso', price: 3 },
  { name: 'Cortado', price: 4 },
  { name: 'Pour-over', price: 5 }
];

export default () => (
  <Component for={Shop}>
    <div className="counter">
      <Greeting />
      <Shelf />
      <Badge />
      <Total />
    </div>
  </Component>
);

class Cart extends Model {
  count = 0;
  total = 0;

  add(price: number) {
    this.count++;
    this.total += price;
  }
}

class Shop extends Model {
  barista = 'Ada';
  cart = new Cart();
}

const Greeting = () => {
  const { barista } = Shop.get();

  return <p className="greeting">{barista} is on bar</p>;
};

const Shelf = () => {
  const { add } = Cart.get();

  return (
    <div className="shelf">
      {SHELF.map(({ name, price }) => (
        <button key={name} onClick={() => add(price)}>
          {name} <small>${price}</small>
        </button>
      ))}
    </div>
  );
};

const Badge = () => {
  const { count } = Cart.get();

  return <p className="badge">{count} in cart</p>;
};

const Total = () => {
  const { total } = Cart.get();

  return <p className="total">Total ${total}</p>;
};
