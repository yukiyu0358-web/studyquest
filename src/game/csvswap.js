// 直したCSVに差し替える（2026年12月24日）：アプリにある問題と、直したCSVの行を照らし合わせて、
// 「文字だけ直す（記録は残す）」「まったく別の問題に入れかわった」などに分ける。画面は qbank.jsx の CsvSwapPanel。
// ここは計算だけ（アプリのデータは書きかえない）。

// 問題文の先頭の番号：「H24-問5-ア」「R2-問19-ウ」「H18-問7-カ」「H24-問18-3」
const NO_RE = /^\s*([MTSHR]\d{1,2}-問\d{1,3}(?:-[ぁ-んァ-ヶ\d]{1,2})?)(?=[\s　【「（(]|$)/;
export const qNoOf = (t) => { const m = String(t || "").match(NO_RE); return m ? m[1] : ""; };
const baseNo = (no) => (no.match(/^[^-]+-問\d+/) || [""])[0];
const squash = (t) => String(t || "").normalize("NFKC").replace(/\s+/g, "");
export const bodyOf = (t) => squash(String(t || "").replace(NO_RE, ""));
// 前提（【前提：…】）は同じ問の肢どうしで同じなので、肢の文だけでも比べる
const limbOf = (body) => body.replace(/^【[^】]*】/, "") || body;

// 答えの頭の ○ × か、番号（4択）
export const answerMark = (a) => {
  const s = String(a || "").trim();
  if (/^[○〇◯]/.test(s)) return "○";
  if (/^[×✕✖╳]/.test(s)) return "×";
  const m = s.match(/^答\s*[:：]?\s*[(（]\s*(\d+)\s*[)）]/);
  return m ? `(${m[1]})` : "";
};

export const markChange = (a0, a1) => { const x = answerMark(a0), y = answerMark(a1); return x && y && x !== y ? [x, y] : null; };

// 似ている度合い（2文字ずつの重なり。0〜1）
const grams = (s) => { const m = new Map(); for (let i = 0; i < s.length - 1; i++) { const g = s.slice(i, i + 2); m.set(g, (m.get(g) || 0) + 1); } return m; };
export function similarity(a, b) {
  if (a === b) return 1;
  if (a.length < 2 || b.length < 2) return 0;
  const x = grams(a), y = grams(b);
  let hit = 0;
  x.forEach((n, g) => { hit += Math.min(n, y.get(g) || 0); });
  return (2 * hit) / (a.length + b.length - 2);
}
const likeness = (a, b) => similarity(limbOf(a), limbOf(b));
export const SAME_Q = 0.5; // 番号が同じとき、これ以上似ていれば「同じ問題の直し」とみなす
const SAME_Q_NO_NUMBER = 0.7; // 番号のない問題集では、もっと似ているときだけ

// 自動で作った問題（ひっかけ版・穴埋め）は、元の問題と番号が同じでもわざと文が違うので触らない
const isDerived = (q) => /^ひっかけ版/.test(q.memo || "") || /^×　「.+」ではなく「.+」。/.test(q.a || "") || /【　+】/.test(q.q || "");

// banks：アプリの問題集　files：[{ name, questions: [{ q, a }] }]（直したCSV）
// 返すもの { fixes, swaps, adds, same, left, derived, noBank }
//   fixes：文字だけ直す [{ key, bank, q, row, renum, mark, sim }]
//   swaps：同じ番号で別の問題 [{ key, olds: [{ bank, q }], rows: [row], bankId }]
//   adds ：アプリに無い問題 [{ key, row, bankId }]　noBank：入れる問題集が見つからない行
export function planSwap(banks, files) {
  const rows = [];
  files.forEach((f, fi) => (f.questions || []).forEach((r, i) => { const body = bodyOf(r.q); rows.push({ id: `${fi}-${i}`, fi, i, file: f.name, q: r.q, a: r.a, no: qNoOf(r.q), body, key: `${qNoOf(r.q)}|${body}` }); }));
  const apps = [];
  let derived = 0;
  banks.forEach((b) => (b.questions || []).forEach((q, i) => {
    if (isDerived(q)) { derived++; return; }
    const body = bodyOf(q.q);
    apps.push({ bank: b, q, i, no: qNoOf(q.q), body, key: `${qNoOf(q.q)}|${body}`, row: null });
  }));
  const index = (list, f) => { const m = new Map(); list.forEach((x) => { const k = f(x); if (k) { if (!m.has(k)) m.set(k, []); m.get(k).push(x); } }); return m; };
  const byKey = index(rows, (r) => r.key), byNo = index(rows, (r) => r.no), byBody = index(rows, (r) => r.body);
  const used = new Set(); // アプリのどれかの問題と結びついた行
  const link = (x, r) => { x.row = r; used.add(r.id); };
  const same = (r, q) => squash(r.a) === squash(q.a);

  // 1. 番号も文も同じ（答えも同じ行を先に）
  apps.forEach((x) => { const c = byKey.get(x.key); if (c) link(x, c.find((r) => same(r, x.q)) || c[0]); });
  // 2. 番号が同じで、文が似ている
  apps.forEach((x) => {
    if (x.row || !x.no) return;
    const best = (byNo.get(x.no) || []).map((r) => ({ r, s: likeness(x.body, r.body) })).sort((a, b) => b.s - a.s)[0];
    if (best && best.s >= SAME_Q) link(x, best.r);
  });
  // 3. 文は同じで、番号だけ変わった（その行がまだどの問題とも結びついていないとき）
  const free3 = new Set(rows.filter((r) => !used.has(r.id)).map((r) => r.id));
  apps.forEach((x) => {
    if (x.row || x.body.length < 8) return;
    const c = (byBody.get(x.body) || []).filter((r) => free3.has(r.id) || !x.no);
    if (c.length) link(x, c.find((r) => same(r, x.q)) || c[0]);
  });

  // どのファイルがどの問題集か：結びついた数がいちばん多い問題集（同じ数なら名前が同じもの）
  const bankOf = files.map((f, fi) => {
    const n = new Map();
    apps.forEach((x) => { if (x.row && x.row.fi === fi) { if (!n.has(x.bank.id)) n.set(x.bank.id, new Set()); n.get(x.bank.id).add(x.row.id); } }); // 同じ行は1回だけ数える
    const score = (id) => (n.get(id) || new Set()).size + ((banks.find((b) => b.id === id) || {}).name === f.name ? 0.5 : 0);
    const best = [...n.keys()].sort((a, b) => score(b) - score(a))[0];
    if (best) return best;
    const byName = banks.find((b) => b.name === f.name);
    return byName ? byName.id : null;
  });

  // 4. 番号のない問題集：同じ問題集の中で、残ったどうしをよく似ている順に結ぶ
  const cand = [];
  rows.forEach((r) => {
    if (used.has(r.id) || r.no || !bankOf[r.fi]) return;
    apps.forEach((x) => { if (!x.row && !x.no && x.bank.id === bankOf[r.fi]) { const s = likeness(x.body, r.body); if (s >= SAME_Q_NO_NUMBER) cand.push({ x, r, s }); } });
  });
  cand.sort((a, b) => b.s - a.s).forEach(({ x, r }) => { if (!x.row && !used.has(r.id)) link(x, r); });

  // 仕分け
  const fixes = [];
  let sameN = 0;
  apps.forEach((x) => {
    if (!x.row) return;
    const r = x.row;
    if (squash(r.q) === squash(x.q.q) && same(r, x.q)) { sameN++; return; }
    fixes.push({ key: `f-${x.bank.id}-${x.q.id}`, bank: x.bank, q: x.q, row: r, renum: x.no !== r.no, mark: markChange(x.q.a, r.a) });
  });
  // CSVの中に同じ行が2つ以上あるとき、もうアプリにある問題は「アプリに無い」と数えない
  const have = new Set(apps.filter((x) => x.row).map((x) => `${x.row.key}|${squash(x.row.a)}`));
  const restRows = rows.filter((r) => !used.has(r.id) && !have.has(`${r.key}|${squash(r.a)}`));
  const restApps = apps.filter((x) => !x.row);
  const swaps = [], taken = new Set();
  const pair = (olds, list) => {
    if (!olds.length || !list.length) return;
    olds.forEach((x) => { x.row = "swap"; }); list.forEach((r) => taken.add(r.id));
    swaps.push({ key: `s-${list[0].id}`, olds: olds.map((x) => ({ bank: x.bank, q: x.q })), rows: list, bankIds: list.map((r) => bankOf[r.fi] || olds[0].bank.id) });
  };
  const seen = new Set();
  // 同じ番号どうし → 残りは「同じ年度・同じ問」どうし（肢の記号が ア〜オ から 1〜5 に変わったなど）
  restRows.forEach((r) => { if (r.no && !seen.has(r.no)) { seen.add(r.no); pair(restApps.filter((x) => !x.row && x.no === r.no), restRows.filter((y) => y.no === r.no)); } });
  restRows.forEach((r) => { const b = r.no && baseNo(r.no); if (b && !taken.has(r.id) && !seen.has(b)) { seen.add(b); pair(restApps.filter((x) => !x.row && baseNo(x.no) === b), restRows.filter((y) => !taken.has(y.id) && baseNo(y.no) === b)); } });
  const others = restRows.filter((r) => !taken.has(r.id));
  const adds = others.filter((r) => bankOf[r.fi]).map((r) => ({ key: `a-${r.id}`, row: r, bankId: bankOf[r.fi] }));
  const noBank = others.filter((r) => !bankOf[r.fi]);
  const targets = new Set(bankOf.filter(Boolean));
  const left = apps.filter((x) => !x.row && targets.has(x.bank.id)).length;
  const anchors = new Map(); // 行 → アプリの問題（問題集ごと）
  apps.forEach((x) => { if (x.row && x.row !== "swap") anchors.set(`${x.bank.id}|${x.row.id}`, x.q.id); });
  return { fixes, swaps, adds, noBank, same: sameN, left, derived, anchors, total: rows.length };
}

// 書式（マーカー・太字）の位置：文の前と後ろの変わっていない部分に付いたものだけ残し、ずれを直す
export function moveFormats(formats, before, after) {
  const fs = Array.isArray(formats) ? formats : [];
  if (!fs.length || before === after) return fs;
  const max = Math.min(before.length, after.length);
  let head = 0; while (head < max && before[head] === after[head]) head++;
  let tail = 0; while (tail < max - head && before[before.length - 1 - tail] === after[after.length - 1 - tail]) tail++;
  const d = after.length - before.length;
  return fs.map((f) => (f.to <= head ? f : f.from >= before.length - tail ? { ...f, from: f.from + d, to: f.to + d } : null)).filter(Boolean);
}

// 選んだものから、書きかえの一覧をつくる。pick：選んだ key の集まり　newId：新しい問題の id をつくる関数
// keep：「別の問題」のうち、同じ問題として記録を残すものの key　again：答えの○×が変わった問題を次に出す日
// { edits: { 問題id: { bankId, q0, a0, q, a, again } }, removes: { 問題id: 問題文 }, adds: [{ bankId, after, id, q, a }] }
export function buildPatch(plan, pick, { newId, again = null, keep = new Set() } = {}) {
  const edits = {}, removes = {}, adds = [];
  const edit = (bank, q, row, mark) => { edits[q.id] = { bankId: bank.id, q0: q.q, a0: q.a, q: row.q, a: row.a, ...(again && mark ? { again } : {}) }; };
  plan.fixes.forEach((f) => { if (pick.has(f.key)) edit(f.bank, f.q, f.row, f.mark); });
  const list = [];
  plan.swaps.forEach((s) => { if (!pick.has(s.key)) return;
    if (keep.has(s.key) && s.rows.length === 1) { s.olds.forEach((o) => edit(o.bank, o.q, s.rows[0], markChange(o.q.a, s.rows[0].a))); return; } // 同じ問題として、記録を残して文字だけ変える
    s.olds.forEach((o) => { removes[o.q.id] = o.q.q; }); s.rows.forEach((r, i) => list.push({ r, bankId: s.bankIds[i] })); });
  plan.adds.forEach((x) => { if (pick.has(x.key)) list.push({ r: x.row, bankId: x.bankId }); });
  const placed = new Map(plan.anchors);
  list.sort((x, y) => x.r.fi - y.r.fi || x.r.i - y.r.i).forEach(({ r, bankId }) => {
    const id = newId();
    // 足す場所：CSVでその前にある行のうち、いちばん近い、問題集にある問題のすぐあと（なければ最後）
    let after = null;
    for (let i = r.i - 1; i >= 0 && !after; i--) after = placed.get(`${bankId}|${r.fi}-${i}`) || null;
    adds.push({ bankId, after, id, q: r.q, a: r.a });
    placed.set(`${bankId}|${r.id}`, id);
  });
  return { edits, removes, adds };
}

// 問題集の一覧に当てる（問題・解答の文字だけ変え、ほかの記録はそのまま）。変わった問題集だけ新しい物にする（保存は変わった分だけ）
export function applyPatch(banks, patch) {
  const { edits, removes, adds } = patch;
  return banks.map((b) => {
    const mine = adds.filter((x) => x.bankId === b.id);
    let touched = mine.length > 0;
    let qs = (b.questions || []).filter((q) => { const gone = Object.prototype.hasOwnProperty.call(removes, q.id) && removes[q.id] === q.q; if (gone) touched = true; return !gone; }).map((q) => {
      const e = edits[q.id];
      if (!e || e.bankId !== b.id || e.q0 !== q.q || e.a0 !== q.a) return q; // 見せたあとに変わった問題はさわらない
      touched = true;
      return { ...q, q: e.q, a: e.a, q_formats: moveFormats(q.q_formats, q.q, e.q), a_formats: moveFormats(q.a_formats, q.a, e.a), ...(e.again ? { sr_nextReview: e.again } : {}) };
    });
    if (!touched) return b;
    mine.forEach((x) => {
      const nq = { id: x.id, q: x.q, a: x.a, correct: 0, wrong: 0, marked: false, q_formats: [], a_formats: [], sr_nextReview: null, sr_interval: 0, sr_streak: 0, memo: "", excluded: false, clozes: [] };
      const at = x.after ? qs.findIndex((q) => q.id === x.after) : -1;
      qs = at >= 0 ? [...qs.slice(0, at + 1), nq, ...qs.slice(at + 1)] : [...qs, nq];
    });
    return { ...b, questions: qs };
  });
}
