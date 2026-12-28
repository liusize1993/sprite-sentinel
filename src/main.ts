import {
  allowedReposFromEnv,
  createGitHubClientFromEnv,
} from "./github-client.ts";
import { createSentinel } from "./server.ts";

const port = Number(process.env.PORT ?? 8080);
const client = createGitHubClientFromEnv();
const allowedRepos = allowedReposFromEnv();

if (client.mode === "local-token") {
  console.warn(
    "WARNING: local-token mode (GITHUB_TOKEN on this machine). " +
      "For Sprite deployment use CONNECTOR_GATEWAY_URL so the key stays off the box.",
  );
}

const { server } = createSentinel({ client, allowedRepos, seedDemoDrafts: true });
server.listen(port, () => {
  console.log(
    `Sprite Sentinel listening on http://localhost:${port} ` +
      `(mode=${client.mode}, allowedRepos=${allowedRepos.join(",")})`,
  );
});
