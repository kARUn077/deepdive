export type Kind = "research" | "recording";
export type Status = "queued" | "running" | "done" | "failed";

export interface BriefSummary {
  id: string;
  kind: Kind;
  title: string;
  status: Status;
  created_at: string;
}

export interface Passage {
  label: string;
  url: string;
  text: string;
}

export interface Citation {
  n: number;
  passage: number;
}

export interface Message {
  role: "user" | "assistant";
  text: string;
  citations: Citation[];
}

export interface Source {
  n: number;
  url: string;
  title: string;
  read: boolean;
}

export interface Content {
  passages?: Passage[];
  // research
  report?: string;
  review?: { score: number; strengths: string[]; improvements: string[]; verdict: string } | null;
  sources?: Source[];
  // recording
  summary?: string;
  action_items?: { task: string; owner: string; deadline: string }[];
  decisions?: string[];
  open_questions?: string[];
}

export interface Brief extends BriefSummary {
  source: string;
  stage: string;
  detail: string;
  error: string;
  content: Content;
  messages: Message[];
}

export interface Health {
  gemini: boolean;
  tavily: boolean;
}

/** A link brief is named after its URL until the video title is known. */
export const displayTitle = (title: string) => {
  if (!/^https?:/.test(title)) return title;
  const host = new URL(title).hostname.replace(/^www\./, "");
  return /youtu/.test(host) ? "YouTube video" : `Video from ${host}`;
};

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`/api${path}`, init);
  } catch {
    throw new Error("The server is not responding. Check that it is still running.");
  }
  if (!response.ok) {
    const body = await response.json().catch(() => null);
    throw new Error(
      typeof body?.detail === "string" ? body.detail : "That did not work. Check what you entered.",
    );
  }
  return response.status === 204 ? (undefined as T) : response.json();
}

const json = (body: unknown): RequestInit => ({
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify(body),
});

/** The hosted demo has no server: it shows saved sample briefs and creates nothing. */
export const DEMO = import.meta.env.DEEP_DIVE_DEMO === true;
export const REPO_URL = "https://github.com/kARUn077/deepdive";

const samples = () => import("./demo.json").then((m) => m.default as unknown as Brief[]);
const unavailable = () => Promise.reject(new Error("The demo cannot do this. Run the app from GitHub."));

const server = {
  health: () => request<Health>("/health"),
  list: () => request<BriefSummary[]>("/briefs"),
  get: (id: string) => request<Brief>(`/briefs/${id}`),
  research: (topic: string) => request<{ id: string }>("/briefs/research", json({ topic })),
  link: (url: string) => request<{ id: string }>("/briefs/link", json({ url })),
  upload: (file: File) => {
    const form = new FormData();
    form.append("file", file);
    return request<{ id: string }>("/briefs/upload", { method: "POST", body: form });
  },
  ask: (id: string, question: string) =>
    request<{ text: string; citations: Citation[] }>(`/briefs/${id}/questions`, json({ question })),
  remove: (id: string) => request<void>(`/briefs/${id}`, { method: "DELETE" }),
};

const demo: typeof server = {
  health: () => Promise.resolve({ gemini: true, tavily: true }),
  list: samples,
  get: (id) =>
    samples().then((all) => {
      const brief = all.find((b) => b.id === id);
      if (!brief) throw new Error("That sample does not exist.");
      return brief;
    }),
  research: unavailable,
  link: unavailable,
  upload: unavailable,
  ask: unavailable,
  remove: unavailable,
};

export const api = DEMO ? demo : server;
