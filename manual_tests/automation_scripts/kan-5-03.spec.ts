import { test, expect } from '@playwright/test';
import { AllureReporter } from 'allure-playwright';

const allure = new AllureReporter();

test('Payment with card details at edge case (empty fields)', async ({ page }) => {
  await page.goto('https://example.com/make-payment');
  await page.click('button[type="submit"]');
  await expect(page).toContainText('Please fill in all fields');
});