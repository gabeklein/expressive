import { Component } from "@expressive/mvc";

export default class Login extends Component {
  name = "";

  render() {
    return (
      <form onSubmit={event => event.preventDefault()}>
        <h1>Login</h1>
        <input aria-label="Name" value={this.name} onInput={event => (this.name = event.currentTarget.value)} />
        <p>{this.name ? `Signing in as ${this.name}` : "Who are you?"}</p>
      </form>
    );
  }
}
