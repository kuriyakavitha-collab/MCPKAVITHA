import { test, expect } from '@playwright/test';
import { AllureReporter } from '@playwright/allure-playwright';

const allureReporter = new AllureReporter();

test('Security Test for SQL Injection Vulnerability in User Registration', async ({ page }) => {
  await page.goto('/register');
  await page.fill('#username', "Robert'); DROP TABLE users; --");
  await page.fill('#email', 'newuser@example.com');
  await page.fill('#password', 'password123');
  await page.click('#registerButton');
  await expect(page).toHaveText('#error', 'SQL syntax error');
});