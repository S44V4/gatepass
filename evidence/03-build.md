# Gatepass · 03 Build

## Reconciliation engine and statement parsers

This milestone implements the parser and matching contracts in [02 Plan](02-plan.md). It does not include web integration, database writes, QR tickets or check-in.

- [Package exports](../packages/reconcile/src/index.ts) expose the pure TypeScript API. Callers supply in-memory bytes or canonical records, a confirmed date window, event-scoped fingerprints and any prior results. Only the application may project results for storage under the [privacy rules](01-understand.md#privacy-constraints).
- [Statement parsers](../packages/reconcile/src/parsers.ts) support generic column mapping, three bank CSV profiles and SheetJS workbooks. Detection ties require an explicit mapping. Invalid files fail the import with a code and position, without echoing raw cells.
- [Matcher](../packages/reconcile/src/matcher.ts) evaluates a complete event batch. Each registration gets one decision. Unclaimed credits and uncertain rows appear in separate local lists. Group proposals identify the applicants, local transaction, shares and evidence.
- [Fixture generator](../scripts/make-fixtures.ts) creates synthetic inputs with a default seed of 260617. Run `pnpm fixtures` from the root. It writes statements, registrations, parser expectations and [30 expected case outcomes](../packages/reconcile/fixtures/synthetic/expected-results.json). Expected results are declared independently. Review changes before accepting new goldens.

## Decisions where the specification needed interpretation

| Question | Resolution and reason |
| --- | --- |
| Which separators are valid in submitted UTRs? | The Stage 3 instruction adds ASCII dashes to the whitespace rule. Strip both, preserve leading zeroes and require exactly 12 ASCII digits. Flag letters, malformed input and nine-digit prefixes separately. A prefix can hold plausible rows for inspection but cannot allocate them. |
| How do the output names fit together? | MatchResult and MatchBatch refer to the same batch. UNCLAIMED_CREDIT belongs to credit findings only. A blocked file raises ValidationError before the matcher runs. Case 29 uses uncertain coverage for the registration decision and separate malformed-file tests for outright rejection. |
| How is a repeated export distinguished from two identical payments? | The caller supplies stable source IDs. Identical rows sharing a source ID and logical row number collapse. Different contents at that identity block the batch. Distinct rows with the same RRN remain ambiguous. |
| What is safe to assume about format support? | Profiles target the supplied synthetic layouts. No production bank export was tested. Signed amount columns use positive for incoming and negative for outgoing. Conflicting direction fields block import. Supply a date convention for non-ISO dates. XLSX dates should be text, since ambiguous numeric serials are rejected. Select a sheet explicitly for multi-sheet files. |
| When can a group receive tickets? | One shared reference with an exact group total or a coherent treasurer selection creates GROUP_CANDIDATE. Amount alone never groups applicants. A reviewer ID, nonblank note and balanced positive shares are required for approval. Rejection also needs a note. One allocation carries all accepted shares. Split payments remain under review. |
| What does a repeated match do? | The app supplies lowercase hex SHA-256 fingerprints computed with the event salt. The engine validates consistency and preserves prior ownership without issuing a second allocation. A disputed allocation retains its fingerprint. The generator uses a fixed synthetic salt for repeatability only. |
| Can the engine inspect screenshots? | Screenshot contents stay outside the package. A treasurer can supply a discrepancy flag. The engine cannot establish screenshot authenticity or verify a bank account independently. |

## Verification

Local Windows checks with Node 24 and pnpm 11.12.0 covered the frozen install, lint, strict types, Vitest and V8 coverage. Run `pnpm coverage` to enforce the 95% line threshold.

| Check | Result |
| --- | --- |
| Vitest | 92 tests passed across five files, including the existing workspace smoke test. |
| Stage 1 traceability | 30 cases checked against the ordered registration and credit statuses, then replayed with reversed inputs. |
| Parser goldens | 10 accepted and rejected samples across generic CSV, generic XLSX, SBI, HDFC and Federal Bank. |
| fast-check | 300 batch permutations and 100 group allocations with fixed seeds 20261226 and 20261227. |
| Coverage of package source | Lines 100% (416/416), branches 96.05% (560/583), statements 98.97% (483/488), functions 98.70% (76/77). |
| Reproducibility | Two default-seed generations produced byte-identical fixture trees. |

The first golden run exposed two issues. The SBI expectation selected the value-date cell instead of the narration, and the matcher showed a prefix candidate as unclaimed. The generator now selects the SBI description field. The matcher reserves prefix candidates for review. Both checks passed on rerun.

These checks use synthetic data. They do not demonstrate a production banking integration, browser privacy enforcement or end-to-end ticket issuance.
