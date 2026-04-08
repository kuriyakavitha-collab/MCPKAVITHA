import { test, expect } from '@playwright/test';
import { allure } from 'allure-playwright';

test('KAN-4: Performance', async ({ page }) => {
  allure.severity('trivial');
  const start = Date.now();
  await page.goto('https://fliptestmax.atlassian.net');
  expect(Date.now() - start).toBeLessThan(3000);
});