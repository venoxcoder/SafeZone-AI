// Phase-2 safe converter: applies the new Uzbek Latin alphabet ONLY inside
// double-quoted string literals (object keys are never touched).
// Rules: O‘→Ö, o‘→ö, G‘→Ğ, g‘→ğ, Sh→Ş, sh→ş, Ch→Ç, ch→ç
// Usage: node scripts/apply-uz-latn-v2.mjs
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const file = join(dirname(fileURLToPath(import.meta.url)), "..", "src", "i18n", "locales", "uzLatn.ts");
const src = readFileSync(file, "utf8");

const RULES = [
  [/O‘/g, "Ö"],
  [/o‘/g, "ö"],
  [/G‘/g, "Ğ"],
  [/g‘/g, "ğ"],
  [/Sh/g, "Ş"],
  [/sh/g, "ş"],
  [/Ch/g, "Ç"],
  [/ch/g, "ç"],
];

function convertStringLiteral(literal) {
  // literal includes surrounding quotes
  let inner = literal.slice(1, -1);
  for (const [re, to] of RULES) inner = inner.replace(re, to);
  return `"${inner}"`;
}

const out = src.replace(/"[^"\n]*"/g, convertStringLiteral);
writeFileSync(file, out, "utf8");
console.log("Converted string literals only.");
