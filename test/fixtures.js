// Made-up invoices. Each fake "PDF" holds a scenario name that the mock server reads back.
const pdf = (tag, fileName, mimeType = 'application/pdf') => ({
  data: Buffer.from(`%PDF-1.4 scenario=${tag}`).toString('base64'), mimeType, fileName });
const mail = (id, subject, ...files) => ({ json: { id, subject }, binary: Object.fromEntries(files.map((f, i) => [`attachment_${i}`, f])) });
const mixed = [
  mail('m1', 'Invoice BOS-20418', pdf('clean', 'BOS-20418.pdf')),
  mail('m2', 'Resending: Invoice BOS-20418', pdf('clean', 'BOS-20418.pdf')),        // duplicate in the same run
  mail('m3', 'Invoice HPS-0902', pdf('math', 'HPS-0902.pdf')),
  mail('m4', 'Invoice BIG-1', pdf('large', 'BIG-1.pdf')),
  mail('m5', 'Blurry scan', pdf('lowconf', 'scan.PDF', 'application/octet-stream')), // PDF by file name only
  mail('m6', 'Newsletter', pdf('notinvoice', 'news.pdf')),
  mail('m7', 'Question about billing'),                                              // no attachment
  mail('m8', 'Old invoice', pdf('clean', 'OLD-1.pdf')),                              // already logged
  mail('m9', 'Two files', pdf('second', 'a.pdf'), pdf('http400', 'b.pdf')),          // one works, one fails
  mail('m10', 'Resent from last month', pdf('logged', 'LOG-7.pdf')),                 // duplicate of the log
  mail('m11', 'Missing number', pdf('missing', 'x.pdf')),
  mail('m12', 'Busy', pdf('busy', 'busy.pdf')),                                      // Claude is overloaded: stays in the inbox
  mail('m13', 'Refused', pdf('refusal', 'r.pdf')),
];
const log = [
  { 'Processed At': '2026-12-01 09:00', Vendor: 'Old Vendor', 'Invoice #': 'OLD-1', 'Message Key': 'm8/OLD-1.pdf' },
  { 'Processed At': '2026-12-02 09:00', Vendor: 'Cascade Facilities Group', 'Invoice #': 'LOG-7', 'Message Key': 'zz/LOG-7.pdf' },
];
module.exports = {
  mixed: { emails: mixed, log },
  errors: { emails: [mixed[5], mixed[6]], log: [{}] },
  retry: { emails: [mixed[11]], log: [{}] },
  allskip: { emails: [mixed[7]], log },
  none: { emails: [], log: [{}] },
};
