import { useState } from 'react'
import './App.css'

interface Story {
  key: string;
  summary: string;
  status: string;
  description: string;
}

function App() {
  const [storyId, setStoryId] = useState('')
  const [story, setStory] = useState<Story | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const fetchStory = async () => {
    if (!storyId) return;
    
    setLoading(true);
    setError(null);
    setStory(null);

    try {
      const response = await fetch(`http://localhost:3001/api/story/${storyId}`);
      if (!response.ok) {
        throw new Error('Failed to fetch story. Please check the ID.');
      }
      const data = await response.json();
      setStory(data);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  const handleCreateTest = async () => {
    if (!story) return;
    
    setLoading(true);
    try {
      const response = await fetch('http://localhost:3001/api/generate-test', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(story)
      });
      if (!response.ok) throw new Error('Failed to generate test case.');
      const data = await response.json();
      alert(data.message);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  const downloadCSV = () => {
    if (!story) return;
    
    const headers = ['Key', 'Summary', 'Status', 'Description'];
    const row = [
      story.key,
      `"${story.summary.replace(/"/g, '""')}"`,
      story.status,
      `"${story.description.replace(/"/g, '""')}"`
    ];
    
    const csvContent = [headers.join(','), row.join(',')].join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const link = document.createElement('a');
    const url = URL.createObjectURL(blob);
    
    link.setAttribute('href', url);
    link.setAttribute('download', `jira-${story.key}.csv`);
    link.style.visibility = 'hidden';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  }

  return (
    <div className="glass-card">
      <h1 style={{ marginBottom: '0.5rem', background: 'linear-gradient(to right, #38bdf8, #818cf8)', WebkitBackgroundClip: 'text', WebkitTextFillColor: 'transparent' }}>
        Jira Story Visualizer
      </h1>
      <p style={{ color: '#94a3b8', marginBottom: '2.5rem' }}>Enter a Jira Story ID to fetch real-time details</p>

      <div className="input-group">
        <input 
          type="text" 
          placeholder="e.g., KAN-5" 
          value={storyId}
          onChange={(e) => setStoryId(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && fetchStory()}
        />
        <button onClick={fetchStory} disabled={loading}>
          {loading ? 'Fetching...' : 'Fetch Story'}
        </button>
      </div>

      {error && <div className="error-message">⚠️ {error}</div>}

      {story && (
        <div className="story-details">
          <span className="badge">{story.key}</span>
          <h2>{story.summary}</h2>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginTop: '1rem' }}>
             <span style={{ 
               padding: '4px 12px', 
               background: story.status === 'Done' ? '#10b981' : '#f59e0b',
               borderRadius: '4px',
               fontSize: '0.75rem',
               fontWeight: 'bold'
             }}>
               {story.status}
             </span>
          </div>
          <div className="description-box">
            <h4 style={{ margin: '0 0 1rem 0', color: '#94a3b8', fontSize: '0.8rem', textTransform: 'uppercase' }}>Description</h4>
            {story.description}
          </div>

          <div className="test-card" style={{ marginTop: '1.5rem', textAlign: 'left' }}>
            <h4 style={{ color: '#38bdf8', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              📘 Manual Test Case
            </h4>
            <div style={{ fontSize: '0.875rem', color: '#cbd5e1', lineHeight: '1.6' }}>
              <p><strong>Steps:</strong></p>
              <ol style={{ paddingLeft: '1.2rem' }}>
                <li>Login with standard credentials.</li>
                <li>Add {story.key} related item to cart.</li>
                <li>Go to checkout and verify fields.</li>
                <li>Complete purchase and verify "Thank you" message.</li>
              </ol>
            </div>
          </div>

          <div style={{ marginTop: '2rem', display: 'flex', justifyContent: 'flex-end', gap: '1rem' }}>
            <button 
              onClick={downloadCSV} 
              style={{ background: 'rgba(255, 255, 255, 0.1)', color: 'white', border: '1px solid rgba(255, 255, 255, 0.2)' }}
            >
              📥 Download CSV
            </button>
            <button 
              onClick={handleCreateTest} 
              style={{ background: '#10b981', color: 'white' }}
              disabled={loading}
            >
              {loading ? 'Generating...' : '🛠️ Create Test Case'}
            </button>
          </div>
        </div>
      )}
    </div>
  )
}

export default App
