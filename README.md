# Jira Story Visualizer & Automation Architect 🚀

Welcome to your ultimate Jira testing factory! This application allows you to connect to your Jira project, fetch User Stories, automatically generate an entire suite of Playwright test cases, and synchronize them as physical files to your computer—all culminating in a beautiful Allure reporting dashboard.

## 🌟 The Workflow Steps

### Step 1: Connect & Fetch
- When you load the web UI (`http://localhost:5173/`), enter your **Jira Story ID** (for example, `KAN-5` or `KAN-6`).
- Click **"Fetch Story"**. 
- The system will use the Node.js backend to securely reach into Jira and retrieve that specific user story.

### Step 2: Instant Test Case Factory
- The moment a story is fetched, the AI Test Architect kicks in.
- It analyzes your Jira Story Summary and automatically generates a **5-Tier Test Suite**:
  1. **Positive Path** (Happy flow)
  2. **Negative Path** (Error handling)
  3. **Edge Case** (Concurrency)
  4. **Performance** (Latency checks)
  5. **Security** (Unauthorized API access)
- Each test is generated with a unique corresponding **Playwright TypeScript (`.spec.ts`)** automation script tailored to the story.

### Step 3: Physical File Synchronization 📁
- *You can click "Review ▼" to read the code in the UI.*
- **Importantly**, as soon as the UI creates these 5 test cases, it automatically pushes them to your backend proxy server.
- The server creates **real, physical `.spec.ts` files** on your computer!
- You can find them in VS Code by navigating to: `manual_tests/automation_scripts/`
- Because they are real files, you can **Right-Click** them in your IDE to execute them directly!

### Step 4: Run the Tests & Allure Output 📊
- Your `playwright.config.ts` has been wired up to automatically generate **Allure Results**.
- Open your VS Code Terminal inside the `AutomationProject` directory and run your tests.
- When finished, go to the web UI and click the **"Execution Report"** button to see a beautiful native visual breakdown.
- To see the **Official Allure Server HTML Report**, generate it by pasting this into your terminal:
  `npx playwright test --reporter=line,allure-playwright && allure serve allure-results`

## ⚙️ Quick Start Requirements
- Ensure your Express Proxy Server is running: `npm run server`
- Ensure your React frontend is running: `npm run dev`
- Ensure you have installed the reporting packages: `npm install --save-dev allure-playwright allure-commandline` (inside your Playwright folder).