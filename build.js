// Assembles workflow.json from the code in src/. Run: node build.js
const fs = require('fs');
const path = require('path');
const code = (f) => fs.readFileSync(path.join(__dirname, 'src', f), 'utf8');
const byId = (value) => ({ __rl: true, mode: 'id', value });
const setting = (k) => `={{ $('Settings').first().json.${k} }}`;

const nodes = [];
const connections = {};
function node(name, type, typeVersion, position, parameters, extra = {}) {
  nodes.push({ id: `node-${nodes.length + 1}`, name, type: `n8n-nodes-base.${type}`, typeVersion, position, parameters, ...extra });
}
function link(from, to, output = 0, input = 0) {
  const main = ((connections[from] ??= { main: [] }).main);
  while (main.length <= output) main.push([]);
  main[output].push({ node: to, type: 'main', index: input });
}
const js = (file) => ({ mode: 'runOnceForAllItems', language: 'javaScript', jsCode: code(file) });
const ifEquals = (field, value) => ({
  conditions: {
    options: { caseSensitive: true, leftValue: '', typeValidation: 'strict', version: 2 },
    combinator: 'and',
    conditions: [{ id: `${field}-${value}`, leftValue: `={{ $json.${field} }}`, rightValue: value,
      operator: { type: 'string', operation: 'equals' } }],
  },
  options: {},
});

node('Every 15 Minutes', 'scheduleTrigger', 1.2, [0, 0], { rule: { interval: [{ field: 'minutes', minutesInterval: 15 }] } });
node('Settings', 'set', 3.4, [220, 0], {
  assignments: { assignments: [
    ['sheetId', 'PASTE_GOOGLE_SHEET_ID', 'string'],
    ['driveFolderId', 'PASTE_DRIVE_FOLDER_ID', 'string'],
    ['digestTo', 'you@example.com', 'string'],
    ['reviewThreshold', 5000, 'number'],
    ['confidenceThreshold', 0.8, 'number'],
    ['categories', 'Office Supplies, Software & SaaS, Facilities & Maintenance, Professional Services, Food & Catering, Equipment, Utilities, Travel, Other', 'string'],
    ['model', 'claude-sonnet-5-5', 'string'],
    ['inboxLabel', 'Invoices/Inbox', 'string'],
    ['doneLabel', 'Invoices/Processed', 'string'],
    ['errorLabel', 'Invoices/Error', 'string'],
  ].map(([name, value, type]) => ({ id: name, name, value, type })) },
  options: {},
});
node('Get Labels', 'gmail', 2.1, [440, 0], { resource: 'label', operation: 'getAll', returnAll: true });
node('Read Invoice Log', 'googleSheets', 4.5, [660, 0], {
  resource: 'sheet', operation: 'read', documentId: byId(setting('sheetId')),
  sheetName: { __rl: true, mode: 'name', value: 'Invoice Log' }, options: {},
}, { executeOnce: true, alwaysOutputData: true });
node('Get Invoice Emails', 'gmail', 2.1, [880, 0], {
  resource: 'message', operation: 'getAll', returnAll: false, limit: 20, simple: false,
  filters: { q: `={{ 'label:"' + $('Settings').first().json.inboxLabel + '"' }}` },
  options: { downloadAttachments: true, dataPropertyAttachmentsPrefixName: 'attachment_' },
}, { executeOnce: true });
node('Find PDFs', 'code', 2, [1100, 0], js('find-pdfs.js'));
node('New PDF?', 'if', 2.2, [1320, 0], ifEquals('route', 'process'));
node('PDF to Base64', 'extractFromFile', 1, [1540, -120], { operation: 'binaryToPropery', binaryPropertyName: 'data', destinationKey: 'pdfBase64', options: {} });
node('Build Claude Request', 'code', 2, [1760, -120], js('build-request.js'));
node('Read Invoice with Claude', 'httpRequest', 4.2, [1980, -120], {
  method: 'POST', url: 'https://api.anthropic.com/v1/messages',
  authentication: 'predefinedCredentialType', nodeCredentialType: 'anthropicApi',
  sendHeaders: true, headerParameters: { parameters: [{ name: 'anthropic-version', value: '2026-10-21' }] },
  sendBody: true, specifyBody: 'json', jsonBody: '={{ JSON.stringify($json.request) }}',
  options: { timeout: 120000, batching: { batch: { batchSize: 3, batchInterval: 1000 } } },
}, { onError: 'continueRegularOutput' });
node('Check Invoice', 'code', 2, [2200, -120], js('check-invoice.js'));
node('Invoice Read?', 'if', 2.2, [2420, -120], ifEquals('route', 'read'));
node('Save PDF to Drive', 'googleDrive', 3, [2640, -220], {
  resource: 'file', operation: 'upload', inputDataFieldName: 'data', name: '={{ $json.fileName }}',
  driveId: { __rl: true, mode: 'list', value: 'My Drive' }, folderId: byId(setting('driveFolderId')), options: { simplifyOutput: false },
});
node('Build Log Row', 'code', 2, [2860, -220], js('build-row.js'));
node('Add to Invoice Log', 'googleSheets', 4.5, [3080, -220], {
  resource: 'sheet', operation: 'append', documentId: byId(setting('sheetId')),
  sheetName: { __rl: true, mode: 'name', value: 'Invoice Log' },
  columns: { mappingMode: 'autoMapInputData', value: {}, matchingColumns: [], schema: [] }, options: {},
});
node('Wait for All', 'merge', 3, [3300, 0], { mode: 'append', numberInputs: 3 });
node('Summarize Run', 'code', 2, [3520, 0], js('summarize.js'));
node('Finished?', 'if', 2.2, [3740, -100], {
  ...ifEquals('outcome', 'retry'),
  conditions: { ...ifEquals('outcome', 'retry').conditions, conditions: [{ id: 'not-retry', leftValue: '={{ $json.outcome }}',
    rightValue: 'retry', operator: { type: 'string', operation: 'notEquals' } }] },
});
node('Add New Label', 'gmail', 2.1, [3960, -100], { resource: 'message', operation: 'addLabels', messageId: '={{ $json.messageId }}', labelIds: '={{ [$json.addLabelId] }}' });
node('Remove Inbox Label', 'gmail', 2.1, [4180, -100], {
  resource: 'message', operation: 'removeLabels',
  messageId: "={{ $('Summarize Run').item.json.messageId }}", labelIds: "={{ [$('Summarize Run').item.json.removeLabelId] }}",
});
node('Email Digest', 'gmail', 2.1, [3740, 140], {
  resource: 'message', operation: 'send', sendTo: setting('digestTo'),
  subject: "={{ $('Summarize Run').first().json.digestSubject }}", emailType: 'html',
  message: "={{ $('Summarize Run').first().json.digestHtml }}", options: { appendAttribution: false },
}, { executeOnce: true });

const chain = (...names) => names.slice(1).forEach((n, i) => link(names[i], n));
chain('Every 15 Minutes', 'Settings', 'Get Labels', 'Read Invoice Log', 'Get Invoice Emails', 'Find PDFs', 'New PDF?',
  'PDF to Base64', 'Build Claude Request', 'Read Invoice with Claude', 'Check Invoice', 'Invoice Read?',
  'Save PDF to Drive', 'Build Log Row', 'Add to Invoice Log', 'Wait for All', 'Summarize Run', 'Finished?',
  'Add New Label', 'Remove Inbox Label');
link('Summarize Run', 'Email Digest');
link('Invoice Read?', 'Wait for All', 1, 1);
link('New PDF?', 'Wait for All', 1, 2);

const workflow = { name: 'AI Invoice Assistant', nodes, connections, settings: { executionOrder: 'v1' }, active: false, pinData: {} };
module.exports = workflow;
if (require.main === module) {
  fs.writeFileSync(path.join(__dirname, 'workflow.json'), JSON.stringify(workflow, null, 2) + '\n');
  console.log(`workflow.json: ${nodes.length} nodes`);
}
