import express from 'express';
import cors from 'cors';
import morgan from 'morgan';
import dotenv from 'dotenv';
import { JiraService } from './src/jiraService';
import fs from 'fs';
import path from 'path';

dotenv.config();

const app = express();
const port = 3001;

app.use(cors());
app.use(morgan('dev'));
app.use(express.json());

const jiraConfig = {
    apiKey: process.env.JIRA_API_KEY || '',
    username: process.env.JIRA_USERNAME || '',
    projectUrl: process.env.JIRA_PROJECT_URL || '',
    storyId: '', 
    email: process.env.JIRA_EMAIL || ''
};

const jiraService = new JiraService(jiraConfig);

app.get('/api/story/:id', async (req, res) => {
    try {
        const id = req.params.id;
        console.log(`Fetching story: ${id}`);
        const story = await jiraService.fetchStoryById(id);
        res.json(story);
    } catch (error: any) {
        console.error('Error fetching story:', error.message);
        res.status(500).json({ error: error.message });
    }
});

app.post('/api/generate-test', async (req, res) => {
    try {
        const { key, summary, description } = req.body;
        console.log(`Generating test for: ${key}`);

        const testContent = `import { test, expect } from '../fixtures/pomFixtures';

/**
 * Jira Story: ${key} - ${summary}
 * Description: ${description}
 */
test.describe('Jira Story ${key}: ${summary}', () => {
  
  test('Positive TC: Successful Workflow for ${key}', async ({ page, loginPage, inventoryPage, cartPage, checkoutPage }) => {
    await loginPage.goto();
    await loginPage.login('standard_user', 'secret_sauce');
    
    // Steps generated for: ${summary}
    await inventoryPage.addProductToCart('sauce-labs-backpack');
    await inventoryPage.goToCart();
    await cartPage.proceedToCheckout();
    
    await checkoutPage.fillUserDetails('Kavitha', 'K', '682024');
    await checkoutPage.continueCheckout();
    
    await expect(checkoutPage.summaryTotalLabel).toContainText('Total: $');
    await checkoutPage.finishCheckout();
    
    await expect(page).toHaveURL(/.*checkout-complete.html/);
    await expect(checkoutPage.completeHeaderLabel).toHaveText('Thank you for your order!');
  });

  test('Negative TC: Missing Mandatory Fields for ${key}', async ({ page, loginPage, inventoryPage, cartPage, checkoutPage }) => {
    await loginPage.goto();
    await loginPage.login('standard_user', 'secret_sauce');
    
    await inventoryPage.addProductToCart('sauce-labs-backpack');
    await inventoryPage.goToCart();
    await cartPage.proceedToCheckout();
    
    // Attempting to continue without filling details
    await checkoutPage.continueCheckout();
    
    // Verify error message
    await expect(checkoutPage.errorMessage).toBeVisible();
    await expect(checkoutPage.errorMessage).toContainText('Error: First Name is required');
  });
});
`;

        // Determine the path to AutomationProject/tests
        // Workspace root is MCPKAVITHA, AutomationProject is a sibling
        const automationTestsPath = path.resolve(__dirname, '..', 'AutomationProject', 'tests');
        
        // If the sibling doesn't exist, we might be in the 'automation' folder we created earlier
        const localAutomationTestsPath = path.resolve(__dirname, 'automation', 'tests');
        
        const finalPath = fs.existsSync(automationTestsPath) ? automationTestsPath : localAutomationTestsPath;
        
        if (!fs.existsSync(finalPath)) {
            // Fallback to local 'automation' directory if sibling doesn't exist
            fs.mkdirSync(finalPath, { recursive: true });
        }

        const fileName = `jira-${key.toLowerCase()}.spec.ts`;
        const filePath = path.join(finalPath, fileName);
        
        fs.writeFileSync(filePath, testContent);
        
        res.json({ message: `Successfully generated test case at ${filePath}`, path: filePath });
    } catch (error: any) {
        console.error('Error generating test:', error.message);
        res.status(500).json({ error: error.message });
    }
});

app.listen(port, () => {
    console.log(`Proxy server running at http://localhost:${port}`);
});
