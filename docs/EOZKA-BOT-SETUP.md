<p align="center">
  <img src="../profile/Assets/eOzka-Monogram.svg" width="72" alt="eOzka Monogram" />
</p>

# eOzka Bot Setup Guide (`eOzkahq`)

**eOzka Bot** runs 100% free on GitHub Actions using the centralized reusable workflows in `eOzkahq/.github` — no external servers or hosting required.

---

## 1. Create the Free `eOzka Bot` GitHub App (One-Time Org Setup)

Registering a GitHub App gives the bot the **`eozka-bot[bot]`** identity (with your eOzka monogram avatar) and allows it to record CLA signatures into `eOzkahq/.github/cla/signatures.json` from any public repository in the organization.

1. Go to **Organization Settings** -> **Developer settings** -> **GitHub Apps** -> **New GitHub App** (`https://github.com/organizations/eOzkahq/settings/apps/new`).
2. Fill in the basic details:
   - **GitHub App name:** `eOzka Bot` (or `eozka-bot` if taken)
   - **Homepage URL:** `https://eozka.com`
   - **Webhook:** Uncheck **Active** (not needed — GitHub Actions triggers everything!)
3. Set **Repository permissions**:
   - **Contents:** `Read and write` (to commit new CLA signatures to `eOzkahq/.github/cla/signatures.json`)
   - **Issues:** `Read and write` (to apply labels, assignees, and post/update PR comments)
   - **Pull requests:** `Read and write` (to read PR files and request reviewers)
   - **Commit statuses:** `Read and write` (to publish `eOzka PR Checks` and `eOzka CLA` statuses)
4. Click **Create GitHub App**.
5. Upload `profile/Assets/eOzka-Monogram.svg` (or a PNG export of it) as the App's display avatar.
6. Generate a **Private Key** (`.pem` file downloads automatically) and note the **App ID** at the top of the settings page.
7. In the left sidebar, click **Install App** -> install on **eOzkahq** -> choose **All repositories**.

---

## 2. Add Organization Actions Secrets

1. Go to **eOzkahq Settings** -> **Secrets and variables** -> **Actions** (`https://github.com/organizations/eOzkahq/settings/secrets/actions`).
2. Create two **Repository / Organization secrets** (set **Repository access** to **Public repositories** or **All repositories**):
   - `EOZKA_BOT_APP_ID`: Your GitHub App's numeric ID.
   - `EOZKA_BOT_PRIVATE_KEY`: The full contents of the downloaded `.pem` private key file.

> **Note:** Until these two secrets are added, `eozka-pr-bot.yml` still works using the default `GITHUB_TOKEN` (as `github-actions[bot]`), and `eozka-cla.yml` will remind maintainers to add the secrets before writing to `cla/signatures.json`.

---

## 3. Enable eOzka Bot in Any Public Repository

In any public repo (such as `HomeLab-Skill`, `AutoDeploy`, `Open-Lms`, or any new repo), add these **two** lightweight workflow files (no `pull_request_target` policy required):

1. `.github/workflows/eozka-pr-trigger.yml` (from [`workflow-templates/eozka-pr-trigger.yml`](../workflow-templates/eozka-pr-trigger.yml)) — safely signals PR events via `pull_request`.
2. `.github/workflows/eozka-bot.yml` (from [`workflow-templates/eozka-bot.yml`](../workflow-templates/eozka-bot.yml)) — runs `eozka-pr-bot.yml` and `eozka-cla.yml` via `workflow_run` and `issue_comment` with full `eozka-bot[bot]` permissions.

---

## 4. Optional Per-Repo Customization

Any repository can override the org defaults by adding `.github/eozka-bot.yml` on its default branch:

```yaml
maintainers:
  - Inkesk-Dozing
  - another-maintainer

max_assignees: 1
max_reviewers: 2
min_description_length: 20
conventional_commits: true
strict_checks: true

area_labels:
  "area:docs":
    - "docs/"
    - ".md"
  "area:scripts":
    - "scripts/"
    - ".sh"
```
