import { test, expect } from '@playwright/test';
import { AllureReporter } from 'allure-playwright';
import { cluster } from 'cluster';

const allure = new AllureReporter();
const numCPUs = require('os').cpus().length;

test('Payment performance under load (100 concurrent users)', async ({ page }, testInfo) => {
  if (cluster.isMaster) {
    console.log(`Master ${process.pid} is running`);

    for (let i = 0; i < numCPUs; i++) {
      cluster.fork();
    }

    cluster.on('exit', (worker, code, signal) => {
      console.log(`worker ${worker.process.pid} died`);
    });
  } else {
    await page.goto('https://example.com/make-payment');
    await page.fill('input[name="cardNumber"]', '4242424242424242');
    await page.fill('input[name="expiryMonth"]', '12');
    await page.fill('input[name="expiryYear"]', '2025');
    await page.fill('input[name="cvv"]', '123');
    await page.click('button[type="submit"]');
    await expect(page).toContainText('Payment successful');
  }
});