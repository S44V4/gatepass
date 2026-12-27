export type Reference =
  | { kind: "valid"; rrn: string }
  | { kind: "blank" | "prefix" | "letters" | "invalid" };

export function normalizeUtr(input = ""): Reference {
  if (!input.trim()) return { kind: "blank" };
  const rrn = input.replace(/[\s-]/g, "");
  if (/^\d{12}$/.test(rrn)) return { kind: "valid", rrn };
  if (/^\d{9}$/.test(rrn)) return { kind: "prefix" };
  return { kind: /\p{L}/u.test(rrn) ? "letters" : "invalid" };
}

export interface NarrationFields {
  rrn?: string;
  payerName?: string;
  vpa?: string;
}

// Restrict extraction to UPI segments. A balance, account or phone is not an RRN.
export function parseNarration(text: string): NarrationFields {
  const parts = /(?:^|[\s/:])-?UPI([/-])(.+)/is.exec(text);
  if (!parts?.[1] || !parts[2]) return {};
  const fields = parts[2].split(parts[1]).map((s) => s.trim());
  const refs = fields.filter((s) => /^\d{12}$/.test(s));
  const rrn = refs.length === 1 ? refs[0] : undefined;
  if (!rrn) return {};
  const vpa = fields.find((s) => /^[\w.-]+@[\w.-]+$/.test(s));
  // SBI: CR/RRN/name/bank/VPA. HDFC: name/VPA/IFSC/RRN/remarks.
  const start = fields[0]?.match(/^(CR|DR|P2A|P2M|P2P)$/i) ? 1 : 0;
  // Only trust the reference slot or a name-first layout with an earlier VPA.
  if (
    fields[start] !== rrn &&
    (!vpa || fields.indexOf(vpa) > fields.indexOf(rrn))
  )
    return {};
  const candidate = fields[start] === rrn ? fields[start + 1] : fields[start];
  const payerName =
    candidate && /^[\p{L}][\p{L}\s.']*$/u.test(candidate)
      ? candidate
      : undefined;
  return { rrn, ...(vpa && { vpa }), ...(payerName && { payerName }) };
}

export class ValidationError extends Error {
  constructor(
    readonly code: string,
    readonly row = 0,
    readonly column = 0,
  ) {
    super(code);
    this.name = "ValidationError";
  }
}

export function checkedPaise(n: number): number {
  if (!Number.isSafeInteger(n) || n <= 0)
    throw new ValidationError("INVALID_PAISE");
  return n;
}
