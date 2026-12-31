import { Form } from "@/components/form"

// Form can be a ~30 line base class _you_ write once.
// Here, `bind` is defined with a ref instruction.
class MyForm extends Form {
  firstname = '';
  lastname = '';

  submit(event: React.FormEvent) {
    event.preventDefault();

    const { firstname, lastname } = this;

    if (!firstname || !lastname) {
      alert('Please fill out all fields');
      return;
    }

    alert('Hello ' + firstname + ' ' + lastname);
  }

  render() {
    const { bind, submit } = this;

    return (
      <form onSubmit={submit}>
        <input ref={bind.firstname} placeholder="Firstname" />
        <input ref={bind.lastname} placeholder="Lastname" />
        <button type="submit">Submit</button>
      </form>
    );
  }
}
