import { Form } from "./Form";

export function Preview() {
  const form = Form.get();
  const values = {} as Record<string, any>;

  for (const key in form)
    values[key] = (form as any)[key];

  return (
    <pre>{JSON.stringify(values, null, 2)}</pre>
  );
}
