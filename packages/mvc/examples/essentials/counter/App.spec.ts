import { expect, test } from '@examples/e2e';

test('will increment, decrement and reset', async ({ page, open }) => {
  await open('essentials/counter');
  const current = page.locator('pre');

  await expect(page.getByRole('heading', { name: 'Counter' })).toBeVisible();

  await expect(current).toHaveText('1');
  await page.getByRole('button', { name: '+' }).click();
  await page.getByRole('button', { name: '+' }).click();
  await expect(current).toHaveText('3');

  await page.getByRole('button', { name: '−' }).click();
  await expect(current).toHaveText('2');

  await current.click();
  await expect(current).toHaveText('1');
});
