import './App.css';

import { Form } from "./Form";
import { Preview } from "./Preview";

class MyForm extends Form {
  firstname = 'Grace';
  lastname = '';
  email = '';

  submit(){
    if(!this.firstname || !this.lastname || !this.email){
      alert('Please fill out all fields');
      return;
    }

    alert(`Submitting ${this.firstname} ${this.lastname} with email ${this.email}`);
  }

  render(){
    const { to, submit } = this;

    return (
      <div className="form">
        <h1>Example Form</h1>
        <input ref={to.firstname} placeholder="Firstname" />
        <input ref={to.lastname} placeholder="Lastname" />
        <input ref={to.email} placeholder="Email Address" />
        <button onClick={submit}>Submit</button>
        <Preview />
      </div>
    );
  }
}

export default MyForm;
