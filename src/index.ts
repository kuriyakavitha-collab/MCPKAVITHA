import { JiraService, JiraConfig } from './jiraService';
import * as dotenv from 'dotenv';

// Load environment variables from .env file
dotenv.config();

async function main() {
    const config: JiraConfig = {
        apiKey: process.env.JIRA_API_KEY || '',
        username: process.env.JIRA_USERNAME || process.env.JIRA_EMAIL || '',
        projectUrl: process.env.JIRA_PROJECT_URL || '',
        storyId: process.env.JIRA_USER_STORY_ID || ''
    };

    // Simple validation
    if (!config.apiKey || !config.username || !config.projectUrl || !config.storyId) {
        console.error('Error: Missing required configuration in .env file.');
        console.log('Ensure JIRA_API_KEY, JIRA_USERNAME, JIRA_PROJECT_URL, and JIRA_USER_STORY_ID are set.');
        process.exit(1);
    }

    const jiraService = new JiraService(config);

    try {
        const story = await jiraService.fetchStory();
        
        console.log('\n--- Jira Story Details ---');
        console.log(`Key: ${story.key}`);
        console.log(`Summary: ${story.fields.summary}`);
        console.log(`Status: ${story.fields.status.name}`);
        console.log(`Description: ${story.fields.description?.content?.[0]?.content?.[0]?.text || 'No description'}`);
        console.log('--------------------------\n');
        
        // Uncomment to see the full JSON
        // console.log(JSON.stringify(story, null, 2));

    } catch (error) {
        console.error('Failed to retrieve story.');
    }
}

main();
