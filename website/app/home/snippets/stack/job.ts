class Order extends Steps {
  async run() {
    this.pay();
    await this;
  }

  protected async pay() {
    const charge = await bank.charge(20);

    this.then.on({ reset: () => bank.refund(charge) });
    this.ship();
  }

  protected async ship() {
    await courier.book();
  }
}
