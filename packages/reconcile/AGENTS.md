# Reconciliation package rules

Follow [root instructions](../../AGENTS.md) and the [Stage 2 contracts](../../evidence/02-plan.md). This package transforms supplied data in memory. It must work in a browser without Node built-ins, I/O, network, logging, persistent storage, time, randomness or global mutable state. The caller supplies bytes, IDs, coverage, dates, mapping choices and prior fingerprints.

## Statement parsers

- Each StatementParser exposes deterministic detect(file) confidence and parse(file) producing canonical Transaction rows. Keep bank formats outside the matcher. Resolve detector ties through explicit user mapping. Reject invalid inputs with typed codes and row positions only.
- Support CSV and .xlsx only. Use SheetJS on supplied bytes, never a path or URL. PDF is a future adapter. Never run formulas or infer a missing digit.
- **Money is integer paise, never floats.** Parse decimal text exactly, validate grouping and safe bounds, and reject ambiguous polarity or precision. References are text. Preserve leading zeroes. A nine-digit prefix is not a complete RRN.
- Never send statement or screenshot contents to any server or log. Never persist a transaction, diagnostic payload, raw RRN or unclaimed credit. The matcher returns local decisions. The app owns the approved storage projection.
- Process full batches, preserve stable IDs and make decisions independent of row order. Never match by amount or time alone. GROUP_CANDIDATE cannot auto-match. Require a treasurer note for either decision.

## Synthetic fixtures and golden tests

The project owner supplies synthetic samples. Never commit real statements, redacted exports or payment screenshots.

- Use `fixtures/synthetic/<profile>/<case>.<format>` with lowercase kebab-case names. Profiles are `generic`, `sbi`, `hdfc` and `federal`. Formats are `csv` and `xlsx`.
- Pair each sample with `<case>.<format>.expected.json` in the same directory. For example, `sbi/leading-zero.csv` pairs with `sbi/leading-zero.csv.expected.json`. Include explicit mapping inputs where needed.
- Every parser needs a Vitest golden test covering detection and exact parsed rows plus a rejected case with the expected error code. Review golden diffs manually. Never regenerate expected output blindly.
- Include fast-check invariants for allocation uniqueness, group sums, one decision per registration and permutation stability. Run `pnpm test`, `pnpm lint` and `pnpm typecheck` from the root.
