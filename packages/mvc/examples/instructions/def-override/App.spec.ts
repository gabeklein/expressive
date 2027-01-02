import { expect, test } from '../../../../../examples/e2e';

test('will keep the peak however level is redeclared', async ({ page, open }) => {
  await open('instructions/def-override');

  for (const [label, level] of [['Meter', 2], ['Loud', 8], ['Mixed', 7]] as const) {
    const meter = page.getByRole('region', { name: label });
    const value = meter.locator('output');

    await expect(value).toHaveText(String(level));
    await expect(meter.getByText(`peak ${level}`)).toBeVisible();

    await meter.getByText('+').click();
    await expect(value).toHaveText(String(level + 1));
    await expect(meter.getByText(`peak ${level + 1}`)).toBeVisible();

    await meter.getByText('−').click();
    await expect(value).toHaveText(String(level));
    await expect(meter.getByText(`peak ${level + 1}`)).toBeVisible();
  }
});
