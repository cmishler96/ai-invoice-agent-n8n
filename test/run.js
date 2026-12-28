// Runs the scenarios in a real n8n and checks the results.
// Usage: node run.js <path to n8n's bin/n8n> [scenario ...]   (start mock-claude.js first)
// Set N8N_TEST_HOME to a folder to reuse n8n's database, which makes later runs faster.
const { execFileSync } = require('child_process');
const fs = require('fs'), path = require('path'), os = require('os'), assert = require('assert');
const [, , n8n, ...picked] = process.argv;
const scenarios = picked.length ? picked : ['mixed', 'errors', 'retry', 'allskip', 'none'];
const home = process.env.N8N_TEST_HOME || fs.mkdtempSync(path.join(os.tmpdir(), 'n8n-test-'));
const env = { ...process.env, N8N_USER_FOLDER: home, N8N_DIAGNOSTICS_ENABLED: 'false', N8N_VERSION_NOTIFICATIONS_ENABLED: 'false' };
const run = (...a) => execFileSync(process.execPath, a, { env, encoding: 'utf8', maxBuffer: 1e8, stdio: ['ignore', 'pipe', 'pipe'], timeout: 400000 });

function check(scenario) {
const file = path.join(home, `${scenario}.json`);
fs.writeFileSync(file, run(path.join(__dirname, 'make-test-workflow.js'), scenario));
run(n8n, 'import:workflow', `--input=${file}`);
const out = run(n8n, 'execute', `--id=test-${scenario}`, '--rawOutput');
const result = JSON.parse(out.slice(out.search(/^\{/m))).data.resultData;
assert.ok(!result.error, JSON.stringify(result.error));
const items = (n) => (result.runData[n] || []).flatMap((r) => r.data?.main?.[0] || []).map((i) => i.json);
const rows = items('Build Log Row'), labels = items('Summarize Run'), digest = items('Email Digest');
if (process.env.SHOW) console.log(JSON.stringify({ rows, labels }, null, 1));
const label = Object.fromEntries(labels.map((l) => [l.messageId, l.addLabelId]));
const DONE = 'Label_2', ERROR = 'Label_3';
const row = (key) => rows.find((r) => r['Message Key'] === key);

if (scenario === 'mixed') {
  assert.equal(rows.length, 8);
  assert.equal(row('m1/BOS-20418.pdf').Status, 'Logged');
  assert.match(row('m2/BOS-20418.pdf').Flags, /^Duplicate: .* read earlier in this run$/);
  assert.equal(row('m3/HPS-0902.pdf').Flags, 'Math mismatch: line items + tax = $480.00, but invoice total is $520.00');
  assert.match(row('m4/BIG-1.pdf').Flags, /^Large amount: \$5,000\.01/);
  assert.equal(row('m4/BIG-1.pdf')['GL Category'], 'Equipment');
  assert.match(row('m4/BIG-1.pdf')['Drive Link'], /2026-12-01_Big-Co_BIG-1_5000\.01\.pdf$/);
  assert.match(row('m5/scan.PDF').Flags, /Low AI confidence \(0\.42 < 0\.8\)/);
  assert.equal(row('m9/a.pdf').Status, 'Logged');
  assert.match(row('m10/LOG-7.pdf').Flags, /logged on 2026-12-02 09:00/);
  assert.equal(row('m11/x.pdf').Flags, 'Missing required fields: invoice #, total');
  for (const m of ['m1', 'm2', 'm3', 'm4', 'm5', 'm8', 'm10', 'm11']) assert.equal(label[m], DONE, m);
  for (const m of ['m6', 'm7', 'm9', 'm13']) assert.equal(label[m], ERROR, m);
  assert.equal(labels.length, 13);
  assert.deepEqual(labels[0].counts, { logged: 2, review: 6, errors: 4, retry: 1, skipped: 1 });
  assert.match(labels[0].digestHtml, /b\.pdf\): Claude API error 400: PDF is password protected</);
  const relabeled = items('Remove Inbox Label');
  assert.deepEqual(relabeled.map((r) => r.messageId), labels.filter((l) => l.outcome !== 'retry').map((l) => l.messageId));
  assert.ok(relabeled.every((r) => r.labelIds[0] === 'Label_1'));
  assert.equal(relabeled.length, 12); // everything except the busy one
  assert.equal(result.runData['Summarize Run'].length, 1);
  assert.equal(digest.length, 1);
  assert.equal(digest[0].subject, 'Invoice digest: 8 logged, 6 need review');
  assert.equal(digest[0].sendTo, 'you@example.com');
} else if (scenario === 'errors') {
  assert.equal(rows.length, 0);
  assert.deepEqual(label, { m6: ERROR, m7: ERROR });
} else if (scenario === 'retry') {
  assert.equal(labels[0].outcome, 'retry');
  assert.ok(!items('Add New Label').length, 'email keeps its Inbox label');
  assert.match(digest[0].message, /next run.*529: Overloaded/);
} else if (scenario === 'allskip') {
  assert.equal(rows.length, 0);
  assert.deepEqual(label, { m8: DONE });
  assert.ok(!result.runData['Read Invoice with Claude']);
} else if (scenario === 'none') {
  assert.ok(!result.runData['Email Digest'], 'no email when there is nothing to do');
}
console.log(`PASS ${scenario}`);
}

scenarios.forEach(check);
