import { test, expect } from '@playwright/test';
import { AllureReporter } from '@playwright/allure-playwright';

const allureReporter = new AllureReporter();

test('User Registration with Extremely Long Username', async ({ page }) => {
  await page.goto('/register');
  await page.fill('#username', 'a'.repeat(1000));
  await page.fill('#email', 'newuser@example.com');
  await page.fill('#password', 'password123');
  await page.click('#registerButton');
  await expect(page).toHaveText('#error', 'Username is too long');
});