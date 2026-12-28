# AI Invoice Assistant for n8n

An n8n version of my [Google Apps Script invoice assistant](https://github.com/cmishler96/ai-invoice-agent). It reads PDF invoices from a Gmail label with Claude, checks them with plain rules, logs them in Google Sheets, saves the PDFs to Drive and emails a summary.

The AI only reads the invoice. Code decides whether it needs a person.

```mermaid
flowchart LR
    A[Every 15 minutes] --> B[Gmail: Invoices/Inbox]
    B --> C{New PDF?}
    C -->|yes| D[Claude reads the PDF]
    D --> E[Rule checks in code]
    E -->|read| F[Save to Drive and log in Sheets]
    E -->|failed| G[Wait for all]
    C -->|no PDF or already logged| G
    F --> G
    G --> H[Relabel emails]
    H --> I[Email summary]
```

## What it flags

| Check | Result |
|---|---|
| Same vendor and invoice number as an earlier invoice, in the log or in the same run | Needs Review |
| Line items plus tax differ from the total by more than 2 cents | Needs Review |
| Total over $5,000 | Needs Review |
| Claude's confidence is under 0.8 | Needs Review |
| Invoice number or total is missing | Needs Review |
| Not an invoice, no PDF, or Claude couldn't process it | Email moved to Invoices/Error |

## Set it up

1. **Gmail:** create the labels `Invoices/Inbox`, `Invoices/Processed` and `Invoices/Error`.
2. **Google Sheets:** create a sheet with a tab named `Invoice Log`. Paste in the header row from [`invoice-log-headers.csv`](invoice-log-headers.csv).
3. **Google Drive:** create a folder for the PDFs.
4. **n8n:** import [`workflow.json`](workflow.json).
5. **Credentials:** connect your Google accounts on the Gmail, Sheets and Drive nodes. Add an Anthropic credential on **Read Invoice with Claude**.
6. **Settings node:** enter your sheet ID, Drive folder ID and email address. The limits, categories and label names are here too.
7. Label a test email `Invoices/Inbox` and select **Execute workflow**. Turn the schedule on once the result looks right.

Each PDF is sent to the Claude API. Check that your organization allows that before you use real invoices.

## How it handles problems

- **A run stops partway:** each logged PDF has a key made of the email ID and file name. The next run skips anything already logged.
- **Claude is busy or can't be reached:** the email stays in Invoices/Inbox and the next run tries it again. The summary lists it each time.
- **One of two attachments fails:** the good one is logged and the email goes to Invoices/Error. Put it back in Invoices/Inbox to retry just the failed one.

## Differences from the Apps Script version

- PDFs go in one Drive folder instead of month and vendor folders.
- There is no separate Needs Review tab. Filter the **Status** column instead.
- Claude's raw replies are kept in n8n's execution history instead of an AI Log tab.

## Tests

The tests import the workflow into a real n8n and run it with 13 made-up emails. Gmail, Sheets and Drive are replaced by stand-ins, and Claude by a local mock server. They don't cover the Google connections or how well Claude reads a real PDF.

```bash
node test/mock-claude.js                    # leave running in one terminal
node test/run.js /path/to/n8n/bin/n8n       # in a second terminal
```

To change the logic, edit the files in `src/`, then run `node build.js` to rebuild `workflow.json`.

## Known limits

- It reads up to 20 emails per run.
- If a run takes longer than 15 minutes, the next one can overlap it and log an invoice twice.
- Password-protected PDFs go to Invoices/Error.

## License

[MIT](LICENSE)
