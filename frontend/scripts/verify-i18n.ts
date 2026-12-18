// Verifies all locale dictionaries have identical key structure and flags
// characters that should never appear in the new Uzbek Latin alphabet.
import { en } from "../src/i18n/locales/en";
import { ru } from "../src/i18n/locales/ru";
import { uzCyrl } from "../src/i18n/locales/uzCyrl";
import { uzLatn } from "../src/i18n/locales/uzLatn";

const dicts: Record<string, unknown> = { en, ru, "uz-Latn-new": uzLatn, "uz-Cyrl": uzCyrl };

function flatKeys(obj: unknown, prefix = ""): string[] {
  const keys: string[] = [];
  for (const [k, v] of Object.entries(obj as Record<string, unknown>)) {
    const key = prefix ? `${prefix}.${k}` : k;
    if (typeof v === "string") keys.push(key);
    else if (Array.isArray(v)) v.forEach((_, i) => keys.push(`${key}.${i}`));
    else keys.push(...flatKeys(v, key));
  }
  return keys;
}

const baseKeys = flatKeys(en).sort();
let failed = false;

for (const [name, dict] of Object.entries(dicts)) {
  const keys = flatKeys(dict).sort();
  const missing = baseKeys.filter((k) => !keys.includes(k));
  const extra = keys.filter((k) => !baseKeys.includes(k));
  if (missing.length || extra.length) {
    failed = true;
    console.error(`${name}: MISSING [${missing}] EXTRA [${extra}]`);
  } else {
    console.log(`${name}: ${keys.length} keys OK`);
  }
}

// Character sanity checks
const allStrings = JSON.stringify(dicts);
const forbidden = /[‘’ʼꞌ]/g; // old Uzbek modifier apostrophes must be gone from uzLatn
const uzLatnStrings = JSON.stringify(uzLatn);
if (forbidden.test(uzLatnStrings)) {
  failed = true;
  console.error("uz-Latn-new still contains old-style modifier apostrophes!");
}
const requiredNewChars = ["Ö", "Ğ", "Ş", "Ç", "ö", "ğ", "ş", "ç"];
for (const ch of requiredNewChars) {
  if (!uzLatnStrings.includes(ch)) {
    console.warn(`uz-Latn-new: character ${ch} not found (may be OK if unused)`);
  }
}
// No accidental diacritics that don't belong to any supported locale
const badChars = [...new Set([...allStrings].filter((c) => /[ïëâîôûÿÍßØ]/.test(c)))];
if (badChars.length) {
  failed = true;
  console.error("Unexpected characters found:", badChars);
}

if (failed) process.exit(1);
console.log("i18n verification passed");
