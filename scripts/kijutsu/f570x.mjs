// 計算のデータのキー操作を、カシオ fx-JP500 から キヤノン F-570X に直す（2026年12月25日）
// 使い方：node scripts/kijutsu/f570x.mjs（build_data.py が最後に自動で呼ぶ。何度実行しても同じ結果）
// もとの Word 文書は fx-JP500 の操作で書いてあるので、JSON にしたあとでここで直す
// 確かめたもの：キヤノンの F-570X 取扱説明書（英語版 rev5）と、本体の写真のキーの文字
//   OPTN → Apps（1＝Arg・2＝Conjg・3＝Real・4＝Imag の番号は同じ）／Abs は専用のキー／MENU → Mode／AC → CA
//   i は Eng、∠ は Shift＋Eng、Pol は Shift＋「+」、Rec は Shift＋「−」、「,」は Shift＋「)」で、fx-JP500 と同じ
//   変数：C は Abs、x は「(」、y は「)」、z は F↔D のキーの上（A・B・D・E・F・M は fx-JP500 と同じ位置）
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
const DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "..", "public", "data");

const NAME = { SHIFT: "Shift", ALPHA: "Alpha", OPTN: "Apps", ENG: "Eng", MENU: "Mode", AC: "CA", "S⇔D": "F↔D" };
// 手順の並び（["[SHIFT]", "[(]", …]）
export function keysToCanon(k) {
  const out = [];
  for (let i = 0; i < k.length; i++) {
    if (k[i] === "[SHIFT]" && k[i + 1] === "[(]") { out.push("[Abs]"); i++; continue; }
    const m = /^\[(.+)\]$/.exec(k[i]);
    out.push(m && NAME[m[1]] ? `[${NAME[m[1]]}]` : k[i]);
  }
  return out;
}
// 早見表の文（［SHIFT］［(］…）
const VAR_KEY = { C: "［Alpha］［Abs］", x: "［Alpha］［(］", y: "［Alpha］［)］" };
function textToCanon(t) {
  return t.replace(/［SHIFT］［\(］/g, "［Abs］").replace(/［([^［］]+)］/g, (a, n) => (NAME[n] ? `［${NAME[n]}］` : a)).replace(/fx-JP500/g, "F-570X");
}
const NOTES = [
  ["変数は9つしかない。", "変数は20か所（0〜9・A〜F・M・x・y・z）。この手順は、そのうち9つ（A〜F・M・x・y）だけで解く。"],
  ["他モードへ移ると座標の虚部が消える。", "モードを変えると計算の履歴が消える。記憶した座標の虚部も消えるおそれがある。"],
];
const note = (t) => NOTES.reduce((s, [a, b]) => s.replace(a, b), t);
function walk(o) {
  if (typeof o === "string") return note(textToCanon(o));
  if (Array.isArray(o)) return o.some((x) => typeof x === "string" && /^\[.+\]$/.test(x)) ? keysToCanon(o) : o.map(walk);
  if (o && typeof o === "object") return Object.fromEntries(Object.entries(o).map(([k, v]) => [k, walk(v)]));
  return o;
}
// 変数とキーの表（A・D・x が横に並ぶ）は、キーの位置が変わるので書きかえる
function varTable(cards) {
  for (const c of cards) for (const s of c.secs) for (const it of s.items) {
    if (!it.tbl || it.tbl[0][0][0] !== "変数") continue;
    for (const row of it.tbl.slice(1)) for (let i = 0; i + 1 < row.length; i += 2) if (VAR_KEY[row[i][0]]) row[i + 1] = [VAR_KEY[row[i][0]]];
  }
  return cards;
}
for (const f of ["pastcalc", "kijutsu", "hayami"]) {
  const p = path.join(DIR, `${f}.json`), before = fs.readFileSync(p, "utf8");
  let d = walk(JSON.parse(before));
  if (f === "hayami") d = varTable(d);
  const after = JSON.stringify(d);
  const left = after.match(/[\[［](SHIFT|ALPHA|OPTN|ENG|MENU|AC|S⇔D|x⁻¹)[\]］]|fx-JP500/g);
  if (left) throw new Error(`${f}.json に fx-JP500 のキーが残っています：${[...new Set(left)].join(" ")}`);
  if (after !== before) fs.writeFileSync(p, after);
  console.log(f, after === before ? "変わりなし" : "直した");
}
