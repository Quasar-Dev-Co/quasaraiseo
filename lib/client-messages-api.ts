const API_BASE_URL = process.env.NEXT_PUBLIC_API_URL ?? "";

// Client messages: the questions customers ask in the client portal, answered here live.
// Backend: src/modules/portal/portal.inbox.ts (/api/client-messages, everyone signed in) and
// portal.realtime.ts (Socket.IO namespace /team for live updates).

export const authToken = () => (typeof window !== "undefined" ? localStorage.getItem("quasar_auth_token") : null);
/** Where Socket.IO connects: the backend itself (the same address the API uses). */
export const realtimeUrl = () => (API_BASE_URL || (typeof window !== "undefined" ? window.location.origin : "")).replace(/\/+$/, "");

async function request<T>(path = "", method = "GET", body?: unknown): Promise<T> {
  const token = authToken();
  const res = await fetch(`${API_BASE_URL}/api/client-messages${path}`, {
    method,
    headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error((data as { message?: string }).message || `Request failed (${res.status})`);
  return data as T;
}

export type ThreadStatus = "new" | "progress" | "done";

export interface ClientThread {
  id: string;
  siteId: string;
  siteName: string;
  siteUrl: string;
  type: "update" | "question" | "comment";
  status: ThreadStatus;
  title: string;
  createdAt: string;
  teamReadAt: string | null;
  clientReadAt: string | null;
  lastText: string;
  lastFromTeam: boolean;
  lastAuthor: string;
  lastAt: string;
  /** Messages from the customer the team has not read yet. */
  unread: number;
  messages: number;
}

export interface ClientMessage {
  id: string;
  fromTeam: boolean;
  authorName: string;
  body: string;
  createdAt: string;
}

export interface ThreadDetail {
  thread: Omit<ClientThread, "lastText" | "lastFromTeam" | "lastAuthor" | "lastAt" | "unread" | "messages"> & { linked: string | null };
  messages: ClientMessage[];
  /** Who can read this website's questions: customers with a link, or with an account. */
  clients: Array<{ name: string; email: string; kind: "link" | "account" }>;
  /** Phones and computers of these customers that get a notification. */
  pushDevices: number;
}

export interface PortalSiteOption { id: string; name: string; url: string }

export const clientMessagesApi = {
  list: () => request<{ threads: ClientThread[]; sites: PortalSiteOption[] }>(),
  /** For the menu: unread customer messages, enquiries not marked done, and items waiting for approval (older backends send none). */
  counts: () => request<{ messages: number; enquiries: number; approvals?: number }>("/counts"),
  get: (id: string) => request<ThreadDetail>(`/${encodeURIComponent(id)}`),
  read: (id: string) => request<{ ok: true }>(`/${encodeURIComponent(id)}/read`, "POST"),
  send: (id: string, text: string) => request<{ id: string }>(`/${encodeURIComponent(id)}/messages`, "POST", { text }),
  setStatus: (id: string, status: ThreadStatus) => request<{ ok: true }>(`/${encodeURIComponent(id)}`, "PATCH", { status }),
  /** Deletes the conversation with all its messages, also for the customer. */
  remove: (id: string) => request<{ ok: true }>(`/${encodeURIComponent(id)}`, "DELETE"),
  start: (siteId: string, title: string, text: string) => request<{ id: string }>("", "POST", { siteId, title, text }),
};
