# Gatepass · 02 Plan

[01 Understand](01-understand.md#decisions) governs scope and storage. This is a design and acceptance plan. Only workspace tooling, CI configuration and a placeholder test belong to Stage 2. The bank profiles below are synthetic targets awaiting fixtures from the project owner.

## What must work on event day

An organiser imports registrations, checks credits on their device, resolves exceptions and issues signed QR tickets. A volunteer with a prepared phone must be able to verify and record admission with no connection. The club can run this entire flow without certificates or a report. All fees are INR. Gatepass does not collect payments or build forms.

## Architecture

```mermaid
flowchart TB
  subgraph Web["apps/web · mobile-first Next.js App Router"]
    Desk["Organiser browser · Tailwind and shadcn/ui"]
    Door["Door PWA · service worker and IndexedDB"]
  end
  Desk --> Core["packages/reconcile · pure TypeScript in browser"]
  Core --> Desk
  Door --> Verify["packages/tickets · public Ed25519 verifier"]
  Desk -->|Magic link| Auth["Supabase Auth"]
  Desk -->|Event records and permitted results| Routes["Vercel · Next.js server routes"]
  Auth -->|Organiser session| Routes
  Routes --> Sign["packages/tickets · server signer"]
  Sign -->|Signed QR payload| Desk
  Routes -->|Scoped queries and atomic writes| DB[("Supabase Postgres · RLS")]
  Routes -->|Prepare event and public key| Door
  Door -->|Sync when online| Routes
  Routes -.-> Cert["Optional certificates · pdf-lib and /verify/id"]
  Desk -.-> Report["Optional treasurer report"]
```

One pnpm workspace, strict TypeScript throughout. The web app owns file reads, clocks, storage and network calls. The reconciliation library accepts values and returns values. The ticket package exposes separate signing and verification entry points. The server alone reads the Ed25519 private key from a non-public environment variable.

## Data flow and privacy boundary

```mermaid
flowchart LR
  subgraph Local["Treasurer browser · volatile memory"]
    Files["Statement CSV or XLSX"] --> Rows["Rows, raw RRNs, narration, names, VPAs, accounts, balances"]
    Photos["Payment screenshots"] --> Review["Local human review"]
    Rows --> Match["Parse and reconcile"]
    Match --> Review
    Match --> Unused["Unclaimed credits, unrelated rows, candidates and diagnostics"]
    Forms["Registration export"] --> Claims["Registration fields only"]
    Claims --> Match
    Review --> Project["Allowlist result fields and hash matched RRN here"]
  end
  subgraph Remote["Server and database"]
    Registrations["Registration ID, name, email, phone, claimed UTR"]
    Results["Registration ID, status, received paise, optional note, salted RRN hash"]
    Event["Owner, event metadata, fees and event salt"]
    Ops["Check-ins and optional certificate records"]
  end
  Claims --> Registrations
  Project --> Results
  Event --> Match
  Results -->|Prior decisions and hashes| Match
  Phone["Phone IndexedDB · admission data only"] -->|Scan sync| Ops
```

- Only the arrows crossing into the server represent permitted writes. Event metadata comes from organiser setup. Import the claimed UTR exclusively from the form. Never copy a bank RRN into a missing claim. An unclaimed credit has no registration and no server record.
- Process screenshots and statements entirely in browser memory. No uploads, server actions with raw files, external OCR, raw exports into IndexedDB, service-worker caching, analytics, logs, exception payloads or support attachments. Discard working data on reset or close. Reviewing raw evidence later requires reopening the source.
- Use a field allowlist on both sides. Use non-financial decision notes such as “Group confirmed by organiser”. Reject blank required notes and prevent pasting payment details into them. Return reason codes and row positions locally, never raw cells in errors.
- Generate one random 32-byte salt per event at creation. Keep it stable. In the browser compute SHA-256 over the fixed-length salt bytes followed by the 12 ASCII digits of the normalised bank RRN. Compare only within the event. Pass precomputed fingerprints into the pure matcher. A hash enables reuse checks and is sensitive data, not proof of payment or anonymity.

## Supabase data model

Proposed tables below. UUIDs are opaque identifiers. Columns are required unless marked nullable. Monetary values are non-negative integer paise. Use Postgres bigint with an application safe-integer bound. Use timestamptz for instants.

| Table | Columns and keys |
| --- | --- |
| events | id uuid PK, owner_id uuid FK to auth.users.id, title text, starts_at timestamptz, time_zone text, default_fee_paise bigint, rrn_salt bytea unique with length 32. Index owner_id. |
| registrations | id uuid PK, event_id uuid FK to events.id, name text, email text, phone text, claimed_utr text nullable. Unique (event_id, id). Allow repeated claims so they can be investigated. |
| match_results | registration_id uuid PK and FK to registrations.id, status match_status, amount_received_paise bigint nullable, override_note text nullable, matched_rrn_hash bytea nullable with length 32 when present. Index matched_rrn_hash. Derive the event from the registration. |
| check_ins | registration_id uuid PK and FK to registrations.id, scan_id uuid unique for retries, scanned_at timestamptz, accepted_at timestamptz set by server, device_label text. One winning record per registration. |
| certificates (Tier 2 only) | id uuid PK randomly generated for public lookup, registration_id uuid unique FK to check_ins.registration_id, issued_at timestamptz, revoked_at timestamptz nullable. No stored PDF required. |

Use the nine statuses below for the result contract. Exclude UNCLAIMED_CREDIT from stored registration rows. An absent result means the registration has not been evaluated. An unresolved claim has no new allocated amount or matched hash. Require both fields for MATCHED. A later conflict can preserve the previous allocation as disputed under AMBIGUOUS, excluded from new tickets and confirmed totals until reviewed. Preserve its hash to prevent reuse. Never store candidate transaction IDs, raw evidence, suggested groups or extra bank fields.

**Ownership and row-level security (RLS)**

1. Enable RLS on every application table and deny anonymous table access. Authenticate organisers with Supabase email magic links. The event owner acts as treasurer in v1. No shared organiser membership is assumed.
2. For authenticated users, event SELECT and DELETE require owner_id = auth.uid(). INSERT requires the same WITH CHECK predicate. UPDATE requires both USING and WITH CHECK. Make owner, salt and IDs immutable.
3. For registrations require an owned event via event_id. For results and check-ins join registration_id through registrations to its owned event. For certificates follow the check-in to that registration. Apply the corresponding ownership predicate to reads and existing rows and check the new parent on writes. Forbid reparenting. Deny operations without a policy or grant.
4. Grant direct organiser reads on owned rows. Route sensitive mutations through narrowly scoped database functions with explicit owner checks, fixed search paths, validated parameters and restricted execute grants. Revoke direct client writes to results, check-ins and certificates. Lock the event during result commits, recheck existing event hashes and decide the entire batch atomically. Do not expose a service key to the client. [Supabase RLS guidance](https://supabase.com/docs/guides/database/postgres/row-level-security)
5. A volunteer gets an organiser-authorised, expiring event-scoped scan session on a prepared device. A dedicated server endpoint verifies that scope, ticket and current eligibility before calling a restricted check-in operation. No general table access or organiser session on the volunteer phone. Return only admission status and winner time/device. Public certificate verification uses a separate server lookup by opaque ID, returning only event title, validity and issue date. Never expose an anonymous roster.

## Parser contract

| Type | Contract |
| --- | --- |
| StatementFile | Immutable in-memory bytes (Uint8Array), format hint, optional selected worksheet, explicit column mapping and date convention. The caller reads the file. No paths, file handles or device clock. |
| StatementParser | Stable parser ID, `detect(file) -> confidence` in [0, 1] and `parse(file) -> Transaction[]`. Both deterministic and synchronous over StatementFile. On invalid input raise a typed parse error with code and row/column position only. Never return a silently truncated success. |
| Transaction | Local source ID and row number, booking date (YYYY-MM-DD), optional value date and local time, direction CREDIT or DEBIT, amountPaise (positive safe integer), kind PAYMENT, REFUND, REVERSAL or OTHER, state POSTED, PENDING or FAILED, optional rrn and originalRrn (12-digit strings), optional payerName and vpa, narration text. All fields remain local. |

**Selection.** Validate container and headers first. Score 1 for one complete recognised bank signature, 0.5 for a plausible but incomplete layout and 0 for incompatible data. Auto-select only a unique 1. Show the header preview and ask for a mapping on ties, unknown layouts or missing fields. Never break ties by parser registration order. Require the organiser to confirm receiving account, date coverage and applicable fee before clearing claims.

| v1 input | Planned interpretation on synthetic samples |
| --- | --- |
| Generic CSV | User maps date, reference or narration, debit/credit columns or signed amount with direction, optional value date and payer. Preview polarity and date format. Exclude balance columns. |
| SBI CSV | Target transaction date, value date, description, reference and debit/credit columns. Extract UPI segments only from identified fields. |
| HDFC CSV | Target date, narration, cheque/reference, withdrawal and deposit fields. Check the dedicated reference against narration when both are present. |
| Federal Bank CSV | Target transaction date, particulars, reference, withdrawal/deposit or amount with CR/DR. Require unambiguous direction. |
| Excel .xlsx | Use [SheetJS in-memory read](https://docs.sheetjs.com/docs/api/parse-options/) for the user-selected worksheet. Feed cells into the same bank profiles or user mapping. Reject formulas in required fields, ambiguous serial dates and references with lost digits. |

Handle UTF-8 BOM, quoted delimiters, embedded newlines, line endings, blank rows and header offsets. Parse Indian grouping and at most two decimal places with exact decimal-to-paise conversion. Reject malformed or unsafe values, mixed direction and balance-only rows. Require explicit date interpretation when ambiguous. Keep references as text. Never guess a missing digit or treat an arbitrary number in narration as the RRN.

The project owner will generate **synthetic fixtures only**. These profiles are hypotheses until those fixtures establish precise header signatures. Never commit real statements. PDF statements are excluded because of layout, password and extraction issues. A future local PDF adapter can supply the same Transaction array through StatementParser without changing the matcher. Certificate PDF generation is independent.

## Matching contract

The engine consumes the complete event batch at once. No first-row wins. These are proposed decision rules for validation with treasurers.

| Input or output | Shape |
| --- | --- |
| Registration input | id, eventId, submitted name, optional claimedUtr, expectedPaise from the confirmed event fee or an explicit session-only tier choice. Optional locally supplied duplicate-person and receipt-conflict flags. No inferred identity merge. |
| Statement input | Readonly Transaction array with a local row-to-fingerprint map, confirmed account and coverage flags, event date window and explicit date convention. No implicit current date. |
| Context input | Prior event results keyed by registration ID and hash, explicit corrections, optional treasurer-selected group membership and confirmed links for adjustments. All stable IDs supplied by the caller. |
| RegistrationDecision | registrationId, exactly one status other than UNCLAIMED_CREDIT, reason codes, candidate row IDs, optional group proposal, allocated paise and matched hash when applicable. Local diagnostics are never serialised to the server. |
| GroupProposal | Sorted registration IDs, one local transaction ID, proposed paise per member and explanation with total, difference and evidence. No allocation yet. |
| MatchBatch output | One RegistrationDecision per registration, separate credit findings (local row ID, UNCLAIMED_CREDIT, reason), proposed groups, confirmed allocations and local diagnostics. A blocked import returns a separate validation failure and writes nothing. |

### Status enum and precedence

Normalise a claimed UTR by removing whitespace only. Accept exactly 12 ASCII digits including leading zeroes. Compare names after Unicode NFC, trimming, collapsing whitespace and case folding. Use only posted credits for the confirmed account. Identify reversals from explicit links or a reviewed association, never amount proximity. Collapse only proven repeated imports of the same source row. Treat distinct indistinguishable rows as competing evidence.

Reject unreadable or incomplete imports before matching. With uncertain coverage, label affected registrations AMBIGUOUS and leave prior stored decisions intact pending review. Evaluate each event against its prior allocations before new claims. Replaying the same approved allocation is idempotent. Hold changed evidence for review. Evaluate proposals on the full set before assigning any row.

Apply the first applicable rule in the following order. Rule 9 runs separately on transactions. The status enum has nine distinct values. AMBIGUOUS appears at different points in the example flows but has one definition.

| Order | Status | Condition and tie-break |
| --- | --- | --- |
| 1 | NO_UTR_PROVIDED | No digits or other content after trimming, with no explicit group proposal. Never fill from a name or screenshot. A nonempty invalid value goes to rule 2. |
| 2 | AMBIGUOUS | Invalid or partial reference, uncertain coverage, fee or recipient, competing bank rows, conflicting evidence, unresolved reversal, pending payment, disputed prior result, declared split, flagged identity conflict, rejected or overlapping group proposals. Keep all plausible rows for review. Never guess. |
| 3 | GROUP_CANDIDATE | Two or more registrations explicitly proposed together for one eligible unallocated credit, or one shared complete claim with one such credit equal to the sum of all claimants’ fees. Require one coherent group, no competing evidence. An explicitly selected group may have a shortfall or excess, which must be resolved before approval. Never infer groups from amounts alone. |
| 4 | DUPLICATE_UTR | A full reference is claimed by multiple registrations outside rule 3, or its event hash is already allocated to another registration. Flag every unresolved claimant. Protect prior approved allocations and flag new reuse. No priority by arrival time. |
| 5 | UTR_NOT_FOUND | A single valid reference has no posted credit in confirmed coverage and no pending or conflicting evidence. A failed-only transfer qualifies. Same-value credits with other references do not count. |
| 6 | AMOUNT_MISMATCH | One eligible credit exists but received paise differ from the applicable fee, including a confirmed linked refund. Show shortfall or excess locally. Amount takes priority over a name warning. |
| 7 | NAME_MISMATCH_WARNING | One exact reference and amount, but a present payer name differs from the registrant. Require review before ticketing. Missing payer name alone does not trigger this status. |
| 8 | MATCHED | One uncontested, unallocated posted credit with exact full reference and fee, no prior blocker or name warning. Also the final result of an explicitly approved allocation. Only this status permits a ticket. |
| 9 | UNCLAIMED_CREDIT | Browser-only finding for each distinct posted incoming payment with no allocation or pending claim. Exclude debits, adjustments, failed/pending rows and rows already under review. Never count it as event income. |

**Ties and decisions.** Sort stable IDs solely for display. Do not use time, form order, contact details or resemblance of names to resolve a tie. A shared reference already spent on a different allocation cannot form a new group. A proposed group is never an automatic match. An explicit group without a member UTR requires a treasurer-selected credit. Conflicting supplied references trigger review.

**Manual resolution.** Show registrations, transaction and reasoning together in the browser. Require a nonblank note for either approval or rejection. Approval requires a confirmed allocation with positive shares summing to the credit and all fee differences resolved. Commit all members as MATCHED atomically with the same hash and their individual shares. A rejection leaves affected members AMBIGUOUS with the rejection note and no new allocation. Suppress identical rejected proposals until explicit reconsideration. A named reviewer action with a note is also required to clear a name warning. Never persist the bank row or copy raw references into notes.

**Accounting invariant.** Each credit belongs to at most one allocation. An automatic allocation has exactly one registration. A manually approved group is one allocation with several shares. Count the shares once, never the full credit per member. A database uniqueness constraint on the hash alone would make authorised groups impossible. Under an event lock, compare proposed hashes to all existing allocations and reject conflicting writes or stale concurrent reviews. Reimporting the same allocation cannot increase receipts. Keep split payments under review in v1 because a single stored hash cannot represent multiple credits safely.

**Example.** Three people claim one ₹600 credit and each owes ₹200. The browser displays one proposal with three registration IDs and the matching row. Before approval there are three GROUP_CANDIDATE statuses and zero confirmed paise. After a noted approval, each registration has 20,000 paise and the same event-scoped hash. The report counts 60,000 paise. A fourth claim on a later import is DUPLICATE_UTR. No statement row was stored.

### Stage 1 traceability

Cases follow the order of the [30 source rows](01-understand.md#reconciliation-edge-cases). Assume an otherwise valid full claim, a single uncontested ₹200 credit and a ₹200 fee unless specified. “Blocked” is an import error before matching, never a tenth status.

| # | Source case | Expected outcome |
| --- | --- | --- |
| 01 | Two claims for one UTR | DUPLICATE_UTR for both if one seat was paid. An evidenced multi-seat claim follows 13. |
| 02 | Same person twice | DUPLICATE_UTR for the same claim. AMBIGUOUS if flagged as a possible correction with different references. |
| 03 | Spaces in reference | MATCHED after stripping spaces and retaining leading zeroes. |
| 04 | Nine-digit prefix | AMBIGUOUS even with one prefix candidate. |
| 05 | Missing, mistyped or damaged | NO_UTR_PROVIDED if blank, AMBIGUOUS if malformed, UTR_NOT_FOUND for a valid but absent number. |
| 06 | Different payer name | NAME_MISMATCH_WARNING. |
| 07 | Same name or shared family contact | MATCHED independently for distinct verified claims. Identity overlap alone never merges people. |
| 08 | Reused, edited, missing or unreadable screenshot | UTR_NOT_FOUND without a bank credit. MATCHED on independent valid evidence if no conflict. A reported conflict follows 09. |
| 09 | Receipt disagrees with form | AMBIGUOUS when a discrepancy is flagged during local review. |
| 10 | ₹150 partial payment | AMOUNT_MISMATCH, ₹50 short. |
| 11 | ₹250 overpayment | AMOUNT_MISMATCH, ₹50 excess. |
| 12 | Two ₹100 credits | AMOUNT_MISMATCH for the single claimed credit and UNCLAIMED_CREDIT for the other. A declared split is AMBIGUOUS. |
| 13 | ₹600 for three seats | GROUP_CANDIDATE for all three. Only a noted approval can produce MATCHED. |
| 14 | Two full payments for one seat | MATCHED for the claimed credit and UNCLAIMED_CREDIT for the extra. Competing claims for the same seat are AMBIGUOUS. |
| 15 | Equal amounts seconds apart | MATCHED by distinct full references. AMBIGUOUS if the same RRN identifies competing credits. |
| 16 | Price tiers | MATCHED against confirmed applicable fee, AMOUNT_MISMATCH if different, AMBIGUOUS if the applicable tier is unknown. |
| 17 | Registration without credit | UTR_NOT_FOUND in confirmed coverage with valid reference. |
| 18 | Credit without registration | UNCLAIMED_CREDIT locally, pending investigation. |
| 19 | Refund or reversal | AMBIGUOUS until linked. AMOUNT_MISMATCH when confirmed net is below fee. Reopen a previous match before issuing further tickets. |
| 20 | Unrelated equal debit | MATCHED on the valid credit. Ignore the unrelated debit. |
| 21 | Day before statement range | AMBIGUOUS until range extended, then MATCHED if confirmed. |
| 22 | Midnight, value date or delayed posting | AMBIGUOUS if coverage or eligibility is unclear. MATCHED on confirmed dates and credit. |
| 23 | Pending, failed or retried | AMBIGUOUS while pending, UTR_NOT_FOUND for failed-only, MATCHED for a confirmed retry with its own claim. |
| 24 | Other receiving account | AMBIGUOUS until destination is checked. UTR_NOT_FOUND if payment went elsewhere and no event credit exists. |
| 25 | Another bank format | Blocked until fields are reliably mapped. MATCHED on a valid mapped row. |
| 26 | Truncated narration or several numbers | AMBIGUOUS when no definitive RRN can be extracted from a plausible row. |
| 27 | Overlapping exports | MATCHED once for a proven repeat. AMBIGUOUS for indistinguishable rows without proof. |
| 28 | Repeated RRN on distinct bank rows | AMBIGUOUS for conflicting credits. Explicit reversals follow 19. |
| 29 | Missing pages, filters or malformed amounts | Blocked when incomplete or invalid. AMBIGUOUS for a specific claim with uncertain range after a valid import. |
| 30 | Later statement changes a decision | AMBIGUOUS for disputed prior evidence, DUPLICATE_UTR for an additional claimant against an intact allocation. Review adjustments under 19. |

## Tickets, offline admission and optional outputs

- **Issue.** Recheck event ownership and MATCHED on the server. Sign a versioned, canonical UTF-8 payload with event ID, registration ID and validity window using Ed25519 via @noble/ed25519. No contact or financial details in the QR. Private key only in a server environment variable. No public-prefixed secret, database key or separate ticket table. Test with [RFC 8032 vectors](https://www.rfc-editor.org/rfc/rfc8032#section-7.1).
- **Prepare while online.** Install the mobile PWA, provision a device label and scoped authorisation, cache only the scanner shell, trusted public key, event settings, eligible opaque registration IDs and current accepted scans. Verify readiness before doors open. Never cache the organiser import screen or its responses. Refresh eligibility before going offline.
- **Scan.** Check version, exact event, signature, validity and eligibility locally. An atomic IndexedDB insert keyed by event and registration records a stable scan UUID, scan time and device label before displaying provisional success. Repeat local scans show the original winner. Reject malformed, expired, wrong-event and invalid QR codes. Without preparation, show an explicit unavailable state.
- **Reconnect.** Submit queued scans with their signed tickets, recheck authorisation and signature, and confirm eligibility server-side. Retry the same scan ID safely after lost responses. The first valid insert to commit wins. Return the existing record on a competing insert. Replace provisional results with the winner and display `already checked in at HH:MM by <device>` using the winning scan time in the event’s time zone. Reauthorise expired sessions before retrying.
- **Offline limitation.** Two disconnected phones cannot see each other’s queues or new revocations. Both may provisionally admit someone. “First” means first accepted by the server across devices, not earliest claimed device time. A later sync cannot undo physical entry. Flag rejected provisional scans for the organiser.
- **Optional certificates.** Only a confirmed check-in permits issuance. Generate with pdf-lib and include `/verify/<id>`. Check the public projection for issued, revoked and unknown records. Never issue on a provisional scan.
- **Optional report.** Sum confirmed allocated shares in paise, count unresolved registrations separately and distinguish checked-in from merely paid. Never reconstruct private transactions. Unclaimed credits exist only in the current local review.

## PR milestones, dependencies and effort

Each row is a separate proposed PR and Codex task. Use the coding model available for the project with the recommended reasoning effort below. The ledger records actual choices. Parallel work starts only after the listed dependencies merge. Agree on shared contracts in A before branching.

| PR | Deliverable and acceptance boundary | Depends on | Parallel with | Effort and reason |
| --- | --- | --- | --- | --- |
| P | Plan, agent guides, empty workspaces, lockfile and CI smoke test | Stage 1 | None | Medium — align the contracts with the privacy rules. |
| A | Tier 1 contracts, synthetic sample conventions, web shell with Tailwind and shadcn/ui | P | None | Medium — freeze shared interfaces before splitting work. |
| B | Supabase magic links, owner-only events, registrations, results and RLS isolation tests | A | C, D, E | High — cross-event isolation and restricted writes matter. |
| C | Generic CSV mapping and SheetJS worksheet adapter with synthetic golden tests | A | B, D, E | High — prevent lossy identifiers and money conversion. |
| C1 | SBI CSV detector, field mapping and golden tests | C, owner fixtures | C2, C3, F | Medium — confirm the two date columns and UPI narration. |
| C2 | HDFC CSV detector, field mapping and golden tests | C, owner fixtures | C1, C3, F | Medium — distinguish bank references from UPI RRNs. |
| C3 | Federal Bank CSV detector, field mapping and golden tests | C, owner fixtures | C1, C2, F | Medium — validate both direction conventions. |
| D | Pure matching decisions, group proposals, all 30 cases and property tests | A | B, C, E | High — resolve competing claims deterministically. |
| E | Ed25519 signing and verification package, payload and vector tests | A | B, C, D | High — preserve signing boundaries across runtimes. |
| F | Registration import, preview, validation and event fee selection | B | C1–C3, I | Medium — persist only submitted fields. |
| G1 | Browser-only statement preview, local matching and review queue | F, C1–C3, D | G2, I | High — keep financial evidence off the network. |
| G2 | Event-scoped hash reuse checks and atomic result writes with database tests | B, D | G1, I | High — handle races and group allocation integrity. |
| G3 | Connect review actions, mandatory notes, approval and rejection to result writes | G1, G2 | I | High — preserve decisions on reload without retaining bank rows. |
| H | Server-issued signed QR and ticket access for cleared registrations | G3, E | I | High — ensure issuance agrees with current eligibility. |
| I | Door PWA, scoped device preparation, local verification and durable queue | B, E | F, G1–G3, H | High — test offline startup and repeated scans. |
| J | Sync endpoint, first-winner conflict handling and multi-device Playwright tests | H, I | None | High — retries and races must converge. |
| K | Tier 1 release gate, mobile rehearsal, privacy checks and Vercel preview | J | None | High — verify the whole event path on a phone. |
| T2-R | Optional treasurer report from existing allocations and attendance | K passed | T2-C | Medium — avoid counting group totals twice. |
| T2-C | Optional certificate table, checked-in issuance, pdf-lib and public verification | K passed | T2-R | High — handle eligibility, revocation and public privacy. |
| L | Release notes, operating instructions and final deployment checks | K plus retained optional PRs | None | Low — assemble verified evidence and document limitations. |

Tier 1 consists of A–K. Its schema, tests and release gate have no dependency on Tier 2. Start T2-R and T2-C only after K passes. Put every optional migration, route, link and test in its own feature PR. If time gets tight, drop T2-C first, then T2-R. L can ship directly from K.

## Test and release plan

| Layer | Planned checks and pass criteria |
| --- | --- |
| Vitest unit | Table-drive cases 01–30, every decision priority and ties, 12-digit normalisation, paise bounds, amount/name precedence, explicit group decisions with required notes, later disputes and repeated imports. Use fixed values and frozen inputs. |
| fast-check properties | Generate permutations, reference collisions, split amounts, near timestamps and repeated batches. One decision per registration. No automatic reuse. Each credit funds at most one allocation. Every approved group conserves paise. No automatic group approval. No debit becomes a receipt. Unclaimed and allocated credits are disjoint. Same inputs and permutations yield the same decisions by ID. Record failing seed and shrink path. |
| Parser golden files | Compare exact canonical rows or typed diagnostics for synthetic generic CSV, XLSX, SBI, HDFC and Federal exports. Cover header ties, wrong bank, date ambiguity, lost zeroes, quoted delimiters, CR/DR, malformed money, password-protected or invalid workbook, PDF refusal and cross-format parity. |
| Ticket package | Known-answer vectors, malformed payloads, byte changes, wrong event/key, validity boundaries, missing secret, public client bundle without signing material. |
| Database integration | Two unrelated owners and an anonymous client. Test reads, inserts, updates, parent swaps, deletes and restricted functions. Race two approvals against one hash. Reuse across imports is flagged within an event. Different event salts yield different hashes. Confirm no partial group writes. |
| Playwright organiser | Import synthetic registrations and CSV/XLSX, review exceptions, reject and approve separate groups with notes, reload, issue only eligible tickets. Inspect requests, telemetry, logs and browser stores for synthetic sentinel data from statements and screenshots, including failure paths. |
| Playwright door | Prepare two phone contexts, go offline, reload, verify valid and altered QR, scan twice locally, reconnect in reverse order, interrupt and retry sync. Verify one server winner and exact conflict message. Rehearse camera and airplane mode on physical phones before K. |
| Optional E2E | Refuse certificates before confirmed check-in. Verify public and revoked links without exposing contacts. Check group shares and disputed results in report totals. Tier 1 must still pass with both optional PRs absent. |

Current CI runs frozen install, lint, strict typecheck and Vitest on Windows and Linux. The scaffold test checks workspace metadata only. Add domain tests with each PR and a browser CI job when the first user flow exists. K requires those checks, owner isolation, privacy inspection and the offline rehearsal to pass. Retain synthetic evidence and label unexecuted checks explicitly.

## Stage 2 verification record

Local checks ran on Windows with Node.js 24.11.1 and pnpm 11.12.0. The initial registry download timed out. A retry with a longer timeout completed, and the frozen install reused the lockfile.

| Check | Observed result |
| --- | --- |
| `pnpm install --frozen-lockfile` | Passed for the root and three workspaces. |
| `pnpm lint` and `pnpm typecheck` | Passed after replacing a deprecated Biome setting. |
| `pnpm test` | One Vitest workspace placeholder passed. No domain logic exists yet. |
| `pnpm dev --help` and `pnpm e2e` | Next.js CLI resolved. Playwright had zero specs. No app or browser behaviour was tested. |
| Document and workflow checks | Counted 30 case mappings and nine distinct statuses. Checked local links, both Mermaid blocks, workflow YAML, OS matrix, pnpm version and command order. |

The workspace had no Git repository or remote. Linux and hosted GitHub Actions results remain unverified.
