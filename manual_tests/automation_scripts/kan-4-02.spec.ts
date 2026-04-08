import { test, expect } from '@playwright/test';
import { allure } from 'allure-playwright';

test('KAN-4: Invalid Auth', async ({ page }) => {
  allure.title('[Negative] User Registration');
  allure.severity('normal');

  await page.goto('https://fliptestmax.atlassian.net');
  await page.locator('#id').fill('wrong');
  await expect(page.locator('.error')).toBeVisible();
});