const API_BASE_URL = process.env.NEXT_PUBLIC_API_URL ?? "";

// Links that open the client portal (client_quasar_ai_seo) for one customer and
// one website, without a login. Backend: src/modules/portal/portal.links.ts.

function authHeaders(): Record<string, string> {
  const token = typeof window !== "undefined" ? localStorage.getItem("quasar_auth_token") : null;
  return token ? { Authorization: `Bearer ${token}` } : {};
}

async function request<T>(path = "", method = "GET", body?: unknown): Promise<T> {
  const res = await fetch(`${API_BASE_URL}/api/client-links${path}`, {
    method,
    headers: { "Content-Type": "application/json", ...authHeaders() },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error((data as { message?: string }).message || `Request failed (${res.status})`);
  return data as T;
}

export interface ClientLink {
  id: string;
  /** The address the customer opens. Anyone who has it can see the website's results. */
  url: string;
  name: string;
  email: string;
  siteName: string;
  siteUrl: string;
  /** False when it was turned off; `usable` is also false once it has expired. */
  active: boolean;
  usable: boolean;
  expiresAt: string | null;
  createdAt: string;
  sentAt: string | null;
  openedAt: string | null;
  opens: number;
}

export interface LinkWebsite {
  name: string;
  url: string;
}

export interface NewClientLink {
  website: LinkWebsite;
  name: string;
  email: string;
  lang: "nl" | "en";
  /** Null: no end date. */
  days: number | null;
  send: boolean;
}

export const clientLinksApi = {
  /** `canSend` is false while the portal is not online or email is not set up. */
  list: () => request<{ canSend: boolean; links: ClientLink[] }>(),
  websites: () => request<{ websites: LinkWebsite[] }>("/websites").then((r) => r.websites),
  create: (input: NewClientLink) => request<{ id: string; url: string; emailed: boolean }>("", "POST", input),
  send: (id: string) => request(`/${encodeURIComponent(id)}/send`, "POST"),
  setActive: (id: string, active: boolean) => request(`/${encodeURIComponent(id)}`, "PATCH", { active }),
  /** Only for links that are off or expired. */
  remove: (id: string) => request(`/${encodeURIComponent(id)}`, "DELETE"),
};
