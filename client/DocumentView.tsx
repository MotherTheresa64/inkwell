import { EditorContent, useEditor, type Editor } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import { useEffect, useRef, useState } from "react";
import { api, type Doc, type Share, type User } from "./api";

type SaveState = "saved" | "saving" | "unsaved" | "error";
const SAVE_DELAY = 800;
const POLL_EVERY = 4000;

export default function DocumentView({ id, user, onChanged, onClosed }: {
  id: number; user: User; onChanged: () => void; onClosed: () => void;
}) {
  const [doc, setDoc] = useState<Doc | null>(null);
  const [loadError, setLoadError] = useState("");
  const [title, setTitle] = useState("");
  const [save, setSave] = useState<{ state: SaveState; message?: string }>({ state: "saved" });
  const [remoteChange, setRemoteChange] = useState<string | null>(null);
  const [shareOpen, setShareOpen] = useState(false);
  const lastSeen = useRef<string>("");       // updated_at of the version this tab has
  const timer = useRef<number>(undefined);
  const inFlight = useRef<Promise<unknown> | null>(null);

  const canEdit = doc?.role === "owner" || doc?.role === "editor";

  const editor = useEditor({
    extensions: [StarterKit.configure({ link: false })],
    content: "",
    editable: false,
    shouldRerenderOnTransaction: true,
    onUpdate: ({ editor, transaction }) => {
      if (!transaction.docChanged || !editor.isEditable) return;
      setSave({ state: "unsaved" });
      clearTimeout(timer.current);
      timer.current = window.setTimeout(() => persist({ content: editor.getHTML() }), SAVE_DELAY);
    },
  });

  async function persist(patch: { title?: string; content?: string }) {
    setSave({ state: "saving" });
    const p = api.update(id, patch);
    inFlight.current = p;
    try {
      const d = await p;
      lastSeen.current = d.updated_at;
      setDoc((old) => (old ? { ...old, ...d, content: old.content } : d));
      setSave({ state: "saved" });
      if (patch.title !== undefined) onChanged();
    } catch (e) {
      setSave({ state: "error", message: (e as Error).message });
    } finally {
      if (inFlight.current === p) inFlight.current = null;
    }
  }

  async function load() {
    try {
      const d = await api.get(id);
      setDoc(d);
      setTitle(d.title);
      lastSeen.current = d.updated_at;
      setRemoteChange(null);
      if (editor) {
        editor.setEditable(d.role !== "viewer");
        editor.commands.setContent(d.content, { emitUpdate: false });
      }
    } catch (e) {
      setLoadError((e as Error).message);
    }
  }

  useEffect(() => { if (editor) load(); }, [editor, id]); // eslint-disable-line react-hooks/exhaustive-deps

  // Flush a pending save if the user navigates away mid-typing.
  useEffect(() => () => {
    if (timer.current && editor && !editor.isDestroyed && editor.isEditable) {
      clearTimeout(timer.current);
      api.update(id, { content: editor.getHTML() }).catch(() => {});
    }
  }, [editor, id]);

  // Collaboration indicator: poll for changes made by someone else.
  useEffect(() => {
    const t = window.setInterval(async () => {
      if (inFlight.current || document.hidden) return;
      try {
        const m = await api.meta(id);
        if (m.updated_at !== lastSeen.current) {
          if (doc?.role === "viewer") load();
          else setRemoteChange(m.updated_by_name ?? "Someone");
        }
      } catch { /* transient; next poll retries */ }
    }, POLL_EVERY);
    return () => clearInterval(t);
  }, [id, doc?.role]); // eslint-disable-line react-hooks/exhaustive-deps

  function commitTitle() {
    const t = title.trim();
    if (!doc || !canEdit) return;
    if (!t) { setTitle(doc.title); return; }
    if (t !== doc.title) persist({ title: t });
  }

  async function remove() {
    if (!doc || !confirm(`Delete "${doc.title}"? This can't be undone.`)) return;
    try { await api.remove(id); onClosed(); } catch (e) { setSave({ state: "error", message: (e as Error).message }); }
  }

  if (loadError) return <div className="empty"><p className="error">{loadError}</p></div>;
  if (!doc) return <div className="empty muted">Loading…</div>;

  return (
    <div className="doc">
      <div className="doc-head">
        <input
          className="title-input" value={title} aria-label="Document title" maxLength={200}
          readOnly={!canEdit} onChange={(e) => setTitle(e.target.value)} onBlur={commitTitle}
          onKeyDown={(e) => { if (e.key === "Enter") (e.target as HTMLInputElement).blur(); }}
        />
        <div className="doc-meta small muted">
          {doc.role === "owner" ? "You own this document" : `Owned by ${doc.owner_name} · you ${doc.role === "viewer" ? "can view" : "can edit"}`}
          {" · "}<SaveLabel state={save.state} message={save.message} readOnly={!canEdit} />
        </div>
        <div className="doc-actions">
          <button onClick={() => setShareOpen((v) => !v)}>{doc.role === "owner" ? "Share" : "People"}</button>
          {doc.role === "owner" && <button className="danger ghost" onClick={remove}>Delete</button>}
        </div>
      </div>

      {remoteChange && (
        <div className="notice" role="status">
          {remoteChange} just updated this document.
          <button onClick={load}>Load latest</button>
          <span className="small muted">Unsaved edits here would be replaced.</span>
        </div>
      )}
      {doc.role === "viewer" && <div className="notice subtle">View only. Ask {doc.owner_name} for edit access.</div>}
      {shareOpen && <SharePanel docId={id} isOwner={doc.role === "owner"} me={user} owner={doc.owner_name} />}

      {editor && canEdit && <Toolbar editor={editor} />}
      <div className="page"><EditorContent editor={editor} /></div>
    </div>
  );
}

function SaveLabel({ state, message, readOnly }: { state: SaveState; message?: string; readOnly: boolean }) {
  if (readOnly) return <span>Read only</span>;
  if (state === "error") return <span className="error">Not saved: {message}</span>;
  return <span aria-live="polite">{{ saved: "All changes saved", saving: "Saving…", unsaved: "Unsaved changes" }[state]}</span>;
}

function Toolbar({ editor }: { editor: Editor }) {
  const btn = (label: string, title: string, active: boolean, run: () => void, cls = "") => (
    <button type="button" title={title} aria-label={title} aria-pressed={active}
      className={`tool ${active ? "on" : ""} ${cls}`} onMouseDown={(e) => e.preventDefault()} onClick={run}>{label}</button>
  );
  const c = () => editor.chain().focus();
  const block = editor.isActive("heading", { level: 1 }) ? "h1" : editor.isActive("heading", { level: 2 }) ? "h2"
    : editor.isActive("heading", { level: 3 }) ? "h3" : "p";

  return (
    <div className="toolbar" role="toolbar" aria-label="Formatting">
      <select aria-label="Text style" value={block} onChange={(e) => {
        const v = e.target.value;
        if (v === "p") c().setParagraph().run(); else c().setHeading({ level: Number(v[1]) as 1 | 2 | 3 }).run();
      }}>
        <option value="p">Normal text</option>
        <option value="h1">Heading 1</option>
        <option value="h2">Heading 2</option>
        <option value="h3">Heading 3</option>
      </select>
      <span className="sep" />
      {btn("B", "Bold (Ctrl+B)", editor.isActive("bold"), () => c().toggleBold().run(), "b")}
      {btn("I", "Italic (Ctrl+I)", editor.isActive("italic"), () => c().toggleItalic().run(), "i")}
      {btn("U", "Underline (Ctrl+U)", editor.isActive("underline"), () => c().toggleUnderline().run(), "u")}
      <span className="sep" />
      {btn("• List", "Bulleted list", editor.isActive("bulletList"), () => c().toggleBulletList().run())}
      {btn("1. List", "Numbered list", editor.isActive("orderedList"), () => c().toggleOrderedList().run())}
      <span className="sep" />
      {btn("↶", "Undo (Ctrl+Z)", false, () => c().undo().run())}
      {btn("↷", "Redo (Ctrl+Y)", false, () => c().redo().run())}
    </div>
  );
}

function SharePanel({ docId, isOwner, me, owner }: { docId: number; isOwner: boolean; me: User; owner: string }) {
  const [shares, setShares] = useState<Share[]>([]);
  const [people, setPeople] = useState<User[]>([]);
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<"editor" | "viewer">("editor");
  const [error, setError] = useState("");

  const refresh = () => api.shares(docId).then(setShares).catch((e) => setError(e.message));
  useEffect(() => { refresh(); if (isOwner) api.users().then(setPeople).catch(() => {}); }, [docId]); // eslint-disable-line react-hooks/exhaustive-deps

  async function add(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    try { await api.share(docId, email, role); setEmail(""); refresh(); } catch (err) { setError((err as Error).message); }
  }

  const candidates = people.filter((p) => !shares.some((s) => s.id === p.id));
  return (
    <section className="share-panel" aria-label="Sharing">
      <p className="small"><strong>{isOwner ? "You" : owner}</strong> <span className="muted">(owner)</span></p>
      {shares.length === 0 && <p className="small muted">Not shared with anyone yet.</p>}
      <ul>
        {shares.map((s) => (
          <li key={s.id} className="small">
            {s.name}{s.id === me.id && " (you)"} <span className="muted">{s.email}</span>
            <span className={`badge ${s.role}`}>{s.role === "viewer" ? "can view" : "can edit"}</span>
            {isOwner && <button className="ghost small" onClick={() => api.unshare(docId, s.id).then(refresh)}>Remove</button>}
          </li>
        ))}
      </ul>
      {isOwner && (
        <form onSubmit={add} className="share-form">
          <select required value={email} onChange={(e) => setEmail(e.target.value)} aria-label="Person">
            <option value="">Choose a person…</option>
            {candidates.map((p) => <option key={p.id} value={p.email}>{p.name} ({p.email})</option>)}
          </select>
          <select value={role} onChange={(e) => setRole(e.target.value as "editor" | "viewer")} aria-label="Access">
            <option value="editor">Can edit</option>
            <option value="viewer">Can view</option>
          </select>
          <button className="primary" disabled={!email}>Share</button>
        </form>
      )}
      {error && <p className="error small" role="alert">{error}</p>}
    </section>
  );
}
