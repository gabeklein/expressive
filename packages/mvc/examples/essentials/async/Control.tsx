import { Model } from '@expressive/mvc';

export class Control extends Model {
  agent = 'Bond';
  remaining = 30;
  dead?: boolean = undefined;

  protected new() {
    this.get(() => {
      const timer = setInterval(() => {
        if (--this.remaining > 0) return;

        this.dead = Math.random() > 0.5;
        clearInterval(timer);
      }, 1000);

      return () => clearInterval(timer);
    });
  }

  async getNewAgent() {
    const res = await fetch('https://randomuser.me/api?nat=gb&results=1');
    const data = await res.json();

    this.agent = data.results[0].name.last;
  }
}
