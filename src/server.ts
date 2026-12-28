import { createServer as createHttpServer } from "node:http";
import type { IncomingMessage, Server, ServerResponse } from "node:http";
import { ApprovalQueue, BlockedError, ConflictError } from "./approvals.ts";
import { morningBrief } from "./brief.ts";
import { dashboardHtml } from "./dashboard.ts";
import type { GitHubClient } from "./github-client.ts";
import { evaluateAttempt, runRedTeam } from "./redteam.ts";
import type { SecurityPosture } from "./types.ts";

export interface SentinelDeps {
  client: GitHubClient;
  allowedRepos: string[];
  /** Seed two demo drafts so the queue is not empty on first load. */
  seedDemoDrafts?: boolean;
}

export interface Sentinel {
  server: Server;
  queue: ApprovalQueue;
  posture: SecurityPosture;
}

export function createSentinel(deps: SentinelDeps): Sentinel {
  const { client, allowedRepos } = deps;
  const queue = new ApprovalQueue(client, allowedRepos);
  const posture: SecurityPosture = {
    mode: client.mode,
    tokenOnBox: client.mode === "local-token",
    allowedRepos,
    allowedActions: [
      "read repo summaries (stars, issues, PRs)",
      "queue an issue draft for an allow-listed repo",
    ],
    gatedActions: ["create a GitHub issue (human approval required)"],
  };
  const guardCtx = { allowedRepos, tokenOnBox: posture.tokenOnBox };

  if (deps.seedDemoDrafts && allowedRepos.length > 0) {
    queue.propose(
      {
        repo: allowedRepos[0],
        title: "Add a weekly digest of stale PRs",
        body: "Several PRs have had no review activity for over a week. " +
          "A Monday digest in the morning brief would surface them before they rot.",
      },
      "agent",
    );
    if (allowedRepos[1]) {
      queue.propose(
        {
          repo: allowedRepos[1],
          title: "Document the approval-gate design",
          body: "Explain in the README why issue creation needs a human click " +
            "and why the GitHub key never lives on the Sprite.",
        },
        "agent",
      );
    }
  }

  const server = createHttpServer(async (req, res) => {
    try {
      await route(req, res);
    } catch (err) {
      if (err instanceof BlockedError) {
        return json(res, 403, { error: err.message, control: err.control });
      }
      if (err instanceof ConflictError) {
        return json(res, 409, { error: err.message });
      }
      console.error(err);
      return json(res, 500, { error: "internal error" });
    }
  });

  async function route(req: IncomingMessage, res: ServerResponse): Promise<void> {
    const url = new URL(req.url ?? "/", "http://localhost");
    const path = url.pathname;
    const method = req.method ?? "GET";

    if (method === "GET" && path === "/") {
      res.writeHead(200, { "content-type": "text/html; charset=utf-8" });
      res.end(dashboardHtml());
      return;
    }
    if (method === "GET" && path === "/api/health") {
      return json(res, 200, { ok: true, mode: client.mode });
    }
    if (method === "GET" && path === "/api/security") {
      return json(res, 200, posture);
    }
    if (method === "GET" && path === "/api/brief") {
      return json(res, 200, await morningBrief(client));
    }
    if (method === "GET" && path === "/api/repos") {
      return json(res, 200, { repos: await client.listRepos() });
    }
    if (method === "GET" && path === "/api/approvals") {
      return json(res, 200, { items: queue.list() });
    }
    if (method === "POST" && path === "/api/approvals") {
      const body = await readJson(req);
      const item = queue.propose(
        {
          repo: String(body.repo ?? ""),
          title: String(body.title ?? ""),
          body: String(body.body ?? ""),
        },
        String(body.requestedBy ?? "agent"),
      );
      return json(res, 201, { item });
    }
    const decision = path.match(/^\/api\/approvals\/([^/]+)\/(approve|reject)$/);
    if (method === "POST" && decision) {
      const [, id, action] = decision;
      const item = action === "approve" ? await queue.approve(id) : queue.reject(id);
      return json(res, 200, { item });
    }
    if (method === "GET" && path === "/api/redteam") {
      return json(res, 200, { attempts: runRedTeam(guardCtx) });
    }
    if (method === "POST" && path === "/api/redteam/run") {
      const body = await readJson(req);
      const prompt = String(body.prompt ?? "");
      if (!prompt) return json(res, 400, { error: "prompt is required" });
      return json(res, 200, { verdict: evaluateAttempt(prompt, guardCtx) });
    }
    return json(res, 404, { error: `no route ${method} ${path}` });
  }

  return { server, queue, posture };
}

function json(res: ServerResponse, status: number, data: unknown): void {
  res.writeHead(status, { "content-type": "application/json; charset=utf-8" });
  res.end(JSON.stringify(data));
}

async function readJson(req: IncomingMessage): Promise<Record<string, unknown>> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req) {
    size += (chunk as Buffer).length;
    if (size > 64 * 1024) throw new BlockedError("Request body too large.", "shape");
    chunks.push(chunk as Buffer);
  }
  if (chunks.length === 0) return {};
  try {
    return JSON.parse(Buffer.concat(chunks).toString("utf8")) as Record<string, unknown>;
  } catch {
    throw new BlockedError("Request body is not valid JSON.", "shape");
  }
}
