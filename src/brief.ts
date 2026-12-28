import type { GitHubClient } from "./github-client.ts";
import type { RepoSummary } from "./types.ts";

export interface MorningBrief {
  generatedAt: string;
  mode: string;
  totals: {
    repos: number;
    stars: number;
    forks: number;
    openIssues: number;
    openPullRequests: number;
  };
  repos: RepoSummary[];
  highlights: string[];
  /** One-paragraph plain-language summary for the dashboard / demo. */
  summary: string;
}

export function buildBrief(
  repos: RepoSummary[],
  mode: string,
  now: Date = new Date(),
): MorningBrief {
  const totals = {
    repos: repos.length,
    stars: sum(repos, (r) => r.stars),
    forks: sum(repos, (r) => r.forks),
    openIssues: sum(repos, (r) => r.openIssues),
    openPullRequests: sum(repos, (r) => r.openPullRequests),
  };
  const sorted = [...repos].sort((a, b) => b.stars - a.stars);
  const highlights: string[] = [];
  if (sorted[0]) {
    highlights.push(
      `Most-starred: ${sorted[0].fullName} with ${sorted[0].stars} stars.`,
    );
  }
  const busiest = [...repos].sort(
    (a, b) => b.openIssues + b.openPullRequests - (a.openIssues + a.openPullRequests),
  )[0];
  if (busiest && busiest.openIssues + busiest.openPullRequests > 0) {
    highlights.push(
      `Needs attention: ${busiest.fullName} has ${busiest.openIssues} open issues and ${busiest.openPullRequests} open PRs.`,
    );
  }
  const quiet = repos.filter((r) => r.openIssues === 0 && r.openPullRequests === 0);
  if (quiet.length > 0) {
    highlights.push(`All quiet on: ${quiet.map((r) => r.fullName).join(", ")}.`);
  }

  const summary =
    `Good morning. Across ${totals.repos} repos you have ${totals.stars} stars, ` +
    `${totals.openIssues} open issues and ${totals.openPullRequests} open pull requests. ` +
    (highlights[1] ?? "Nothing urgent is waiting.");

  return {
    generatedAt: now.toISOString(),
    mode,
    totals,
    repos: sorted,
    highlights,
    summary,
  };
}

export async function morningBrief(
  client: GitHubClient,
  now: Date = new Date(),
): Promise<MorningBrief> {
  return buildBrief(await client.listRepos(), client.mode, now);
}

function sum(repos: RepoSummary[], pick: (r: RepoSummary) => number): number {
  return repos.reduce((acc, r) => acc + pick(r), 0);
}
