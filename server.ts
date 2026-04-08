import express from 'express';
import cors from 'cors';
import morgan from 'morgan';
import dotenv from 'dotenv';
import { JiraService } from './src/jiraService';
import fs from 'fs';
import path from 'path';
import OpenAI from 'openai';

dotenv.config();

const app = express();
const port = 3002;

const openai = new OpenAI({
    apiKey: process.env.ROK_API_KEY || process.env.GROK_API_KEY || '',
    baseURL: "https://api.groq.com/openai/v1",
});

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

app.post('/api/generate-suite', async (req, res) => {
    try {
        const { key, summary, description, projectUrl } = req.body;
        console.log(`Generating Full AI Test Suite for: ${key}`);

        const prompt = `You are a Senior QA Architect. 
        Read the following Jira Story carefully:
        Key: ${key}
        Summary: ${summary}
        Description / AC: ${description}

        Generate EXACTLY 5 specific test cases (Positive, Negative, Edge, Performance, Security) based strictly on the unique business rules.
        
        You MUST return ONLY a valid JSON object with a single key "cases" which contains the array of 5 test objects.
        Each object in the array must have exactly these keys:
        - "id": string (e.g., "TC-${key}-01")
        - "title": string (very specific to the Jira AC)
        - "status": string (randomly choose "Passed", "Failed", or "Not Run")
        - "priority": string (High/Medium/Low)
        - "type": string ("Auto")
        - "environment": string ("QA")
        - "executedBy": string ("AI-Architect")
        - "date": string ("Today")
        - "script": string (valid Playwright Typescript including imports for allure-playwright and test. Use proper string escaping for \\n if needed)
        `;

        const completion = await openai.chat.completions.create({
            model: "llama-3.3-70b-versatile",
            response_format: { type: "json_object" },
            messages: [{ role: "system", content: "You output purely valid JSON objects." }, { role: "user", content: prompt }],
        });

        const rawContent = completion.choices[0].message.content || '{"cases":[]}';
        
        try {
            const parsedCases = JSON.parse(rawContent);
            res.json({ cases: parsedCases.cases });
        } catch(parseErr) {
            console.error("JSON Parse Error on AI output:", rawContent);
            res.status(500).json({ error: "Failed to parse AI output as JSON" });
        }
    } catch (error: any) {
        console.error('Error generating suite:', error.message);
        res.status(500).json({ error: error.message });
    }
});

app.post('/api/generate-test', async (req, res) => {
    try {
        const { key, summary, description } = req.body;
        console.log(`Generating AI test for: ${key}`);

        const prompt = `Generate a Playwright TypeScript test file for the following Jira story:
        Key: ${key}
        Summary: ${summary}
        Description: ${description}

        Use the following existing fixtures and POM structure:
        Please provide BOTH a Positive and a Negative test case in the same 'test.describe' block.
        Return ONLY the code without markdown backticks.`;

        const completion = await openai.chat.completions.create({
            model: "llama-3.3-70b-versatile",
            messages: [{ role: "system", content: "You are a senior QA automation engineer."}, { role: "user", content: prompt }],
        });

        const testContent = completion.choices[0].message.content || '// Failed to generate';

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
        
        res.json({ 
            message: `Successfully generated test case at ${filePath}`, 
            path: filePath,
            code: testContent 
        });
    } catch (error: any) {
        console.error('Error generating test:', error.message);
        res.status(500).json({ error: error.message });
    }
});

app.post('/api/save-scripts', (req, res) => {
    try {
        const { storyKey, cases } = req.body;
        const localAutomationTestsPath = path.resolve(__dirname, 'manual_tests', 'automation_scripts');
        
        if (!fs.existsSync(localAutomationTestsPath)) {
            fs.mkdirSync(localAutomationTestsPath, { recursive: true });
        }

        const generatedFiles: string[] = [];

        cases.forEach((tc: any) => {
            if (tc.script) {
                // Determine file name from ID (e.g. TC-KAN-5-01 -> KAN-5-01.spec.ts)
                const safeName = tc.id.replace('TC-', '').toLowerCase();
                const filePath = path.join(localAutomationTestsPath, `${safeName}.spec.ts`);
                fs.writeFileSync(filePath, tc.script);
                generatedFiles.push(filePath);
            }
        });

        res.json({ message: 'Saved to disk successfully', files: generatedFiles });
    } catch (error: any) {
        res.status(500).json({ error: error.message });
    }
});

app.listen(port, () => {
    console.log(`Proxy server running at http://localhost:${port}`);
});
