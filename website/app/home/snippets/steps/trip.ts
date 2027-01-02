import { Steps } from "@expressive/steps";
import { flights, hotels } from "./travel";

class Trip extends Steps {
  async run() {
    this.bookFlight();
    this.bookHotel();

    await this;
  }

  protected async bookFlight() {
    const id = await flights.book("Lisbon");

    this.then.on({
      reset: () => flights.cancel(id)
    });
  }

  protected async bookHotel() {
    await hotels.book("Lisbon");
  }
}
