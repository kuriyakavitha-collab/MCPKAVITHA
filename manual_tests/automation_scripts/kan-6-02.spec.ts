import { test, expect } from '@playwright/test';
import { AllureReporter } from '@playwright/allure-playwright';

const allureReporter = new AllureReporter();

test('User Registration Failure with Duplicate Username', async ({ page }) => {
  await page.goto('/register');
  await page.fill('#username', 'existinguser');
  await page.fill('#email', 'newemail@example.com');
  await page.fill('#password', 'password123');
  await page.click('#registerButton');
  await expect(page).toHaveText('#error', 'Username already exists');
});