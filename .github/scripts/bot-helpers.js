// Shared pure helpers for eOzka Bot workflows (zero external dependencies)

const DEFAULT_CONFIG = {
  maintainers: [],
  ai_testing_authors: [],
  ignore_paths: [],
  max_assignees: 1,
  max_reviewers: 1,
  min_description_length: 20,
  conventional_commits: true,
  strict_checks: true,
  ai_skip_maintainers: true,
  area_labels: {},
};

function stripInlineComment(line) {
  return line.replace(/\s+#[^"']*$/, "").trimEnd();
}

function parseSimpleConfig(raw) {
  const cfg = {
    ...DEFAULT_CONFIG,
    maintainers: [],
    ai_testing_authors: [],
    ignore_paths: [],
    area_labels: {},
  };
  if (!raw) return cfg;

  let section = null;
  let currentArea = null;

  for (const lineRaw of String(raw).split(/\r?\n/)) {
    const line = stripInlineComment(lineRaw);
    if (!line.trim() || line.trim().startsWith("#")) continue;

    if (/^maintainers:\s*\[\s*\]\s*$/.test(line)) {
      section = null;
      cfg.maintainers = [];
      continue;
    }
    if (/^ai_testing_authors:\s*\[\s*\]\s*$/.test(line)) {
      section = null;
      cfg.ai_testing_authors = [];
      continue;
    }
    if (/^ignore_paths:\s*\[\s*\]\s*$/.test(line)) {
      section = null;
      cfg.ignore_paths = [];
      continue;
    }

    if (/^maintainers:\s*$/.test(line)) {
      section = "maintainers";
      currentArea = null;
      continue;
    }
    if (/^ai_testing_authors:\s*$/.test(line)) {
      section = "ai_testing_authors";
      currentArea = null;
      continue;
    }
    if (/^ignore_paths:\s*$/.test(line)) {
      section = "ignore_paths";
      currentArea = null;
      continue;
    }
    if (/^area_labels:\s*$/.test(line)) {
      section = "area_labels";
      currentArea = null;
      continue;
    }

    const kv = line.match(/^([a-z_]+):\s*(.+)$/);
    if (kv && !line.startsWith(" ")) {
      section = null;
      currentArea = null;
      const [, key, val] = kv;
      const cleanVal = val.replace(/^["']|["']$/g, "").trim();
      if (key === "max_assignees" || key === "max_reviewers" || key === "min_description_length") {
        const parsed = parseInt(cleanVal, 10);
        if (!Number.isNaN(parsed) && parsed >= 0) {
          cfg[key] = parsed;
        }
      } else if (key === "conventional_commits" || key === "strict_checks" || key === "ai_skip_maintainers") {
        cfg[key] = cleanVal === "true";
      }
      continue;
    }

    if (section === "maintainers" || section === "ai_testing_authors" || section === "ignore_paths") {
      const item = line.match(/^\s*-\s*(.+)$/);
      if (item) {
        const cleaned = item[1].replace(/^["']|["']$/g, "").trim();
        if (cleaned) cfg[section].push(cleaned);
      }
    } else if (section === "area_labels") {
      const areaMatch = line.match(/^\s{2}(?:["']([^"']+)["']|([^:\s][^:]*)):\s*$/);
      if (areaMatch) {
        currentArea = (areaMatch[1] || areaMatch[2]).trim();
        cfg.area_labels[currentArea] = [];
        continue;
      }
      const patMatch = line.match(/^\s{4}-\s*(.+)$/);
      if (patMatch && currentArea) {
        const cleaned = patMatch[1].replace(/^["']|["']$/g, "").trim();
        if (cleaned) cfg.area_labels[currentArea].push(cleaned);
      }
    }
  }
  return cfg;
}

function isIgnoredPath(filename, ignorePaths = []) {
  if (!filename || !Array.isArray(ignorePaths) || ignorePaths.length === 0) return false;
  for (const rawPat of ignorePaths) {
    const pat = String(rawPat || "").trim();
    if (!pat) continue;
    if (pat.endsWith("/") && filename.startsWith(pat)) return true;
    if (filename === pat) return true;
    const escaped = pat
      .replace(/[.+^${}()|[\]\\]/g, "\\$&")
      .replace(/\*\*/g, "__GLOBSTAR__")
      .replace(/\*/g, "[^/]*")
      .replace(/__GLOBSTAR__/g, ".*");
    const re = new RegExp(`(?:^|/)${escaped}$`);
    if (re.test(filename)) return true;
  }
  return false;
}

function humanizeText(text) {
  if (!text) return "";
  return String(text)
    .replace(/\s*[—–]\s*/g, " - ")
    .replace(/\s*·\s*/g, " | ")
    .replace(/\b(?:Additionally|Furthermore|Moreover|Notably|Importantly),\s+/gi, "")
    .replace(/\bIt is worth noting that\s+/gi, "")
    .replace(/\bleverages\b/gi, "uses")
    .replace(/\bleverage\b/gi, "use")
    .replace(/\brobust\b/gi, "solid")
    .replace(/\bseamless\b/gi, "smooth")
    .replace(/\bseamlessly\b/gi, "smoothly")
    .replace(/\bcomprehensive\b/gi, "full")
    .replace(/\bpivotal\b/gi, "key")
    .replace(/\bcrucial\b/gi, "important")
    .replace(/\bvital\b/gi, "essential")
    .replace(/\s{2,}/g, " ")
    .trim();
}

const SECRET_REGEXES = [
  { label: "Private key block", re: /-----BEGIN (?:RSA |EC |OPENSSH |DSA |PGP )?PRIVATE KEY-----/ },
  { label: "GitHub token", re: /\b(?:gh[pousr]_[A-Za-z0-9_]{20,}|github_pat_[A-Za-z0-9_]{20,})\b/ },
  { label: "AWS Access Key", re: /\bAKIA[0-9A-Z]{16}\b/ },
  { label: "Google/Gemini API key", re: /\bAIza[0-9A-Za-z\-_]{35}\b/ },
  { label: "OpenAI/Anthropic/Stripe secret key", re: /\bsk-(?:proj-|ant-api\d+-|live_|test_)?[A-Za-z0-9\-_]{20,}\b/ },
  { label: "Webhook URL", re: /https:\/\/(?:hooks\.slack\.com\/services|discord(?:app)?\.com\/api\/webhooks)\/[^\s"']+/ },
  {
    label: "Hardcoded credential",
    re: /\b(?:api_key|secret_key|private_key|access_token|password|webhook_secret)\s*[:=]\s*["'](?![<\s*]|example|changeme|your_|placeholder)[^"'\s]{10,}["']/i,
  },
];

const SECURITY_REGEXES = [
  {
    label: "Piped remote script (`curl|wget ... | sh/bash`)",
    re: /\b(?:curl|wget)\b[^\n|]*\|\s*(?:ba)?sh\b/,
    advice: "Download the script first, verify its checksum/contents, and then execute.",
  },
  {
    label: "World-writable permissions (`chmod 777`)",
    re: /\bchmod\s+(?:-R\s+)?777\b/,
    advice: "Use least-privilege permissions such as `755` or `644`.",
  },
  {
    label: "Dynamic code execution (`eval` / `new Function`)",
    re: /\b(?:eval\s*\(|new\s+Function\s*\()/,
    advice: "Avoid `eval` / `new Function`; use a safe parser or explicit mapping.",
  },
  {
    label: "Unsafe DOM injection (`innerHTML` / `dangerouslySetInnerHTML`)",
    re: /(?:dangerouslySetInnerHTML|\.innerHTML\s*=)/,
    advice: "Sanitize HTML or use `textContent` / safe JSX rendering.",
  },
  {
    label: "Shell injection risk (`shell=True`)",
    re: /shell\s*=\s*True/,
    advice: "Pass an argument array with `shell=False` instead.",
  },
];

function scanDiffFiles(files = [], options = {}) {
  const ignorePaths = options.ignorePaths || [];
  const secretFindings = [];
  const securityFindings = [];
  const hygieneWarnings = [];
  const inlineFindings = [];
  const activeFiles = [];
  let ignoredCount = 0;
  let additions = 0;
  let deletions = 0;
  let hasSourceChanges = false;
  let hasTestChanges = false;
  let touchesSensitiveArea = false;

  for (const f of files) {
    const fname = f.filename || "";
    if (isIgnoredPath(fname, ignorePaths)) {
      ignoredCount += 1;
      continue;
    }

    activeFiles.push(f);
    additions += f.additions || 0;
    deletions += f.deletions || 0;

    const isDocOrTest = /\.(md|txt|rst)$/i.test(fname) || /(^|\/)(test|tests|__tests__|spec)\//i.test(fname);
    const isTestFile = /(^|\/)(test|tests|__tests__|spec)\//i.test(fname) || /\.(test|spec)\.[^.]+$/i.test(fname);
    const isSourceFile = /\.(ts|tsx|js|jsx|py|go|rs|java|cs|sh|ps1)$/i.test(fname) && !isTestFile;
    if (isTestFile) hasTestChanges = true;
    if (isSourceFile) hasSourceChanges = true;
    if (/(\.github\/workflows\/|auth|security|dockerfile|package\.json|requirements\.txt|go\.mod)/i.test(fname)) {
      touchesSensitiveArea = true;
    }

    const isEnvFile = /(^|\/)\.env(\.[^.]+)?$/i.test(fname) && !/\.(example|sample|template)$/i.test(fname);
    const isKeyFile = /\.(pem|key|p12|pfx)$/i.test(fname);
    if (isEnvFile || isKeyFile) {
      secretFindings.push(`Sensitive file committed: \`${fname}\``);
    }

    let workflowUsesPrTarget = false;
    if (f.patch) {
      let rightLine = 0;
      for (const rawLine of f.patch.split(/\r?\n/)) {
        const hunkMatch = rawLine.match(/^@@ -\d+(?:,\d+)? \+(\d+)(?:,\d+)? @@(.*)$/);
        if (hunkMatch) {
          rightLine = parseInt(hunkMatch[1], 10);
          continue;
        }
        if (rawLine.startsWith("-") && !rawLine.startsWith("---")) continue;
        if (rawLine.startsWith("+") && !rawLine.startsWith("+++")) {
          const line = rawLine.slice(1);
          if (fname.startsWith(".github/workflows/") && /\bpull_request_target\b/.test(line)) {
            workflowUsesPrTarget = true;
          }
          for (const sr of SECRET_REGEXES) {
            if (sr.re.test(line)) {
              secretFindings.push(`${sr.label} in \`${fname}\``);
              inlineFindings.push({
                path: fname,
                line: rightLine,
                body: `**issue (secret):** ${sr.label} detected on this line. Remove the credential and rotate it if already pushed.`,
              });
            }
          }
          if (!isDocOrTest) {
            for (const sec of SECURITY_REGEXES) {
              if (sec.re.test(line)) {
                securityFindings.push(`${sec.label} in \`${fname}\``);
                inlineFindings.push({
                  path: fname,
                  line: rightLine,
                  body: `**issue (security):** ${sec.label}. ${sec.advice}`,
                });
              }
            }
            if (/\b(?:debugger;|pdb\.set_trace\()/.test(line)) {
              hygieneWarnings.push(`Debug statement in \`${fname}\``);
              inlineFindings.push({
                path: fname,
                line: rightLine,
                body: `**nitpick (hygiene):** Remove leftover debug breakpoint before merging.\n\`\`\`suggestion\n\`\`\``,
              });
            } else if (/\bconsole\.log\(/.test(line)) {
              hygieneWarnings.push(`Debug log in \`${fname}\``);
            }
            if (/\b(?:TODO|FIXME|HACK)\b/.test(line)) {
              hygieneWarnings.push(`Leftover TODO/FIXME in \`${fname}\``);
            }
          }
          if (fname.startsWith(".github/workflows/") && /\$\{\{\s*github\.event\.(?:issue|pull_request|comment)\./.test(line)) {
            securityFindings.push(`Untrusted \`github.event.*\` interpolation in workflow \`${fname}\``);
            inlineFindings.push({
              path: fname,
              line: rightLine,
              body: `**issue (security):** Avoid interpolating untrusted \`github.event.*\` directly inside \`run:\`; pass it through an \`env:\` variable first.`,
            });
          }
          if (
            fname.startsWith(".github/workflows/") &&
            workflowUsesPrTarget &&
            /ref:\s*\$\{\{\s*github\.event\.pull_request\.head\.(?:sha|ref)/.test(line)
          ) {
            securityFindings.push(`Unsafe \`pull_request_target\` head checkout in \`${fname}\``);
            inlineFindings.push({
              path: fname,
              line: rightLine,
              body: `**issue (security):** Checking out \`github.event.pull_request.head\` inside a \`pull_request_target\` workflow can execute untrusted fork code with write permissions.`,
            });
          }
          rightLine += 1;
        } else if (!rawLine.startsWith("\\")) {
          rightLine += 1;
        }
      }
    }
  }

  return {
    activeFiles,
    ignoredCount,
    additions,
    deletions,
    totalChanges: additions + deletions,
    secretFindings: [...new Set(secretFindings)],
    securityFindings: [...new Set(securityFindings)],
    hygieneWarnings: [...new Set(hygieneWarnings)],
    inlineFindings,
    hasSourceChanges,
    hasTestChanges,
    touchesSensitiveArea,
  };
}

function computePrMetrics({
  titlePass,
  bodyPass,
  hasMergeConflict,
  secretCount,
  securityCount,
  hygieneCount,
  totalChanges,
  fileCount,
  touchesSensitiveArea,
  hasSourceChanges,
  hasTestChanges,
}) {
  let score = 100;
  const healthDeductions = [];
  if (!titlePass) {
    score -= 15;
    healthDeductions.push("-15 (PR title does not follow Conventional Commits)");
  }
  if (!bodyPass) {
    score -= 15;
    healthDeductions.push("-15 (PR description is missing or too short)");
  }
  if (hasMergeConflict) {
    score -= 15;
    healthDeductions.push("-15 (Merge conflict with base branch)");
  }
  if (secretCount > 0) {
    score -= 40;
    healthDeductions.push("-40 (Secret leak finding(s))");
  }
  if (securityCount > 0) {
    score -= 25;
    healthDeductions.push("-25 (High-risk security pattern(s))");
  }
  if (hygieneCount > 0) {
    const pen = Math.min(10, hygieneCount * 5);
    score -= pen;
    healthDeductions.push(`-${pen} (Hygiene advisory/debug findings)`);
  }
  if (totalChanges >= 500) {
    score -= 5;
    healthDeductions.push("-5 (Large diff >= 500 lines)");
  }
  score = Math.max(0, score);
  const grade = score >= 90 ? "A" : score >= 75 ? "B" : score >= 60 ? "C" : score >= 40 ? "D" : "F";

  let effort = 1;
  if (totalChanges >= 500 || fileCount >= 15) effort = 5;
  else if (totalChanges >= 200 || fileCount >= 8) effort = 4;
  else if (totalChanges >= 50 || fileCount >= 4) effort = 3;
  else if (totalChanges >= 15) effort = 2;

  let mergeRisk = "Minimal";
  if (secretCount > 0) mergeRisk = "Critical";
  else if (securityCount > 0) mergeRisk = "High";
  else if (hasMergeConflict || touchesSensitiveArea || totalChanges >= 300) mergeRisk = "Moderate";
  else if (hasSourceChanges && !hasTestChanges) mergeRisk = "Low";

  const riskLevelMap = { Minimal: 1, Low: 2, Moderate: 3, High: 4, Critical: 5 };
  const riskLevel = riskLevelMap[mergeRisk] || 1;

  const riskReasons = [];
  if (secretCount > 0) riskReasons.push("Secret leak finding(s) detected");
  if (securityCount > 0) riskReasons.push("High-risk security pattern(s) detected");
  if (hasMergeConflict) riskReasons.push("Merge conflict with base branch");
  if (touchesSensitiveArea) riskReasons.push("Touches workflows, auth, security, or dependency files");
  if (totalChanges >= 300) riskReasons.push(`Large diff (${totalChanges} lines changed)`);
  if (hasSourceChanges && !hasTestChanges) riskReasons.push("Source files modified without test updates");
  if (riskReasons.length === 0) riskReasons.push("No elevated risk triggers detected");

  return {
    score,
    grade,
    effort,
    mergeRisk,
    riskLevel,
    riskReasons,
    healthDeductions,
  };
}

const ISSUE_STOP_WORDS = new Set([
  "the", "and", "for", "with", "that", "this", "from", "have", "will", "not",
  "are", "was", "were", "can", "could", "should", "would", "into", "when",
  "where", "what", "which", "issue", "bug", "feat", "feature", "add", "fix",
  "update", "error", "fails", "fail", "unable", "does", "need", "help",
]);

function tokenizeIssueText(text) {
  return new Set(
    String(text || "")
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, " ")
      .split(/\s+/)
      .filter((w) => w.length >= 3 && !ISSUE_STOP_WORDS.has(w))
  );
}

function findRelatedIssues(targetIssue, openIssues = []) {
  const targetTitleTokens = tokenizeIssueText(targetIssue.title);
  const targetAllTokens = tokenizeIssueText(`${targetIssue.title || ""} ${targetIssue.body || ""}`);
  const relatedIssues = [];
  let highOverlap = false;
  let checkedIssueCount = 0;

  for (const other of openIssues) {
    if (other.pull_request) continue;
    if (other.number === targetIssue.number) continue;
    if ((other.body || "").includes("<!-- eozka-maintainer-dashboard -->")) continue;
    checkedIssueCount += 1;

    const otherTitleTokens = tokenizeIssueText(other.title);
    const otherAllTokens = tokenizeIssueText(`${other.title || ""} ${other.body || ""}`);

    let titleShared = 0;
    for (const t of targetTitleTokens) {
      if (otherTitleTokens.has(t)) titleShared += 1;
    }
    const titleUnion = new Set([...targetTitleTokens, ...otherTitleTokens]).size;
    const titleJaccard = titleUnion > 0 ? titleShared / titleUnion : 0;

    let allShared = 0;
    for (const t of targetAllTokens) {
      if (otherAllTokens.has(t)) allShared += 1;
    }
    const allUnion = new Set([...targetAllTokens, ...otherAllTokens]).size;
    const allJaccard = allUnion > 0 ? allShared / allUnion : 0;

    const similarity = Math.max(titleJaccard, allJaccard * 0.85);
    if (similarity >= 0.30 || titleShared >= 3) {
      relatedIssues.push({
        number: other.number,
        title: other.title,
        similarity: Math.round(similarity * 100),
      });
      if (similarity >= 0.55) {
        highOverlap = true;
      }
    }
  }
  relatedIssues.sort((a, b) => b.similarity - a.similarity);
  return { relatedIssues, highOverlap, checkedIssueCount };
}

function buildScanningPlaceholder(baseAsset, marker) {
  const W = "\x1b[1;37m";
  const B = "\x1b[1;34m";
  const G = "\x1b[1;33m";
  const D = "\x1b[90m";
  const R = "\x1b[0m";
  return [
    marker,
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
}

function buildMetricsTableHtml({ baseAsset, riskLevel, mergeRisk, effort, score, grade, secSvg, secText }) {
  return [
    `<table>`,
    `  <tr>`,
    `    <td align="center" width="140"><img src="${baseAsset}/risk-${riskLevel}.svg" width="48" alt="Risk ${riskLevel}/5" /><br/><strong>Risk</strong><br/>${mergeRisk} (${riskLevel}/5)</td>`,
    `    <td align="center" width="140"><img src="${baseAsset}/effort-${effort}.svg" width="48" alt="Effort ${effort}/5" /><br/><strong>Effort</strong><br/>${effort}/5</td>`,
    `    <td align="center" width="140"><img src="${baseAsset}/health-${grade.toLowerCase()}.svg" width="48" alt="Health ${score}/100" /><br/><strong>Health</strong><br/>${score}/100 (${grade})</td>`,
    `    <td align="center" width="140"><img src="${baseAsset}/${secSvg}" width="48" alt="Security ${secText}" /><br/><strong>Security</strong><br/>${secText}</td>`,
    `  </tr>`,
    `</table>`,
  ].join("\n");
}

module.exports = {
  DEFAULT_CONFIG,
  parseSimpleConfig,
  isIgnoredPath,
  humanizeText,
  SECRET_REGEXES,
  SECURITY_REGEXES,
  scanDiffFiles,
  computePrMetrics,
  tokenizeIssueText,
  findRelatedIssues,
  buildScanningPlaceholder,
  buildMetricsTableHtml,
};
