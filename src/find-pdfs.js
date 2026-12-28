// Turns each email into one item per PDF attachment.
// route: "process" = read it, "skip" = already in the log, "error" = no PDF attached.
const logged = new Set(
  $('Read Invoice Log').all().map((i) => i.json['Message Key']).filter(Boolean)
);
const out = [];

$input.all().forEach((email, index) => {
  const messageId = email.json.id;
  const subject = email.json.subject || '(no subject)';
  const base = { messageId, subject };
  const pdfs = Object.values(email.binary || {}).filter(
    (f) => f.mimeType === 'application/pdf' || /\.pdf$/i.test(f.fileName || '')
  );

  if (!pdfs.length) {
    out.push({
      json: { ...base, route: 'error', status: 'Error', error: 'No PDF attachment found' },
      pairedItem: index,
    });
    return;
  }

  const seen = {};
  pdfs.forEach((pdf) => {
    const name = pdf.fileName || 'attachment.pdf';
    // Two attachments in one email can share a name, so number the repeats.
    seen[name] = (seen[name] || 0) + 1;
    const key = `${messageId}/${name}${seen[name] > 1 ? `#${seen[name]}` : ''}`;
    const already = logged.has(key);
    out.push({
      json: {
        ...base,
        attachment: name,
        key,
        route: already ? 'skip' : 'process',
        status: already ? 'Skipped' : 'New',
      },
      binary: { data: pdf },
      pairedItem: index,
    });
  });
});

return out;
