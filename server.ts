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

const groqApiKey =
    process.env.GROQ_API_KEY ||
    process.env.GROK_API_KEY ||
    process.env.ROK_API_KEY ||
    '';

const groqModel =
    process.env.GROQ_MODEL ||
    process.env.GROK_MODEL ||
    'llama-3.3-70b-versatile';

const openai = new OpenAI({
    apiKey: groqApiKey,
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

function getJiraServiceFromPayload(payload: any) {
    const dynamicConfig = {
        apiKey: payload?.apiToken || payload?.apiKey || jiraConfig.apiKey,
        username: payload?.jiraEmail || payload?.username || jiraConfig.username,
        projectUrl: payload?.projectUrl || jiraConfig.projectUrl,
        storyId: ''
    };
    return new JiraService(dynamicConfig);
}

app.post('/api/jira/context', async (req, res) => {
    try {
        const dynamicJiraService = getJiraServiceFromPayload(req.body);
        const projectUrl = String(req.body?.projectUrl || jiraConfig.projectUrl || '');

        // validate credentials first (gives fast feedback for wrong email/token)
        const user = await dynamicJiraService.validateCredentials();

        // project key extraction from URL (supports project URLs). If URL is just site URL, derive.
        let projectKey = JiraService.extractProjectKeyFromUrl(projectUrl);
        let projects: Array<{ key: string; name: string }> | undefined;

        if (!projectKey) {
            const all = await dynamicJiraService.listProjects(50);
            if (all.length === 1) {
                projectKey = all[0].key;
            } else if (all.length > 1) {
                projects = all.map(p => ({ key: p.key, name: p.name }));
                // Keep the flow seamless: if URL doesn't contain a key, pick first accessible project.
                projectKey = all[0].key;
            } else {
                const err: any = new Error('No Jira projects found for this account.');
                err.status = 404;
                throw err;
            }
        }

        const stories = await dynamicJiraService.fetchUserStoriesWithLinkedTests(projectKey, 25);

        res.json({
            user,
            projectKey,
            stories,
            projects,
            message: projects && projects.length > 1
                ? `Project key was not found in URL. Auto-selected ${projectKey}.`
                : undefined
        });
    } catch (error: any) {
        res.status(error?.status || 500).json({ error: error.message });
    }
});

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

app.post('/api/story/:id', async (req, res) => {
    try {
        const id = req.params.id;
        const dynamicJiraService = getJiraServiceFromPayload(req.body);
        console.log(`Fetching story from dynamic Jira URL: ${id}`);
        const story = await dynamicJiraService.fetchStoryById(id);
        res.json(story);
    } catch (error: any) {
        console.error('Error fetching story from dynamic Jira URL:', error.message);
        res.status(error?.status || 500).json({ error: error.message });
    }
});

app.post('/api/jira/:id/generate-linked-scripts', async (req, res) => {
    try {
        const id = req.params.id;
        const { summary, description, linkedTests } = req.body || {};
        const tests = Array.isArray(linkedTests) ? linkedTests.slice(0, 10) : [];

        if (!tests.length) {
            return res.json({ cases: [] });
        }

        const generated: Array<{ id: string; script: string }> = [];

        for (const t of tests) {
            const tcId = String(t?.key || '');
            const tcTitle = String(t?.summary || `Linked test for ${id}`);
            const tcStatus = String(t?.status || 'Not Run');

            const prompt = `You are a senior QA automation engineer.
Generate a Playwright TypeScript test script for this Jira linked testcase.

Story Key: ${id}
Story Summary: ${summary || ''}
Story Description: ${description || ''}

Linked Test Case:
- ID: ${tcId}
- Title: ${tcTitle}
- Status: ${tcStatus}

Requirements:
- Return ONLY a valid JSON object with:
  - "id": string (same as testcase ID)
  - "script": string (valid Playwright TypeScript with imports and one focused test)
- Script must be specific to this testcase title, not generic.
- Include clear assertion(s).`;

            const completion = await openai.chat.completions.create({
                model: groqModel,
                response_format: { type: "json_object" },
                messages: [
                    { role: "system", content: "You output purely valid JSON objects." },
                    { role: "user", content: prompt }
                ],
            });

            const raw = completion.choices[0].message.content || '{}';
            try {
                const parsed = JSON.parse(raw);
                generated.push({
                    id: parsed.id || tcId,
                    script: parsed.script || ''
                });
            } catch {
                generated.push({ id: tcId, script: '' });
            }
        }

        res.json({ cases: generated });
    } catch (error: any) {
        console.error('Error generating linked testcase scripts:', error.message);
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
            model: groqModel,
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

app.post('/api/jira/:id/generate-suite', async (req, res) => {
    try {
        const id = req.params.id;
        const dynamicJiraService = getJiraServiceFromPayload(req.body);
        console.log(`Fetch Jira + generate suite: ${id}`);

        const story = await dynamicJiraService.fetchStoryById(id);

        const prompt = `You are a Senior QA Architect. 
Read the following Jira Story carefully:
Key: ${story.key}
Summary: ${story.summary}
Description / AC: ${story.description}

Generate EXACTLY 5 specific test cases (Positive, Negative, Edge, Performance, Security) based strictly on the unique business rules.

You MUST return ONLY a valid JSON object with a single key "cases" which contains the array of 5 test objects.
Each object in the array must have exactly these keys:
- "id": string (e.g., "TC-${story.key}-01")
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
            model: groqModel,
            response_format: { type: "json_object" },
            messages: [
                { role: "system", content: "You output purely valid JSON objects." },
                { role: "user", content: prompt }
            ],
        });

        const rawContent = completion.choices[0].message.content || '{"cases":[]}';
        let parsedCases: any;
        try {
            parsedCases = JSON.parse(rawContent);
        } catch {
            console.error("JSON Parse Error on AI output:", rawContent);
            return res.status(500).json({ error: "Failed to parse AI output as JSON" });
        }

        const cases = parsedCases.cases || [];

        // Optionally persist scripts to disk (same behavior as UI)
        if (Array.isArray(cases) && cases.length > 0) {
            const localAutomationTestsPath = path.resolve(__dirname, 'manual_tests', 'automation_scripts');
            if (!fs.existsSync(localAutomationTestsPath)) {
                fs.mkdirSync(localAutomationTestsPath, { recursive: true });
            }
            cases.forEach((tc: any) => {
                if (tc?.script && tc?.id) {
                    const safeName = String(tc.id).replace('TC-', '').toLowerCase();
                    const filePath = path.join(localAutomationTestsPath, `${safeName}.spec.ts`);
                    fs.writeFileSync(filePath, tc.script);
                }
            });
        }

        res.json({ story, cases });
    } catch (error: any) {
        console.error('Error generating suite from Jira:', error.message);
        res.status(error?.status || 500).json({ error: error.message });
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
            model: groqModel,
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

// Force JSON for unknown API routes to avoid HTML parse errors in UI.
app.use(/^\/api\//, (_req, res) => {
    res.status(404).json({ error: 'API route not found' });
});

app.listen(port, () => {
    console.log(`Proxy server running at http://localhost:${port}`);
});
