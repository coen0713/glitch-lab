import { expect, type Page } from '@playwright/test';

/** Records console errors and uncaught exceptions from now on. */
export function watchErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  page.on('pageerror', (e) => errors.push(e.message));
  return errors;
}

export const button = (page: Page, name: string | RegExp) =>
  page.getByRole('button', { name, exact: typeof name === 'string' }).first();

export async function go(page: Page, ...names: string[]) {
  for (const n of names) await button(page, n).click();
}

export async function openExample(page: Page, name: string) {
  await page.getByText('Examples', { exact: true }).click();
  await button(page, name).click();
}

export async function expectNoSidewaysScroll(page: Page) {
  const extra = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(extra).toBeLessThanOrEqual(0);
}
