class Expense extends Steps {
  outcome = "";

  async run() {
    this.then(this.approve, this.reject);

    await this;

    return this.outcome;
  }

  async approve() {
    this.outcome = "approved";
  }

  async reject() {
    this.outcome = "rejected";
  }
}
