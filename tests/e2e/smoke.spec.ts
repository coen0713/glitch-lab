import { expect, test } from '@playwright/test';
import { EXAMPLES } from '../../src/state/examples';
import { button, expectNoSidewaysScroll, go, openExample, watchErrors } from './helpers';

test.beforeEach(({ page }) => page.goto('/').then(() => undefined));

for (const example of EXAMPLES) {
  test(`example loads: ${example.name}`, async ({ page }) => {
    const errors = watchErrors(page);
    await openExample(page, example.name);
    await expect(page.getByText(example.about)).toBeVisible();
    await expectNoSidewaysScroll(page);
    const play = button(page, 'Play');
    if (await play.isVisible()) {
      await play.click();
      await expect(page.locator('.time-now')).not.toHaveText(/^(t = 0|0%)$/);
    }
    expect(errors).toEqual([]);
  });
}

for (const name of ['Classic static-1 hazard', '2:1 MUX with a hazard']) {
  test(`${name}: glitch shows before the fix and is gone after`, async ({ page }) => {
    await openExample(page, name);
    await expect(page.getByTestId('glitch-count')).toContainText('1 glitch');
    await expect(page.getByTestId('glitch-mark')).toHaveCount(1);
    await go(page, 'Fix it');
    await expect(page.getByTestId('glitch-count')).toContainText('No glitch');
    const after = page.getByTestId('after-fix');
    await expect(after).toBeVisible();
    await expect(after.getByTestId('glitch-mark')).toHaveCount(0);
    await go(page, 'Undo the fix');
    await expect(page.getByTestId('glitch-count')).toContainText('1 glitch');
  });
}

test('a slow inertial gate swallows the glitch', async ({ page }) => {
  await openExample(page, 'Glitch removed by a slow gate');
  await expect(page.getByTestId('glitch-count')).toContainText('No glitch');
  await go(page, 'Transport');
  await expect(page.getByTestId('glitch-count')).toContainText('1 glitch');
});

test('typing an expression updates everything, and errors are explained', async ({ page }) => {
  const field = page.getByLabel('Expression', { exact: true });
  await field.fill('AB + ABC + A');
  await expect(page.getByTestId('min-sop')).toContainText('A');
  await field.fill('AB + (C');
  await expect(page.getByRole('alert')).toContainText('Position');
});

test('clicking a K-map cell changes the function', async ({ page }) => {
  const before = await page.getByTestId('min-sop').textContent();
  await page.locator('.kmap [role=button]').first().click();
  await expect(page.getByTestId('min-sop')).not.toHaveText(before!);
});

test('draw a circuit: add, drag, wire and simulate', async ({ page }) => {
  await go(page, 'Hazards & timing', 'Drawn');
  const canvas = page.getByRole('group', { name: 'Circuit editor canvas' });
  await expect(canvas).toBeVisible();
  const parts = canvas.locator('.part');
  const count = await parts.count();
  await go(page, 'NOT');
  await expect(parts).toHaveCount(count + 1);
  const added = parts.last();
  const at = (await added.boundingBox())!;
  await page.mouse.move(at.x + at.width / 2, at.y + at.height / 2);
  await page.mouse.down();
  await page.mouse.move(at.x + at.width / 2 + 60, at.y + at.height / 2 + 90, { steps: 5 });
  await page.mouse.up();
  expect((await added.boundingBox())!.y).toBeGreaterThan(at.y + 40);
  await expect(page.getByText(/not connected/i).first()).toBeVisible();

  const wires = canvas.locator('.wire');
  const before = await wires.count();
  await canvas.getByRole('button', { name: /^Input A, output pin/ }).click();
  await canvas.getByRole('button', { name: 'NOT, input pin 1' }).last().click();
  await expect(wires).toHaveCount(before + 1);
  await added.getByRole('button', { name: 'NOT. Select' }).click();
  await go(page, 'Delete part');
  await expect(parts).toHaveCount(count);
  await expect(page.getByTestId('glitch-count')).toContainText('1 glitch');
});

test('a drawn circuit can be rebuilt without hazards', async ({ page }) => {
  await go(page, 'Hazards & timing', 'Drawn', 'Rebuild hazard-free');
  await expect(page.getByTestId('after-fix')).toBeVisible();
  await expect(page.getByTestId('glitch-count')).toContainText('No glitch');
});

test('state machine: draw, validate, synthesize and verify', async ({ page }) => {
  const errors = watchErrors(page);
  await openExample(page, '"101" detector, Moore');
  await go(page, 'Add state');
  await expect(page.getByText(/S4 has no transition/i).first()).toBeVisible();
  await go(page, '8. Simulate');
  await expect(page.getByText('Finish the diagram first')).toBeVisible();
  await go(page, '1. Diagram', 'Draw transition');
  await page.getByRole('button', { name: 'State S4' }).click();
  await page.getByRole('button', { name: 'State S0, reset state' }).click();
  await go(page, '8. Simulate');
  await expect(page.getByTestId('verify')).toContainText('matches the diagram');
  await go(page, '4. Assign codes', 'One-hot', '5. Excitation', 'JK flip-flops', '8. Simulate');
  await expect(page.getByTestId('verify')).toContainText('matches the diagram');
  expect(errors).toEqual([]);
});

test('redundant machine reduces from seven states to four', async ({ page }) => {
  await openExample(page, 'Machine with equivalent states');
  await go(page, '3. Minimize states', 'Show result');
  await expect(page.getByText('Both methods agree')).toBeVisible();
  await expect(page.getByText(/7 states → \d/)).toBeVisible();
});

test('a synthesized machine feeds the clock timing page', async ({ page }) => {
  await openExample(page, '"101" detector, Moore');
  await go(page, '7. Circuit', 'Analyze clock timing');
  await expect(page.getByText("state machine's critical path")).toBeVisible();
  await expect(page.getByTestId('fmax')).toContainText('MHz');
});

test('circuit to diagram opens in the designer', async ({ page }) => {
  await go(page, 'Sequential', 'Circuit to diagram', 'Open in the designer', '8. Simulate');
  await expect(page.getByTestId('verify')).toContainText('matches the diagram');
});

test('exports download real files', async ({ page }) => {
  await openExample(page, 'Classic static-1 hazard');
  const panel = page.getByRole('region', { name: 'Timing diagram', exact: true }).first();
  for (const [label, name] of [
    ['PNG image', 'waveform.png'],
    ['SVG image', 'waveform.svg'],
    ['CSV data', 'waveform.csv'],
  ]) {
    await panel.getByText('Export', { exact: true }).click();
    const wait = page.waitForEvent('download');
    await panel.getByRole('button', { name: label }).click();
    const file = await wait;
    expect(file.suggestedFilename()).toBe(name);
    const chunks: Buffer[] = [];
    for await (const c of await file.createReadStream()) chunks.push(c as Buffer);
    const data = Buffer.concat(chunks);
    expect(data.length).toBeGreaterThan(40);
    if (name.endsWith('png')) expect(data.subarray(1, 4).toString()).toBe('PNG');
    if (name.endsWith('svg')) expect(data.toString()).toContain('<svg');
  }
});

test('a share link restores the same work', async ({ page }) => {
  await page.getByLabel('Expression', { exact: true }).fill("A'C + BD");
  await page.getByText('File', { exact: true }).click();
  await go(page, 'Copy share link');
  await expect(page).toHaveURL(/#s=/);
  const url = page.url();
  await page.goto('about:blank');
  await page.goto(url);
  await expect(page.getByTestId('min-sop')).toContainText("A'C + BD");
});

test('save and open a file', async ({ page }) => {
  await openExample(page, 'Hold violation from clock skew');
  await page.getByText('File', { exact: true }).click();
  const wait = page.waitForEvent('download');
  await go(page, 'Save to file');
  const path = await (await wait).path();
  await page.getByText('File', { exact: true }).click();
  await go(page, 'Start over');
  await expect(page.getByText('✗ Violated')).toHaveCount(0);
  await page.locator('input[type=file]').setInputFiles(path);
  await expect(page.getByText('✗ Violated')).toBeVisible();
  await page.locator('input[type=file]').setInputFiles({
    name: 'bad.json',
    mimeType: 'application/json',
    buffer: Buffer.from('{"nope":1}'),
  });
  await expect(page.getByText('not a Glitch Lab file')).toBeVisible();
});

test('P toggles projector mode, but not while typing', async ({ page }) => {
  const root = page.locator('html');
  await page.keyboard.press('p');
  await expect(root).toHaveClass(/projector/);
  await expectNoSidewaysScroll(page);
  await page.keyboard.press('p');
  await expect(root).not.toHaveClass(/projector/);
  await page.getByLabel('Expression', { exact: true }).press('p');
  await expect(root).not.toHaveClass(/projector/);
});

test('practice: check, solution and link', async ({ page }) => {
  await page.goto('/#practice=hazard.1');
  await expect(page.getByText('Problem 1')).toBeVisible();
  const verdict = page.getByTestId('verdict');
  await go(page, 'Check answer');
  await expect(verdict).toContainText('✗');
  await page.getByRole('group', { name: 'Changing input' }).getByText('D').click();
  await page.getByLabel('Extra term that fixes it:').fill('CB');
  await go(page, 'Check answer');
  await expect(verdict).toContainText('✓ Correct');
  await go(page, 'Show solution');
  await expect(page.getByText('Add the consensus term')).toBeVisible();
  await go(page, 'Timing diagram');
  await page.locator('.cycle-grid .bit').first().click();
  await expect(page.getByTestId('verdict')).toBeEmpty();
});
