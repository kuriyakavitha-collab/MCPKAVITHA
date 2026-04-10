import { useEffect, useMemo, useState } from 'react'
import './App.css'

interface Story {
  key: string;
  summary: string;
  status: string;
  description: string;
  assignee: string;
  priority: string;
  linkedTests?: LinkedIssue[];
}

interface LinkedIssue {
  key: string;
  summary: string;
  status: string;
  issueType: string;
}

interface JiraStorySummary {
  key: string;
  summary: string;
  status: string;
  issueType: string;
  linkedTests: LinkedIssue[];
}

interface ManualTC {
  id: string;
  title: string;
  status: 'Passed' | 'Failed' | 'Not Run' | 'Blocked';
  priority: 'High' | 'Major' | 'Medium' | 'Low';
  type: 'Auto' | 'Manual';
  environment: 'QA' | 'Staging' | 'Prod';
  executedBy: string;
  date: string;
  bugId?: string;
  description?: string;
  expectedResult?: string;
  script?: string;
}

function App() {
  const [page, setPage] = useState<'connect' | 'dashboard' | 'details' | 'report'>('connect');
  const [jiraEmail, setJiraEmail] = useState('');
  const [apiToken, setApiToken] = useState('');
  const [projectUrl, setProjectUrl] = useState('');
  const [projectKey, setProjectKey] = useState<string | null>(null);
  const [projectStories, setProjectStories] = useState<JiraStorySummary[]>([]);
  const [contextLoading, setContextLoading] = useState(false);
  
  const [storyId, setStoryId] = useState('');
  const [story, setStory] = useState<Story | null>(null);
  const [recentStories, setRecentStories] = useState<string[]>([]);
  
  const [manualTCs, setManualTCs] = useState<ManualTC[]>([]);

  const [isCreatingTC, setIsCreatingTC] = useState(false);
  const [editingTC, setEditingTC] = useState<ManualTC | null>(null);
  const [reviewingTC, setReviewingTC] = useState<ManualTC | null>(null);
  const [allureReportOpen, setAllureReportOpen] = useState(false);
  
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [generatedCode, setGeneratedCode] = useState<string | null>(null);

  const jiraPayload = useMemo(
    () => ({
      jiraEmail,
      apiToken,
      projectUrl
    }),
    [jiraEmail, apiToken, projectUrl]
  );

  useEffect(() => {
    if (!jiraEmail.trim() || !apiToken.trim() || !projectUrl.trim()) return;

    setContextLoading(true);
    setError(null);

    const t = setTimeout(async () => {
      try {
        const res = await fetch('http://localhost:3002/api/jira/context', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(jiraPayload)
        });

        const raw = await res.text();
        let data: any;
        try {
          data = JSON.parse(raw);
        } catch {
          throw new Error(`Backend did not return JSON (${res.status}). Body starts with: ${raw.slice(0, 80)}`);
        }
        if (!res.ok || data.error) throw new Error(data.error || `Failed to load Jira context (${res.status})`);

        setProjectKey(data.projectKey || null);
        const stories = Array.isArray(data.stories) ? (data.stories as JiraStorySummary[]) : [];
        setProjectStories(stories);

        const keys = stories.map(s => s.key).filter(Boolean);
        if (keys.length) setRecentStories(keys.slice(0, 10));
      } catch (e: any) {
        setProjectKey(null);
        setProjectStories([]);
        setError(e?.message || 'Failed to load Jira context');
      } finally {
        setContextLoading(false);
      }
    }, 600); // debounce while typing

    return () => clearTimeout(t);
  }, [jiraEmail, apiToken, projectUrl, jiraPayload]);

  const handleCreateTest = async () => {
    if (!story) return;
    setLoading(true);
    try {
      // Fetch the latest story from Jira again and generate with Groq
      const response = await fetch(`http://localhost:3002/api/jira/${story.key}/generate-suite`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(jiraPayload)
      });
      const raw = await response.text();
      let data: any;
      try {
        data = JSON.parse(raw);
      } catch {
        throw new Error(`Backend did not return JSON (${response.status}). Body starts with: ${raw.slice(0, 80)}`);
      }
      if (!response.ok || data.error) throw new Error(data.error || `Failed to generate suite (${response.status})`);

      setManualTCs(data.cases);
      setPage('details');
    } catch (err: any) {
      alert("Failed to generate AI Suite: " + err.message);
    } finally {
      setLoading(false);
    }
  };

  const handleConnect = () => {
    setLoading(true);
    setTimeout(() => {
      setLoading(false);
      setPage('dashboard');
    }, 800);
  };

  const fetchStory = async (idToFetch?: string) => {
    const id = idToFetch || storyId;
    if (!id) return;
    setLoading(true);
    try {
      const response = await fetch(`http://localhost:3002/api/story/${id}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(jiraPayload)
      });
      const raw = await response.text();
      let data: any;
      try {
        data = JSON.parse(raw);
      } catch {
        throw new Error(`Backend did not return JSON (${response.status}). Body starts with: ${raw.slice(0, 80)}`);
      }
      if (!response.ok || data.error) throw new Error(data.error || `Failed to fetch story ${id} (${response.status})`);
      setStory(data);
      const linkedCases: ManualTC[] = (data.linkedTests || []).map((t: LinkedIssue, idx: number) => ({
        id: t.key || `TC-${id}-${idx + 1}`,
        title: t.summary || `${t.issueType} linked to ${id}`,
        status: 'Not Run',
        priority: 'Medium',
        type: 'Manual',
        environment: 'QA',
        executedBy: 'Jira-Link',
        date: 'Today',
        bugId: undefined,
        script: ''
      }));
      setManualTCs(linkedCases);

      // Auto-generate unique script per linked Jira testcase
      if (linkedCases.length > 0) {
        const scriptResponse = await fetch(`http://localhost:3002/api/jira/${id}/generate-linked-scripts`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            ...jiraPayload,
            summary: data.summary,
            description: data.description,
            linkedTests: data.linkedTests
          })
        });
        const rawScripts = await scriptResponse.text();
        let scriptData: any;
        try {
          scriptData = JSON.parse(rawScripts);
        } catch {
          throw new Error(`Script generation did not return JSON (${scriptResponse.status}). Body starts with: ${rawScripts.slice(0, 80)}`);
        }
        if (!scriptResponse.ok || scriptData.error) throw new Error(scriptData.error || `Failed to generate linked scripts (${scriptResponse.status})`);

        const scriptMap = new Map<string, string>(
          (scriptData.cases || []).map((c: any) => [String(c.id), String(c.script || '')])
        );
        setManualTCs(linkedCases.map(tc => ({
          ...tc,
          script: scriptMap.get(tc.id) || tc.script || ''
        })));
      }

      if (!recentStories.includes(id)) setRecentStories([id, ...recentStories]);
      setPage('details');
    } catch (err: any) {
      const message = err?.message || 'Failed to fetch Jira story';
      setError(message);
      alert(`Fetch Story failed: ${message}`);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="app-container">
      {page === 'connect' && (
        <div className="glass-card connect-card">
          <h1>Jira Connector</h1>
          <div className="divider"></div>
          <div className="form-group"><label>Email</label><input type="text" value={jiraEmail} onChange={e => setJiraEmail(e.target.value)} /></div>
          <div className="form-group"><label>API Token</label><input type="password" value={apiToken} onChange={e => setApiToken(e.target.value)} /></div>
          <div className="form-group"><label>Project URL</label><input type="text" value={projectUrl} onChange={e => setProjectUrl(e.target.value)} /></div>
          <p className="subtitle" style={{ marginTop: '0.35rem', fontSize: '0.85rem' }}>
            {contextLoading
              ? 'Validating Jira credentials and loading stories...'
              : projectKey
              ? `Connected project: ${projectKey} | Stories: ${projectStories.length}`
              : 'Enter valid Jira Email, API Token, and Project URL.'}
          </p>
          {error && <p style={{ color: '#f87171', marginTop: '0.25rem' }}>{error}</p>}
          <button className="btn-primary" onClick={handleConnect} disabled={loading}>{loading ? 'Connecting...' : '🔗 Connect to Jira'}</button>
        </div>
      )}

      {page === 'dashboard' && (
        <div className="glass-card dashboard-card">
          <h1>Welcome {jiraEmail ? jiraEmail.split('@')[0] : 'User'} 👋</h1>
          <p className="subtitle">Connected to: {projectUrl}</p>
          <p className="subtitle" style={{ marginTop: '0.25rem', opacity: 0.9 }}>
            Project: {projectKey ? projectKey : contextLoading ? 'Detecting…' : '—'}
          </p>
          {error && <p style={{ color: '#f87171', marginTop: '0.25rem' }}>{error}</p>}
          <div className="divider"></div>
          <div className="input-column">
            <input type="text" placeholder="Enter Story ID" value={storyId} onChange={e => setStoryId(e.target.value)} />
            <div className="action-row" style={{ marginTop: 0 }}>
              <button className="btn-secondary-full" onClick={() => setPage('connect')}>← Back</button>
              <button className="btn-icon" onClick={() => fetchStory()}>🔍 Fetch Story</button>
            </div>
          </div>
          <div className="recent-section">
            <h4>Live User Stories{contextLoading ? ' (loading…)': ''}:</h4>
            <div className="recent-tags">
              {projectStories.slice(0, 12).map(s => (
                <span
                  key={s.key}
                  className="tag"
                  onClick={() => fetchStory(s.key)}
                  title={`${s.summary}${s.linkedTests?.length ? ` | Linked tests: ${s.linkedTests.length}` : ''}`}
                >
                  {s.key}
                </span>
              ))}
              {!contextLoading && projectStories.length === 0 && !error && (
                <span style={{ color: '#94a3b8', fontSize: '0.85rem' }}>
                  No user stories found for this project.
                </span>
              )}
            </div>
          </div>
          <div className="recent-section">
            <h4>Linked Test Cases (live):</h4>
            <div className="recent-tags">
              {projectStories.flatMap(s => s.linkedTests || []).slice(0, 12).map(t => (
                <span key={t.key} className="tag" title={`${t.issueType} | ${t.status}`}>
                  {t.key}
                </span>
              ))}
              {!contextLoading && projectStories.flatMap(s => s.linkedTests || []).length === 0 && !error && (
                <span style={{ color: '#94a3b8', fontSize: '0.85rem' }}>
                  No linked test cases found in current stories.
                </span>
              )}
            </div>
          </div>
          <div className="recent-section">
            <h4>Recent Stories:</h4>
            <div className="recent-tags">
              {recentStories.map(id => (<span key={id} className="tag" onClick={() => fetchStory(id)}>{id}</span>))}
            </div>
          </div>
        </div>
      )}

      {page === 'details' && story && (
        <div className="glass-card details-card wide-card">
          <div className="details-header">
            <h2>{story.key} | {story.summary}</h2>
            <div className="badge-group">
              <span className="status-badge">{story.status}</span>
              <button 
                className="btn-sm btn-primary" 
                onClick={() => setPage('report')}
                style={{ background: '#10b981', color: '#0f172a', fontWeight: 'bold' }}
              >
                📊 Allure Execution Report (Pass: {manualTCs.filter(t => t.status === 'Passed').length} | Fail: {manualTCs.filter(t => t.status === 'Failed').length})
              </button>
            </div>
          </div>
          
          <div className="info-bar">
            <span>👤 <strong>Assignee:</strong> {story.assignee}</span>
            <span>⚡ <strong>Priority:</strong> {story.priority}</span>
          </div>

          <div className="section">
            <h4>Manual Test Case Repository</h4>
            <div style={{ display: 'flex', justifyContent: 'flex-start', marginBottom: '1rem' }}>
              <button className="btn-success btn-sm" onClick={() => setIsCreatingTC(true)}>➕ Create Test Case</button>
            </div>
            <div className="table-container">
              <table>
                <thead>
                  <tr>
                    <th>TC ID</th>
                    <th>Title</th>
                    <th>Status</th>
                    <th>Priority</th>
                    <th>Type</th>
                    <th>Environment</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {manualTCs.map(tc => (
                    <tr key={tc.id}>
                      <td>{tc.id}</td>
                      <td>{tc.title}</td>
                      <td><span className={`status-pill ${tc.status.toLowerCase()}`}>{tc.status}</span></td>
                      <td>{tc.priority}</td>
                      <td>{tc.type}</td>
                      <td>{tc.environment}</td>
                      <td>
                        <div className="action-cell">
                          <button className="btn-sm" onClick={() => setEditingTC(tc)}>Edit</button>
                          <button className="btn-sm btn-outline" onClick={() => setReviewingTC(tc)}>Review ▼</button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="action-row" style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', gap: '1rem', marginTop: '2rem' }}>
            <button className="btn-secondary-full" onClick={() => setPage('dashboard')}>← Back</button>
            <button className="btn-success" onClick={handleCreateTest}>🛠️ Generate Test Cases</button>
          </div>
        </div>
      )}

      {/* Edit Modal */}
      {editingTC && (
        <div className="modal-overlay">
          <div className="glass-card modal-card full-modal">
            <div className="modal-header">
              <h3>📝 Edit Test Case: {editingTC.id}</h3>
              <button className="btn-close" onClick={() => setEditingTC(null)}>❌</button>
            </div>
            
            <div className="modal-scroll-content">
              <div className="modal-grid">
                <div className="grid-section">
                  <div className="form-group"><label>Title</label><input type="text" value={editingTC.title} onChange={e => setEditingTC({...editingTC, title: e.target.value})} /></div>
                  <div className="form-group"><label>Description</label><textarea value={editingTC.description} onChange={e => setEditingTC({...editingTC, description: e.target.value})}></textarea></div>
                </div>

                <div className="grid-section bordered">
                   <h5>Execution</h5>
                   <div style={{ display: 'flex', gap: '1rem' }}>
                     <div className="form-group full-w"><label>Environment</label>
                        <select value={editingTC.environment} onChange={(e: any) => setEditingTC({...editingTC, environment: e.target.value})}>
                          <option>QA</option><option>Staging</option><option>Prod</option>
                        </select>
                     </div>
                     <div className="form-group full-w"><label>Status</label>
                        <select value={editingTC.status} onChange={(e: any) => setEditingTC({...editingTC, status: e.target.value})}>
                          <option>Passed</option><option>Failed</option><option>Not Run</option><option>Blocked</option>
                        </select>
                     </div>
                   </div>
                   <div className="form-group"><label>Executed By</label><input type="text" value={editingTC.executedBy} onChange={e => setEditingTC({...editingTC, executedBy: e.target.value})} /></div>
                </div>

                <div className="grid-section bordered">
                   <h5>Priority & Automation</h5>
                   <div style={{ display: 'flex', gap: '1rem' }}>
                     <div className="form-group full-w"><label>Priority</label>
                        <select value={editingTC.priority} onChange={(e: any) => setEditingTC({...editingTC, priority: e.target.value})}>
                          <option>High</option><option>Major</option><option>Medium</option><option>Low</option>
                        </select>
                     </div>
                     <div className="form-group full-w"><label>Type</label>
                        <select value={editingTC.type} onChange={(e: any) => setEditingTC({...editingTC, type: e.target.value})}>
                          <option>Auto</option><option>Manual</option>
                        </select>
                     </div>
                   </div>
                </div>

                <div className="grid-section bordered">
                   <h5>Defect</h5>
                   <div className="form-group"><label>Bug ID</label><input type="text" value={editingTC.bugId} onChange={e => setEditingTC({...editingTC, bugId: e.target.value})} /></div>
                </div>
              </div>
            </div>

            <div className="modal-footer" style={{ display: 'flex', gap: '1rem', marginTop: '1.5rem', justifyContent: 'flex-end' }}>
              <button className="btn-secondary-full" onClick={() => setEditingTC(null)}>Cancel</button>
              <button className="btn-success" onClick={() => {
                setManualTCs(manualTCs.map(t => t.id === editingTC.id ? editingTC : t));
                setEditingTC(null);
              }}>💾 Save Changes</button>
            </div>
          </div>
        </div>
      )}

      {/* Review Modal */}
      {reviewingTC && (
        <div className="modal-overlay">
          <div className="glass-card modal-card wide-modal">
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '1rem' }}>
              <h3>🏗️ Automation Script: {reviewingTC.id}</h3>
              <button className="btn-close" onClick={() => setReviewingTC(null)}>❌</button>
            </div>
            <div className="code-container" style={{ background: '#020617', padding: '1.5rem', borderRadius: '12px', textAlign: 'left' }}>
              <pre style={{ margin: 0, color: '#38bdf8', fontFamily: 'Fira Code, monospace', fontSize: '0.8rem', overflowX: 'auto' }}>
                {reviewingTC.script || '// No script generated for this case.'}
              </pre>
            </div>
            <div className="btn-group-row" style={{ display: 'flex', gap: '1rem', marginTop: '1.5rem' }}>
              <button className="btn-primary" onClick={() => alert('Script Copied!')}>Copy</button>
              <button className="btn-secondary-full" onClick={() => setReviewingTC(null)}>Close</button>
            </div>
          </div>
        </div>
      )}

      {page === 'report' && story && (
        <div className="glass-card details-card wide-card allure-native-view">
          <div className="allure-report-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: '1px solid rgba(255,255,255,0.1)', paddingBottom: '1rem' }}>
             <div style={{ display: 'flex', alignItems: 'center', gap: '1rem' }}>
                <img src="https://allurereport.org/img/allure_logo.svg" alt="Allure" style={{ height: '35px' }} />
                <h3 style={{ margin: 0 }}>ALLURE EXECUTION REPORT - {story.key}</h3>
             </div>
             <div className="report-badge">STABLE</div>
          </div>

          <div className="allure-dashboard-grid" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: '1.5rem', marginTop: '2rem' }}>
             
             {/* Main Statistics Widget */}
             <div className="allure-widget" style={{ background: 'rgba(255,255,255,0.03)', padding: '1.5rem', borderRadius: '15px', border: '1px solid rgba(255,255,255,0.05)' }}>
                <h5 style={{ color: '#94a3b8', fontSize: '0.7rem', textTransform: 'uppercase', letterSpacing: '1px' }}>Total Tests / Pass Rate</h5>
                <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', marginTop: '1rem' }}>
                   <div style={{ fontSize: '3.5rem', fontWeight: 'bold', color: '#10b981' }}>
                     {manualTCs.length ? Math.round((manualTCs.filter(t => t.status === 'Passed').length / manualTCs.length) * 100) : 0}%
                   </div>
                   <div style={{ color: '#64748b', fontSize: '0.9rem' }}>{manualTCs.filter(t => t.status === 'Passed').length} of {manualTCs.length} tests passed</div>
                </div>
             </div>

             {/* Severity Widget */}
             <div className="allure-widget" style={{ background: 'rgba(255,255,255,0.03)', padding: '1.5rem', borderRadius: '15px', border: '1px solid rgba(255,255,255,0.05)' }}>
                <h5 style={{ color: '#94a3b8', fontSize: '0.7rem', textTransform: 'uppercase', letterSpacing: '1px' }}>Severity Distribution</h5>
                <div style={{ marginTop: '1.5rem' }}>
                   <div style={{ height: '12px', background: '#334155', borderRadius: '6px', overflow: 'hidden', display: 'flex' }}>
                      <div style={{ width: '20%', background: '#ef4444' }}></div>
                      <div style={{ width: '20%', background: '#f59e0b' }}></div>
                      <div style={{ width: '60%', background: '#10b981' }}></div>
                   </div>
                   <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.75rem', marginTop: '0.75rem', color: '#94a3b8' }}>
                      <span>Blocker</span><span>Critical</span><span>Normal</span>
                   </div>
                </div>
             </div>

             {/* Execution Trend */}
             <div className="allure-widget" style={{ background: 'rgba(255,255,255,0.03)', padding: '1.5rem', borderRadius: '15px', border: '1px solid rgba(255,255,255,0.05)' }}>
                <h5 style={{ color: '#94a3b8', fontSize: '0.7rem', textTransform: 'uppercase', letterSpacing: '1px' }}>Trend (Last 5 Runs)</h5>
                <div style={{ height: '80px', display: 'flex', alignItems: 'flex-end', gap: '0.8rem', marginTop: '1rem' }}>
                   <div style={{ flex: 1, height: '30%', background: '#38bdf833', borderRadius: '4px' }}></div>
                   <div style={{ flex: 1, height: '45%', background: '#38bdf833', borderRadius: '4px' }}></div>
                   <div style={{ flex: 1, height: '60%', background: '#38bdf833', borderRadius: '4px' }}></div>
                   <div style={{ flex: 1, height: '55%', background: '#38bdf833', borderRadius: '4px' }}></div>
                   <div style={{ flex: 1, height: '85%', background: '#38bdf8', borderRadius: '4px' }}></div>
                </div>
             </div>
          </div>

          {/* Test Suites List */}
          <div className="section" style={{ marginTop: '2.5rem' }}>
             <h4 style={{ color: '#38bdf8', fontSize: '0.9rem' }}>📁 Test Suites: {story.summary}</h4>
             <div className="table-container" style={{ marginTop: '1rem' }}>
               <table>
                 <thead>
                   <tr><th>TC ID</th><th>Scenario Title</th><th>Status</th><th>Priority</th><th>Environment</th></tr>
                 </thead>
                 <tbody>
                   {manualTCs.map(tc => (
                     <tr key={tc.id}>
                        <td style={{ color: '#94a3b8' }}>{tc.id}</td>
                        <td style={{ fontWeight: '500' }}>{tc.title}</td>
                        <td><span className={`status-pill ${tc.status.toLowerCase()}`}>{tc.status === 'Passed' ? '✅ Pass' : tc.status === 'Failed' ? '❌ Fail' : '⚠️ Pending'}</span></td>
                        <td>{tc.priority}</td>
                        <td>{tc.environment}</td>
                     </tr>
                   ))}
                 </tbody>
               </table>
             </div>
          </div>

          <div className="section allure-hub-footer" style={{ marginTop: '2.5rem', borderTop: '1px solid rgba(255,255,255,0.05)', paddingTop: '1.5rem' }}>
             <p style={{ fontSize: '0.75rem', color: '#64748b' }}>To launch full interactive Allure Server:</p>
             <div className="allure-command-box" style={{ background: '#020617', padding: '0.8rem', borderRadius: '8px', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <code style={{ fontSize: '0.7rem', color: '#38bdf8' }}>report --allure serve allure-results</code>
                <button className="btn-sm btn-ghost" onClick={() => alert('Copied!')}>Copy CLI</button>
             </div>
          </div>

          <div className="action-row" style={{ display: 'flex', justifyContent: 'center', gap: '0.75rem', marginTop: '2.5rem' }}>
            <button className="btn-sm btn-ghost">Export Report</button>
            <button className="btn-secondary-full" onClick={() => setPage('details')}>Back to Repository</button>
          </div>
        </div>
      )}

      {/* Allure Dashboard Modal */}
      {allureReportOpen && (
        <div className="modal-overlay">
          <div className="glass-card modal-card wide-modal" style={{ maxWidth: '95vw', height: '90vh' }}>
            <div className="modal-header">
              <div style={{ display: 'flex', alignItems: 'center', gap: '1rem' }}>
                 <img src="https://allurereport.org/img/allure_logo.svg" alt="Allure" style={{ height: '30px' }} />
                 <h3>ALLURE REPORT - {story?.key}</h3>
              </div>
              <button className="btn-close" onClick={() => setAllureReportOpen(false)}>❌</button>
            </div>
            
            <div className="modal-scroll-content" style={{ display: 'grid', gridTemplateColumns: '300px 1fr', gap: '2rem', padding: '1rem' }}>
               <div className="allure-sidebar" style={{ background: 'rgba(255,255,255,0.02)', padding: '1rem', borderRadius: '12px' }}>
                  <div className="sidebar-item active" style={{ padding: '0.5rem', background: '#38bdf822', borderRadius: '6px', color: '#38bdf8' }}>📊 OVERVIEW</div>
                  <div className="sidebar-item" style={{ padding: '0.5rem', color: '#94a3b8' }}>📁 CATEGORIES</div>
                  <div className="sidebar-item" style={{ padding: '0.5rem', color: '#94a3b8' }}>🏷️ SUITES</div>
                  <div className="sidebar-item" style={{ padding: '0.5rem', color: '#94a3b8' }}>📈 GRAPHS</div>
                  <div className="sidebar-item" style={{ padding: '0.5rem', color: '#94a3b8' }}>⏳ TIMELINE</div>
               </div>

               <div className="allure-main-content">
                  <div className="allure-dashboard" style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: '1.5rem' }}>
                     <div className="allure-widget" style={{ background: 'rgba(255,255,255,0.05)', padding: '1.5rem', borderRadius: '15px' }}>
                        <h5>TOTAL</h5>
                        <div style={{ fontSize: '3rem', fontWeight: 'bold', color: '#10b981', textAlign: 'center' }}>{manualTCs.length}</div>
                        <div style={{ textAlign: 'center', color: '#64748b' }}>tests passed</div>
                     </div>
                     <div className="allure-widget" style={{ background: 'rgba(255,255,255,0.05)', padding: '1.5rem', borderRadius: '15px' }}>
                        <h5>SEVERITY</h5>
                        <div style={{ marginTop: '1rem' }}>
                           <div style={{ height: '10px', background: '#334155', borderRadius: '5px', overflow: 'hidden', display: 'flex' }}>
                              <div style={{ width: '20%', background: '#ef4444' }}></div>
                              <div style={{ width: '20%', background: '#f59e0b' }}></div>
                              <div style={{ width: '60%', background: '#10b981' }}></div>
                           </div>
                           <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.7rem', marginTop: '0.5rem', color: '#94a3b8' }}>
                              <span>Blocker</span><span>Critical</span><span>Normal</span>
                           </div>
                        </div>
                     </div>
                     <div className="allure-widget wide" style={{ gridColumn: 'span 2', background: 'rgba(255,255,255,0.05)', padding: '1.5rem', borderRadius: '15px' }}>
                        <h5>TREND</h5>
                        <div style={{ height: '100px', display: 'flex', alignItems: 'flex-end', gap: '1rem', padding: '1rem' }}>
                           <div style={{ flex: 1, height: '40%', background: '#38bdf833', borderRadius: '4px' }}></div>
                           <div style={{ flex: 1, height: '60%', background: '#38bdf833', borderRadius: '4px' }}></div>
                           <div style={{ flex: 1, height: '50%', background: '#38bdf833', borderRadius: '4px' }}></div>
                           <div style={{ flex: 1, height: '80%', background: '#38bdf8', borderRadius: '4px' }}></div>
                        </div>
                     </div>
                  </div>
               </div>
            </div>

            <div className="modal-footer" style={{ justifyContent: 'center' }}>
               <button className="btn-secondary-full" onClick={() => setAllureReportOpen(false)}>Close Allure View</button>
            </div>
          </div>
        </div>
      )}

      {/* Create TC Modal */}
      {isCreatingTC && (
        <div className="modal-overlay">
          <div className="glass-card modal-card full-modal">
            <div className="modal-header">
              <h3>➕ Create Test Case</h3>
              <button className="btn-close" onClick={() => setIsCreatingTC(false)}>❌</button>
            </div>
            
            <div className="modal-scroll-content">
              <div className="modal-grid">
                <div className="grid-section">
                  <div className="form-group"><label>Title</label><input type="text" placeholder="Enter title" /></div>
                  <div className="form-group"><label>Description</label><textarea placeholder="Enter description"></textarea></div>
                  <div className="form-group"><label>Preconditions</label><input type="text" placeholder="e.g. User is logged in" /></div>
                </div>

                <div className="grid-section bordered">
                   <h5>Execution</h5>
                   <div style={{ display: 'flex', gap: '1rem' }}>
                     <div className="form-group full-w"><label>Environment</label><select><option>QA</option><option>Staging</option></select></div>
                     <div className="form-group full-w"><label>Browser</label><select><option>Chrome</option><option>Firefox</option></select></div>
                   </div>
                   <div style={{ display: 'flex', gap: '1rem' }}>
                     <div className="form-group full-w"><label>Status</label><select><option>Not Run</option><option>Passed</option></select></div>
                     <div className="form-group full-w"><label>Executed By</label><input type="text" /></div>
                   </div>
                </div>

                <div className="grid-section bordered">
                   <h5>Priority & Automation</h5>
                   <div style={{ display: 'flex', gap: '1rem' }}>
                     <div className="form-group full-w"><label>Priority</label><select><option>High</option><option>Low</option></select></div>
                     <div className="form-group full-w"><label>Severity</label><select><option>Critical</option><option>Minor</option></select></div>
                   </div>
                   <div className="form-group"><label>Test Type</label><select><option>Manual</option><option>Auto</option></select></div>
                </div>

                <div className="grid-section bordered">
                   <h5>Defect</h5>
                   <div className="form-group"><label>Bug ID</label><input type="text" placeholder="e.g. KAN-101" /></div>
                   <div className="form-group"><label>Comments</label><textarea placeholder="Additional notes"></textarea></div>
                </div>
              </div>

              <div className="steps-section">
                 <h5>Steps</h5>
                 <div className="step-input"><input type="text" placeholder="1. Open Homepage" /></div>
                 <button className="btn-sm btn-outline" style={{ marginTop: '0.5rem' }}>+ Add Step</button>
              </div>
            </div>

            <div className="modal-footer">
              <button className="btn-secondary" onClick={() => setIsCreatingTC(false)}>Cancel</button>
              <button className="btn-success" onClick={() => setIsCreatingTC(false)}>💾 Save Test Case</button>
            </div>
          </div>
        </div>
      )}
      {/* AI Generated Preview Modal */}
      {generatedCode && (
        <div className="modal-overlay">
          <div className="glass-card modal-card wide-modal">
            <div className="modal-header">
              <h3>✨ AI Generated Test Suite</h3>
              <button className="btn-close" onClick={() => setGeneratedCode(null)}>❌</button>
            </div>
            <div className="code-container" style={{ background: '#020617', padding: '1.5rem', borderRadius: '12px', marginTop: '1rem' }}>
              <pre style={{ margin: 0, color: '#38bdf8', fontFamily: 'Fira Code, monospace', fontSize: '0.8rem', overflowX: 'auto' }}>
                {generatedCode}
              </pre>
            </div>
            <div className="modal-footer" style={{ marginTop: '1.5rem', display: 'flex', gap: '1rem', justifyContent: 'flex-end' }}>
               <button className="btn-primary" onClick={() => { navigator.clipboard.writeText(generatedCode); alert('Suite Copied!'); }}>Copy Suite</button>
               <button className="btn-secondary-full" onClick={() => setGeneratedCode(null)}>Close</button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

export default App
