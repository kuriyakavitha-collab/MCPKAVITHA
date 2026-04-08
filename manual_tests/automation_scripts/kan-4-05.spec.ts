import { test, expect } from '@playwright/test';
import { allure } from 'allure-playwright';

test('KAN-4: Security', async ({ page, request }) => {
  allure.severity('blocker');
  const res = await request.get('https://fliptestmax.atlassian.net/api/v1/secure');
  expect(res.status()).toBe(403);
});