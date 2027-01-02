import {
  Type, bool, date, num, str, unique
} from "@expressive/sql";

export class User extends Type {
  name = str();
  email = str(unique);
  age = num(null);
  admin = bool({ fallback: false });
  joined = date.created();

  label() {
    const { admin, name } = this;

    return admin ? `${name} (admin)` : name;
  }
}
