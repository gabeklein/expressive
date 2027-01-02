async run() {
  this.reserve();
  this.pay();

  // these two together
  this.then(this.pack(), this.sendReceipt());

  // fine if it fails
  this.askForReview().catch();

  await this;
}

protected async pack() {
  this.box = await warehouse.pack(this.items);
}
