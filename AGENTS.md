# Gatepass contributor guide

Gatepass helps student clubs reconcile UPI event fees, issue signed QR tickets and check people in offline. [Stage 1 decisions](evidence/01-understand.md#decisions) govern product scope and storage. Read [the plan](evidence/02-plan.md) before changing a contract. If they conflict, stop and ask. Tier 1 must work without certificates or the treasurer report.

## Repo map

- `apps/web` — mobile-first Next.js App Router on Vercel. Owns browser I/O, Tailwind, shadcn/ui, Supabase access, server-only signing and the offline PWA.
- `packages/reconcile` — browser-compatible statement decoders and pure matching decisions. Read [the local rules](packages/reconcile/AGENTS.md).
- `packages/tickets` — Ed25519 signing and public verification with separate entry points. The private key lives only in a server environment variable.
- `tests` — workspace smoke checks. Co-locate unit tests in the packages. `e2e` holds Playwright flows.
- `evidence` — lifecycle records and effort ledger. `.github/workflows/ci.yml` checks Windows and Linux.

## Commands from the repository root

Use Node.js 24 and pnpm 11.12.0. On Windows PowerShell use `pnpm.cmd` if script execution is restricted. The commands work unchanged in a Linux shell with pnpm installed.

| Task | Command |
| --- | --- |
| Install from the committed lockfile | `pnpm install --frozen-lockfile` |
| Update the lockfile after an intentional dependency change | `pnpm install` |
| Start Next.js | `pnpm dev` |
| Unit and property tests | `pnpm test` |
| Reconciliation coverage (95% line threshold) | `pnpm coverage` |
| Regenerate synthetic samples from the seeded script | `pnpm fixtures` |
| Lint | `pnpm lint` |
| Strict type check | `pnpm typecheck` |
| Install browser once when browser tests exist | `pnpm exec playwright install chromium` |
| End to end, with the dev server running in another terminal | `pnpm e2e` |

The reconciliation milestone has no app routes yet. Playwright allows an empty suite until the first browser spec lands. Remove that allowance then. Do not report an empty suite as verified product behaviour.

## Engineering and privacy rules

- Use strict TypeScript, narrow unknown inputs, handle status unions exhaustively and keep cross-package dependencies explicit. Keep scripts portable without Bash or PowerShell syntax. Update the pnpm lockfile with dependency changes.
- Keep `packages/reconcile` pure. No I/O, filesystem, network, storage, environment, random IDs, implicit locale or clock reads, including Date.now(). Inject every dependency as data. Return decisions, never side effects.
- **Privacy rule — never send statement or screenshot contents to any server or log.** Raw financial evidence stays in browser memory, including on errors. No third-party processing, caches or analytics. Use the [storage allowlist](evidence/01-understand.md#privacy-constraints). The claimed UTR comes from registration only. Hash matched RRNs in the browser with SHA-256 and the stable per-event salt.
- Use only synthetic fixtures, QR samples and screenshots. Keep tokens, private keys, real exports and personal data out of Git and CI output. Scope database access to the event owner. Never place privileged credentials in client code.
- Treat money as integer paise and references as strings. GROUP_CANDIDATE always needs an explicit treasurer decision and a nonblank note on approval or rejection. Unclaimed credits stay local.
- Keep each PR focused on one milestone. Include the checks run, outstanding risks and synthetic evidence. Do not claim results for unexecuted checks.

## Definition of done

- Strict types pass, lint is clean and the frozen install and tests pass.
- Add tests for the change, including relevant failure, privacy and regression cases. Run affected Playwright flows when present.
- Review changed files for sensitive data. Update AGENTS.md whenever commands change and keep the evidence accurate.
