// Stand-in for the Claude API on port 5987. Checks each request, then returns a canned answer.
const http = require('http');
const inv = (o) => ({ vendor: 'Brightline Office Supply', invoice_number: 'BOS-20418', invoice_date: '2026-12-01', due_date: '2026-12-31',
  currency: 'USD', subtotal: 416.46, tax: 0, total: 416.46, gl_category: 'Office Supplies', confidence: 0.97, notes: '',
  line_items: [{ description: 'Paper', qty: 4, unit_price: 52.99, amount: 211.96 }, { description: 'Toner', qty: 2, unit_price: 68.5, amount: 137 },
    { description: 'Markers', qty: 6, unit_price: 11.25, amount: 67.5 }], ...o });
const one = (amount) => [{ description: 'Item', qty: 1, unit_price: amount, amount }];
const replies = {
  clean: inv({}),
  math: inv({ vendor: 'Harbor Print & Sign', invoice_number: 'HPS-0902', total: 520, line_items: one(480) }),
  large: inv({ vendor: 'Big Co', invoice_number: 'BIG/1', total: 5000.01, line_items: one(5000.01), gl_category: 'equipment' }), // lowercase on purpose
  lowconf: inv({ vendor: 'Blur LLC', invoice_number: 'B-1', confidence: 0.42 }),
  notinvoice: inv({ vendor: null, invoice_number: null, total: null, line_items: [] }),
  second: inv({ vendor: 'Second Co', invoice_number: 'S-1', total: 10.02, line_items: one(10) }), // exactly 2 cents off: allowed
  logged: inv({ vendor: 'CASCADE facilities group ', invoice_number: 'log-7' }),
  missing: inv({ vendor: 'No Number Inc', invoice_number: null, total: null }),
};
http.createServer((req, res) => {
  let raw = '';
  req.on('data', (c) => (raw += c)).on('end', () => {
    const send = (code, body) => { res.writeHead(code, { 'content-type': 'application/json' }); res.end(JSON.stringify(body)); };
    const bad = (m) => send(400, { type: 'error', error: { type: 'invalid_request_error', message: m } });
    let b; try { b = JSON.parse(raw); } catch { return bad('not JSON'); }
    const doc = b.messages?.[0]?.content?.[0];
    if (req.headers['anthropic-version'] !== '2026-10-21') return bad('wrong version header');
    if (!b.model || !b.max_tokens || b.output_config?.format?.type !== 'json_schema') return bad('missing fields');
    if (!b.output_config.format.schema.properties.gl_category.enum.includes('Other')) return bad('no categories');
    const tag = Buffer.from(doc?.source?.data || '', 'base64').toString().match(/^%PDF.*scenario=(\w+)/)?.[1];
    if (!tag) return bad('PDF did not arrive intact');
    if (tag === 'http400') return bad('PDF is password protected');
    if (tag === 'refusal') return send(200, { stop_reason: 'refusal', content: [] });
    if (tag === 'busy') return send(529, { type: 'error', error: { type: 'overloaded_error', message: 'Overloaded' } });
    send(200, { stop_reason: 'end_turn', content: [{ type: 'text', text: JSON.stringify(replies[tag]) }] });
  });
}).listen(5987, '127.0.0.1', () => console.log('mock Claude on 5987'));
