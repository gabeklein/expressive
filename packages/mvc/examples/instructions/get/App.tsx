import './App.css';

import { Component, get } from '@expressive/mvc';

export default () => (
  <>
    <Form />
    <Field label="Nickname" />
  </>
);

class Form extends Component {
  locked = false;

  render() {
    const { locked } = this;

    return (
      <form className="signup" onSubmit={(e) => e.preventDefault()}>
        <Field label="Name" />

        <Group title="Contact">
          <Field label="Email" />
        </Group>

        <footer>
          <button type="button" onClick={() => (this.locked = !locked)}>
            {locked ? 'Unlock' : 'Lock'} form
          </button>
        </footer>
      </form>
    );
  }
}

class Field extends Component {
  form = get(Form, false);
  label = '';
  value = '';

  render() {
    const { form, label, value } = this;

    return (
      <label className="field">
        <span>
          {label}
          <small>{form ? 'in a form' : 'no form above'}</small>
        </span>
        <input
          value={value}
          disabled={form?.locked}
          placeholder={form?.locked ? 'locked' : `Your ${label.toLowerCase()}`}
          onInput={(e) => (this.value = e.currentTarget.value)}
        />
      </label>
    );
  }
}

const Group = (props: { title: string; children?: Component.Node }) => (
  <fieldset className="group">
    <legend>{props.title}</legend>
    {props.children}
  </fieldset>
);
