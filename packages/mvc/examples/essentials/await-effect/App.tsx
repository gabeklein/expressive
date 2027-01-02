import './App.css';

import Button from '@common/Button';
import { Component, set } from '@expressive/mvc';

export default class Invite extends Component {
  link = set<string>();
  status = 'Not sent';

  protected new() {
    this.get(() => {
      const timer = setTimeout(() => {
        this.link = 'https://expressive.dev/join/7f3a';
      }, 2000);

      return () => clearTimeout(timer);
    });
  }

  async send() {
    this.status = 'Waiting for the link…';

    const link = await this.get(async ($) => $.link);

    this.status = `Sent ${link}`;
  }

  render() {
    return (
      <>
        <Button primary onClick={this.send}>
          Send invite
        </Button>
        <p className="result">{this.status}</p>
      </>
    );
  }
}
