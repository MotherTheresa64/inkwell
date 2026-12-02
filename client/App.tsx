import { useCallback, useEffect, useRef, useState } from "react";
import { api, ApiError, session, type DocSummary, type User } from "./api";
import DocumentView from "./DocumentView";

const docIdFromHash = () => Number(location.hash.match(/^#\/doc\/(\d+)/)?.[1]) || null;

export default function App() {
  const [user, setUser] = useState<User | null>(null);
  const [booting, setBooting] = useState(true);

  useEffect(() => {
    if (!session.get()) return setBooting(false);
    api.me().then(setUser).catch(() => session.clear()).finally(() => setBooting(false));
  }, []);

  if (booting) return <div className="center muted">Loading…</div>;
  if (!user) return <Login onLogin={setUser} />;
  return <Workspace user={user} onSignOut={() => { session.clear(); location.hash = ""; setUser(null); }} />;
}

function Login({ onLogin }: { onLogin: (u: User) => void }) {
  const [users, setUsers] = useState<{ email: string; name: string }[]>([]);
  const [error, setError] = useState("");
  useEffect(() => { api.seedUsers().then(setUsers).catch((e) => setError(e.message)); }, []);

  async function pick(email: string) {
    try {
      const { token, user } = await api.login(email);
      session.set(token);
      onLogin(user);
    } catch (e) { setError((e as Error).message); }
  }

  return (
    <main className="login">
      <h1>Inkwell</h1>
      <p className="muted">A lightweight collaborative document editor. This demo uses seeded accounts instead of passwords. Sign in as one user, share a document, then switch users to see it from the other side.</p>
      <div className="login-users">
        {users.map((u) => (
          <button key={u.email} onClick={() => pick(u.email)}>
            <strong>{u.name}</strong><span>{u.email}</span>
          </button>
        ))}
      </div>
      {error && <p className="error" role="alert">{error}</p>}
    </main>
  );
}

function Workspace({ user, onSignOut }: { user: User; onSignOut: () => void }) {
  const [docs, setDocs] = useState<{ owned: DocSummary[]; shared: DocSummary[] }>({ owned: [], shared: [] });
  const [openId, setOpenId] = useState<number | null>(docIdFromHash);
  const [error, setError] = useState("");
  const [menuOpen, setMenuOpen] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);

  const refresh = useCallback(() => api.list().then(setDocs).catch((e: ApiError) => {
    if (e.status === 401) onSignOut(); else setError(e.message);
  }), [onSignOut]);

  useEffect(() => { refresh(); }, [refresh]);
  useEffect(() => {
    const onHash = () => setOpenId(docIdFromHash());
    addEventListener("hashchange", onHash);
    return () => removeEventListener("hashchange", onHash);
  }, []);

  const open = (id: number | null) => { location.hash = id ? `#/doc/${id}` : ""; setMenuOpen(false); };

  async function newDoc() {
    try { const d = await api.create(); await refresh(); open(d.id); } catch (e) { setError((e as Error).message); }
  }

  async function importFile(file: File | undefined) {
    if (!file) return;
    setError("");
    try { const d = await api.import(file); await refresh(); open(d.id); }
    catch (e) { setError((e as Error).message); }
    finally { if (fileInput.current) fileInput.current.value = ""; }
  }

  const list = (items: DocSummary[], shared: boolean) => items.length === 0
    ? <p className="muted small">{shared ? "Nothing shared with you yet." : "No documents yet."}</p>
    : <ul className="doc-list">{items.map((d) => (
        <li key={d.id}>
          <button className={d.id === openId ? "active" : ""} onClick={() => open(d.id)}>
            <span className="doc-title">{d.title}</span>
            <span className="small muted">
              {shared ? <>by {d.owner_name} · <span className={`badge ${d.role}`}>{d.role === "viewer" ? "can view" : "can edit"}</span></> : new Date(d.updated_at).toLocaleString()}
            </span>
          </button>
        </li>))}
      </ul>;

  return (
    <div className="app">
      <header className="topbar">
        <button className="icon-btn menu-btn" aria-label="Documents" onClick={() => setMenuOpen((v) => !v)}>☰</button>
        <strong className="brand" onClick={() => open(null)}>Inkwell</strong>
        <span className="spacer" />
        <span className="small muted who">Signed in as <strong>{user.name}</strong></span>
        <button className="ghost" onClick={onSignOut}>Switch user</button>
      </header>
      <aside className={`sidebar ${menuOpen ? "open" : ""}`}>
        <div className="actions">
          <button className="primary" onClick={newDoc}>+ New document</button>
          <button onClick={() => fileInput.current?.click()}>Import file</button>
          <input ref={fileInput} type="file" accept=".txt,.md,.docx" hidden onChange={(e) => importFile(e.target.files?.[0])} />
          <p className="small muted">Import .txt, .md or .docx (max 2 MB) as a new editable document.</p>
        </div>
        {error && <p className="error small" role="alert">{error}</p>}
        <h2>My documents</h2>
        {list(docs.owned, false)}
        <h2>Shared with me</h2>
        {list(docs.shared, true)}
      </aside>
      <main className="content">
        {openId
          ? <DocumentView key={openId} id={openId} user={user} onChanged={refresh} onClosed={() => { open(null); refresh(); }} />
          : <div className="empty muted">
              <p>Select a document, create a new one, or import a file.</p>
            </div>}
      </main>
    </div>
  );
}
