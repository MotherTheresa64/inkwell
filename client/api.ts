export type User = { id: number; email: string; name: string };
export type Role = "owner" | "editor" | "viewer";
export type DocSummary = {
  id: number; title: string; role: Role; owner_name: string; owner_email: string;
  updated_at: string; updated_by_name: string | null;
};
export type Doc = DocSummary & { content: string };
export type Share = { id: number; email: string; name: string; role: "viewer" | "editor" };

const TOKEN_KEY = "inkwell.token";
export const session = {
  get: () => localStorage.getItem(TOKEN_KEY),
  set: (t: string) => localStorage.setItem(TOKEN_KEY, t),
  clear: () => localStorage.removeItem(TOKEN_KEY),
};

export class ApiError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

async function call<T>(method: string, url: string, body?: unknown): Promise<T> {
  const headers: Record<string, string> = {};
  const token = session.get();
  if (token) headers.Authorization = `Bearer ${token}`;
  let payload: BodyInit | undefined;
  if (body instanceof FormData) payload = body;
  else if (body !== undefined) { headers["Content-Type"] = "application/json"; payload = JSON.stringify(body); }
  let res: Response;
  try {
    res = await fetch(url, { method, headers, body: payload });
  } catch {
    throw new ApiError(0, "Can't reach the server. Check your connection.");
  }
  if (res.status === 204) return undefined as T;
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(res.status, data.error ?? `Request failed (${res.status}).`);
  return data as T;
}

export const api = {
  seedUsers: () => call<{ email: string; name: string }[]>("GET", "/api/seed-users"),
  login: (email: string) => call<{ token: string; user: User }>("POST", "/api/login", { email }),
  me: () => call<User>("GET", "/api/me"),
  users: () => call<User[]>("GET", "/api/users"),
  list: () => call<{ owned: DocSummary[]; shared: DocSummary[] }>("GET", "/api/documents"),
  create: () => call<Doc>("POST", "/api/documents", { title: "Untitled document" }),
  import: (file: File) => { const f = new FormData(); f.append("file", file); return call<Doc>("POST", "/api/documents/import", f); },
  get: (id: number) => call<Doc>("GET", `/api/documents/${id}`),
  meta: (id: number) => call<{ updated_at: string; updated_by_name: string | null }>("GET", `/api/documents/${id}/meta`),
  update: (id: number, patch: { title?: string; content?: string }) => call<Doc>("PATCH", `/api/documents/${id}`, patch),
  remove: (id: number) => call<void>("DELETE", `/api/documents/${id}`),
  shares: (id: number) => call<Share[]>("GET", `/api/documents/${id}/shares`),
  share: (id: number, email: string, role: "viewer" | "editor") => call<Share>("POST", `/api/documents/${id}/shares`, { email, role }),
  unshare: (id: number, userId: number) => call<void>("DELETE", `/api/documents/${id}/shares/${userId}`),
};
