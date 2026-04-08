# Manual Test Case: KAN-5 - Make Payment

## Test Case ID: TC-MAN-001
**Title**: Verify successful payment processing on SauceDemo
**Priority**: High
**Pre-conditions**:
1. User is logged into the SauceDemo application.
2. At least one item is added to the shopping cart.

## Test Steps:
1. Click on the shopping cart icon.
2. Click the "Checkout" button.
3. Enter valid First Name, Last Name, and Zip/Postal Code.
4. Click the "Continue" button.
5. Review the order summary (Total amount).
6. Click the "Finish" button.

## Expected Results:
- User is redirected to `checkout-complete.html`.
- Display message "Thank you for your order!"
- The cart should be cleared.

## Screenshot:
![App Screenshot](../screenshots/app_screenshot.png)
