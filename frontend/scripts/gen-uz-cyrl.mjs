// Generates src/i18n/locales/uzCyrl.ts from uzLatn.ts by transliterating
// every string VALUE (keys stay Latin). Uzbek Latin (2026 alphabet) -> Cyrillic.
// All-caps Latin values (brand names, acronyms like "SAFEZONE AI", "SOS")
// are kept as-is.
// Usage: node scripts/gen-uz-cyrl.mjs
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const dir = join(dirname(fileURLToPath(import.meta.url)), "..", "src", "i18n", "locales");
const src = readFileSync(join(dir, "uzLatn.ts"), "utf8");

const m = src.match(/export const uzLatn: Translation = (\{[\s\S]*\})\s*;?\s*$/);
if (!m) throw new Error("could not extract uzLatn object");
// eslint-disable-next-line no-eval
const dict = eval(`(${m[1]})`);

const LOWER = {
  a: "а", b: "б", d: "д", e: "е", f: "ф", g: "г", h: "ҳ", i: "и", j: "ж",
  k: "к", l: "л", m: "м", n: "н", o: "о", p: "п", q: "қ", r: "р", s: "с",
  t: "т", u: "у", v: "в", x: "х", z: "з",
  "ğ": "ғ", "ö": "ў", "ş": "ш", "ç": "ч",
};
const UPPER = Object.fromEntries(Object.entries(LOWER).map(([k, v]) => [k.toUpperCase(), v.toUpperCase()]));
const VOWELS_CY = new Set(["а", "е", "и", "о", "у", "э", "ю", "я", "ў", "қ", "ғ", "ҳ"].filter((c) => "аеёиоуэюя".includes(c) || "аеёиоуэюя".includes(c)));
// vowels that trigger й-> vowel-letter digraphs: а е и о у э ю я
const TRIGGER = new Set(["а", "е", "и", "о", "у", "э", "ю", "я"]);
const LAT_VOWEL_AFTER_Y = { a: "а", e: "е", o: "ё", u: "ю", i: "и" };

function translitWord(word) {
  let out = "";
  let prevWasVowelOrStart = true; // word-initial counts as vowel context
  for (let i = 0; i < word.length; i++) {
    const ch = word[i];
    const low = ch.toLowerCase();
    if ((low === "y") ) {
      const next = word[i + 1];
      const nv = next ? next.toLowerCase() : "";
      if (nv in LAT_VOWEL_AFTER_Y && (prevWasVowelOrStart || true)) {
        // 'y' + vowel: after vowel or word start -> single Cyrillic letter (я/е/ё/ю/и)
        const mapped = LAT_VOWEL_AFTER_Y[nv];
        const isUpper = ch === "Y" || next === next.toUpperCase();
        out += isUpper ? mapped.toUpperCase() : mapped;
        prevWasVowelOrStart = true;
        i++;
        continue;
      }
      out += ch === "Y" ? "Й" : "й";
      prevWasVowelOrStart = false;
      continue;
    }
    const m = LOWER[low];
    if (m) {
      out += ch === ch.toUpperCase() && ch !== ch.toLowerCase() ? UPPER[low] ?? m.toUpperCase() : m;
      // determine if mapped char is a vowel for next 'y' decision
      const cy = out[out.length - 1].toLowerCase();
      prevWasVowelOrStart = "аеёиоуэюя".includes(cy);
      continue;
    }
    out += ch;
    prevWasVowelOrStart = "аеёиоуэюя".includes(ch.toLowerCase());
  }
  return out;
}

function translit(s) {
  // keep ALL-CAPS latin tokens (brand, acronyms)
  if (/^[A-Z0-9 .&+\-/]+$/.test(s) && /[A-Z]{2,}/.test(s)) return s;
  return s.replace(/[A-Za-zĞÖŞÇğöşç]+/g, (w) => translitWord(w));
}

function walk(v) {
  if (typeof v === "string") return translit(v);
  if (Array.isArray(v)) return v.map(walk);
  if (v && typeof v === "object") {
    const o = {};
    for (const [k, val] of Object.entries(v)) o[k] = walk(val);
    return o;
  }
  return v;
}

const cyrl = walk(dict);
const out = `import { Translation } from "../types";\n\nexport const uzCyrl: Translation = ${JSON.stringify(cyrl, null, 2)};\n`;
writeFileSync(join(dir, "uzCyrl.ts"), out, "utf8");
console.log("uzCyrl.ts generated,", JSON.stringify(cyrl).length, "bytes");
