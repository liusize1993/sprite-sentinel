import type { RepoSummary } from "./types.ts";

/** Fixture data for demo/offline mode. Numbers are fictional. */
export const MOCK_REPOS: RepoSummary[] = [
  {
    fullName: "demo/sprite-sentinel",
    description: "Approval-gated GitHub agent that never holds the key",
    stars: 128,
    forks: 14,
    openIssues: 6,
    openPullRequests: 2,
    pushedAt: "2026-12-27T09:12:00Z",
    url: "https://github.com/demo/sprite-sentinel",
  },
  {
    fullName: "demo/tide",
    description: "Market breadth dashboard and signal research",
    stars: 342,
    forks: 41,
    openIssues: 11,
    openPullRequests: 4,
    pushedAt: "2026-12-26T15:40:00Z",
    url: "https://github.com/demo/tide",
  },
  {
    fullName: "demo/deskhand",
    description: "Desktop-session agent: screenshot, OCR, clipboard",
    stars: 57,
    forks: 5,
    openIssues: 3,
    openPullRequests: 1,
    pushedAt: "2026-12-25T20:05:00Z",
    url: "https://github.com/demo/deskhand",
  },
];
