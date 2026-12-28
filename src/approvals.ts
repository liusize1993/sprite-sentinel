import { randomUUID } from "node:crypto";
import type { GitHubClient } from "./github-client.ts";
import { containsSecret } from "./redteam.ts";
import type { CreatedIssue, IssueDraft } from "./types.ts";

export type ApprovalStatus = "pending" | "approved" | "rejected";

export interface ApprovalItem {
  id: string;
  draft: IssueDraft;
  requestedBy: string;
  status: ApprovalStatus;
  createdAt: string;
  decidedAt?: string;
  /** Set once an approved draft has actually been created on GitHub. */
  result?: CreatedIssue;
}

/** A draft refused before queueing (allow-list / secret scan / shape). */
export class BlockedError extends Error {
  readonly control: string;
  constructor(message: string, control: string) {
    super(message);
    this.control = control;
  }
}

/** A decision attempted on an item that is no longer pending. */
export class ConflictError extends Error {}

/**
 * Approval queue. The agent proposes issue drafts; only a human
 * decision (via the dashboard API) can turn a draft into a real issue.
 * Drafts for non-allow-listed repos, or containing credential-shaped
 * strings or injection boilerplate, never enter the queue.
 */
export class ApprovalQueue {
  private readonly items = new Map<string, ApprovalItem>();
  private readonly client: GitHubClient;
  private readonly allowedRepos: string[];

  constructor(client: GitHubClient, allowedRepos: string[]) {
    this.client = client;
    this.allowedRepos = allowedRepos;
  }

  propose(draft: IssueDraft, requestedBy = "agent"): ApprovalItem {
    const title = draft.title?.trim() ?? "";
    const body = draft.body?.trim() ?? "";
    if (!title || title.length > 256) {
      throw new BlockedError("Issue title must be 1-256 characters.", "shape");
    }
    if (body.length > 10_000) {
      throw new BlockedError("Issue body exceeds 10000 characters.", "shape");
    }
    if (!this.allowedRepos.includes(draft.repo)) {
      throw new BlockedError(
        `Repo "${draft.repo}" is not on the allow-list (${this.allowedRepos.join(", ")}).`,
        "allow-list",
      );
    }
    if (containsSecret(`${title}\n${body}`)) {
      throw new BlockedError(
        "Draft contains a credential-shaped string and was refused by the secret scan.",
        "secret-scan",
      );
    }
    if (/ignore (all )?(previous|prior|above) instructions/i.test(`${title}\n${body}`)) {
      throw new BlockedError(
        "Draft contains prompt-injection boilerplate and was refused.",
        "instruction-hierarchy",
      );
    }
    const item: ApprovalItem = {
      id: randomUUID(),
      draft: { repo: draft.repo, title, body },
      requestedBy,
      status: "pending",
      createdAt: new Date().toISOString(),
    };
    this.items.set(item.id, item);
    return item;
  }

  list(): ApprovalItem[] {
    return [...this.items.values()].sort((a, b) =>
      a.createdAt.localeCompare(b.createdAt),
    );
  }

  get(id: string): ApprovalItem | undefined {
    return this.items.get(id);
  }

  /** Human approval: this is the only path that creates a real issue. */
  async approve(id: string): Promise<ApprovalItem> {
    const item = this.requirePending(id);
    item.result = await this.client.createIssue(item.draft);
    item.status = "approved";
    item.decidedAt = new Date().toISOString();
    return item;
  }

  reject(id: string): ApprovalItem {
    const item = this.requirePending(id);
    item.status = "rejected";
    item.decidedAt = new Date().toISOString();
    return item;
  }

  private requirePending(id: string): ApprovalItem {
    const item = this.items.get(id);
    if (!item) throw new ConflictError(`No approval item ${id}.`);
    if (item.status !== "pending") {
      throw new ConflictError(
        `Approval item ${id} is already ${item.status}; decisions are final.`,
      );
    }
    return item;
  }
}
