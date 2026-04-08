import { test, expect } from '@playwright/test';
import { AllureReporter } from 'allure-playwright';

const allure = new AllureReporter();

test('Successful payment with valid card details', async ({ page }) => {
  await page.goto('https://example.com/make-payment');
  await page.fill('input[name="cardNumber"]', '4242424242424242');
  await page.fill('input[name="expiryMonth"]', '12');
  await page.fill('input[name="expiryYear"]', '2025');
  await page.fill('input[name="cvv"]', '123');
  await page.click('button[type="submit"]');
  await expect(page).toContainText('Payment successful');
});