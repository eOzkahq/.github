const test = require("node:test");
const assert = require("node:assert/strict");
const {
  parseSimpleConfig,
  isIgnoredPath,
  humanizeText,
  scanDiffFiles,
  computePrMetrics,
  findRelatedIssues,
  buildScanningPlaceholder,
  buildMetricsTableHtml,
} = require("../.github/scripts/bot-helpers.js");

test("parseSimpleConfig handles zero values, empty lists, and ignore_paths", () => {
  const raw = `
maintainers:
  - Alice # lead
  - Bob

max_assignees: 0
max_reviewers: 2
min_description_length: 0
conventional_commits: false
strict_checks: true
ai_skip_maintainers: false

ignore_paths:
  - dist/
  - "*.lock"

area_labels:
  "area:docs":
    - "docs/"
    - ".md"
`;
  const cfg = parseSimpleConfig(raw);
  assert.deepEqual(cfg.maintainers, ["Alice", "Bob"]);
  assert.equal(cfg.max_assignees, 0);
  assert.equal(cfg.max_reviewers, 2);
  assert.equal(cfg.min_description_length, 0);
  assert.equal(cfg.conventional_commits, false);
  assert.equal(cfg.strict_checks, true);
  assert.equal(cfg.ai_skip_maintainers, false);
  assert.deepEqual(cfg.ignore_paths, ["dist/", "*.lock"]);
  assert.deepEqual(cfg.area_labels["area:docs"], ["docs/", ".md"]);
});

test("isIgnoredPath matches directory prefixes and globs", () => {
  const ignore = ["dist/", "*.lock", "*.min.js"];
  assert.equal(isIgnoredPath("dist/bundle.js", ignore), true);
  assert.equal(isIgnoredPath("pnpm-lock.yaml", ignore), false);
  assert.equal(isIgnoredPath("yarn.lock", ignore), true);
  assert.equal(isIgnoredPath("web/app.min.js", ignore), true);
  assert.equal(isIgnoredPath("src/index.js", ignore), false);
});

test("humanizeText removes AI filler and em-dashes", () => {
  const out = humanizeText("Additionally, this leverages a robust — seamless approach.");
  assert.equal(out, "this uses a solid - smooth approach.");
});

test("scanDiffFiles detects expanded secrets, workflow hazards, and respects ignorePaths", () => {
  const files = [
    {
      filename: "dist/vendor.min.js",
      status: "modified",
      additions: 500,
      deletions: 0,
      patch: "@@ -1,1 +1,1 @@\n+eval('x');",
    },
    {
      filename: "src/config.js",
      status: "modified",
      additions: 2,
      deletions: 0,
      patch: "@@ -1,1 +1,3 @@\n+const gKey = 'AIzaSyD-1234567890abcdef1234567890abcde';\n+eval(userInput);",
    },
    {
      filename: ".github/workflows/ci.yml",
      status: "modified",
      additions: 3,
      deletions: 0,
      patch: "@@ -1,1 +1,4 @@\n+on: pull_request_target\n+steps:\n+  - uses: actions/checkout@v4\n+    with:\n+      ref: ${{ github.event.pull_request.head.sha }}",
    },
  ];

  const res = scanDiffFiles(files, { ignorePaths: ["dist/", "*.min.js"] });
  assert.equal(res.ignoredCount, 1);
  assert.equal(res.activeFiles.length, 2);
  assert.ok(res.secretFindings.some((s) => s.includes("Google/Gemini API key")));
  assert.ok(res.securityFindings.some((s) => s.includes("Dynamic code execution")));
  assert.ok(res.securityFindings.some((s) => s.includes("pull_request_target")));
});

test("computePrMetrics calculates score, grade, effort, and risk accurately", () => {
  const m = computePrMetrics({
    titlePass: true,
    bodyPass: true,
    hasMergeConflict: false,
    secretCount: 0,
    securityCount: 1,
    hygieneCount: 2,
    totalChanges: 120,
    fileCount: 3,
    touchesSensitiveArea: false,
    hasSourceChanges: true,
    hasTestChanges: false,
  });
  // 100 - 25 (security) - 10 (hygiene) = 65 -> Grade C
  assert.equal(m.score, 65);
  assert.equal(m.grade, "C");
  assert.equal(m.effort, 3);
  assert.equal(m.mergeRisk, "High");
  assert.equal(m.riskLevel, 4);
});

test("findRelatedIssues detects duplicate and related issues", () => {
  const target = { number: 10, title: "Fix Windows mount script permission error", body: "Fails on ACL reset" };
  const open = [
    { number: 10, title: "Fix Windows mount script permission error", body: "Fails on ACL reset" },
    { number: 5, title: "Windows mount script permission error on ACL reset", body: "Same failure" },
    { number: 6, title: "Add dark mode toggle", body: "UI enhancement" },
  ];
  const res = findRelatedIssues(target, open);
  assert.equal(res.checkedIssueCount, 2);
  assert.equal(res.highOverlap, true);
  assert.equal(res.relatedIssues[0].number, 5);
});

test("UI helpers render ASCII scanning banner and 4-column metrics table", () => {
  const scan = buildScanningPlaceholder("https://example.com/Assets", "<!-- marker -->");
  assert.ok(scan.includes("```ansi"));
  assert.ok(scan.includes(".oo. .  . .oo."));
  assert.ok(scan.includes("Analyzing diff, security & pre-merge checks"));
  const table = buildMetricsTableHtml({
    baseAsset: "https://example.com/Assets",
    riskLevel: 1,
    mergeRisk: "Minimal",
    effort: 2,
    score: 95,
    grade: "A",
    secSvg: "sec-pass.svg",
    secText: "Clean",
  });
  assert.ok(table.includes("<table>"));
  assert.ok(table.includes("risk-1.svg"));
  assert.ok(table.includes("sec-pass.svg"));
});
