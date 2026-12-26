const MARKER = "<!-- eozka-pr-bot:triage -->";
const TRIGGER_ACTIONS = new Set(["opened", "reopened", "synchronize", "ready_for_review"]);

function base64Url(buf) {
  const bytes = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function pemToArrayBuffer(pem) {
  const clean = pem
    .replace(/-----BEGIN [A-Z ]+-----/g, "")
    .replace(/-----END [A-Z ]+-----/g, "")
    .replace(/\s+/g, "");
  const bin = atob(clean);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes.buffer;
}

async function verifySignature(secret, payload, sigHeader) {
  if (!sigHeader || !sigHeader.startsWith("sha256=")) return false;
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const mac = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(payload));
  const hex = [...new Uint8Array(mac)].map((b) => b.toString(16).padStart(2, "0")).join("");
  const expected = `sha256=${hex}`;
  if (expected.length !== sigHeader.length) return false;
  let diff = 0;
  for (let i = 0; i < expected.length; i++) diff |= expected.charCodeAt(i) ^ sigHeader.charCodeAt(i);
  return diff === 0;
}

async function createAppJwt(appId, privateKeyPem) {
  const now = Math.floor(Date.now() / 1000);
  const header = base64Url(new TextEncoder().encode(JSON.stringify({ alg: "RS256", typ: "JWT" })));
  const claim = base64Url(new TextEncoder().encode(JSON.stringify({ iat: now - 60, exp: now + 540, iss: appId })));
  const data = `${header}.${claim}`;
  const key = await crypto.subtle.importKey(
    "pkcs8",
    pemToArrayBuffer(privateKeyPem),
    { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const sig = await crypto.subtle.sign("RSASSA-PKCS1-v1_5", key, new TextEncoder().encode(data));
  return `${data}.${base64Url(sig)}`;
}

async function ghFetch(url, token, method = "GET", body = null) {
  const res = await fetch(url, {
    method,
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: "application/vnd.github+json",
      "User-Agent": "eozka-bot-webhook",
      "X-GitHub-Api-Version": "2022-11-28",
      ...(body ? { "Content-Type": "application/json" } : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  if (!res.ok) throw new Error(`GitHub API ${res.status}: ${await res.text()}`);
  return res.json();
}

export default {
  async fetch(request, env) {
    if (request.method !== "POST") return new Response("OK", { status: 200 });

    const event = request.headers.get("x-github-event");
    const sig = request.headers.get("x-hub-signature-256");
    const rawBody = await request.text();

    if (!(await verifySignature(env.GITHUB_WEBHOOK_SECRET, rawBody, sig))) {
      return new Response("Invalid signature", { status: 401 });
    }
    if (event !== "pull_request" && event !== "issue_comment") {
      return new Response("Ignored event", { status: 200 });
    }

    const payload = JSON.parse(rawBody);
    if (payload.repository && payload.repository.private) {
      return new Response("Ignored private repo", { status: 200 });
    }
    let prNumber = null;
    let reactCommentId = null;

    if (event === "pull_request") {
      if (!TRIGGER_ACTIONS.has(payload.action)) return new Response("Ignored action", { status: 200 });
      prNumber = payload.pull_request.number;
    } else if (event === "issue_comment") {
      if (payload.action !== "created" || !payload.issue || !payload.issue.pull_request) {
        return new Response("Ignored comment", { status: 200 });
      }
      const cBody = (payload.comment && payload.comment.body || "").trim().toLowerCase();
      const isReviewCmd = cBody === "/review" || cBody.startsWith("/review ") || cBody.includes("@eozka-bot review");
      if (!isReviewCmd) return new Response("Ignored non-review comment", { status: 200 });
      prNumber = payload.issue.number;
      reactCommentId = payload.comment.id;
    }

    const owner = payload.repository.owner.login;
    const repo = payload.repository.name;
    const installationId = payload.installation.id;

    const jwt = await createAppJwt(env.EOZKA_BOT_APP_ID, env.EOZKA_BOT_PRIVATE_KEY);
    const { token } = await ghFetch(
      `https://api.github.com/app/installations/${installationId}/access_tokens`,
      jwt,
      "POST"
    );

    if (reactCommentId) {
      await ghFetch(
        `https://api.github.com/repos/${owner}/${repo}/issues/comments/${reactCommentId}/reactions`,
        token,
        "POST",
        { content: "eyes" }
      ).catch(() => {});
    }

    const baseAsset = "https://raw.githubusercontent.com/eOzkahq/.github/main/profile/Assets";
    const W = "\x1b[1;37m";
    const B = "\x1b[1;34m";
    const G = "\x1b[1;33m";
    const D = "\x1b[90m";
    const R = "\x1b[0m";
    const placeholder = [
      MARKER,
      `<p align="left">`,
      `  <img src="${baseAsset}/eOzka-Monogram-Badge.svg" width="28" align="absmiddle" alt="eOzka" />`,
      `  &nbsp;<strong>eOzka Bot</strong>`,
      `</p>`,
      ``,
      "```ansi",
      `${W}   ___  __  ____________  ______________  _______${R}`,
      `${W}  / _ |/ / / / ___/  |/  / __/ |/ /_  __/  _/ |/ / ___/${R}`,
      `${W} / __ / /_/ / (_ / /|_/ / _//    / / / _/ //    / (_ /${R}`,
      `${W}/_/ |_\\____/\\___/_/  /_/___/_/|_/ /_/ /___/_/|_/\\___/${R}`,
      `${B}          _____________  ______________  _______${R}`,
      `${B}         / __/ __/ |/ /_  __/  _/ __/ |/ /_  __/${R}`,
      `${G}        _\\ \\/ _//    / / / _/ // _//    / / /${R}`,
      `${G}       /___/___/_/|_/ /_/ /___/___/_/|_/ /_/${R}`,
      ``,
      `${B}[${G}*${D}..${B}]${R} Currently reviewing changes in this PR. Please wait...`,
      "```",
      ``,
      `<details>`,
      `<summary><strong>Walkthrough</strong></summary>`,
      ``,
      `_Indexing changed files..._`,
      `</details>`,
      `<details>`,
      `<summary><strong>Pre-merge checks</strong></summary>`,
      ``,
      `_Running automated checks..._`,
      `</details>`,
    ].join("\n");

    const comments = await ghFetch(
      `https://api.github.com/repos/${owner}/${repo}/issues/${prNumber}/comments?per_page=100`,
      token
    );
    const existing = comments.find((c) => c.body && c.body.includes(MARKER));

    if (existing) {
      await ghFetch(
        `https://api.github.com/repos/${owner}/${repo}/issues/comments/${existing.id}`,
        token,
        "PATCH",
        { body: placeholder }
      );
    } else {
      await ghFetch(
        `https://api.github.com/repos/${owner}/${repo}/issues/${prNumber}/comments`,
        token,
        "POST",
        { body: placeholder }
      );
    }

    return new Response("Placeholder posted", { status: 200 });
  },
};
