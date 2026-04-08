import { test, expect } from '@playwright/test';
import { AllureReporter } from '@playwright/allure-playwright';

const allureReporter = new AllureReporter();

test('Successful User Registration with Valid Credentials', async ({ page }) => {
  await page.goto('/register');
  await page.fill('#username', 'newuser');
  await page.fill('#email', 'newuser@example.com');
  await page.fill('#password', 'password123');
  await page.click('#registerButton');
  await expect(page).toHaveURL('/login');
});