import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { expectNoSidewaysScroll, go, watchErrors } from './helpers';

const PAGES: [string, string[]][] = [
  ['expression', []],
  ['hazards', ['Hazards & timing']],
  ['hazards fixed', ['Hazards & timing', 'Fix it']],
  ['editor', ['Hazards & timing', 'Drawn']],
  ['flip-flops', ['Sequential']],
  ['counters', ['Sequential', 'Counters']],
  ...[
    '1. Diagram',
    '2. State table',
    '3. Minimize states',
    '4. Assign codes',
    '5. Excitation',
    '6. K-maps',
    '7. Circuit',
    '8. Simulate',
  ].map((t): [string, string[]] => [t, ['Sequential', 'State machines', t]]),
  ['analysis', ['Sequential', 'Circuit to diagram']],
  ['clock timing', ['Sequential', 'Clock timing']],
  ...[
    'Minimize a function',
    'Find the hazard',
    'Timing diagram',
    'Minimize states',
    'Excitation equation',
    'Clock timing',
  ].map((t): [string, string[]] => [`practice ${t}`, ['Practice', t, 'Show solution']]),
];

async function audit(page: Page) {
  const { violations } = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21aa'])
    .analyze();
  expect(
    violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).slice(0, 3)}`),
  ).toEqual([]);
}

for (const [name, path] of PAGES) {
  test(`accessible, error-free and fits 1280×720: ${name}`, async ({ page }) => {
    const errors = watchErrors(page);
    await page.goto('/');
    await go(page, ...path);
    await expectNoSidewaysScroll(page);
    await audit(page);
    await page.keyboard.press('p');
    await expectNoSidewaysScroll(page);
    await audit(page);
    expect(errors).toEqual([]);
  });
}

test('a hard 6-variable function stays responsive', async ({ page }) => {
  await page.goto('/');
  const field = page.getByLabel('Expression', { exact: true });
  const start = Date.now();
  await field.fill("AB'C + D'EF + A'CE + BD'F + ACDE' + B'C'F' + A^D^F");
  await expect(page.locator('.kmap text.index')).toHaveCount(64);
  await expect(page.getByTestId('min-sop')).toContainText('+');
  expect(Date.now() - start).toBeLessThan(4000);
  const click = Date.now();
  await page.locator('.kmap [role=button]').nth(20).click();
  await expect(page.getByTestId('min-sop')).toBeVisible();
  expect(Date.now() - click).toBeLessThan(3000);
});

test('a 16-state machine stays responsive', async ({ page }) => {
  await page.goto('/');
  await go(page, 'Sequential', 'State machines');
  for (let i = 4; i < 16; i++) await go(page, 'Add state');
  await expect(page.getByRole('button', { name: 'Add state' })).toBeDisabled();
  await go(page, '2. State table');
  const cells = page.getByRole('region', { name: 'State table' }).locator('select');
  const n = await cells.count();
  for (let i = 8; i < n; i++) await cells.nth(i).selectOption({ index: 2 + ((i * 7 + 3) % 16) });
  for (const tab of ['3. Minimize states', '6. K-maps', '7. Circuit', '8. Simulate']) {
    const start = Date.now();
    await go(page, tab);
    await expect(page.locator('main .panel').first()).toBeVisible();
    expect(Date.now() - start, tab).toBeLessThan(3000);
  }
  await expect(page.getByTestId('verify')).toContainText('matches the diagram');
});
