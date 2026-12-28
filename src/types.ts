/** Shared types for Sprite Sentinel. */

export interface RepoSummary {
  /** "owner/name" */
  fullName: string;
  description: string;
  stars: number;
  forks: number;
  /** Open issues, excluding pull requests. */
  openIssues: number;
  openPullRequests: number;
  /** ISO timestamp of last push. */
  pushedAt: string;
  url: string;
}

export interface CreatedIssue {
  repo: string;
  number: number;
  title: string;
  url: string;
}

export interface IssueDraft {
  repo: string;
  title: string;
  body: string;
}

/**
 * How the agent reaches GitHub.
 * - "mock": bundled fixture data, no network, no key anywhere.
 * - "gateway": Sprites connector gateway URL. The connector holds the
 *   GitHub credential off-box and injects it; this process sends NO
 *   Authorization header and holds no token.
 * - "local-token": direct api.github.com with GITHUB_TOKEN. Local
 *   development only; never set this on a Sprite.
 */
export type ClientMode = "mock" | "gateway" | "local-token";

export interface SecurityPosture {
  mode: ClientMode;
  /** True only in local-token dev mode. On a Sprite this must be false. */
  tokenOnBox: boolean;
  allowedRepos: string[];
  allowedActions: string[];
  gatedActions: string[];
}
