import { request } from "@/lib/client-links-api";

// Greeting cards for clients (Happy New Year, ...). Backend: src/modules/portal/portal.greetings.ts;
// the occasions and their texts are in portal.occasions.ts there.

export interface Occasion {
  id: string;
  label: string;
  showFrom: string;
  showUntil: string;
}

export interface Greeting {
  id: string;
  occasion: string;
  lang: "nl" | "en";
  imageUrl: string | null;
  message: string;
  status: "draft" | "generated" | "sent";
  showOnPortal: boolean;
  showFrom: string;
  showUntil: string;
  /** On, and today is between the first and last day. */
  visible: boolean;
  emailSentAt: string | null;
  emailSentTo: string | null;
  /** The image is being made, by anyone. */
  generating: boolean;
  /** Why the last image could not be made. */
  error: string | null;
  siteFacts: { source: "branding" | "website" | "name"; name: string; logo: boolean; color: string | null; industry: string | null } | null;
}

export interface GreetingItem {
  clientId: string;
  clientName: string;
  email: string;
  lang: "nl" | "en";
  siteId: string;
  siteName: string;
  siteUrl: string;
  /** Without a working link the client cannot open the portal. */
  hasLink: boolean;
  greeting: Greeting | null;
}

export interface GreetingList {
  canSend: boolean;
  occasion: string;
  occasions: Occasion[];
  items: GreetingItem[];
}

export interface SendAllResult {
  sent: number;
  skipped: number;
  failed: number;
  results: { id: string; clientName: string; siteName: string; email: string; result: "sent" | "skipped" | "failed"; reason: string | null; shown: boolean }[];
}

const path = (rest = "") => `/greetings${rest}`;
const one = (id: string) => path(`/${encodeURIComponent(id)}`);

export const greetingsApi = {
  list: (occasion?: string) => request<GreetingList>(path(occasion ? `?occasion=${encodeURIComponent(occasion)}` : "")),
  /** Takes about a minute. `name`: another name on the card than the one found on the website. */
  generate: (input: { clientId: string; siteId: string; occasion: string; refreshSiteInfo?: boolean; name?: string }) =>
    request<Greeting>(path("/generate"), "POST", input),
  update: (id: string, input: { showOnPortal?: boolean; message?: string; showUntil?: string }) => request<Greeting>(one(id), "PATCH", input),
  /** Refused when it was already sent, unless `confirmResend`. */
  sendEmail: (id: string, confirmResend = false) => request<Greeting>(`${one(id)}/send-email`, "POST", { confirmResend }),
  sendAll: (occasion: string, what: { email: boolean; portal: boolean }) => request<SendAllResult>(path("/send-all"), "POST", { occasion, ...what }),
};
