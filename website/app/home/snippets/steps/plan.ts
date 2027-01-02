async run() {
  this.reserve();
  this.pay();
  this.then(this.pack(), this.sendReceipt()); // together
  this.askForReview().catch(); // fine if it fails

  await this;
}

protected async pack() {
  this.box = await warehouse.pack(this.items);
}
