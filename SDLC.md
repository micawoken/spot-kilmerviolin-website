# SOFTWARE DEVELOPMENT LIFE CYCLE

This document details the process by which features are ideated, planned, implemented, and deployed. This process is used by the code maintainer (and possible future maintainers) to manage the development of software so that it complies with this repository's other policies, including the code of conduct and the security policy. Code agents are required to follow this SDLC when working on new features.

## 1. Roles and ownership

There is currently only one software maintainer: see CONTRIBUTORS.md for the current list. The first maintainer (Michael Wong) owns the primary deploy using his personal Cloudflare account and their developer resources. As such, there is no current distinct human reviewer: the CI check and any manually-triggered autonomous or automated check are the only conditions prior to deployment.

## 2. Intake

Work starts from one of these pathways:
- A reported issue via GitHub Issues (security issues can be privately reported to `kilmer_security@mwmsc.net`).
- A fix or desired feature from a maintainer.
- A mitigation for an issue from a security review (see section 11).

Non-trivial work should have a design plan written covering the scope, assumptions, and success criteria of work before code is written. They may be stored in docs/dev/*, which is gitignored.

## 3. Branching

- `main` is the integration branch. Merging into it deploys nothing. The `ci` check (`.github/workflows/ci.yaml`) runs on every pull request into main. Unless bypassed by an admin, it must succeed before a merge is allowed.
- `production` is the branch Worker Builds deploys. Only the release workflow (section 8) moves it, and only by fast-forwarding it to a commit on `main`.
- `staging` is the branch Worker Builds builds as the `staging` Worker Preview. Only the release workflow moves it, to the release candidate. Nothing is merged into `production` or `staging`, and neither is ever branched from.
- Feature branches are the preferred method of introducing new features. Feature branches should be single-scope/single-feature and branch off from main.
- Branch names are descriptive kebab-case (e.g. `a11y-wcag-aa-fixes`, `refactor/split-long-files`).
- Delete branches after merge, locally and on `origin`. Once in a while, prune stale branches both locally and at origin.

## 4. Local development

1. `pnpm install` - installs dependencies
2. `pnpm dev` - starts the Astro local development server
3. Compositor/template-routing changes must also pass `pnpm run gate:compositor-routing` (the frozen-fixture routing gate) before being considered done.

## 5. Pre-PR verification

`pnpm run fix` applies the mechanical fixes below automatically (Prettier, and an SBOM regen when
`pnpm-lock.yaml` changed on the branch) so a PR doesn't fail the gate on formatting or a stale SBOM.

The following checks must be run before a PR is opened:

- `pnpm run format:check` - prettier code formatting
- `pnpm run check` - runs `astro build` (builds the website) and `wrangler deploy --dry-run` (simulates live deploy)
- `pnpm test` - unit and integration tests through vitest, including for security-relevant checks
- Live browser testing, using the development server (or Playwright, for agents)
- `pnpm run gate:compositor-routing` if compositor/template routing was touched
- Manual verification in the browser for any UI-visible change
- For updates to dependencies, the software bill of materials (SBOM) must be regenerated using `pnpm sbom --sbom-format spdx --out=./sbom.json`.

## 6. Code review and AI disclosure

It is expected that all code must be either:
1. Written by a human, or
2. Reviewed by a human.

The AI-assisted code policy in CONTRIBUTORS.md applies to all maintainers regardless of identity. They must do the following when using AI-assisted coding tools:
- Instruct the agent to put the `Co-Authored-By` git tag in the commit message, amend any commits with AI-assisted code to include the tag, or include the tag if committing manually. The tag must include the model(s) used to write the code.
- The pull request must explicitly indicate that AI was used in the commit and that a human maintainer has reviewed and approved the change. In addition to reading the code, the maintainer may use tools such as GitHub Copilot review and Claude Code /code-review to satisfy the human review requirement. 

## 7. CI gate (automatic, required)

The CI gate `ci.yaml` runs on every pull request into `main`. It verifies code formatting, runs the test suite, runs the build, runs type-checking, and validates the Worker config with `wrangler deploy --dry-run`. It deploys nothing and holds no Cloudflare credentials, so concurrent pull requests cannot interfere with each other. The gate must pass before GitHub permits the branch to be merged. If any sub-step of the check fails, the entire check fails.

## 8. Merge, release, and deploy

When the CI gate passes, a feature branch can be merged into main. Merging does not deploy. Releasing is a separate, manual step that ships everything on `main` up to the chosen commit:

1. **Start the release**: run the `Release` workflow (`.github/workflows/release.yaml`) from `main`, optionally with a commit SHA (default: the tip of `main`). The workflow rejects a commit that is not on `main`, that does not contain the current `production`, or whose exact contents have not passed the CI gate. The gate runs on pull request heads, so update a pull request with `main` and merge it with a merge commit; otherwise its merge cannot be released.
2. **Stage**: the workflow moves `staging` to the commit. Worker Builds builds it as the `staging` Worker Preview, using the same build variables as production. The run summary lists the commits since production.
3. **Verify**: check the Preview build in the Cloudflare dashboard and review the Preview URL. The Preview is bound to separate staging D1, KV and R2 resources and has no secrets, so admin, API and contact routes do not work there: it shows the public site only. Its prerendered pages are built from production content.
4. **Promote**: approve the `promote` job (the `production` GitHub environment requires a reviewer). The workflow fast-forwards `production` to the commit, and Worker Builds deploys it. To abandon a candidate, reject the job instead.

The other deploy trigger is the user-triggered deploy hook (stored as a Worker secret), fired when database or CMS content has been updated for publication. It rebuilds `production`, so a content republish never ships unreleased code from `main`.

`wrangler.jsonc`'s `previews` block must declare every var and binding the production config does, because Previews inherit none. `tests/config/wrangler-previews.test.ts` enforces this, and also checks that Previews never bind production resources.

## 9. Rollback and incident response

If an issue is discovered in a recent deployment:
1. **Roll back the deployment**: perform a rollback using the Cloudflare dashboard (Workers & Pages -> the Worker -> Deployments -> select the last known-good deployment -> roll back) or via `wrangler rollback`
2. **Fix `main`**: revert the bad commit using `git revert`, merge it in using a PR, and release it (section 8). Until then, `production` still points at the bad commit, so a deploy hook rebuild would redeploy it: do not republish content until the revert is released.
3. **Fix the problem**: fix the problem in a new feature branch, merge it in using a PR, and release it.

Note: changes to the D1 database schema are reverted differently:
- Use Cloudflare D1 Time Travel to revert the database to the last version pre-migration, or
- Write and apply a D1 migration (or execute relevant SQL code on remote) to revert the database change.

Incidents are currently discovered by human interaction, not automatically.

## 10. Post-deploy

- Review the site with humans for any UI/UX changes.
- Update local documentation, notes, or memory of the changes, their completion status, and notes for the future.

## 11. Ongoing maintenance

- **Security reviews**: periodically review security-relevant components of the repository for vulnerabilities, and respond to security reports. It is recommended to do this at least every three months.
- **Dependency updates**: periodically update dependencies to latest. Follow the standard feature branch process (including full testing) to merge the changes in. GitHub Dependabot alerts are active to detect security vulnerabilities with dependencies.
- **Vulnerabilities**: acknowledge reports to `kilmer_security@mwmsc.net` within 72 hours.

## 12. Known gaps / open items

- The CI gate (section 7) does not include automated browser testing or the compositor routing gate. An automated Playwright test could close this gap.
- The release workflow does not wait for the `staging` Preview build: the reviewer checks it in the Cloudflare dashboard before approving the promotion.
- There is no automated way to review the site post-deploy or detect a bad deployment, let alone implement a fix.
- Rate-limit denials, authorization denials, and capacity rejections emit no application security event or counter, so there is nothing to alert on beyond generic platform telemetry. A small privacy-safe security event schema would close this.
