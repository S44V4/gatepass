# Gatepass evidence pack

This folder tracks the eight stages of the GeeksforGeeks × OpenAI Build with Codex challenge. Each numbered Markdown file records one stage. The [effort ledger](effort-ledger.md) tracks individual tasks across stages.

Only **01 Understand** has been drafted. The remaining filenames reserve a place in the index for future work.

| Stage file | Evidence it should contain |
| --- | --- |
| [01-understand.md](01-understand.md) | Problem, users, current workflow, payment terminology, reconciliation exceptions, privacy limits and interview questions. |
| `02-plan.md` | Decisions, scope, trade-offs and acceptance criteria. |
| `03-build.md` | Changes made and links to the corresponding commits. |
| `04-test.md` | Checks actually run, results, failures and retests. |
| `05-review.md` | Pull requests, review feedback and how it was addressed. |
| `06-document.md` | User and maintainer guidance and its verification. |
| `07-ship.md` | Release links, deployment checks and known limitations. |
| `08-automate.md` | Automation configuration and evidence from actual runs. |

## Keeping the evidence usable

- Add one row per task to the ledger. The project owner fills in the model, effort, rationale and any corrections. Leave unknown entries blank.
- Use `screenshots/` for challenge evidence only. Prefix each image with its stage number and a short description, for example `04-duplicate-reference.png`. Link it from the corresponding stage file and explain what it demonstrates.
- Use synthetic data in screenshots. Never include real receipts, bank statements, payment references or attendee details in this pack.
- Keep assumptions, interview findings and verified outcomes distinct. Link to the original evidence when it exists.
