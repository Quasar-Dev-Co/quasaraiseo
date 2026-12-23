const API_BASE_URL = process.env.NEXT_PUBLIC_API_URL ?? "";

// Enquiries: people who opened the client portal without a link and left their details.
// Backend: src/modules/portal/portal.enquiries.ts (/api/enquiries, everyone signed in).

function authHeaders(): Record<string, string> {
  const token = typeof window !== "undefined" ? localStorage.getItem("quasar_auth_token") : null;
  return token ? { Authorization: `Bearer ${token}` } : {};
}

async function request<T>(path = "", method = "GET", body?: unknown): Promise<T> {
  const res = await fetch(`${API_BASE_URL}/api/enquiries${path}`, {
    method,
    headers: { "Content-Type": "application/json", ...authHeaders() },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error((data as { message?: string }).message || `Request failed (${res.status})`);
  return data as T;
}

export interface Enquiry {
  id: string;
  name: string | null;
  email: string;
  website: string | null;
  message: string | null;
  lang: "nl" | "en";
  status: "new" | "done";
  createdAt: string;
  doneAt: string | null;
  /** Email of the person who marked it done. */
  doneBy: string | null;
}

export const enquiriesApi = {
  list: () => request<{ enquiries: Enquiry[] }>(),
  setDone: (id: string, done: boolean) => request<{ ok: true }>(`/${encodeURIComponent(id)}`, "PATCH", { done }),
  remove: (id: string) => request<{ ok: true }>(`/${encodeURIComponent(id)}`, "DELETE"),
};
