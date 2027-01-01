import { LoginForm } from './LoginForm';

it('will show admin state after login', async () => {
  const form = LoginForm.new();

  form.username = 'admin@example.com';
  form.password = 'correct-horse';

  const login = form.submit();

  expect(form.loading).toBe(true);
  expect(form.canSubmit).toBe(false);

  await login;

  expect(form.loading).toBe(false);
  expect(form.error).toBeUndefined();
  expect(form.user?.email).toBe('admin@example.com');
  expect(form.isAdmin).toBe(true);
  expect(form.avatarIcon.loaded).toBe(true);
});
