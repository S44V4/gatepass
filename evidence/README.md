# Gatepass evidence pack

This folder tracks the eight stages of the GeeksforGeeks × OpenAI Build with Codex challenge. Each numbered Markdown file records one stage. The [effort ledger](effort-ledger.md) tracks individual tasks across stages.

**01 Understand** records the product decisions. **02 Plan** describes the design and scaffold. **03 Build** records the reconciliation milestone. Later filenames reserve a place for future work.

| Stage file | Evidence it should contain |
| --- | --- |
| [01-understand.md](01-understand.md) | Problem, users, current workflow, payment terminology, reconciliation exceptions, privacy limits and interview questions. |
| [02-plan.md](02-plan.md) | Architecture, privacy boundary, schema, parser and matcher rules, PR dependencies, effort and acceptance tests. |
| [03-build.md](03-build.md) | Reconciliation package, synthetic fixtures, interpretation of the spec and verification results. |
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
