// Plain rules, no AI. Decides Logged, Needs Review, Error or Retry for each invoice.
const settings = $('Settings').first().json;
const categories = settings.categories.split(',').map((c) => c.trim()).filter(Boolean);
const sources = $('New PDF?').all(0);
const norm = (s) => String(s ?? '').trim().toLowerCase();
const money = (n) => Number(n).toLocaleString('en-US', { style: 'currency', currency: 'USD' });
const date = (s) => (/^\d{4}-\d{2}-\d{2}$/.test(String(s ?? '').trim()) ? String(s).trim() : '');
const number = (v) => (v === null || v === undefined || v === '' || Number.isNaN(Number(v)) ? null : Number(v));

const seen = new Map();
$('Read Invoice Log').all().forEach((i) => {
  const row = i.json;
  if (row['Vendor'] && row['Invoice #']) {
    seen.set(`${norm(row['Vendor'])}|${norm(row['Invoice #'])}`, `logged on ${row['Processed At']}`);
  }
});

function readReply(reply) {
  if (reply.error) {
    const raw = typeof reply.error === 'string' ? reply.error : reply.error.message || JSON.stringify(reply.error);
    const status = Number((raw.match(/^(\d{3})\b/) || [])[1]);
    const detail = (raw.match(/message\\*":\s*\\*"([^"\\]+)/) || [])[1] || raw;
    const err = new Error(`Claude API error${status ? ` ${status}` : ''}: ${detail}`);
    // Busy, server trouble or no connection at all: worth trying again on the next run.
    err.retry = !status || status === 408 || status === 429 || status >= 500;
    throw err;
  }
  if (reply.stop_reason === 'refusal') throw new Error('Claude declined this document');
  if (reply.stop_reason === 'max_tokens') throw new Error('Claude reply was cut off');
  const body = (reply.content || []).filter((b) => b.type === 'text').map((b) => b.text).join('');
  if (!body) throw new Error('Claude returned no data');
  return JSON.parse(body);
}

return $input.all().map((item, index) => {
  const source = sources[index];
  const { messageId, subject, attachment, key } = source.json;
  const base = { messageId, subject, attachment, key };
  const fail = (error, retry) => ({ json: { ...base, route: 'failed', status: retry ? 'Retry' : 'Error', error }, pairedItem: index });

  let d;
  try {
    d = readReply(item.json);
  } catch (err) {
    return fail(err.message, err.retry);
  }
  const vendor = String(d.vendor ?? '').trim();
  if (!vendor) return fail('Not an invoice');

  const invoiceNumber = String(d.invoice_number ?? '').trim();
  const total = number(d.total);
  const tax = number(d.tax);
  const confidence = Math.max(0, Math.min(1, number(d.confidence) ?? 0));
  // The API can change the capitalization of a category, so match without it.
  const category = categories.find((c) => norm(c) === norm(d.gl_category)) || 'Other';
  const flags = [];

  const missing = [!invoiceNumber && 'invoice #', total === null && 'total'].filter(Boolean);
  if (missing.length) flags.push(`Missing required fields: ${missing.join(', ')}`);

  if (invoiceNumber) {
    const id = `${norm(vendor)}|${norm(invoiceNumber)}`;
    if (seen.has(id)) flags.push(`Duplicate: ${vendor} ${invoiceNumber} was already ${seen.get(id)}`);
    else seen.set(id, 'read earlier in this run');
  }

  const lines = Array.isArray(d.line_items) ? d.line_items : [];
  if (lines.length && total !== null) {
    const expected = lines.reduce((sum, l) => sum + (number(l.amount) ?? 0), 0) + (tax ?? 0);
    // Compare whole cents to avoid floating-point surprises. More than 2 cents apart is a mismatch.
    if (Math.abs(Math.round(expected * 100) - Math.round(total * 100)) > 2) {
      flags.push(`Math mismatch: line items + tax = ${money(expected)}, but invoice total is ${money(total)}`);
    }
  }
  if (confidence < settings.confidenceThreshold) {
    flags.push(`Low AI confidence (${confidence.toFixed(2)} < ${settings.confidenceThreshold})`);
  }
  if (total !== null && total > settings.reviewThreshold) {
    flags.push(`Large amount: ${money(total)} is over the ${money(settings.reviewThreshold)} review threshold`);
  }

  const invoiceDate = date(d.invoice_date);
  const slug = (s) => String(s).replace(/[^\w.-]+/g, '-').replace(/^-+|-+$/g, '');
  const fileName = [
    invoiceDate || 'undated',
    slug(vendor),
    slug(invoiceNumber) || 'no-number',
    total === null ? 'no-total' : total.toFixed(2),
  ].join('_') + '.pdf';

  return {
    json: {
      ...base, route: 'read', vendor, invoiceNumber, invoiceDate, dueDate: date(d.due_date),
      subtotal: number(d.subtotal), tax, total,
      currency: String(d.currency ?? '').trim().toUpperCase() || 'USD',
      category, confidence, fileName,
      status: flags.length ? 'Needs Review' : 'Logged',
      flags: flags.join('; '),
    },
    binary: source.binary,
    pairedItem: index,
  };
});
