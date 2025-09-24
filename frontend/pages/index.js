import { useState, useEffect } from 'react';
import useSWR from 'swr';
const API = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000';

function fetcher(url, token) {
  return fetch(url, { headers: { Authorization: 'Bearer ' + token } }).then(r => r.json());
}

export default function Home() {
  const [token, setToken] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [me, setMe] = useState(null);
  const { data: notes, mutate } = useSWR(token ? [API + '/notes', token] : null, (url) => fetch(url, { headers: { Authorization: 'Bearer ' + token } }).then(r => r.json()));

  useEffect(() => {
    if (!token) {
      setMe(null);
      return;
    }
    try {
      const payload = JSON.parse(atob(token.split('.')[1]));
      setMe(payload);
    } catch (e) {
      setMe(null);
    }
  }, [token]);

  async function login(e) {
    e.preventDefault();
    const res = await fetch(API + '/login', { method: 'POST', headers: {'Content-Type':'application/json'}, body: JSON.stringify({ email, password }) });
    const data = await res.json();
    if (data.token) {
      setToken(data.token);
      localStorage.setItem('token', data.token);
    } else {
      alert(data.error || 'Login failed');
    }
  }

  useEffect(() => {
    const t = localStorage.getItem('token');
    if (t) setToken(t);
  }, []);

  async function createNote(e) {
    e.preventDefault();
    const res = await fetch(API + '/notes', { method: 'POST', headers: {'Content-Type':'application/json', Authorization: 'Bearer ' + token}, body: JSON.stringify({ title, content }) });
    const data = await res.json();
    if (res.status === 201) {
      setTitle(''); setContent('');
      mutate();
    } else {
      alert(data.error || 'Could not create note');
    }
  }

  async function del(id) {
    if (!confirm('Delete?')) return;
    const res = await fetch(API + '/notes/' + id, { method: 'DELETE', headers: { Authorization: 'Bearer ' + token }});
    const data = await res.json();
    if (res.ok) mutate();
    else alert(data.error || 'Delete failed');
  }

  async function upgrade() {
    if (!me) return alert('login as Admin to upgrade');
    const slug = me.tenant_slug;
    const res = await fetch(API + '/tenants/' + slug + '/upgrade', { method: 'POST', headers: { Authorization: 'Bearer ' + token }});
    const data = await res.json();
    if (res.ok) {
      alert('Upgraded to Pro');
      mutate();
    } else alert(data.error || 'Upgrade failed');
  }

  return (
    <div className="container">
      <div className="header">
        <h1>Multi-tenant Notes</h1>
        <div>
          {me ? <div className="small">Logged as <b>{me.email}</b> ({me.role}) — Tenant: <b>{me.tenant_slug}</b></div> : <div className="small">Not logged</div>}
        </div>
      </div>

      {!me && (
        <form onSubmit={login}>
          <h3>Login (use seeded accounts)</h3>
          <input placeholder="email" value={email} onChange={e=>setEmail(e.target.value)} />
          <input placeholder="password" value={password} onChange={e=>setPassword(e.target.value)} type="password" />
          <button className="btn btn-primary" type="submit">Login</button>
        </form>
      )}

      {me && (
        <>
          <form onSubmit={createNote}>
            <h3>Create Note</h3>
            <input placeholder="Title" value={title} onChange={e=>setTitle(e.target.value)} />
            <textarea placeholder="Content" rows={4} value={content} onChange={e=>setContent(e.target.value)} />
            <button className="btn btn-primary" type="submit">Create</button>
          </form>

          <div style={{marginTop:16}}>
            <h3>Notes</h3>
            {!notes && <div className="small">Loading...</div>}
            {Array.isArray(notes) && notes.length === 0 && <div className="small">No notes yet</div>}
            {Array.isArray(notes) && notes.map(n => (
              <div className="note" key={n.id}>
                <div style={{display:'flex', justifyContent:'space-between'}}>
                  <strong>{n.title}</strong>
                  <div>
                    <button className="btn btn-danger" onClick={()=>del(n.id)}>Delete</button>
                  </div>
                </div>
                <div className="small">{n.content}</div>
              </div>
            ))}
            {/* Show upgrade button hint if free tenant reached limit */}
            {Array.isArray(notes) && notes.length >= 3 && me && me.role === 'Admin' && (
              <div style={{marginTop:12}}>
                <div className="small">Free plan limit reached (3 notes).</div>
                <button className="btn btn-primary" onClick={upgrade}>Upgrade to Pro</button>
              </div>
            )}
          </div>
        </>
      )}
    </div>
  )
}
