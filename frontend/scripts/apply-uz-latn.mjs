// Converts the uz-Latn-new dictionary from old Uzbek Latin orthography to the
// updated 2026 alphabet:
//   O‘/o‘ → Ö/ö,  G‘/g‘ → Ğ/ğ,  Sh/sh → Ş/ş,  Ch/ch → Ç/ç
// Usage: node scripts/apply-uz-latn.mjs
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const file = join(dirname(fileURLToPath(import.meta.url)), "..", "src", "i18n", "locales", "uzLatn.ts");
let src = readFileSync(file, "utf8");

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

let counts = {};
for (const [re, to] of RULES) {
  const n = (src.match(re) || []).length;
  counts[`${re} -> ${to}`] = n;
  src = src.replace(re, to);
}

writeFileSync(file, src, "utf8");
console.log("Applied conversions:", counts);
