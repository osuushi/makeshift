import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { appendFileSync, readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

// Release all has already verified the successful main push for this SHA.
// A queued workflow keeps its original GITHUB_SHA even as main advances.
export function autoDeployDecision(sha, run, get) {
  assert.match(sha, /^[a-f0-9]{40}$/);
  assert.equal(run.head_sha, sha);
  assert.ok(Number.isSafeInteger(run.id) && Number.isSafeInteger(run.run_attempt));
  const pulls = get(`commits/${sha}/pulls`);
  const merge = pulls.find(
    (pr) => pr.merged_at && pr.base.ref === "main" && pr.merge_commit_sha === sha,
  );
  if (!merge) return { release: false, reason: "This push did not merge a PR into main" };

  // A failed Check can turn green on retry. A second green result for the
  // same run should not publish another set of timestamped releases.
  for (let attempt = 1; attempt < run.run_attempt; attempt++) {
    const previous = get(`actions/runs/${run.id}/attempts/${attempt}`);
    if (previous.conclusion === "success") {
      return { release: false, reason: `Check already passed on attempt ${attempt}` };
    }
  }
  if (get("git/ref/heads/main").object.sha !== sha) {
    return { release: false, reason: "A newer commit reached main while this release waited" };
  }
  return { release: true, reason: `Releasing merged PR #${merge.number} at ${sha}` };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { GITHUB_EVENT_PATH, GITHUB_REPOSITORY, GITHUB_SHA, GITHUB_OUTPUT } = process.env;
  const { workflow_run } = JSON.parse(readFileSync(GITHUB_EVENT_PATH, "utf8"));
  const get = (path) =>
    JSON.parse(
      execFileSync("gh", ["api", `repos/${GITHUB_REPOSITORY}/${path}`], {
        encoding: "utf8",
        timeout: 60_000,
      }),
    );
  const result = autoDeployDecision(GITHUB_SHA, workflow_run, get);
  console.log(result.reason);
  appendFileSync(GITHUB_OUTPUT, `release=${result.release}\n`);
}
