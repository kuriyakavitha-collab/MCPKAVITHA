import axios from 'axios';
import * as dotenv from 'dotenv';

dotenv.config();

export interface JiraConfig {
    apiKey: string;
    username: string; // This is usually the email address for Basic Auth
    projectUrl: string;
    storyId: string;
}

export interface JiraProjectSummary {
    id: string;
    key: string;
    name: string;
}

export interface LinkedIssueSummary {
    key: string;
    summary: string;
    status: string;
    issueType: string;
}

export interface JiraStorySummary {
    key: string;
    summary: string;
    status: string;
    issueType: string;
    linkedTests: LinkedIssueSummary[];
}

export class JiraService {
    private config: JiraConfig;

    constructor(config: JiraConfig) {
        this.config = config;
    }

    private getBaseUrl(): string {
        const raw = (this.config.projectUrl || '').trim();
        if (!raw) {
            const err: any = new Error('Jira URL is required.');
            err.status = 400;
            throw err;
        }

        try {
            // allow full project URLs; only origin is needed for API calls
            return new URL(raw).origin.replace(/\/$/, '');
        } catch {
            const err: any = new Error('Invalid Jira URL. Example: https://yourcompany.atlassian.net');
            err.status = 400;
            throw err;
        }
    }

    private getAuthHeader(): string {
        const { apiKey, username } = this.config;
        const token = (apiKey || '').trim();
        const user = (username || '').trim();
        if (!token || !user) {
            const err: any = new Error('Jira Email and API Token are required.');
            err.status = 400;
            throw err;
        }
        return Buffer.from(`${user}:${token}`).toString('base64');
    }

    async validateCredentials(): Promise<{ accountId: string; displayName: string; emailAddress?: string }> {
        const baseUrl = this.getBaseUrl();
        const auth = this.getAuthHeader();
        try {
            const response = await axios.get(`${baseUrl}/rest/api/3/myself`, {
                headers: {
                    'Authorization': `Basic ${auth}`,
                    'Accept': 'application/json'
                }
            });
            return {
                accountId: response.data.accountId,
                displayName: response.data.displayName,
                emailAddress: response.data.emailAddress
            };
        } catch (error: any) {
            const status = error?.response?.status;
            const jiraMessage =
                error?.response?.data?.errorMessages?.join(', ') ||
                error?.response?.data?.message ||
                error?.message ||
                'Unknown Jira error';
            const err: any = new Error(
                `Jira authentication failed${status ? ` (${status})` : ''}: ${jiraMessage}`
            );
            err.status = status || 401;
            throw err;
        }
    }

    static extractProjectKeyFromUrl(inputUrl: string): string | null {
        const raw = (inputUrl || '').trim();
        if (!raw) return null;

        const patterns = [
            /\/jira\/software\/projects\/([A-Z][A-Z0-9_]+)(?:\/|$)/i,
            /\/projects\/([A-Z][A-Z0-9_]+)(?:\/|$)/i,
            /\/browse\/([A-Z][A-Z0-9_]+)-\d+/i,
            /[?&]projectKey=([A-Z][A-Z0-9_]+)/i
        ];
        for (const re of patterns) {
            const m = raw.match(re);
            if (m?.[1]) return m[1].toUpperCase();
        }
        return null;
    }

    async listProjects(maxResults = 50): Promise<JiraProjectSummary[]> {
        const baseUrl = this.getBaseUrl();
        const auth = this.getAuthHeader();
        try {
            const response = await axios.get(`${baseUrl}/rest/api/3/project/search`, {
                params: { maxResults },
                headers: {
                    'Authorization': `Basic ${auth}`,
                    'Accept': 'application/json'
                }
            });
            const values = response.data?.values || [];
            return values.map((p: any) => ({
                id: String(p.id),
                key: String(p.key),
                name: String(p.name)
            }));
        } catch (error: any) {
            const status = error?.response?.status;
            const jiraMessage =
                error?.response?.data?.errorMessages?.join(', ') ||
                error?.response?.data?.message ||
                error?.message ||
                'Unknown Jira error';
            const err: any = new Error(
                `Failed to list Jira projects${status ? ` (${status})` : ''}: ${jiraMessage}`
            );
            err.status = status || 500;
            throw err;
        }
    }

    /**
     * Fetches a Jira story details by its issue key (ID).
     */
    async fetchStory() {
        return this.fetchStoryById(this.config.storyId);
    }

    async fetchStoryById(id: string): Promise<any> {
        const auth = this.getAuthHeader();
        const baseUrl = this.getBaseUrl();

        try {
            const response = await axios.get(`${baseUrl}/rest/api/3/issue/${id}`, {
                params: {
                    fields: 'summary,status,description,priority,assignee,issuelinks,issuetype'
                },
                headers: {
                    'Authorization': `Basic ${auth}`,
                    'Accept': 'application/json'
                }
            });

            const data = response.data;
            const issueLinks = data?.fields?.issuelinks || [];
            const linkedTests: LinkedIssueSummary[] = [];
            for (const link of issueLinks) {
                const linkedIssue = link?.outwardIssue || link?.inwardIssue;
                if (!linkedIssue) continue;
                const lf = linkedIssue.fields || {};
                const issueTypeName = String(lf?.issuetype?.name || '');
                if (!/test/i.test(issueTypeName)) continue;
                linkedTests.push({
                    key: String(linkedIssue.key),
                    summary: String(lf?.summary || ''),
                    status: String(lf?.status?.name || ''),
                    issueType: issueTypeName
                });
            }
            return {
                key: data.key,
                summary: data.fields.summary,
                status: data.fields.status.name,
                description: data.fields.description?.content
                    ? data.fields.description.content.map((p: any) => p.content?.map((inner: any) => inner.text).join('')).join('\n')
                    : 'No description',
                priority: data.fields.priority?.name || 'Medium',
                assignee: data.fields.assignee?.displayName || 'Unassigned',
                linkedTests
            };
        } catch (error: any) {
            const status = error?.response?.status;
            const jiraMessage =
                error?.response?.data?.errorMessages?.join(', ') ||
                error?.response?.data?.message ||
                error?.message ||
                'Unknown Jira error';
            console.error('Error fetching from Jira:', error.response?.data || error.message);
            const err: any = new Error(
                `Jira fetch failed${status ? ` (${status})` : ''}: ${jiraMessage}`
            );
            err.status = status;
            throw err;
        }
    }

    async fetchUserStoriesWithLinkedTests(projectKey: string, maxResults = 25): Promise<JiraStorySummary[]> {
        const key = (projectKey || '').trim().toUpperCase();
        if (!key) {
            const err: any = new Error('Project key is required.');
            err.status = 400;
            throw err;
        }

        const auth = this.getAuthHeader();
        const baseUrl = this.getBaseUrl();

        // "Test Cases" are not a native Jira concept; we infer them as linked issues whose issueType contains "Test"
        const jql = `project=${key} AND issuetype in (Story, "User Story") ORDER BY updated DESC`;

        try {
            const response = await axios.post(
                `${baseUrl}/rest/api/3/search/jql`,
                {
                    jql,
                    maxResults,
                    fields: ['summary', 'status', 'issuetype', 'issuelinks']
                },
                {
                    headers: {
                        'Authorization': `Basic ${auth}`,
                        'Accept': 'application/json',
                        'Content-Type': 'application/json'
                    }
                }
            );

            const issues = response.data?.issues || [];
            return issues.map((issue: any) => {
                const fields = issue.fields || {};
                const issueLinks = fields.issuelinks || [];

                const linked: LinkedIssueSummary[] = [];
                for (const link of issueLinks) {
                    const linkedIssue = link?.outwardIssue || link?.inwardIssue;
                    if (!linkedIssue) continue;
                    const lf = linkedIssue.fields || {};
                    const issueTypeName = String(lf?.issuetype?.name || '');
                    if (!/test/i.test(issueTypeName)) continue;
                    linked.push({
                        key: String(linkedIssue.key),
                        summary: String(lf?.summary || ''),
                        status: String(lf?.status?.name || ''),
                        issueType: issueTypeName
                    });
                }

                return {
                    key: String(issue.key),
                    summary: String(fields?.summary || ''),
                    status: String(fields?.status?.name || ''),
                    issueType: String(fields?.issuetype?.name || ''),
                    linkedTests: linked
                };
            });
        } catch (error: any) {
            const status = error?.response?.status;
            const jiraMessage =
                error?.response?.data?.errorMessages?.join(', ') ||
                error?.response?.data?.message ||
                error?.message ||
                'Unknown Jira error';
            const err: any = new Error(
                `Failed to fetch user stories${status ? ` (${status})` : ''}: ${jiraMessage}`
            );
            err.status = status || 500;
            throw err;
        }
    }
}
