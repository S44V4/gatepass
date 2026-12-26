# Gatepass · 01 Understand

**Research status** — This document captures the project brief and questions for field interviews. No treasurer interviews or reviews of real statements have taken place yet. All amounts and references below are illustrative.

## Problem statement

For some Indian student clubs, payment gateway onboarding requires paperwork the club lacks, or fees make small events harder to fund. The brief cites a fee of roughly 2% as an example. The club instead asks attendees to pay a member directly through UPI and submit a Google Form.

The treasurer must answer two questions before tickets go out. Which registrations have a corresponding credit in the receiving account? Which incoming payments still need an explanation? A screenshot can be edited, and two people can submit the same genuine receipt. Meanwhile, a member’s personal statement mixes event fees with unrelated transactions.

One mistaken match can admit the wrong person, leave a paying attendee stranded at the door and overstate event income. Gatepass needs to help the treasurer distinguish confirmed receipts from unresolved claims while keeping private banking details away from the rest of the team.

## Target users and jobs to be done

| User | When | What I need to accomplish |
| --- | --- | --- |
| Treasurer | Registration closes or someone disputes a payment | Account for each event credit once, identify missing evidence and explain discrepancies without sharing my statement. |
| Event lead | Tickets go out and the event closes | Know which registrations are cleared, coordinate exceptions and reconcile attendance, certificates and the final accounts. |
| Door volunteer | A queue forms at check-in | Check whether a ticket is valid and already used, then refer disputes to the treasurer without opening payment records. |
| Attendee | I pay, arrive and later request my certificate | Know whether my payment was recognised, correct a mistake without paying twice, receive my ticket and get credit for attending. |

## Current manual workflow

This is the working account from the brief. The interviews should establish where clubs differ.

1. **Publish the fee, UPI address and form.** An outdated QR code or fee forwarded in a group chat can send money to the wrong account or for the wrong amount.
2. **Pay by UPI and capture the receipt.** A pending screen or payer-side debit can be mistaken for a completed credit.
3. **Submit name, email, phone, UPI reference and screenshot.** The attendee can mistype a reference, use the app’s internal ID, submit twice or reuse someone else’s receipt.
4. **Export form responses and the receiving account’s statement.** A narrow date range omits early payments. Sharing the entire statement exposes unrelated personal transactions.
5. **Search the statement for each claim.** Similar amounts, unfamiliar narrations and different payer names can make the wrong row look convincing.
6. **Check the remaining credits and follow up.** A payment without a form is easy to miss. A treasurer checking only registrations may never see it.
7. **Mark cleared registrations and send tickets.** Duplicate spreadsheet rows or a stale copy can generate two tickets for one payment or omit a paid attendee.
8. **Check tickets at the door.** Volunteers using separate lists can admit a reused ticket or turn away someone whose dispute was resolved late.
9. **Issue certificates from attendance records.** Using the payment list instead can include absentees and miss people checked in manually.
10. **Close the accounts.** Counting form rows or gross receipts can double-count shared payments, include personal transfers or overlook refunds.

## Domain glossary

| Term | Meaning for Gatepass |
| --- | --- |
| UPI | Unified Payments Interface, the system used here to transfer money between bank accounts. [NPCI UPI FAQ](https://www.npci.org.in/what-we-do/upi/faqs) |
| VPA | Virtual Payment Address, also called a UPI ID. It identifies a payment destination, for example `clubmember@bank`. [NPCI BHIM](https://www.npci.org.in/product/bhim) |
| UTR / RRN | UTR means Unique Transaction Reference. In this form, “UPI UTR” means the **12-digit** Retrieval Reference Number (RRN). Preserve leading zeroes. An app’s order ID may be different. [NPCI circular OC-107](https://www.npci.org.in/uploads/OC_107_Change_in_nomenclature_of_Retrieval_Reference_number_RRN_in_UPI_to_avoid_duplicates_7601a042b7.pdf) |
| Statement narration | The description beside a bank entry. An illustrative layout is `UPI/CR/<RRN>/<NAME>/<BANK>/<VPA>`. Another export may put the reference in its own column and show only the payer in the description. Confirm the layout with each bank sample. |
| Credit / debit | From the receiving account’s perspective, a credit (CR) adds money and a debit (DR) removes it. A payer’s debit alone cannot establish receipt. |
| Value date | The date a bank treats a transaction as effective for balance or interest purposes. It can differ from the date the entry appears in the account and from the time on the receipt. |
| Reconciliation | Comparing registrations and bank entries in both directions, identifying which receipts cover which fees and accounting for unresolved differences. |

## Reconciliation edge cases

The examples use a ₹200 fee. The last column describes what needs checking before a treasurer can clear a registration. The [decisions](#decisions) below set Gatepass policy. Other expectations remain open for interviews.

### References, identity and evidence

| Case | What needs checking |
| --- | --- |
| Two registrations claim the same UTR | Flag both claims together. Submission order cannot establish ownership. Check for an agreed group payment before allocating the credit. |
| One person registers twice | Distinguish a form correction from two intended seats or a second payment. Shared contact details alone cannot settle this. |
| Reference contains spaces | `0123 4567 8901` and `012345678901` represent the same digits. Preserve the first zero when comparing them. |
| Only a nine-digit prefix is supplied | Even one apparent match in this export may be coincidental. Ask for the complete reference. |
| Missing, mistyped or damaged reference | Check for an app order ID, transposed digits, a lost leading zero or spreadsheet rounding. Never invent missing digits. |
| Different payer and attendee names | A parent or friend may have paid. Check the complete reference, receiving account, amount and competing claims. |
| Same name or shared family contact | Distinct attendees may look identical in a spreadsheet. Check each registration and its evidence separately. |
| Reused, edited, missing or unreadable screenshot | A convincing image cannot establish a credit. A poor image alone cannot invalidate a genuine bank entry. |
| Receipt and form disagree | Check which reference, amount and recipient the attendee intended. Do not silently choose whichever produces a match. |

### Money and allocation

| Case | What needs checking |
| --- | --- |
| Partial payment | ₹150 leaves ₹50 outstanding. Confirm any concession or later top-up. |
| Overpayment | ₹250 leaves ₹50 to explain. Check the fee and refund policy before closing the account. |
| Split payment | Two ₹100 credits might cover one seat. Establish who made both payments and whether either is already allocated. |
| Group payment | A ₹600 credit for three ₹200 seats is a `GROUP_CANDIDATE` even though the total is exact. The treasurer must approve or reject it with a note. Count an approved credit only once. |
| Two full payments for one registration | Check for a retry or an extra seat. Keep any excess visible until resolved. |
| Two equal payments seconds apart | Neither amount nor timestamp distinguishes them. Check each full reference independently. |
| Different fee tiers | Confirm which price applied when the person registered, including concessions and early registration discounts. |
| Registration without a credit | Check the destination, payment state and export coverage before requesting another payment. |
| Credit without a registration | Check for a missing form, a different event or a personal transfer. Exclude unexplained credits from confirmed event income. |
| Refund, reversal or partial refund | Relate the adjustment to the original receipt, even if the reference changed. Check the net amount and revisit any ticket already issued. |
| Unrelated debit for the same amount | A matching amount does not establish a refund. Confirm the connection before reducing event income. |

### Dates, account coverage and statement quality

| Case | What needs checking |
| --- | --- |
| Payment one day before the statement range | A 30 June payment will be absent from a July-only export. Obtain coverage for the earlier day before concluding payment is missing. |
| Late posting, midnight boundary or different value date | Check neighbouring dates and the meaning of each date column. Distinguish a late entry from a missed registration deadline. |
| Pending, failed or retried transfer | Look for an actual credit and any later reversal. Check each retry separately. |
| Different receiving account | A genuine receipt may belong to another member or an old QR code. Confirm who received the money. |
| Different bank format | Check column names, separators, field order and credit/debit conventions. An unreadable layout cannot justify marking everyone unpaid. |
| Truncated narration or multiple numbers | A phone number or account fragment may resemble a reference. Verify the full RRN from the appropriate field. |
| Overlapping exports or duplicate rows | Distinguish repeated copies of one entry from separate credits. Never add the same receipt twice. |
| Repeated RRN on distinct bank rows | Check transaction direction, source account, date and any linked reversal. Leave competing credits unresolved. |
| Missing pages, filters or malformed amounts | Verify the export is complete. Distinguish running balances from transaction amounts and check decimal and thousands separators. |
| A later statement changes an earlier result | A new reversal or competing claim may affect a previously cleared ticket. Establish who can reopen the decision. |

## Decisions

### 1. Prioritise the path from registration to entry

| Priority | v1 capabilities | Release condition |
| --- | --- | --- |
| Tier 1 | Registration import, reconciliation, signed QR tickets and offline check-in | All four must ship. |
| Tier 2 | Certificates with verification pages, and a treasurer report | Ship only once Tier 1 is reliable and tested. Each is a separate milestone that can be cut without changing Tier 1. Cut certificates first if time runs short. |

**Reason** — The club must be able to verify payment and admit attendees even when the venue has no connection. Post-event work can wait if those essentials need more testing.

### 2. Accept CSV and Excel statements

V1 supports only CSV and Excel (`.xlsx`) statements. PDF is a future extension. The parser interface must give the matcher the same transaction fields regardless of source format so a PDF parser can be added later without changing the matcher.

**Reason** — PDF layouts vary widely, many statements require a password, and unreliable text extraction can corrupt the references or amounts used to match payments.

### 3. Keep raw financial evidence in the browser

The restriction applies to raw financial data. Gatepass may retain the event records listed in the [privacy table](#privacy-constraints).

**Reason** — Ticketing, attendance and reports need registration and payment outcomes. A hash of the matched RRN with a separate salt per event lets Gatepass detect reuse across statement imports for the same event without retaining the raw bank reference from the statement.

### 4. Require a treasurer decision for every group payment

The engine assigns `GROUP_CANDIDATE` and shows the treasurer which registrations it proposes to link, which transaction would cover them and why. It never matches a group automatically, even when the amounts add up exactly. The treasurer must provide a note whether approving or rejecting the proposal.

**Reason** — An exact total cannot establish who the payer intended to cover. A manual check costs less than assigning someone else’s payment to the wrong group.

## Privacy constraints

| Data source | Fields or records | Handling |
| --- | --- | --- |
| Bank statement | Statement files, transaction rows, raw RRNs, narrations, payer names, VPAs, account details, balances and unrelated transactions | Process only in browser memory. Never store or send to the server. |
| Payment screenshot | Image and extracted contents | Process only in browser memory. Never store or send to the server. |
| Event registration | Name, email, phone and the UTR the registrant claimed | Store with the registration. |
| Reconciliation result | Match status, amount received in paise, override note if any and a salted SHA-256 hash of the matched RRN using a per-event salt | Store per registration. A group approval or rejection always requires a note. |
| Event operations | Check-in records and certificate records | Store normally. |

The registrant’s claimed UTR may be stored as submitted. Even if the digits agree, Gatepass retains only the hash of the RRN read from the statement. Keep raw financial evidence out of notes, logs, analytics, caches and third-party services.

## Scope boundaries

**Out of scope for v1** — Online payment collection, a form builder, multi-currency support and PDF statement imports. Gatepass covers INR payments made outside the app.

## Questions I must validate with real treasurers

1. Walk me through your last paid event from the first payment to the final accounts. How many registrations did you handle, and which step took the most time?
2. Without sharing any personal data, can you sketch the columns and narration in your usual bank export and show how you locate the UPI reference?
3. Tell me about the last time two people claimed the same payment or one person paid for a group. What evidence settled who got a ticket?
4. How did you handle your most recent short payment, extra credit or reversal, especially if a ticket had already gone out?
5. When a volunteer or organiser follows up after the event, what must you be able to recover, and what information would you refuse to share or retain?
