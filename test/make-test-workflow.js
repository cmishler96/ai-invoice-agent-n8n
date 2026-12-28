// Same workflow, with Gmail, Sheets and Drive replaced by stand-ins and Claude by a local mock server.
// All src/ code, the IF, Merge, Extract and HTTP Request nodes run for real in n8n.
// Usage: node make-test-workflow.js <mixed|errors|none|allskip> > file.json
const wf = JSON.parse(JSON.stringify(require('../build.js')));
const scenario = process.argv[2] || 'mixed';
const { emails, log } = require('./fixtures.js')[scenario];
const get = (n) => wf.nodes.find((x) => x.name === n);
const stand = (name, jsCode) => {
  const n = get(name);
  Object.assign(n, { type: 'n8n-nodes-base.code', typeVersion: 2, parameters: { mode: 'runOnceForAllItems', language: 'javaScript', jsCode } });
};
Object.assign(get('Every 15 Minutes'), { type: 'n8n-nodes-base.manualTrigger', typeVersion: 1, parameters: {} });
stand('Get Labels', `return ['Invoices/Inbox','Invoices/Processed','Invoices/Error'].map((name,i)=>({json:{id:'Label_'+(i+1),name}}));`);
stand('Read Invoice Log', `return ${JSON.stringify(log)}.map((json)=>({json}));`);
stand('Get Invoice Emails', `return ${JSON.stringify(emails)};`);
stand('Save PDF to Drive', `return $input.all().map((i,n)=>{ if(!i.binary?.data) throw new Error('PDF missing at upload'); return {json:{id:'f'+n,webViewLink:'https://drive.example/'+i.json.fileName},pairedItem:n}; });`);
stand('Add to Invoice Log', 'return $input.all();');
stand('Add New Label', 'return $input.all().map((i,n)=>({json:{id:i.json.messageId},pairedItem:n}));');
// Keep the real expressions, so the test shows each one finds the right email and label.
const expressions = (name, fields) => {
  const n = get(name);
  const assignments = fields.map((k) => ({ id: k, name: k, value: n.parameters[k], type: k === 'labelIds' ? 'array' : 'string' }));
  Object.assign(n, { type: 'n8n-nodes-base.set', typeVersion: 3.4, parameters: { assignments: { assignments }, options: {} } });
};
expressions('Remove Inbox Label', ['messageId', 'labelIds']);
expressions('Email Digest', ['sendTo', 'subject', 'message']);
const http = get('Read Invoice with Claude');
http.parameters.url = 'http://127.0.0.1:5987/v1/messages';
http.parameters.authentication = 'none';
delete http.parameters.nodeCredentialType;
wf.id = `test-${scenario}`; wf.name = `Test ${scenario}`;
process.stdout.write(JSON.stringify([wf]));
