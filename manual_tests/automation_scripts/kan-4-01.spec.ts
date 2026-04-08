import { test, expect } from '@playwright/test';
import { allure } from 'allure-playwright';

test('KAN-4: User Registration', async ({ page }) => {
  allure.title('[Positive] User Registration');
  allure.description('Verify story KAN-4 flow');
  allure.severity('critical');

  await page.goto('https://fliptestmax.atlassian.net');
  await expect(page).toHaveURL(/.*dashboard/);
});