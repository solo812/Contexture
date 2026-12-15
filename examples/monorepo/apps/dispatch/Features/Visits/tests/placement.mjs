import assert from 'node:assert/strict';

// Used by the Compose pilot in a real browser.
export async function checkWarning(page) {
  const output = page.locator('output');
  await page.getByRole('button', { name: 'Save visit', exact: true }).click();
  await output.filter({ hasText: 'Visit saved' }).waitFor();
  assert.match(await output.innerText(), /missing site contact/);
  return output.innerText();
}
