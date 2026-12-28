// Joins the Drive link to the invoice. Keys match the header row of the Invoice Log tab.
const invoices = $('Invoice Read?').all(0);
const now = $now.toFormat('yyyy-MM-dd HH:mm');

return $input.all().map((file, index) => {
  const d = invoices[index].json;
  return {
    json: {
      'Processed At': now,
      'Vendor': d.vendor,
      'Invoice #': d.invoiceNumber,
      'Invoice Date': d.invoiceDate,
      'Due Date': d.dueDate,
      'Subtotal': d.subtotal ?? '',
      'Tax': d.tax ?? '',
      'Total': d.total ?? '',
      'Currency': d.currency,
      'GL Category': d.category,
      'Confidence': d.confidence,
      'Status': d.status,
      'Flags': d.flags,
      'Drive Link': file.json.webViewLink || (file.json.id ? `https://drive.google.com/file/d/${file.json.id}/view` : ''),
      'Message Key': d.key,
    },
    pairedItem: index,
  };
});
