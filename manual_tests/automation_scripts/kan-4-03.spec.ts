import { test, expect } from '@playwright/test';
import { allure } from 'allure-playwright';

test('KAN-4: Concurrency', async ({ page }) => {
  allure.severity('minor');
  await page.goto('https://fliptestmax.atlassian.net');
  await Promise.all([page.click('#btn'), page.click('#btn')]);
});