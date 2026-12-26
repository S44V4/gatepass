import { expect, test } from "vitest";
import { normalizeUtr, parseNarration } from "./reference";

test.each([
  ["", "blank"],
  ["  ", "blank"],
  ["-", "invalid"],
  ["012 345-678", "prefix"],
  ["12345ABC", "letters"],
  ["1234567890123", "invalid"],
  ["01.234", "invalid"],
])("flags %s as %s", (value, kind) =>
  expect(normalizeUtr(value)).toEqual({ kind }),
);
test("retains initial zero", () =>
  expect(normalizeUtr("012 345-678 901")).toEqual({
    kind: "valid",
    rrn: "012345678901",
  }));

test.each([
  "UPI/CR/012345678901/Asha Demo/SBIN/asha@demo",
  "UPI-Asha Demo-asha@demo-HDFC0000-012345678901-paid",
  "UPI/P2A/012345678901/Asha Demo/asha@demo",
])("reads %s", (text) => {
  expect(parseNarration(text)).toEqual({
    rrn: "012345678901",
    payerName: "Asha Demo",
    vpa: "asha@demo",
  });
});
test.each([
  "UPI/CR/123456789",
  "NEFT 012345678901",
  "UPI/012345678901/012345678902",
])("does not guess for %s", (text) => expect(parseNarration(text)).toEqual({}));
