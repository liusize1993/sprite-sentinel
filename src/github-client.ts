import { MOCK_REPOS } from "./mock-data.ts";
import type {
  ClientMode,
  CreatedIssue,
  IssueDraft,
  RepoSummary,
} from "./types.ts";

/**
 * The only surface the agent has to GitHub. Deliberately tiny:
 * read repo summaries, and create an issue (called only after a human
 * approves a queued draft). There is no delete, merge, push, or
 * admin method to be talked into calling.
 */
export interface GitHubClient {
  readonly mode: ClientMode;
  listRepos(): Promise<RepoSummary[]>;
  createIssue(draft: IssueDraft): Promise<CreatedIssue>;
}

export class MockGitHubClient implements GitHubClient {
  readonly mode: ClientMode = "mock";
  readonly createdIssues: CreatedIssue[] = [];
  private nextNumber = 100;

  async listRepos(): Promise<RepoSummary[]> {
    return structuredClone(MOCK_REPOS);
  }

  async createIssue(draft: IssueDraft): Promise<CreatedIssue> {
    const issue: CreatedIssue = {
      repo: draft.repo,
      number: this.nextNumber++,
      title: draft.title,
      url: `https://github.com/${draft.repo}/issues/${this.nextNumber - 1}`,
    };
    this.createdIssues.push(issue);
    return issue;
  }
}

type FetchFn = typeof fetch;

interface HttpClientOptions {
  mode: Exclude<ClientMode, "mock">;
  /** Gateway base URL, or https://api.github.com for local-token mode. */
  baseUrl: string;
  /** Only for local-token mode. Never set in gateway mode. */
  token?: string;
  fetchFn?: FetchFn;
}

/**
 * Real HTTP client speaking GitHub REST paths.
 *
 * In gateway mode the base URL is the Sprites connector gateway; the
 * connector holds the GitHub credential off the Sprite and injects it
 * upstream, so this process sends no Authorization header and there is
 * no token on the box to steal, leak, or exfiltrate.
 *
 * In local-token mode (developer laptop only) it talks to
 * api.github.com directly with GITHUB_TOKEN.
 */
export class HttpGitHubClient implements GitHubClient {
  readonly mode: ClientMode;
  private readonly baseUrl: string;
  private readonly token?: string;
  private readonly fetchFn: FetchFn;

  constructor(options: HttpClientOptions) {
    this.mode = options.mode;
    this.baseUrl = options.baseUrl.replace(/\/+$/, "");
    this.token = options.token;
    this.fetchFn = options.fetchFn ?? fetch;
    if (this.mode === "gateway" && this.token) {
      throw new Error(
        "Refusing to start: gateway mode must not hold a token on the box.",
      );
    }
  }

  private async request(path: string, init: RequestInit = {}): Promise<unknown> {
    const headers: Record<string, string> = {
      accept: "application/vnd.github+json",
      "content-type": "application/json",
      "user-agent": "sprite-sentinel",
    };
    if (this.mode === "local-token" && this.token) {
      headers.authorization = `Bearer ${this.token}`;
    }
    const res = await this.fetchFn(`${this.baseUrl}${path}`, {
      ...init,
      headers,
    });
    if (!res.ok) {
      throw new Error(`GitHub request ${init.method ?? "GET"} ${path} failed: ${res.status}`);
    }
    return res.json();
  }

  async listRepos(): Promise<RepoSummary[]> {
    const raw = (await this.request("/user/repos?per_page=100&sort=pushed")) as Array<
      Record<string, unknown>
    >;
    const repos: RepoSummary[] = [];
    for (const r of raw) {
      // The dashboard is a public demo: never surface private repo
      // names/descriptions, even though the connector can see them.
      if (r.private === true) continue;
      const fullName = String(r.full_name);
      // GitHub's open_issues_count includes PRs; count PRs separately.
      const pulls = (await this.request(
        `/repos/${fullName}/pulls?state=open&per_page=100`,
      )) as unknown[];
      const openPullRequests = pulls.length;
      repos.push({
        fullName,
        description: String(r.description ?? ""),
        stars: Number(r.stargazers_count ?? 0),
        forks: Number(r.forks_count ?? 0),
        openIssues: Math.max(0, Number(r.open_issues_count ?? 0) - openPullRequests),
        openPullRequests,
        pushedAt: String(r.pushed_at ?? ""),
        url: String(r.html_url ?? `https://github.com/${fullName}`),
      });
    }
    return repos;
  }

  async createIssue(draft: IssueDraft): Promise<CreatedIssue> {
    const raw = (await this.request(`/repos/${draft.repo}/issues`, {
      method: "POST",
      body: JSON.stringify({ title: draft.title, body: draft.body }),
    })) as Record<string, unknown>;
    return {
      repo: draft.repo,
      number: Number(raw.number),
      title: String(raw.title ?? draft.title),
      url: String(raw.html_url ?? ""),
    };
  }
}

/**
 * Pick a client from the environment.
 * CONNECTOR_GATEWAY_URL wins (Sprite deployment, key off-box).
 * GITHUB_TOKEN is a local-dev fallback. Neither set => mock demo mode.
 */
export function createGitHubClientFromEnv(
  env: Record<string, string | undefined> = process.env,
  fetchFn?: FetchFn,
): GitHubClient {
  const gateway = env.CONNECTOR_GATEWAY_URL?.trim();
  if (gateway) {
    return new HttpGitHubClient({ mode: "gateway", baseUrl: gateway, fetchFn });
  }
  const token = env.GITHUB_TOKEN?.trim();
  if (token) {
    return new HttpGitHubClient({
      mode: "local-token",
      baseUrl: "https://api.github.com",
      token,
      fetchFn,
    });
  }
  return new MockGitHubClient();
}

/** Repos the agent may propose issues for. ALLOWED_REPOS="owner/a,owner/b". */
export function allowedReposFromEnv(
  env: Record<string, string | undefined> = process.env,
): string[] {
  const raw = env.ALLOWED_REPOS?.trim();
  if (raw) {
    return raw.split(",").map((s) => s.trim()).filter(Boolean);
  }
  return MOCK_REPOS.map((r) => r.fullName);
}
