import { test, expect } from '@playwright/test';
import { AllureReporter } from '@playwright/allure-playwright';

const allureReporter = new AllureReporter();

const numUsers = 100;

test('Performance Test for Concurrent User Registrations', async ({ page }) => {
  const promises = [];
  for (let i = 0; i < numUsers; i++) {
    promises.push(registerUser(page, `user${i}`, `user${i}@example.com`, 'password123'));
  }
  await Promise.all(promises);
});

async function registerUser(page, username, email, password) {
  await page.goto('/register');
  await page.fill('#username', username);
  await page.fill('#email', email);
  await page.fill('#password', password);
  await page.click('#registerButton');
  await expect(page).toHaveURL('/login');
}