import axios from 'axios';
import * as dotenv from 'dotenv';

dotenv.config();

export interface JiraConfig {
    apiKey: string;
    username: string; // This is usually the email address for Basic Auth
    projectUrl: string;
    storyId: string;
}

export class JiraService {
    private config: JiraConfig;

    constructor(config: JiraConfig) {
        this.config = config;
    }

    /**
     * Fetches a Jira story details by its issue key (ID).
     */
    async fetchStory() {
        return this.fetchStoryById(this.config.storyId);
    }

    async fetchStoryById(id: string): Promise<any> {
        const { apiKey, username, projectUrl } = this.config;
        const auth = Buffer.from(`${username}:${apiKey}`).toString('base64');
        const baseUrl = projectUrl.replace(/\/$/, '');

        try {
            const response = await axios.get(`${baseUrl}/rest/api/3/issue/${id}`, {
                headers: {
                    'Authorization': `Basic ${auth}`,
                    'Accept': 'application/json'
                }
            });

            const data = response.data;
            return {
                key: data.key,
                summary: data.fields.summary,
                status: data.fields.status.name,
                description: data.fields.description?.content
                    ? data.fields.description.content.map((p: any) => p.content?.map((inner: any) => inner.text).join('')).join('\n')
                    : 'No description',
                priority: data.fields.priority?.name || 'Medium',
                assignee: data.fields.assignee?.displayName || 'Unassigned'
            };
        } catch (error: any) {
            console.error('Error fetching from Jira:', error.response?.data || error.message);
            throw error;
        }
    }
}
