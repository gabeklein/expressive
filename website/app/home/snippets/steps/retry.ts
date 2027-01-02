async run() {
  this.bookHotel().catch((error) => {
    if (error instanceof Full) this.rentRoom();
    else if (this.then.retried < 3) this.then.retry();
    else throw error;
  });

  await this;
}
