// Runs once, after everything is logged. Returns one item per email with its new label,
// plus the digest text on every item. An email that needs a retry keeps its Inbox label.
const all = (node, output) => {
  try { return $(node).all(output).map((i) => i.json); } catch { return []; } // that branch had nothing to do
};
const invoices = all('Invoice Read?', 0);
const notRead = [...all('Invoice Read?', 1), ...all('New PDF?', 1)];
const failed = notRead.filter((r) => r.status === 'Error');
const retry = notRead.filter((r) => r.status === 'Retry');
const skipped = notRead.filter((r) => r.status === 'Skipped');

const labels = Object.fromEntries($('Get Labels').all().map((i) => [i.json.name, i.json.id]));
const settings = $('Settings').first().json;
const labelId = (name) => {
  if (!labels[name]) throw new Error(`Gmail label "${name}" doesn't exist. Create it, then run again.`);
  return labels[name];
};

const messages = new Map();
// If an email has several attachments, the last list here wins: retry, then error, then done.
[...invoices, ...skipped].forEach((r) => messages.set(r.messageId, 'done'));
failed.forEach((r) => messages.set(r.messageId, 'error'));
retry.forEach((r) => messages.set(r.messageId, 'retry'));

const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const money = (n) => (n === null ? 'no total' : Number(n).toLocaleString('en-US', { style: 'currency', currency: 'USD' }));
const review = invoices.filter((r) => r.status === 'Needs Review');
const clean = invoices.filter((r) => r.status === 'Logged');
const list = (title, rows, line) =>
  rows.length ? `<h3>${title}</h3><ul>${rows.map((r) => `<li>${line(r)}</li>`).join('')}</ul>` : '';

const problem = (r) => `${esc(r.subject)}${r.attachment ? ` (${esc(r.attachment)})` : ''}: ${esc(r.error)}`;

const html =
  `<p>${invoices.length} invoice(s) logged, ${review.length} need review, ${failed.length} error(s), ${retry.length} to retry.</p>` +
  list('Needs your review', review, (r) => `${esc(r.vendor)} ${esc(r.invoiceNumber)}, ${money(r.total)}: ${esc(r.flags)}`) +
  list('Logged automatically', clean, (r) => `${esc(r.vendor)} ${esc(r.invoiceNumber)}, ${money(r.total)} (${esc(r.category)})`) +
  list('Could not process', failed, problem) +
  list('Will try again on the next run', retry, problem);

return [...messages].map(([messageId, outcome]) => ({
  json: {
    messageId,
    outcome,
    addLabelId: labelId(outcome === 'error' ? settings.errorLabel : settings.doneLabel),
    removeLabelId: labelId(settings.inboxLabel),
    digestSubject: `Invoice digest: ${invoices.length} logged, ${review.length} need review`,
    digestHtml: html,
    counts: { logged: clean.length, review: review.length, errors: failed.length, retry: retry.length, skipped: skipped.length },
  },
}));
