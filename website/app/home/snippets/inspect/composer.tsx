class Composer extends Component {
  draft = ""; // Composer.draft
  status = "idle"; // Composer.status

  // Composer.submit
  async submit() {
    this.status = "sending";
    await send(this.draft);
    this.draft = "";
    this.status = "sent";
  }
}
