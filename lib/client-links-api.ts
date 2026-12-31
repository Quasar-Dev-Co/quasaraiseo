const API_BASE_URL = process.env.NEXT_PUBLIC_API_URL ?? "";

// Client profiles, and their links that open the client portal (client_quasar_ai_seo)
// without a login: one link per website. Backend: src/modules/portal/portal.links.ts.

function authHeaders(): Record<string, string> {
  const token = typeof window !== "undefined" ? localStorage.getItem("quasar_auth_token") : null;
  return token ? { Authorization: `Bearer ${token}` } : {};
}

export async function request<T>(path = "", method = "GET", body?: unknown): Promise<T> {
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
  siteId: string;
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

export interface ClientProfile {
  name: string;
  email: string;
  /** Language of the emails, and of the portal when they open a new link. */
  lang: "nl" | "en";
}

export interface Client extends ClientProfile {
  id: string;
  links: ClientLink[];
}

/** The most websites the backend takes at once. */
export const MAX_WEBSITES = 50;

export interface SendWebsites {
  websites: LinkWebsite[];
  /** Null: no end date. */
  days: number | null;
  /** One email that names all these websites. */
  send: boolean;
}

type MadeLink = { id: string; siteName: string; siteUrl: string; url: string };

export const clientLinksApi = {
  /** `canSend` is false while the portal is not online or email is not set up. */
  clients: () => request<{ canSend: boolean; clients: Client[] }>("/clients"),
  createClient: (input: ClientProfile) => request<Client>("/clients", "POST", input),
  /** A new email address is also saved on the client's links. */
  updateClient: (id: string, input: Partial<ClientProfile>) => request<ClientProfile & { id: string }>(`/clients/${encodeURIComponent(id)}`, "PATCH", input),
  /** Only for clients without a link that works; their old links are deleted as well. */
  removeClient: (id: string) => request(`/clients/${encodeURIComponent(id)}`, "DELETE"),
  /** Makes a link for each website that has none yet (`skipped`: the ones that had). */
  sendWebsites: (id: string, input: SendWebsites) =>
    request<{ created: MadeLink[]; skipped: MadeLink[]; emailed: boolean; url: string }>(`/clients/${encodeURIComponent(id)}/send-websites`, "POST", input),
  websites: () => request<{ websites: LinkWebsite[] }>("/websites").then((r) => r.websites),
  send: (id: string) => request(`/${encodeURIComponent(id)}/send`, "POST"),
  setActive: (id: string, active: boolean) => request(`/${encodeURIComponent(id)}`, "PATCH", { active }),
  /** Only for links that are off or expired. */
  remove: (id: string) => request(`/${encodeURIComponent(id)}`, "DELETE"),
};
