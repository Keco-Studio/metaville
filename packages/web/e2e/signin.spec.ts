import { expect, test } from '@playwright/test';

test('opening a link shows a button, and only pressing it uses the link', async ({ page }) => {
  const used: string[] = []; await page.route('**/api/session', async r => { used.push(r.request().postData() ?? r.request().method()); await r.fulfill({ status: used.length === 1 ? 400 : 200, json: used.length === 1 ? { error: 'This link has been used or is too old. Ask for a new one.' } : {} }); });
  await page.goto('/signin.html#abc'); await expect(page.getByRole('button', { name: 'Sign in' })).toBeVisible(); expect(page.url()).not.toContain('abc'); await page.waitForTimeout(400); expect(used).toEqual([]);
  await page.getByRole('button', { name: 'Sign in' }).click(); await expect(page.getByRole('status')).toContainText('too old'); expect(used).toEqual(['{"token":"abc"}']); await expect(page.getByLabel('Your email address')).toBeFocused();
  await page.goto('/'); await page.goto('/signin.html#def'); await page.getByRole('button', { name: 'Sign in' }).click(); await expect(page).toHaveURL(/\/$/); await expect(page.locator('body')).toHaveAttribute('data-status', 'live');
});
test('asking for a link says what happens next, against the real server', async ({ page }) => {
  await page.goto('/signin.html'); await page.getByLabel('Your email address').fill('nonsense'); await page.getByRole('button', { name: 'Send me a link' }).click(); await expect(page.getByRole('status')).toContainText('does not look like an email address');
  await page.getByLabel('Your email address').fill(`p${Date.now()}@example.com`); await page.keyboard.press('Enter'); await expect(page.getByRole('status')).toContainText('Look in your mail'); expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});
test('the page says what joining is and what it takes, before it asks for anything', async ({ page }) => {
  await page.goto('/signin.html'); const what = page.locator('#what');
  for (const words of ['someone of your own', 'take the controls', 'DeepSeek key', 'no password']) await expect(what).toContainText(words);
  expect((await what.boundingBox())!.y).toBeLessThan((await page.getByLabel('Your email address').boundingBox())!.y);
  // Whoever comes from their mail knows all that.
  await page.goto('/'); await page.goto('/signin.html#abc'); await expect(page.getByRole('button', { name: 'Sign in' })).toBeVisible(); await expect(what).toBeHidden();
});
