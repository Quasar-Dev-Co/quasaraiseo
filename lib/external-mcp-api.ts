const API_BASE_URL = process.env.NEXT_PUBLIC_API_URL ?? "";

// External MCP (admin only): outside AI apps (Claude, ChatGPT, Meta Muse,
// Antigravity, Cursor, VS Code…) connected to Quasar's MCP server, the Allow
// screen they sign in through, and the tracker of everything they did, with Undo.
// Backend: quasar-ai-seo-backend/src/modules/external-mcp.

export type McpAccessLevel = "read" | "manage" | "full";

export const ACCESS_LABEL: Record<McpAccessLevel, string> = {
  read: "Read only",
  manage: "Read + change WordPress",
  full: "Full system",
};

export const ACCESS_TEXT: Record<McpAccessLevel, string> = {
  read: "Analytics, team activity, schedules and the WordPress sites, read only.",
  manage: "Everything in Read only, plus edit posts, SEO fields, menus, media and settings on the WordPress sites, manage team tasks, and add drafts for clients that you approve first.",
  full: "Everything, plus read and change the whole database, the stored files, and run commands on the server.",
};

export interface McpAppConnection {
  id: string;
  appName: string;
  access: McpAccessLevel;
  createdAt: string;
  lastUsedAt: string | null;
  userEmail: string | null;
}

export interface McpKey {
  id: string;
  name: string;
  prefix: string;
  createdAt: string;
  createdByEmail: string | null;
  lastUsedAt: string | null;
  expiresAt: string | null;
  access?: McpAccessLevel;
}

export interface ExternalMcpOverview {
  serverUrl: string;
  connections: McpAppConnection[];
  keys: McpKey[];
  totals: { calls: number; changes: number; today: number; errors: number };
}

export interface McpActivity {
  id: string;
  createdAt: string;
  connectionId: string;
  connectionKind: "key" | "oauth" | "admin";
  connectionName: string;
  userEmail: string;
  tool: string;
  access: string;
  changed: boolean;
  target: string | null;
  summary: string | null;
  args: unknown;
  before: unknown;
  after: unknown;
  status: "ok" | "error";
  error: string | null;
  ms: number;
  undoneAt: string | null;
  undoneBy: string | null;
  undoOfId: string | null;
  canUndo: boolean;
}

export interface SignInRequest {
  id: string;
  appName: string;
  /** Where the app gets the answer, for example "127.0.0.1:43210" or "claude.ai". */
  returnsTo: string;
  status: "pending" | "approved" | "denied" | "used";
  expired: boolean;
  serverUrl: string;
}

export class ExternalMcpError extends Error {
  constructor(message: string, public status: number, public conflict = false) {
    super(message);
  }
}

async function call<T>(path: string, init?: RequestInit): Promise<T> {
  const token = typeof window !== "undefined" ? localStorage.getItem("quasar_auth_token") : null;
  const res = await fetch(`${API_BASE_URL}/api/external-mcp${path}`, {
    ...init,
    headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}), ...init?.headers },
  });
  const body = (await res.json().catch(() => ({}))) as { message?: string; conflict?: boolean };
  if (!res.ok) throw new ExternalMcpError(body.message || `Request failed (${res.status})`, res.status, body.conflict === true);
  return body as T;
}

export const externalMcpApi = {
  overview: () => call<ExternalMcpOverview>(""),
  activity: (filter: { changedOnly: boolean; connection?: string; q?: string; before?: string; limit?: number }) => {
    const p = new URLSearchParams();
    if (filter.changedOnly) p.set("changed", "1");
    if (filter.connection) p.set("connection", filter.connection);
    if (filter.q) p.set("q", filter.q);
    if (filter.before) p.set("before", filter.before);
    p.set("limit", String(filter.limit ?? 50));
    return call<{ items: McpActivity[] }>(`/activity?${p}`);
  },
  undo: (id: string, force = false) => call<{ ok: true; summary: string }>(`/activity/${id}/undo`, { method: "POST", body: JSON.stringify({ force }) }),
  disconnect: (id: string) => call<{ ok: true }>(`/connections/${id}`, { method: "DELETE" }),
  setAccess: (id: string, access: McpAccessLevel) => call<{ ok: true }>(`/connections/${id}`, { method: "PATCH", body: JSON.stringify({ access }) }),
  createKey: (name: string, access: McpAccessLevel) => call<{ key: McpKey; secret: string }>(`/keys`, { method: "POST", body: JSON.stringify({ name, access }) }),
  revokeKey: (id: string) => call<{ ok: true }>(`/keys/${id}`, { method: "DELETE" }),
  signInRequest: (id: string) => call<SignInRequest>(`/oauth/requests/${encodeURIComponent(id)}`),
  allow: (id: string, access: McpAccessLevel) => call<{ redirect: string }>(`/oauth/requests/${encodeURIComponent(id)}/approve`, { method: "POST", body: JSON.stringify({ access }) }),
  deny: (id: string) => call<{ redirect: string }>(`/oauth/requests/${encodeURIComponent(id)}/deny`, { method: "POST" }),
};
