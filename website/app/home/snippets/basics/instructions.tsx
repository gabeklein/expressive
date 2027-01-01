import { Model, get, has, ref, set } from '@expressive/mvc';

class Profile extends Model {
  first = 'Ada';
  last = 'Lovelace';

  // loaded once; suspends its readers until ready
  user = set(async () => fetchUser());

  // guard or side-effect whenever assigned
  bio = set('', (next) => {
    if (next.length > 280) throw false;
  });

  // computed field, in lieu of a getter
  label = set(({ first, last, theme }) => {
    return theme.format(first + ' ' + last);
  });

  // another class instance from context
  theme = get(Theme);

  // a single DOM node or mutable imperative value
  dialog = ref<HTMLDialogElement>();

  // a handle per field (fields.first.current reads or assigns first)
  fields = ref(this);

  // an owned reactive collection you mutate in place
  todos = has<string>();
}
