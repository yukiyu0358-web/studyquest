import { useState, useEffect, useRef, useId, createContext, useContext, Fragment, cloneElement, lazy, Suspense } from "react";
import { createPortal } from "react-dom";
// 画面を開いたときに読み込む（src/parts/*.jsx）。公開のあと古いファイルが見つからないときは、1回だけ読み直す
function lazyPart(load, name) {
  const L = lazy(() => load().then((m) => { try { sessionStorage.removeItem("sq-part-reload"); } catch (e) {} return { default: m[name] }; }).catch((err) => {
    let again = false;
    try { again = !sessionStorage.getItem("sq-part-reload"); if (again) sessionStorage.setItem("sq-part-reload", "1"); } catch (e) {}
    if (again) { window.location.reload(); return new Promise(() => {}); }
    throw err;
  }));
  const C = (props) => <Suspense fallback={<div className="jp text-center py-8 text-sm" style={{ color: "var(--ink-mute)" }}>読み込み中…</div>}><L {...props} /></Suspense>;
  C.displayName = name;
  return C;
}
import { fsrs as createFsrs, createEmptyCard, Rating, State } from "ts-fsrs";
import Papa from "papaparse";
import { fbAuth, fbDb, fbFieldValue, getPushToken, FCM_VAPID_KEY } from "./firebase";
import { LINE_ICONS, Ico, Sword, Plus, Check, Trash2, Sparkles, ScrollIcon, Upload, Play, Pause, BookOpen, Calendar, Home, MapIcon, FileQuestion, Eye, Shuffle, XIcon, Award, Clock, TrendingUp, Crown, Pencil, Bookmark, StarIcon, FolderIcon, Up, Down, Skull, Sword2, StatusIcon, LogoutIcon, Search, Castle, GA, swordArt, crossedSwords, oniArt, GAME_ART, GAME_ART_BY_ID, GAME_RING, GameIcon, paintedUrl, MON_ART_URL } from "./game/icons"; // アイコン
import { SFX } from "./game/sfx"; // 効果音
import { CALC_TYPES, makeCalcProblem, checkCalc, calcAnsText, SAKUZU_TYPES, makeSakuzuProblem } from "./game/calc"; // 計算ドリル・作図ドリルの問題づくり
import { BATTLE_FX_CSS, heroAttackFor, monAttackFor, impactOf, AttackFx, SkillBanner, Ambient, ELEMENTS, EL_NAME, EL_ICON } from "./game/battlefx"; // 戦いの技と演出
import { CALC2_GROUPS, CALC2_TYPES, CALC2_ALL, FIXED_PER_TYPE, CALC_MISS, makeCalc2, fixedSeed, checkCalc2, fieldAnsText, stagesOf, keyDrillOf } from "./game/calcplus"; // 計算強化（キヤノン F-570X）
import { makeCloze, BLANK_LABELS, makeTrap, isTrueAnswer } from "./game/cloze"; // 条文の穴埋め・○×のひっかけ版の問題づくり
import { applyPatch } from "./game/csvswap";
import { parseQuickText, TEXT_IMPORT_MODES } from "./game/textimport"; // 貼り付けた文章を一問一答に分ける
import { loadData, DOC_LIST, docsIn, isSingleApp, modelAnswers, decideOf, floorRows, floorKeys, hideResult, CHEAT_ROWS, CHEAT_FIXES, REC_CASES, kjCanon, KJ_FIELDS, kjNextDate, kjDue, kjLabel, yearQuestionRe } from "./game/kijutsu"; // 記述式の道場・本試験の計算
import { SHINSEI_CASES, SHINSEI_PURPOSES, SHINSEI_CAUSES, SHINSEI_DEADLINES, SHINSEI_ATTACH } from "./data/shinsei"; // 申請書の穴埋めの場面
import { STUDY_QUOTES } from "./data/quotes"; // 名言
import { SANKO_SUBJECTS } from "./data/sankosho"; // 参考書道場（暗記の参考書）
import { NIRIKUTOKU_SUBJECTS } from "./data/sankosho-radio"; // 参考書道場：二陸特
import { HOME_WORLD, WORLD_PRESETS, genericChapters } from "./data/worlds"; // 冒険の世界（資格ごと）
import { R7_PM, ELITE_GOAL, rankOf, lineOf } from "./data/examstats"; // 令和7年度の得点表と、令和9年度の目標（上位1%）
import { RADIO_CALC_TYPES, makeRadioCalc } from "./game/radiocalc"; // 無線工学の計算ドリル（二陸特）
import { BLOCK_DIAGRAMS } from "./data/blocks"; // ブロック図の並べ替え（二陸特）
import { buildDeck, choicesOf, docOptions, deckNext, DECK_FIELDS, DECK_IV, DECK_MASTER } from "./game/kjdeck"; // 申請書の叩き込み（調査士の記述式）
import { ROADMAP_2027 } from "./data/roadmap"; // 2027年 合格ロードマップ
import { REGION_TALK, STORY_TALKS, REGION_ARC, regionArc, TRINITY_REGIONS, TRINITY_TALK, BOND_TALKS, COUNTDOWN_TALKS, ACADEMY_MEET, STUDY_GROUP_TALK } from "./data/story"; // 物語の会話


// ============ Constants ============
const DIFFICULTIES = {
  easy: { label: "簡単", xp: 10, color: "#6d8454", icon: "🍃" },
  normal: { label: "普通", xp: 25, color: "#5d7894", icon: "⚔️" },
  hard: { label: "難敵", xp: 50, color: "#b8862c", icon: "🔥" },
  boss: { label: "ボス級", xp: 100, color: "#a04848", icon: "👹" },
};
const QUAL_COLORS = ["#5d7894", "#7a6caa", "#a04848", "#b8862c", "#6d8454", "#4f8eb3"];
const STORAGE_KEY = "study-rpg-v6";
const LEGACY_KEYS = ["study-rpg-v5", "study-rpg-v4", "study-rpg-v3", "study-rpg-v2"];
const XP_TIMER_PER_MIN = 1;
const XP_QA_FIRST = 5;
const XP_QA_REVIEW = 2;
const XP_QA_REVENGE = 10;
const XP_QUAL_ACQUIRE = 500;

const QUAL_TITLE_DB = [
  { match: /測量士補/, title: "見習い測量士", job: "測量士補", icon: "📐" },
  { match: /測量士/, title: "大地を読む者", job: "測量士", icon: "🗺️" },
  { match: /技術士補/, title: "工学の従者", job: "技術士補", icon: "⚙️" },
  { match: /技術士/, title: "工学の賢者", job: "技術士", icon: "🛠️" },
  { match: /簿記/, title: "数字を操る者", job: "経理術師", icon: "📊" },
  { match: /宅建|宅地建物/, title: "土地を見極める者", job: "土地交渉人", icon: "🏠" },
  { match: /行政書士/, title: "文書の番人", job: "書類達人", icon: "📜" },
  { match: /司法書士/, title: "法を識る者", job: "法の番人", icon: "⚖️" },
  { match: /FP|ファイナンシャル/i, title: "財の導き手", job: "ファイナンシャル賢者", icon: "💰" },
  { match: /英検|TOEIC|TOEFL/i, title: "言葉の旅人", job: "語学探検家", icon: "🌐" },
  { match: /情報処理|基本情報|応用情報/, title: "情報の魔導士", job: "IT賢者", icon: "💻" },
  { match: /電気工事士/, title: "雷を操る者", job: "電気の達人", icon: "⚡" },
  { match: /看護師/, title: "癒しの担い手", job: "生命の守り手", icon: "🩺" },
  { match: /建築士/, title: "空間を描く者", job: "建築士", icon: "🏛️" },
  { match: /社労士|社会保険労務士/, title: "人と組織の調停者", job: "労務の賢者", icon: "🤝" },
  { match: /中小企業診断士/, title: "商いを見抜く者", job: "経営の参謀", icon: "📈" },
];
function lookupQualTitle(name) {
  for (const e of QUAL_TITLE_DB) if (e.match.test(name)) return e;
  return { title: `${name}の達人`, job: name, icon: "🏅" };
}

const LEVEL_TITLES = [
  { lv: 1, title: "旅立ちの者" }, { lv: 3, title: "駆け出し" }, { lv: 5, title: "見習い" },
  { lv: 8, title: "修練生" }, { lv: 12, title: "魔法使い" }, { lv: 16, title: "学徒" },
  { lv: 20, title: "学者" }, { lv: 25, title: "上級学者" }, { lv: 30, title: "賢者" },
  { lv: 40, title: "大賢者" }, { lv: 50, title: "伝説の学徒" },
];
function getLevelTitle(lv) {
  let t = LEVEL_TITLES[0].title;
  for (const e of LEVEL_TITLES) if (lv >= e.lv) t = e.title;
  return t;
}

// ============ Helpers ============
const getXpForNextLevel = (lv) => Math.floor(100 * Math.pow(lv, 1.25));
const fmtMin = (m) => { const h = Math.floor(m / 60), mm = Math.floor(m % 60); return h > 0 ? `${h}時間${mm}分` : `${mm}分`; };
const fmtSec = (s) => { const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), ss = Math.floor(s % 60); return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:${String(ss).padStart(2, "0")}`; };
const daysUntil = (d) => { if (!d) return null; const t = new Date(); t.setHours(0,0,0,0); const x = new Date(d); x.setHours(0,0,0,0); return Math.ceil((x - t) / 86400000); };
const todayStr = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-${String(d.getDate()).padStart(2,"0")}`; };

// ============ クラシックテーマ（RPGメニュー風・落ち着いたコバルト） ============
// 色はCSS変数（--paper, --ink など）を差し替えて、アプリ全体をまとめて切り替える。
// 立ち絵は public/hero.jpg を使う（無い場合はドット絵のキャラクターで代用）。
const HERO_URL = `${(import.meta.env && import.meta.env.BASE_URL) || "/"}hero.jpg`;
// 白金テーマ：タイトル・背景の絵（white-title.jpg）と、メニューの立ち絵（white-hero.jpg）
const WHITE_TITLE_URL = `${(import.meta.env && import.meta.env.BASE_URL) || "/"}white-title.jpg`;
// 白金テーマの描きおろしの絵（public/art/）：タイトル（横長・縦長）、会話の背景、鍛冶場、仲間
const ART_URL = `${(import.meta.env && import.meta.env.BASE_URL) || "/"}art/`;
const WHITE_HERO_URL = `${(import.meta.env && import.meta.env.BASE_URL) || "/"}white-hero.jpg`;
// ホームに出すキャラクター（設定で選ぶ。displaySettings.homeChar）。face：顔アイコンの切り抜き位置、pos：立ち絵の表示位置
const HOME_CHARS = [
  { id: "hero", name: "主人公", img: null, avatar: WHITE_HERO_URL, face: [69, 12], pos: "center 16%", expr: true },
  { id: "sky", name: "天空の主人公", img: `${ART_URL}hero-sky.jpg`, avatar: `${ART_URL}hero-sky.jpg`, face: [40, 9], pos: "center 6%", expr: true },
  { id: "rine", name: "リーネ", img: `${ART_URL}ally-registrar.jpg`, avatar: `${ART_URL}ally-registrar.jpg`, face: [50, 8], pos: "center 6%" },
  { id: "kai", name: "カイ", img: `${ART_URL}ally-surveyor.jpg`, avatar: `${ART_URL}ally-surveyor.jpg`, face: [50, 7], pos: "center 5%" },
  { id: "mira", name: "ミラ", img: `${ART_URL}ally-explorer.jpg`, avatar: `${ART_URL}ally-explorer.jpg`, face: [11, 11], pos: "center 8%" },
  { id: "kaito", name: "カイト", img: `${ART_URL}ally-kaito.jpg`, avatar: `${ART_URL}ally-kaito.jpg`, face: [52, 4], pos: "center 4%" },
  { id: "serena", name: "セレナ", img: `${ART_URL}ally-serena.jpg`, avatar: `${ART_URL}ally-serena.jpg`, face: [26, 17], pos: "center 8%" },
  { id: "raven", name: "レイヴン", img: `${ART_URL}ally-raven.jpg`, avatar: `${ART_URL}ally-raven.jpg`, face: [70, 6], pos: "center 4%" },
  { id: "boy", name: "少年", img: HERO_URL, avatar: HERO_URL, face: [52, 13], pos: "center 12%" },
];
// 主人公（白髪の少女）の表情：通常・笑顔・驚き・真剣。吹き出しと会話で、場面に合わせて使い分ける
const HERO_FACES = Object.fromEntries(["normal", "smile", "surprise", "serious"].map((k) => [k, `${ART_URL}hero-face-${k}.jpg`]));
const exprOfLine = (t) => (/えっ|まさか|！？|\?！/.test(t) ? "surprise" : /……|取り返|気をつけ|注意|大切|集中|気を抜/.test(t) ? "serious" : /！|うれし|おめでと|すごい|ふふ|ますね|ですね|よかった|おつかれ|この調子/.test(t) ? "smile" : "normal");
// 上の帯（現在地の横）のアイコンに選べるキャラ（displaySettings.barChar）。ホームのキャラ＋冒険の仲間
const barChars = () => [
  ...HOME_CHARS.map((c) => ({ id: c.id, name: c.name, url: c.avatar, face: c.face })),
  ...ALLIES.filter((a) => a.group === "story").map((a) => ({ id: `ally:${a.id}`, name: a.name, url: `${ART_URL}${a.img}`, face: a.face })),
];
// 冒険の拠点の立ち絵（displaySettings.baseChar。未設定・"hero" は主人公の進化の絵）。id は barChars と同じ
const baseCharOf = (state) => {
  const id = (state.displaySettings || {}).baseChar;
  if (!id || id === "hero") return null;
  const h = HOME_CHARS.find((c) => c.id === id);
  if (h) return { id, name: h.name, url: h.img || h.avatar, pos: h.pos || "center 10%" };
  const a = id.startsWith("ally:") ? ALLIES.find((x) => x.id === id.slice(5)) : null;
  return a ? { id, name: a.name, url: `${ART_URL}${a.img}`, pos: a.img.startsWith("chibi/") ? "center center" : "center 8%", chibi: a.img.startsWith("chibi/") } : null;
};
const barCharOf = (state) => { const id = (state.displaySettings || {}).barChar; return id ? barChars().find((c) => c.id === id) || null : null; };
function CharFace({ c, size = 40, on = false }) {
  return <span style={{ display: "inline-block", width: size, height: size, borderRadius: "50%", flexShrink: 0, border: `${on ? 2 : 1}px solid #b08a3e`, boxShadow: "0 0 0 2px #fdfbf5, 0 0 0 3px rgba(176,138,62,0.45)", backgroundColor: "#e9e4d6", backgroundImage: `url(${c.url})`, backgroundSize: "300% auto", backgroundPosition: `${c.face[0]}% ${c.face[1]}%` }} />;
}
function BarCharPicker({ cur, onPick }) {
  return (
    <div className="grid grid-cols-4 sm:grid-cols-7 gap-1.5">
      {barChars().map((c) => {
        const on = (cur || "hero") === c.id;
        return (
          <button key={c.id} onClick={() => onPick(c.id)} className="jp flex flex-col items-center gap-1 py-1.5" style={{ background: on ? "var(--cream)" : "var(--paper)", border: `1px solid ${on ? "var(--gold)" : "var(--rule-soft)"}`, borderRadius: 8, cursor: "pointer" }}>
            <CharFace c={c} size={36} on={on} />
            <span className="text-[10px]" style={{ color: "var(--ink)", fontWeight: on ? 800 : 500 }}>{c.name}</span>
          </button>
        );
      })}
    </div>
  );
}
const homeCharOf = (state) => HOME_CHARS.find((c) => c.id === ((state.displaySettings && state.displaySettings.homeChar) || "hero")) || HOME_CHARS[0];
const readPref = (key, fallback) => { try { return localStorage.getItem(key) || fallback; } catch (e) { return fallback; } };
const writePref = (key, value) => { try { localStorage.setItem(key, value); } catch (e) { /* 保存できなくても動作は続ける */ } };

const CLASSIC_CSS = `
html[data-theme="classic"]{--ink:#eef1f6;--ink-soft:#c3cede;--ink-mute:#8f9cb8;--paper:#18264a;--cream:#1f3058;--beige:#26395f;--greige:#33476e;--rule:#c9d3e6;--rule-soft:#4a5d86;--gold:#dcbc6e;--gold-light:#e9cf8e;--sage:#8fc4a6;--brick:#e0948a;--slate:#a3b6da;--sky:#8fa9d6;--sky-light:#2c4378;--sky-pale:#22386a;--sky-deep:#a9c4ea;--mint:#8fd0bd;--plum:#bba7dc;--hl:rgba(220,188,110,0.32);--memo-bg:rgba(220,188,110,0.12);background:#0d1428;color-scheme:dark}
html[data-theme="classic"] body{background:transparent !important;color:var(--ink);font-family:'M PLUS Rounded 1c','Hiragino Maru Gothic ProN',sans-serif}
html[data-theme="classic"] body::before{content:"";position:fixed;left:-48px;top:-48px;right:-48px;bottom:-48px;z-index:-2;background:#0d1428 url("${HERO_URL}") center 20%/cover no-repeat;filter:blur(26px) brightness(.32) saturate(.55)}
html[data-theme="classic"] body::after{content:"";position:fixed;left:0;top:0;right:0;bottom:0;z-index:-1;background:rgba(22,32,68,.55);box-shadow:inset 0 0 220px rgba(0,0,0,.6)}
html[data-theme="classic"] .jp{font-family:'M PLUS Rounded 1c','Hiragino Maru Gothic ProN',sans-serif}
html[data-theme="classic"] .pixel{font-family:'M PLUS Rounded 1c','Hiragino Maru Gothic ProN',sans-serif;font-weight:800;letter-spacing:.02em}
html[data-theme="classic"] .rpg-box{background:linear-gradient(180deg,rgba(61,87,145,.94) 0%,rgba(39,63,120,.94) 50%,rgba(23,37,72,.96) 100%);border:2px solid #e4e9f2;border-radius:6px;box-shadow:inset 0 0 0 2px #0a1226,inset 0 0 0 3px rgba(160,185,215,.6),0 4px 0 rgba(0,0,0,.35)}
html[data-theme="classic"] .rpg-inner-border{border:none;padding:14px}
html[data-theme="classic"] .rpg-input{background:#0f1a36;color:var(--ink);border:1px solid #6d80a8;border-radius:3px}
html[data-theme="classic"] .rpg-input:focus{outline:2px solid #a9c4ea}
html[data-theme="classic"] .btn-primary{background:linear-gradient(180deg,#e2c47a,#b48f45);color:#1d1608;border:1px solid #f0dca6;border-radius:3px}
html[data-theme="classic"] .btn-sky,html[data-theme="classic"] .btn-info{background:linear-gradient(180deg,#4b6aa6,#2f4880);color:#eef1f6;border:1px solid #a9c4ea;border-radius:3px}
html[data-theme="classic"] .btn-success{background:linear-gradient(180deg,#4d8a6c,#2f604a);color:#eef7f1;border:1px solid #8fc4a6;border-radius:3px}
html[data-theme="classic"] .btn-danger{background:linear-gradient(180deg,#9a4d48,#6e302d);color:#fbeceb;border:1px solid #e0948a;border-radius:3px}
html[data-theme="classic"] .btn-plum{background:linear-gradient(180deg,#6f5a9a,#4c3c72);color:#f3eefb;border:1px solid #bba7dc;border-radius:3px}
html[data-theme="classic"] .btn-ghost{background:rgba(255,255,255,.04);color:var(--ink);border:1px solid #6d80a8;border-radius:3px}
html[data-theme="classic"] .btn-ghost:hover{background:rgba(160,185,215,.14)}
html[data-theme="classic"] .stamp{background:rgba(255,255,255,.06)}
html[data-theme="classic"] .stat-bar{background:#0a1020;border-color:#4a5d86}
html[data-theme="classic"] .swirl{display:none}
html[data-theme="classic"] .boot{color:#c3cede}
html[data-theme="classic"] ::placeholder{color:#7f8aa6}
@keyframes sqBlink{0%,100%{opacity:1}50%{opacity:.25}}
@keyframes sqCaret{0%,100%{transform:translateY(0);opacity:1}50%{transform:translateY(3px);opacity:.55}}
@keyframes sqFadeIn{from{opacity:0;transform:translateY(8px)}to{opacity:1;transform:none}}
@keyframes sqTwinkleT{0%,100%{opacity:0;transform:scale(.5)}50%{opacity:.9;transform:scale(1)}}
`;
const WHITE_CSS = `
html[data-theme="white"]{--ink:#22335c;--ink-soft:#4a5a7c;--ink-mute:#7a8aa8;--paper:#fdfbf5;--cream:#f6f0e2;--beige:#ece4d0;--greige:#d9cfb5;--rule:#b08a3e;--rule-soft:#d8c9a3;--gold:#b08a3e;--gold-light:#d6b56a;--sage:#4f8a72;--brick:#a24a45;--slate:#3d5a8c;--sky:#d4b878;--sky-light:#efe6cf;--sky-pale:#f8f3e6;--sky-deep:#2f4570;--mint:#7fb8a4;--plum:#7c6aa6;--hl:rgba(214,181,106,0.4);--memo-bg:#fbf3dc;background:#f6f2e8;color-scheme:light}
html[data-theme="white"] body{background:transparent !important;color:var(--ink);font-family:'Zen Kaku Gothic New','Noto Emoji','Hiragino Kaku Gothic ProN',sans-serif}
html[data-theme="white"] body::before{content:"";position:fixed;left:-48px;top:-48px;right:-48px;bottom:-48px;z-index:-2;background:#f6f2e8 url("${ART_URL}title-wide.jpg") center 30%/cover no-repeat;filter:blur(24px) brightness(1.08) saturate(.8)}
html[data-theme="white"] body::after{content:"";position:fixed;left:0;top:0;right:0;bottom:0;z-index:-1;background:rgba(250,247,238,.62)}
html[data-theme="white"] .jp{font-family:'Zen Kaku Gothic New','Noto Emoji','Hiragino Kaku Gothic ProN',sans-serif}
html[data-theme="white"] .pixel{font-family:'Shippori Mincho B1','Noto Emoji','Hiragino Mincho ProN',serif;font-weight:800;letter-spacing:.02em}
html[data-theme="white"] .rpg-box{background:rgba(253,251,245,.93);border:1px solid #b08a3e;border-radius:4px;box-shadow:inset 0 0 0 3px #fdfbf5,inset 0 0 0 4px rgba(176,138,62,.45),0 8px 22px rgba(40,50,80,.12)}
html[data-theme="white"] .rpg-box h2.jp{font-family:'Shippori Mincho B1','Hiragino Mincho ProN',serif;font-weight:800;letter-spacing:.08em}
html[data-theme="white"] .rpg-inner-border{border:none;padding:14px}
html[data-theme="white"] .rpg-input{background:#fffdf8;color:var(--ink);border:1px solid #c9b07a;border-radius:3px}
html[data-theme="white"] .rpg-input:focus{outline:2px solid #b08a3e}
html[data-theme="white"] .btn-primary{background:linear-gradient(180deg,#cfae62,#a8833a);color:#fffdf6;border:1px solid #8f6f2c;border-radius:3px}
html[data-theme="white"] .btn-sky,html[data-theme="white"] .btn-info{background:linear-gradient(180deg,#3d5a8c,#2a4170);color:#fdfbf5;border:1px solid #22335c;border-radius:3px}
html[data-theme="white"] .btn-success{background:linear-gradient(180deg,#5f977e,#467862);color:#fdfbf5;border:1px solid #3c6a56;border-radius:3px}
html[data-theme="white"] .btn-danger{background:linear-gradient(180deg,#b35a54,#8e423d);color:#fdfbf5;border:1px solid #7a3631;border-radius:3px}
html[data-theme="white"] .btn-plum{background:linear-gradient(180deg,#8c79b5,#6c5a96);color:#fdfbf5;border:1px solid #5a4a80;border-radius:3px}
html[data-theme="white"] .btn-ghost{background:#fdfbf5;color:var(--ink);border:1px solid #d8c9a3;border-radius:3px}
html[data-theme="white"] .btn-ghost:hover{background:#f6ead0}
html[data-theme="white"] .stat-bar{background:#e9e4d6;border-color:#d8c9a3}
html[data-theme="white"] .swirl{display:none}
html[data-theme="white"] .boot{color:#4a5a7c}
html[data-theme="white"] ::placeholder{color:#9aa4b8}
html[data-theme="white"] .ico-emoji{display:none !important}
html[data-theme="white"] .sq-emo{font-family:'Noto Emoji',sans-serif !important}
html[data-theme="white"] .sq-stat{border-color:rgba(176,138,62,.45) !important;border-radius:8px;box-shadow:inset 0 0 0 2px #fdfbf5,inset 0 0 0 3px rgba(176,138,62,.18)}
html[data-theme="white"] .rpg-inner-border span[style*="background:"]{border-radius:4px}
html[data-theme="white"] .sq-tool{background:rgba(253,251,245,.92) !important;border:1px solid rgba(176,138,62,.55) !important;color:#22335c !important;border-radius:999px;padding:3px 10px !important;display:inline-flex;align-items:center;gap:4px;font-weight:700;transition:background .15s}
html[data-theme="white"] .sq-tool:hover{background:#f6ead0 !important}
html[data-theme="white"] .sq-tool.on{background:linear-gradient(180deg,#cfae62,#a8833a) !important;color:#fffdf6 !important;border-color:#8f6f2c !important}
html[data-theme="white"] .sq-tool .ico-line{color:#b08a3e}
html[data-theme="white"] .sq-tool.on .ico-line{color:#fffdf6}
html[data-theme="white"] .ico-line{display:inline-block;vertical-align:-0.15em;flex-shrink:0}
html[data-theme="white"] .box-ico{color:#b08a3e !important}
html[data-theme="white"] .rpg-inner-border [style*="border: 1px solid"],html[data-theme="white"] .rpg-inner-border [style*="border: 2px solid"]{border-radius:6px}
html[data-theme="white"] .btn-primary,html[data-theme="white"] .btn-sky,html[data-theme="white"] .btn-info,html[data-theme="white"] .btn-success,html[data-theme="white"] .btn-danger,html[data-theme="white"] .btn-plum,html[data-theme="white"] .btn-ghost,html[data-theme="white"] .rpg-input{border-radius:6px}
html[data-theme="white"] .rpg-box{border-radius:8px}
@keyframes sqBlink{0%,100%{opacity:1}50%{opacity:.25}}
@keyframes sqCaret{0%,100%{transform:translateY(0);opacity:1}50%{transform:translateY(3px);opacity:.55}}
@keyframes sqFadeIn{from{opacity:0;transform:translateY(8px)}to{opacity:1;transform:none}}
@keyframes sqTwinkleT{0%,100%{opacity:0;transform:scale(.5)}50%{opacity:.9;transform:scale(1)}}
`;
const CLASSIC_FONTS = "https://fonts.googleapis.com/css2?family=M+PLUS+Rounded+1c:wght@400;700;800&family=Cinzel:wght@700;900&family=Shippori+Mincho+B1:wght@500;700;800&family=Zen+Kaku+Gothic+New:wght@400;500;700&family=Noto+Emoji:wght@500;700&display=swap";

// テーマの適用（html要素に data-theme を付け、フォントとCSSを読み込む）
function ClassicThemeStyle({ active, theme }) {
  const t = theme || (active ? "classic" : "dot");
  const fancyTheme = t === "classic" || t === "white";
  useEffect(() => {
    const el = document.documentElement;
    if (fancyTheme) {
      el.setAttribute("data-theme", t);
      if (!document.getElementById("sq-classic-fonts")) {
        const link = document.createElement("link");
        link.id = "sq-classic-fonts"; link.rel = "stylesheet"; link.href = CLASSIC_FONTS;
        document.head.appendChild(link);
      }
    } else {
      el.removeAttribute("data-theme");
    }
  }, [t]);
  if (t === "classic") return <style>{CLASSIC_CSS}</style>;
  if (t === "white") return <style>{WHITE_CSS}</style>;
  return null;
}

// テーマごとの配色（クラシック：落ち着いたコバルト／白金：象牙色・金・紺）
const THEME_PAL = {
  classic: {
    label: { color: "#a3c3da" },
    gold: { color: "#dcbc6e" },
    logo: { fontFamily: "'Cinzel', 'Times New Roman', serif", fontWeight: 900, background: "linear-gradient(180deg, #f6ecc8 0%, #dcbc6e 48%, #9b7634 100%)", WebkitBackgroundClip: "text", backgroundClip: "text", color: "transparent", filter: "drop-shadow(0 2px 0 #1a1408) drop-shadow(0 0 12px rgba(220,188,110,0.3))" },
    mincho: { fontFamily: "'Shippori Mincho B1', serif", color: "#d8cba2" },
    heading: {},
    rowOn: { background: "linear-gradient(90deg, rgba(140,165,210,0.32), rgba(140,165,210,0.05))", boxShadow: "inset 0 0 0 1px rgba(190,205,230,0.7)" },
    rowOff: { background: "transparent", boxShadow: "none" },
    text: "#eef1f6", sub: "#c9d4e2", muted: "#7f8aa6", cursor: "#c8d6ea", cursorChar: "▶",
    track: "#0a1020", trackLine: "rgba(160,185,215,0.4)",
    divider: "linear-gradient(90deg, rgba(160,185,215,0), rgba(160,185,215,0.55), rgba(160,185,215,0))",
    starOff: "#4c5a75", badgeBg: "#a24a45", subtitleColor: "#d8cba2",
    gaugeExp: ["#3d5c9e", "#9db6dc"], gaugeToday: ["#a87d45", "#dcc287"], gaugeMastery: ["#3e7468", "#9cc8bb"],
    title: { bg: "#0d1428", image: HERO_URL, backdropFilter: "blur(26px) brightness(0.32) saturate(0.55)", overlay: "rgba(22,32,68,0.55)", imgFilter: "saturate(0.85) brightness(0.95)", vignette: "inset 0 0 200px rgba(0,0,0,0.75)", sparkle: "#e6d6a6", press: "#e4e9f2", pressSub: "#a3c3da", footer: "#7f8aa6", copy: null, mask: "radial-gradient(ellipse 50% 50% at 50% 46%, #000 58%, transparent 100%)" },
  },
  white: {
    label: { color: "#6a7a9a" },
    gold: { color: "#b08a3e" },
    logo: { fontFamily: "'Cinzel', 'Times New Roman', serif", fontWeight: 900, color: "#22335c", textShadow: "0 2px 0 rgba(176,138,62,0.35), 0 0 22px rgba(255,255,255,0.95)" },
    mincho: { fontFamily: "'Shippori Mincho B1', serif", color: "#b08a3e" },
    heading: { fontFamily: "'Shippori Mincho B1', serif" },
    rowOn: { background: "linear-gradient(90deg, rgba(176,138,62,0.22), rgba(176,138,62,0.02))", boxShadow: "inset 0 0 0 1px rgba(176,138,62,0.55)" },
    rowOff: { background: "transparent", boxShadow: "none" },
    text: "#22335c", sub: "#5b6b8c", muted: "#8a96b0", cursor: "#b08a3e", cursorChar: "◆",
    track: "#e9e4d6", trackLine: "rgba(176,138,62,0.35)",
    divider: "linear-gradient(90deg, rgba(176,138,62,0), rgba(176,138,62,0.8), rgba(176,138,62,0))",
    starOff: "#cfc6ae", badgeBg: "#9a4d48", subtitleColor: "#b08a3e",
    classBadge: { background: "#fdfbf5", border: "1px solid #b08a3e", borderRadius: 2, color: "#b08a3e" },
    portraitFrame: { border: "1px solid #b08a3e", borderRadius: "150px 150px 4px 4px", padding: 5, background: "#fdfbf5", boxShadow: "0 6px 18px rgba(40,50,80,0.14)" },
    gaugeExp: ["#2f4570", "#7fa6d6"], gaugeToday: ["#b08a3e", "#e6c98a"], gaugeMastery: ["#4f8a72", "#a7cdb8"],
    title: { fullArt: { wide: `${ART_URL}title-wide.jpg`, tall: `${ART_URL}title-tall.jpg` }, bg: "#f6f2e8", image: WHITE_TITLE_URL, backdropFilter: "blur(26px) brightness(1.08) saturate(0.85)", overlay: "rgba(250,247,238,0.6)", imgFilter: "none", vignette: "none", sparkle: "#c9a55a", press: "#22335c", pressSub: "#b08a3e", footer: "#5b6b8c", copy: "学ぶ、だから、どこまでも行ける。", mask: "radial-gradient(ellipse 62% 58% at 55% 47%, #000 64%, transparent 100%)" },
  },
};
// クラシックテーマ用の文字スタイル（これまでの部品から使う）
const CL = THEME_PAL.classic;

// ゲージ（EXP・今日の復習・記憶の定着）
function ClassicGauge({ label, value, max, text, colors, compact = false, theme = "classic" }) {
  const P = THEME_PAL[theme] || THEME_PAL.classic;
  const pct = max > 0 ? Math.max(0, Math.min(100, (value / max) * 100)) : 0;
  return (
    <div>
      <div className="flex justify-between items-baseline jp">
        <span className={compact ? "text-[11px]" : "text-sm"} style={{ ...P.label, fontWeight: 700 }}>{label}</span>
        <span className={compact ? "text-xs" : "text-base"} style={{ fontWeight: 700, fontVariantNumeric: "tabular-nums", color: P.text }}>{text}</span>
      </div>
      <div style={{ height: compact ? 8 : 11, marginTop: 4, borderRadius: theme === "white" ? 6 : 2, background: P.track, boxShadow: `inset 0 0 0 1px ${P.trackLine}`, overflow: "hidden" }}>
        <div style={{ width: `${pct}%`, height: "100%", background: `linear-gradient(90deg, ${colors[0]}, ${colors[1]})`, transition: "width .5s" }} />
      </div>
    </div>
  );
}

// ── タイトル画面（起動時の待ち受け）：テーマごとに配色・絵・ロゴが変わる ──
function TitleScreen({ loading, saveInfo, books = [], onPickBook, onNewBook, onContinue, onSettings, onLogout, theme = "classic" }) {
  const P = THEME_PAL[theme] || THEME_PAL.classic;
  const T = P.title;
  const [stage, setStage] = useState("press"); // press | menu | books
  const [sel, setSel] = useState("continue");
  const bookIds = [...books.map((b) => `book:${b.id}`), "book:all", "book:new", "book:back"];
  const items = stage === "books" ? bookIds : ["continue", "settings", "logout"];
  const openBooks = () => { setStage("books"); const a = books.find((b) => b.active); setSel(a ? `book:${a.id}` : "book:all"); };
  const choose = (id) => {
    if (id === "continue") { if (onPickBook) openBooks(); else onContinue(); }
    else if (id === "settings") onSettings();
    else if (id === "logout") onLogout();
    else if (id === "book:back") { setStage("menu"); setSel("continue"); }
    else if (id === "book:new") onNewBook && onNewBook();
    else if (id.startsWith("book:")) onPickBook(id.slice(5));
  };
  useEffect(() => {
    const onKey = (e) => {
      if (loading) return;
      if (stage === "press" && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); setStage("menu"); return; }
      if (stage !== "menu" && stage !== "books") return;
      if (e.key === "Escape" && stage === "books") { e.preventDefault(); setStage("menu"); setSel("continue"); return; }
      if (e.key === "ArrowDown") { e.preventDefault(); setSel((s) => items[(items.indexOf(s) + 1) % items.length]); }
      else if (e.key === "ArrowUp") { e.preventDefault(); setSel((s) => items[(items.indexOf(s) + items.length - 1) % items.length]); }
      else if (e.key === "Enter") { e.preventDefault(); choose(sel); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [stage, sel, loading]);

  const row = (id, children, minH) => (
    <button key={id} type="button" onClick={() => choose(id)} onMouseEnter={() => setSel(id)} onFocus={() => setSel(id)}
      className="jp flex items-center gap-2 w-full text-left" style={{ ...(sel === id ? P.rowOn : P.rowOff), minHeight: minH, padding: "6px 12px 6px 6px", border: "none", borderRadius: 3, color: P.text, cursor: "pointer" }}>
      <span style={{ width: 14, fontSize: 12, color: sel === id ? P.cursor : "transparent" }}>{P.cursorChar}</span>
      {children}
    </button>
  );

  return (
    <div className="fixed inset-0 overflow-hidden" style={{ zIndex: 60, background: T.bg, color: P.text }}>
      {T.fullArt ? (<>
        {/* 描きおろしの絵を画面いっぱいに（PCは横長・スマホは縦長）。少女が左にいるので、文字は右側に */}
        <picture>
          <source media="(min-width: 768px)" srcSet={T.fullArt.wide} />
          <img src={T.fullArt.tall} alt="" className="absolute inset-0 w-full h-full" style={{ objectFit: "cover", objectPosition: "center 40%" }} />
        </picture>
        <div className="absolute inset-0 md:hidden" style={{ background: "linear-gradient(180deg, rgba(250,247,238,0.88) 0%, rgba(250,247,238,0.2) 32%, rgba(250,247,238,0) 55%, rgba(250,247,238,0.75) 100%)" }} />
        <div className="absolute inset-0 hidden md:block" style={{ background: "linear-gradient(270deg, rgba(250,247,238,0.92) 0%, rgba(250,247,238,0.7) 30%, rgba(250,247,238,0) 58%)" }} />
      </>) : (<>
      <div style={{ position: "absolute", left: -60, top: -60, right: -60, bottom: -60, background: `${T.bg} url("${T.image}") center 20%/cover no-repeat`, filter: T.backdropFilter }} />
      <div style={{ position: "absolute", inset: 0, background: T.overlay }} />
      <img src={T.image} alt="" onError={(e) => { e.currentTarget.style.display = "none"; }}
        className="absolute left-1/2 -translate-x-1/2 md:left-auto md:translate-x-0 md:right-[5%] top-[13%] md:top-[1%] h-[62vh] md:h-[98vh]"
        style={{ aspectRatio: "2 / 3", objectFit: "cover", WebkitMaskImage: T.mask, maskImage: T.mask, filter: T.imgFilter }} />
      </>)}
      {T.vignette !== "none" && <div style={{ position: "absolute", inset: 0, boxShadow: T.vignette, pointerEvents: "none" }} />}
      {[[12, 22, 0], [86, 28, 1.1], [70, 62, 2], [22, 66, 0.6]].map(([l, t, d], i) => (
        <span key={i} style={{ position: "absolute", left: `${l}%`, top: `${t}%`, fontSize: 11, color: T.sparkle, animation: `sqTwinkleT 3s ease-in-out ${d}s infinite` }}>✦</span>
      ))}

      <div className={`relative h-full flex flex-col items-center justify-between md:justify-center md:gap-12 px-6 pt-10 md:pt-0 pb-14 md:pb-0 ${T.fullArt ? "md:items-end md:pr-[7vw]" : "md:items-start md:pl-[8vw]"}`}>
        <div className="flex flex-col items-center md:items-start gap-1">
          <div className="flex items-center gap-3 text-[15px] md:text-[22px]" style={{ ...P.mincho, color: P.subtitleColor, fontWeight: 700, letterSpacing: "0.35em" }}>
            <span style={{ display: "block", width: 40, height: 1, background: P.divider }} />学びの冒険<span style={{ display: "block", width: 40, height: 1, background: P.divider }} />
          </div>
          <h1 className="m-0 text-center md:text-left text-[46px] md:text-[92px]" style={{ ...P.logo, lineHeight: 1.05, letterSpacing: "0.04em" }}>
            STUDY<br className="hidden md:inline" /> QUEST
          </h1>
          <div style={{ width: 280, height: 1, margin: "4px 0", background: P.divider }} />
          {T.copy && <p className="m-0 text-[15px] md:text-[22px] text-center md:text-left" style={{ fontFamily: "'Shippori Mincho B1', serif", fontWeight: 700, letterSpacing: "0.15em", color: P.text, textShadow: "0 0 12px rgba(255,255,255,0.9)" }}>{T.copy}</p>}
        </div>

        <div className="w-full max-w-[440px]">
          {loading && (
            <div className="jp text-center md:text-left text-sm" style={{ color: T.pressSub, letterSpacing: "0.2em", animation: "sqBlink 1.6s ease-in-out infinite" }}>冒険の記録を読み込んでいます…</div>
          )}
          {!loading && stage === "press" && (
            <button type="button" onClick={() => setStage("menu")} className="w-full md:w-auto text-center md:text-left" style={{ minHeight: 64, padding: "0 12px", border: "none", background: "transparent", color: T.press, fontFamily: "'Cinzel', serif", fontSize: 20, fontWeight: 700, letterSpacing: "0.3em", cursor: "pointer", animation: "sqBlink 1.6s ease-in-out infinite" }}>
              ― PRESS START ―
              <span className="block mt-1" style={{ fontFamily: theme === "white" ? "'Shippori Mincho B1', serif" : "inherit", fontSize: 12, letterSpacing: "0.2em", color: T.pressSub }}>タップしてはじめる</span>
            </button>
          )}
          {!loading && stage === "menu" && (
            <div className="rpg-box p-2 flex flex-col gap-0.5" style={{ animation: "sqFadeIn .35s ease-out" }}>
              {row("continue", (
                <span className="flex flex-col gap-0.5">
                  <span className="text-[18px]" style={{ ...P.heading, fontWeight: 800, letterSpacing: "0.1em" }}>{onPickBook ? "星詠みの書" : "つづきから"}</span>
                  <span className="text-[11px]" style={{ color: P.sub }}>{onPickBook ? "資格をえらんで、冒険をつづける" : saveInfo}</span>
                </span>
              ), 60)}
              {row("settings", <span className="text-[16px]" style={{ ...P.heading, fontWeight: 700, letterSpacing: "0.1em" }}>設定</span>, 46)}
              {row("logout", <span className="text-[16px]" style={{ ...P.heading, fontWeight: 700, letterSpacing: "0.1em" }}>ログアウト</span>, 46)}
            </div>
          )}
          {!loading && stage === "books" && (
            <div className="rpg-box p-2 flex flex-col gap-0.5" style={{ animation: "sqFadeIn .35s ease-out", maxHeight: "58vh", overflowY: "auto" }}>
              <div className="jp text-center py-1 text-[13px]" style={{ ...P.heading, fontWeight: 800, letterSpacing: "0.3em" }}>✦ 星詠みの書 ✦</div>
              {books.map((b) => row(`book:${b.id}`, (
                <span className="flex items-center gap-2.5 w-full">
                  <span className="text-[18px]" style={{ fontFamily: "'Cinzel', 'Shippori Mincho B1', serif", fontWeight: 800, color: b.acquired ? P.sub : "#b08a3e", width: 26, textAlign: "center" }}>{b.no}</span>
                  <span className="flex flex-col gap-0.5 min-w-0 flex-1">
                    <span className="text-[15px] truncate" style={{ ...P.heading, fontWeight: 800 }}>{b.name}{b.active ? <span className="text-[10px] ml-1.5" style={{ color: "#b08a3e" }}>いまの書</span> : null}</span>
                    <span className="text-[11px]" style={{ color: P.sub }}>{b.acquired ? "合格済み" : b.days == null ? "試験日未定" : b.days >= 0 ? `試験まで ${b.days}日` : "試験日を過ぎました"}{b.power != null ? `・合格力 ${Math.round(b.power * 100)}%` : b.banks ? "" : "・問題集なし"}</span>
                  </span>
                </span>
              ), 54))}
              {row("book:all", (
                <span className="flex flex-col gap-0.5"><span className="text-[15px]" style={{ ...P.heading, fontWeight: 700 }}>✦ すべての資格</span><span className="text-[11px]" style={{ color: P.sub }}>試験日がいちばん近い資格を目標にする（これまでどおり）</span></span>
              ), 48)}
              {row("book:new", <span className="text-[14px]" style={{ ...P.heading, fontWeight: 700 }}>＋ 新しい書（資格を登録）</span>, 42)}
              {row("book:back", <span className="text-[13px]" style={{ color: P.sub }}>← もどる</span>, 38)}
            </div>
          )}
        </div>
      </div>
      <div className="absolute left-0 right-0 bottom-4 md:bottom-6 flex justify-center md:justify-between gap-4 px-6 md:px-[8vw] jp" style={{ fontSize: 11, color: T.footer, letterSpacing: "0.15em" }}>
        <span>© {new Date().getFullYear()} STUDY QUEST</span><span>Ver. 2.0</span>
      </div>
    </div>
  );
}

// ── 2027年 合格ロードマップ（2026年10月20日。中身は src/data/roadmap.js）──
// 利用者の書きこみは state.roadmap = { edits:{項目id:{target, manual, folders, hide}}, notes:{時期id: メモ}, custom:[{id, phase, label, target, unit, manual}] }
const RM = ROADMAP_2027;
const RM_ERAS = ["H17", "H18", "H19", "H20", "H21", "H22", "H23", "H24", "H25", "H26", "H27", "H28", "H29", "H30", "R1", "R2", "R3", "R4", "R5", "R6"];
const inRangeD = (d, a, b) => !!d && d >= a && d <= b;
// 試験日：手帳の資格（調査士・2027年）に試験日があればそれ、なければ計画の予定日
function rmExam(state) {
  const q = (state.qualifications || []).find((x) => !x.acquired && RM.qualRe.test(x.name || "") && x.examDate && x.examDate.startsWith("2027"));
  return q ? q.examDate : RM.exam;
}
const rmShow = (state) => homeSide(state) && (state.qualifications || []).some((q) => !q.acquired && RM.qualRe.test(q.name || ""));
function rmPhaseNow(today) {
  return RM.phases.find((p) => inRangeD(today, p.from, p.to)) || (today < RM.phases[0].from ? RM.phases[0] : RM.phases[RM.phases.length - 1]);
}
// その時期の項目（書きかえた目標・隠した項目・自分で足した項目を反映）
function rmTasks(state, ph) {
  const rm = state.roadmap || {};
  const ed = rm.edits || {};
  const base = ph.tasks.filter((t) => !(ed[t.id] || {}).hide).map((t) => ({ ...t, target: (ed[t.id] || {}).target ?? t.target }));
  const custom = (rm.custom || []).filter((c) => c.phase === ph.id).map((c) => ({ ...c, kind: "manual", custom: true }));
  return [...base, ...custom];
}
// 進み具合（その時期の期間に、どれだけ回したか）
function roadmapProgress(state, t, ph) {
  const today = todayStr();
  const r = normRpg(state.rpg);
  const ed = ((state.roadmap || {}).edits || {})[t.id] || {};
  const now = inRangeD(today, ph.from, ph.to);
  const cnt = (dates) => (dates || []).filter((d) => inRangeD(d, ph.from, ph.to)).length;
  const r1 = (v) => Math.round(v * 10) / 10;
  if (t.kind === "banks") {
    const fs = ed.folders && ed.folders.length ? new Set(ed.folders) : null;
    const banks = state.questionBanks.filter((b) => (b.questions || []).length && (fs ? fs.has(b.folderId || "") : bankWorldId(state, b) === "home" && (t.regions || []).includes(themeOf(b.name).region)));
    if (!banks.length) return { done: 0, unit: "周", note: fs ? "選んだフォルダに問題集がありません" : "対象の問題集がまだありません（「問題集を選ぶ」で指定できます）" };
    const sum = banks.reduce((a, b) => a + cnt((b.clearHistory || []).map((h) => h.date)), 0);
    return { done: r1(sum / banks.length), unit: "周", note: `${fs ? "選んだフォルダ" : "自動で選んだ"}${banks.length}冊の平均（問題集を最後まで解くと1周）` };
  }
  if (t.kind === "tataki") {
    const K = r.kjDeck || {}, lap = K.lap || {};
    const frac = now && K.total ? Object.keys(lap.ok || {}).length / K.total : 0;
    return { done: r1(cnt(lap.at) + frac), unit: "周", note: "全カードに1回ずつ正解で1周" };
  }
  if (t.kind === "dojo") {
    const res = (r.kijutsu || {}).res || {};
    const pre = t.dojo === "land" ? "L" : "B";
    const sum = RM_ERAS.reduce((a, e) => a + cnt(((res[`${pre}-${e}`] || {}).hist || []).map((h) => h.d)), 0);
    return { done: r1(sum / RM_ERAS.length), unit: "周", note: "20年分の答案（1年1回で20分の1周）" };
  }
  if (t.kind === "pastcalc") {
    const p = (r.calc2 || {}).past || {};
    return { done: r1(cnt(p.lapsAt) + (now ? Object.keys(p.done || {}).length / PAST_TOTAL : 0)), unit: "周", note: `土地20年・建物20年の${PAST_TOTAL}題で1周` };
  }
  if (t.kind === "calcfix") {
    const fx = (r.calc2 || {}).fixed || {};
    const all = CALC2_ALL.length * FIXED_PER_TYPE;
    return { done: r1(cnt(fx.lapsAt) + (now ? Object.keys(fx.done || {}).length / all : 0)), unit: "周", note: `${all}問で1周` };
  }
  if (t.kind === "rehearsal") return { done: cnt(((r.rehearsal || {}).log || []).map((x) => x.d)), unit: "回", note: "修練の塔の「本番リハーサル」" };
  if (t.kind === "mocks") return { done: cnt((r.mocks || []).map((x) => x.d)), unit: "回", note: "周回の部屋の「模試・答練の記録」に書いた回数" };
  const man = t.custom ? t.manual || 0 : ed.manual || 0;
  return { done: man, unit: t.unit || "周", note: "自分で数える（＋1・−1）" };
}
// 勉強時間（studyLog）：今週と、計画の始まり（10/20）からの合計
function rmHours(state, today) {
  const wk = addDays(today, -6);
  let week = 0, total = 0;
  (state.studyLog || []).forEach((l) => { if (!l.date) return; if (l.date >= RM.phases[0].from) total += l.minutes || 0; if (l.date >= wk && l.date <= today) week += l.minutes || 0; });
  return { week: Math.round((week / 60) * 10) / 10, total: Math.round(total / 60) };
}
const openRoadmap = () => window.dispatchEvent(new CustomEvent("sq-roadmap-open"));
const mdOf = (d) => `${Number(d.slice(5, 7))}/${Number(d.slice(8, 10))}`;
function RmBar({ done, target, unit }) {
  const pct = target ? Math.min(100, (done / target) * 100) : 0;
  const ok = target && done >= target;
  return (
    <div className="flex items-center gap-2">
      <div className="flex-1" style={{ height: 7, borderRadius: 4, background: "var(--beige)", overflow: "hidden" }}><div style={{ width: `${pct}%`, height: "100%", background: ok ? "#6d8454" : "linear-gradient(90deg,#d6b56a,#b08a3e)" }} /></div>
      <span className="text-[11px]" style={{ minWidth: 64, textAlign: "right", fontWeight: 800, color: ok ? "#4f7a3a" : "var(--ink)" }}>{ok ? "✓ " : ""}{done} / {target}{unit}</span>
    </div>
  );
}
// ホーム・周回の部屋の上の帯：いまの時期と、その時期の周回の進み具合
function RoadmapBanner({ state }) {
  if (!rmShow(state)) return null;
  const today = todayStr();
  const exam = rmExam(state);
  const days = daysUntil(exam);
  const ph = rmPhaseNow(today);
  const left = Math.max(0, daysUntil(ph.to));
  const hrs = rmHours(state, today);
  const tasks = rmTasks(state, ph);
  return (
    <div className="jp mb-3" style={{ borderRadius: 12, padding: "10px 12px", background: "linear-gradient(135deg, rgba(214,181,106,0.18), rgba(52,80,140,0.08))", border: "1.5px solid #d6b56a" }}>
      <div className="flex items-start gap-2">
        <div className="flex-1 min-w-0">
          <div className="text-[10px]" style={{ color: "#b08a3e", fontWeight: 800, letterSpacing: "0.08em" }}>🎯 {RM.title}</div>
          <div className="text-[15px]" style={{ fontFamily: "'Shippori Mincho B1', serif", fontWeight: 800, color: "var(--ink)" }}>試験まで あと<span style={{ fontSize: 22, color: "#b08a3e" }}>{days >= 0 ? days : 0}</span>日<span className="text-[10px] ml-1.5" style={{ color: "var(--ink-mute)", fontWeight: 500 }}>（{Number(exam.slice(0, 4))}年{Number(exam.slice(5, 7))}月{Number(exam.slice(8, 10))}日）</span></div>
        </div>
        <button onClick={openRoadmap} className="btn-primary text-[11px] px-2.5 py-1.5 flex-shrink-0">📅 計画をひらく</button>
      </div>
      <div className="text-[12px] mt-1" style={{ color: "var(--ink)" }}><b>いま：{ph.name}</b><span style={{ color: "var(--ink-mute)" }}>（{mdOf(ph.from)}〜{mdOf(ph.to)}・あと{left}日）</span>　<span style={{ color: hrs.week >= ph.week ? "#4f7a3a" : "var(--ink-soft)" }}>今週 {hrs.week} / {ph.week}時間</span></div>
      <div className="mt-1.5 space-y-1">
        {tasks.map((t) => { const p = roadmapProgress(state, t, ph); return (
          <div key={t.id}><div className="text-[11px]" style={{ color: "var(--ink-soft)" }}>{t.label}</div><RmBar done={p.done} target={t.target} unit={p.unit} /></div>
        ); })}
      </div>
    </div>
  );
}
// 計画の全体（画面上部の「📅 計画」・帯の「計画をひらく」から）
function RoadmapModal({ state, updateRoadmap, onClose }) {
  const today = todayStr();
  const cur = rmPhaseNow(today);
  const [open, setOpen] = useState(cur.id);
  const [pickFor, setPickFor] = useState(null); // 問題集を選んでいる項目
  const [adding, setAdding] = useState(null); // { phase, label, target, unit }
  const exam = rmExam(state);
  const days = daysUntil(exam);
  const hrs = rmHours(state, today);
  const totalDays = Math.max(1, daysBetween(RM.phases[0].from, exam));
  const pace = Math.round(RM.hoursGoal * Math.min(1, Math.max(0, daysBetween(RM.phases[0].from, today)) / totalDays));
  const rm = state.roadmap || {};
  const ed = rm.edits || {};
  const setEd = (id, patch) => updateRoadmap((x) => ({ ...x, edits: { ...(x.edits || {}), [id]: { ...((x.edits || {})[id] || {}), ...patch } } }));
  const setCustom = (id, patch) => updateRoadmap((x) => ({ ...x, custom: (x.custom || []).map((c) => (c.id === id ? { ...c, ...patch } : c)) }));
  const folders = [...(state.folders || []).slice().sort((a, b) => (a.order ?? 0) - (b.order ?? 0)), { id: "", name: "フォルダなし（未分類）" }];
  const stepper = (v, onSet, unit) => (
    <span className="inline-flex items-center gap-1">
      <button onClick={() => onSet(Math.max(0, v - 1))} className="btn-ghost text-[11px] px-1.5 py-0">−</button>
      <b className="text-[12px]" style={{ minWidth: 34, textAlign: "center", color: "var(--ink)" }}>{v}{unit}</b>
      <button onClick={() => onSet(v + 1)} className="btn-ghost text-[11px] px-1.5 py-0">＋</button>
    </span>
  );
  return createPortal(
    <div onClick={onClose} style={{ position: "fixed", inset: 0, zIndex: 9990, background: "rgba(20,24,32,0.55)", display: "flex", alignItems: "center", justifyContent: "center", padding: 10 }}>
      <div onClick={(e) => e.stopPropagation()} className="rpg-box p-1" style={{ width: "100%", maxWidth: 760, maxHeight: "92vh", display: "flex", flexDirection: "column" }}>
        <div className="rpg-inner-border jp" style={{ display: "flex", flexDirection: "column", minHeight: 0, flex: 1 }}>
          <div className="flex items-start gap-2 mb-2">
            <div className="flex-1">
              <div className="text-[11px]" style={{ color: "#b08a3e", fontWeight: 800 }}>🎯 {RM.title}</div>
              <div className="text-[16px]" style={{ fontFamily: "'Shippori Mincho B1', serif", fontWeight: 800, color: "var(--ink)" }}>試験まで あと{days >= 0 ? days : 0}日（{Number(exam.slice(0, 4))}年{Number(exam.slice(5, 7))}月{Number(exam.slice(8, 10))}日）</div>
            </div>
            <button onClick={onClose} className="text-[11px] px-2 py-1" style={{ border: "1px solid var(--rule)", background: "var(--paper)", color: "var(--ink)" }}>✕ 閉じる</button>
          </div>
          <div style={{ overflowY: "auto", flex: 1, minHeight: 0 }} className="space-y-2 pr-1">
            <div className="text-[11px] px-2 py-1.5" style={{ background: "var(--cream)", border: "1px solid var(--rule-soft)", borderRadius: 8, color: "var(--ink-soft)", lineHeight: 1.7 }}>
              合格者の多くが目安にしている<b>約{RM.hoursGoal.toLocaleString()}時間</b>を、5つの時期に分けた計画です。進め方は「不動産登記法を中心に択一 → 計算 → 申請書 → 記述式の過去問 → 答練・模試 → 本番形式の通し」の順に重ねます。各項目の<b>目標の周回数は、＋−で自分で書きかえられます</b>。進み具合は、アプリの記録から自動で数えます（「自分で数える」の項目は＋1で記録）。
              <div className="mt-1" style={{ color: "var(--ink)" }}>勉強時間：計画の始まり（{mdOf(RM.phases[0].from)}）から <b>{hrs.total}時間</b>　／　いまの時点の目安 {pace}時間{hrs.total >= pace ? "（順調です）" : `（あと${pace - hrs.total}時間）`}</div>
              <div className="mt-0.5" style={{ color: "var(--ink-mute)" }}>{RM.examNote}</div>
            </div>
            <div className="flex flex-wrap gap-1">
              {RM.milestones.map((m) => <span key={m.d} className="text-[10px] px-2 py-0.5" style={{ borderRadius: 999, border: "1px solid var(--rule-soft)", background: m.d <= today ? "var(--beige)" : "var(--paper)", color: m.d <= today ? "var(--ink-mute)" : "var(--ink)" }}>{m.d.slice(0, 4)}/{mdOf(m.d)} {m.label}</span>)}
            </div>
            {RM.phases.map((ph) => {
              const isCur = ph.id === cur.id, isOpen = open === ph.id;
              const tasks = rmTasks(state, ph);
              const hidden = ph.tasks.filter((t) => (ed[t.id] || {}).hide);
              const done = tasks.filter((t) => { const p = roadmapProgress(state, t, ph); return t.target && p.done >= t.target; }).length;
              return (
                <div key={ph.id} style={{ borderRadius: 10, border: `1.5px solid ${isCur ? "#d6b56a" : "var(--rule-soft)"}`, background: isCur ? "rgba(214,181,106,0.08)" : "var(--paper)" }}>
                  <button onClick={() => setOpen(isOpen ? null : ph.id)} className="w-full text-left px-2.5 py-2 flex items-center gap-2" style={{ background: "none", border: "none", cursor: "pointer", color: "var(--ink)" }}>
                    <span className="flex-1">
                      <span className="block text-[14px]" style={{ fontFamily: "'Shippori Mincho B1', serif", fontWeight: 800 }}>{ph.name}{isCur && <span className="text-[10px] ml-1.5 px-1.5" style={{ background: "#b08a3e", color: "#fffdf6", borderRadius: 999 }}>いま</span>}</span>
                      <span className="block text-[10px]" style={{ color: "var(--ink-mute)" }}>{ph.from.slice(0, 4)}/{mdOf(ph.from)}〜{ph.to.slice(0, 4)}/{mdOf(ph.to)}　週{ph.week}時間の目安　達成 {done}/{tasks.length}</span>
                    </span>
                    <span style={{ color: "var(--ink-mute)" }}>{isOpen ? "▲" : "▼"}</span>
                  </button>
                  {isOpen && (
                    <div className="px-2.5 pb-2.5 space-y-2">
                      <div className="text-[12px]" style={{ color: "var(--ink)", lineHeight: 1.7 }}>🎯 {ph.goal}</div>
                      <div className="text-[11px]" style={{ color: "var(--ink-soft)", lineHeight: 1.7 }}>💡 {ph.why}</div>
                      {tasks.map((t) => {
                        const p = roadmapProgress(state, t, ph);
                        const tgt = t.target;
                        return (
                          <div key={t.id} className="px-2 py-1.5" style={{ background: "var(--paper)", border: "1px solid var(--rule-soft)", borderRadius: 8 }}>
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span className="flex-1 text-[12px]" style={{ fontWeight: 800, color: "var(--ink)", minWidth: 140 }}>{t.label}</span>
                              <span className="text-[10px]" style={{ color: "var(--ink-mute)" }}>目標</span>
                              {stepper(tgt, (v) => (t.custom ? setCustom(t.id, { target: v }) : setEd(t.id, { target: v })), p.unit)}
                              <button onClick={() => { if (t.custom) { if (confirm(`「${t.label}」を消しますか？`)) updateRoadmap((x) => ({ ...x, custom: (x.custom || []).filter((c) => c.id !== t.id) })); } else setEd(t.id, { hide: true }); }} title={t.custom ? "消す" : "この時期の計画から外す"} className="text-[11px] px-1" style={{ background: "none", border: "none", color: "var(--ink-mute)", cursor: "pointer" }}>✕</button>
                            </div>
                            <RmBar done={p.done} target={tgt} unit={p.unit} />
                            <div className="flex items-center gap-1.5 flex-wrap mt-0.5">
                              <span className="flex-1 text-[10px]" style={{ color: "var(--ink-mute)" }}>{p.note}</span>
                              {t.kind === "manual" && <span className="inline-flex gap-1"><button onClick={() => (t.custom ? setCustom(t.id, { manual: Math.max(0, (t.manual || 0) - 1) }) : setEd(t.id, { manual: Math.max(0, (ed[t.id] || {}).manual - 1 || 0) }))} className="btn-ghost text-[10px] px-1.5 py-0">−1</button><button onClick={() => (t.custom ? setCustom(t.id, { manual: (t.manual || 0) + 1 }) : setEd(t.id, { manual: ((ed[t.id] || {}).manual || 0) + 1 }))} className="btn-primary text-[10px] px-2 py-0">＋1 できた</button></span>}
                              {t.kind === "banks" && <button onClick={() => setPickFor(pickFor === t.id ? null : t.id)} className="btn-ghost text-[10px] px-1.5 py-0">📁 問題集を選ぶ</button>}
                            </div>
                            {pickFor === t.id && (
                              <div className="mt-1 p-1.5" style={{ background: "var(--cream)", border: "1px dashed var(--gold)", borderRadius: 6 }}>
                                <div className="text-[10px] mb-1" style={{ color: "var(--ink-soft)" }}>数えるフォルダを選んでください（選ばなければ、科目の地域から自動で選びます）</div>
                                <div className="flex flex-wrap gap-1">
                                  {folders.map((f) => { const sel = ((ed[t.id] || {}).folders || []).includes(f.id); return <button key={f.id || "none"} onClick={() => { const cur2 = (ed[t.id] || {}).folders || []; setEd(t.id, { folders: sel ? cur2.filter((x) => x !== f.id) : [...cur2, f.id] }); }} className="text-[11px] px-2 py-0.5" style={{ borderRadius: 999, border: `1px solid ${sel ? "var(--gold)" : "var(--rule-soft)"}`, background: sel ? "var(--paper)" : "transparent", color: "var(--ink)", fontWeight: sel ? 800 : 500, cursor: "pointer" }}>{sel ? "☑" : "☐"} {f.name}</button>; })}
                                </div>
                                {((ed[t.id] || {}).folders || []).length > 0 && <button onClick={() => setEd(t.id, { folders: [] })} className="text-[10px] underline mt-1" style={{ background: "none", border: "none", color: "var(--ink-mute)", cursor: "pointer" }}>自動で選ぶにもどす</button>}
                              </div>
                            )}
                          </div>
                        );
                      })}
                      {hidden.length > 0 && <div className="text-[10px]" style={{ color: "var(--ink-mute)" }}>外した項目：{hidden.map((t) => <button key={t.id} onClick={() => setEd(t.id, { hide: false })} className="underline mr-1.5" style={{ background: "none", border: "none", color: "var(--sky-deep)", cursor: "pointer" }}>{t.label}（もどす）</button>)}</div>}
                      {adding && adding.phase === ph.id ? (
                        <div className="p-1.5 space-y-1" style={{ background: "var(--cream)", border: "1px dashed var(--gold)", borderRadius: 6 }}>
                          <input value={adding.label} onChange={(e) => setAdding({ ...adding, label: e.target.value })} placeholder="例：予備校の答練を解きなおす／テキストを読む" className="w-full px-2 py-1 text-[12px]" style={{ background: "var(--paper)", border: "1px solid var(--rule-soft)", borderRadius: 6, color: "var(--ink)" }} />
                          <div className="flex items-center gap-2 text-[11px]">
                            <span style={{ color: "var(--ink-mute)" }}>目標</span>{stepper(adding.target, (v) => setAdding({ ...adding, target: v }), adding.unit)}
                            {["周", "回"].map((u) => <button key={u} onClick={() => setAdding({ ...adding, unit: u })} className="px-2 py-0.5" style={{ borderRadius: 999, border: `1px solid ${adding.unit === u ? "var(--gold)" : "var(--rule-soft)"}`, background: "var(--paper)", color: "var(--ink)", cursor: "pointer" }}>{u}</button>)}
                            <span className="flex-1" />
                            <button onClick={() => setAdding(null)} className="btn-ghost px-2 py-0.5">やめる</button>
                            <button disabled={!adding.label.trim()} onClick={() => { updateRoadmap((x) => ({ ...x, custom: [...(x.custom || []), { id: uid(), phase: ph.id, label: adding.label.trim(), target: adding.target, unit: adding.unit, manual: 0 }] })); setAdding(null); }} className="btn-primary px-2 py-0.5">足す</button>
                          </div>
                        </div>
                      ) : <button onClick={() => setAdding({ phase: ph.id, label: "", target: 1, unit: "周" })} className="w-full text-[11px] py-1" style={{ borderRadius: 8, border: "1px dashed var(--rule-soft)", background: "none", color: "var(--ink-soft)", cursor: "pointer" }}>＋ 自分の項目を足す（例：予備校の答練・テキストの読み返し）</button>}
                      <textarea value={(rm.notes || {})[ph.id] || ""} onChange={(e) => updateRoadmap((x) => ({ ...x, notes: { ...(x.notes || {}), [ph.id]: e.target.value } }))} rows={2} placeholder="この時期のメモ（使う教材・決めたこと・ふりかえり）" className="w-full px-2 py-1 text-[12px]" style={{ background: "var(--paper)", border: "1px solid var(--rule-soft)", borderRadius: 6, color: "var(--ink)" }} />
                    </div>
                  )}
                </div>
              );
            })}
            <div className="text-[10px] px-1" style={{ color: "var(--ink-mute)", lineHeight: 1.7 }}>
              このスケジュールの根拠（2026年10月20日に調べたもの）：
              {RM.sources.map((s) => <div key={s.url}>・<a href={s.url} target="_blank" rel="noopener noreferrer" style={{ color: "var(--sky-deep)" }}>{s.label}</a></div>)}
              ※ 合格者の記録の多くは予備校のものなので、数字は目安です。自分の生活に合わせて、目標の周回数を書きかえてください。
            </div>
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
}

// ホームのいちばん上：いまの星詠みの書（目標の資格）と切り替え
function StarBookBar({ state, onPick, onNew }) {
  const [open, setOpen] = useState(false);
  const books = starBooks(state);
  const cur = mainQual(state);
  const auto = !((state.displaySettings || {}).activeQual) || (state.displaySettings || {}).activeQual === "all";
  const b = cur && books.find((x) => x.id === cur.id);
  return (
    <div className="jp mb-3" style={{ background: "var(--paper)", border: "1px solid var(--gold)", borderRadius: 10, padding: "6px 10px" }}>
      <button onClick={() => setOpen(!open)} className="w-full flex items-center gap-2 text-left" style={{ background: "none", border: "none", cursor: "pointer", color: "var(--ink)" }}>
        <span className="text-[11px]" style={{ color: "var(--gold)", fontWeight: 800, letterSpacing: "0.1em", flexShrink: 0 }}>✦ 星詠みの書{b ? ` ${b.no}` : ""}</span>
        <span className="flex-1 min-w-0 text-[13px] truncate" style={{ fontWeight: 800 }}>{cur ? cur.name : "資格が登録されていません"}{auto ? <span className="text-[10px] ml-1" style={{ color: "var(--ink-mute)", fontWeight: 500 }}>（すべての資格）</span> : null}</span>
        <span className="text-[11px] flex-shrink-0" style={{ color: "var(--ink-soft)" }}>{b && b.days != null && b.days >= 0 ? `試験まで${b.days}日　` : ""}{open ? "▴" : "切り替え ▾"}</span>
      </button>
      {open && (
        <div className="mt-1.5 space-y-1">
          {books.map((x) => (
            <button key={x.id} onClick={() => { onPick(x.id); setOpen(false); }} className="w-full text-left text-[12px] px-2 py-1 flex items-center gap-2" style={{ borderRadius: 8, border: `1px solid ${x.active ? "var(--gold)" : "var(--rule-soft)"}`, background: x.active ? "var(--cream)" : "transparent", color: "var(--ink)", cursor: "pointer", opacity: x.acquired ? 0.6 : 1 }}>
              <span style={{ fontFamily: "'Cinzel', serif", fontWeight: 800, color: "#b08a3e", width: 20 }}>{x.no}</span>
              <span className="flex-1 truncate" style={{ fontWeight: 700 }}>{x.name}</span>
              <span className="text-[10px]" style={{ color: "var(--ink-mute)" }}>{x.acquired ? "合格済み" : x.days == null ? "試験日未定" : x.days >= 0 ? `あと${x.days}日` : ""}{x.power != null ? `・${Math.round(x.power * 100)}%` : ""}</span>
            </button>
          ))}
          <div className="flex gap-1.5">
            <button onClick={() => { onPick("all"); setOpen(false); }} className="flex-1 text-[11px] py-1" style={{ borderRadius: 8, border: `1px solid ${auto ? "var(--gold)" : "var(--rule-soft)"}`, background: auto ? "var(--cream)" : "transparent", color: "var(--ink)", cursor: "pointer" }}>✦ すべての資格</button>
            <button onClick={onNew} className="flex-1 text-[11px] py-1" style={{ borderRadius: 8, border: "1px dashed var(--rule-soft)", background: "transparent", color: "var(--ink-soft)", cursor: "pointer" }}>＋ 新しい書（資格を登録）</button>
          </div>
        </div>
      )}
    </div>
  );
}
// ── 上部の情報ウィンドウ（現在地・レベル・所持金・タイマー） ──
function ClassicInfoBar({ state, liveSeconds, onStatus, onChar, theme = "classic" }) {
  const P = THEME_PAL[theme] || THEME_PAL.classic;
  const [faceOk, setFaceOk] = useState(true);
  const [pick, setPick] = useState(false); // アイコンをタップ → キャラを選ぶ小窓
  const bc = barCharOf(state);
  const player = state.player;
  const xpNeeded = getXpForNextLevel(player.level);
  const scene = (RPG_SCENES[getCharacterTier(player.level)] || RPG_SCENES.tier1).name;
  const st = calculateStatus(state);
  const gold = normRpg(state.rpg).gold;
  return (
    <div className="rpg-box mb-3 px-3 py-2 flex flex-wrap items-center gap-x-5 gap-y-1 jp" style={{ color: P.text, position: "relative", zIndex: pick ? 40 : undefined }}>
      <button onClick={() => (onChar ? setPick(!pick) : onStatus())} title="キャラを変える・ステータス" className="flex-shrink-0" style={{ background: "transparent", border: "none", padding: 0, cursor: "pointer" }}>
        {bc ? <CharFace c={bc} /> : theme === "white" && faceOk ? (
          <img src={WHITE_HERO_URL} alt="" onError={() => setFaceOk(false)} style={{ width: 40, height: 40, borderRadius: "50%", objectFit: "cover", objectPosition: "center 12%", border: "1px solid #b08a3e", boxShadow: "0 0 0 2px #fdfbf5, 0 0 0 3px rgba(176,138,62,0.45)" }} />
        ) : (
          <CharacterDisplay level={player.level} job="" icon="" size={38} showAura={false} />
        )}
      </button>
      {pick && <div onClick={() => setPick(false)} style={{ position: "fixed", inset: 0, zIndex: 1 }} />}
      {pick && (
        <div className="p-2" style={{ position: "absolute", left: 8, top: "calc(100% + 4px)", zIndex: 2, width: "min(calc(100vw - 40px), 520px)", background: "var(--paper)", border: "1px solid #b08a3e", borderRadius: 10, boxShadow: "0 10px 26px rgba(34,51,92,0.25)" }}>
          <div className="text-[11px] mb-1.5" style={{ color: "var(--ink-soft)", fontWeight: 700 }}>アイコンのキャラを選ぶ</div>
          <BarCharPicker cur={(state.displaySettings || {}).barChar} onPick={(id) => { onChar(id); setPick(false); }} />
          <button onClick={() => { setPick(false); onStatus(); }} className="btn-ghost w-full text-[12px] py-1.5 mt-2">📜 ステータスを見る</button>
        </div>
      )}
      <div className="flex items-baseline gap-2"><span className="text-[11px]" style={P.label}>現在地</span><span className="text-sm" style={{ ...P.heading, fontWeight: 800 }}>{scene}</span></div>
      <div className="flex items-center gap-2">
        <span className="text-[11px]" style={P.label}>Lv</span><span className="text-lg" style={{ ...P.gold, ...P.heading, fontWeight: 800 }}>{player.level}</span>
        <div style={{ width: 80, height: 6, borderRadius: theme === "white" ? 3 : 2, background: P.track, boxShadow: `inset 0 0 0 1px ${P.trackLine}`, overflow: "hidden" }}>
          <div style={{ width: `${Math.min(100, (player.xp / xpNeeded) * 100)}%`, height: "100%", background: `linear-gradient(90deg, ${P.gaugeExp[0]}, ${P.gaugeExp[1]})` }} />
        </div>
      </div>
      <div className="flex items-baseline gap-2"><span className="text-[11px]" style={P.label}>連続学習</span><span className="text-sm" style={{ fontWeight: 700 }}>{st.currentStreak}日</span></div>
      {state.timer.startMs && <div className="text-sm" style={{ color: theme === "white" ? "#a24a45" : "#e0948a", fontWeight: 700, animation: "sqBlink 1.6s ease-in-out infinite" }}>⏱ {fmtSec(liveSeconds)}</div>}
      <div className="ml-auto flex items-baseline gap-1"><span className="text-base" style={{ fontWeight: 800, fontVariantNumeric: "tabular-nums" }}>{gold.toLocaleString()}</span><span className="text-sm" style={{ ...P.gold, ...P.heading, fontWeight: 800 }}>G</span></div>
    </div>
  );
}

// ── 白金テーマのホーム：道しるべメニュー（知識・挑戦・成長・新しい自分へ） ──
const SIGNPOSTS = [
  { id: "knowledge", label: "知識", sub: "今日の復習・問題集", items: [{ id: "today", label: "今日の復習" }, { id: "qbank", label: "問題集" }], desc: (n) => `知識の道へ。今日の復習と問題集に挑みます。${n > 0 ? `今日の復習は あと${n}問。` : "今日の復習は完了しています。"}` },
  { id: "challenge", label: "挑戦", sub: "ボス戦・装備・ショップ", items: [{ id: "adventure", label: "冒険へ" }], desc: () => "挑戦の道へ。苦手な問題でボスに挑み、装備やショップで力を整えます。" },
  { id: "growth", label: "成長", sub: "ステータス・覚醒・相棒", items: [{ id: "status", label: "ステータス" }, { id: "adventure", label: "覚醒・相棒" }], desc: () => "成長の道へ。能力値や正答率の推移、覚醒と相棒の育ち具合を確かめます。" },
  { id: "future", label: "新しい自分へ", sub: "資格・試験日", items: [{ id: "qual", label: "資格" }], desc: () => "新しい自分への道。目指す資格と試験日を確かめ、合格までの歩みを見渡します。" },
];
const SIGN_TOOLS = [
  { id: "task", label: "タスク", desc: "今日やることを登録して、クリアするとEXPがもらえます。" },
  { id: "timer", label: "タイマー", desc: "学習時間を計ります。" },
  { id: "memo", label: "メモ", desc: "フォルダごとに学習メモをまとめます。" },
  { id: "law", label: "条文", desc: "条文番号やキーワードで、条文と問題をまとめて探します。" },
  { id: "option", label: "設定", desc: "テーマ、文字の大きさ・フォント、タイトル画面の表示を変えられます。" },
];
// ── ホームの吹き出し：主人公が、勉強の名言や今日の様子をやさしく話す ──
// 名言の合間に混ぜる、今日の様子に合わせたひとこと
function mentorStatusLines(state, todayCount) {
  const lines = [
    todayCount > 0 ? `今日の復習が あと${todayCount}問 残っています。ゆっくりで大丈夫ですから、一緒に進めましょうね。` : "今日の復習は、もう終わっていますね。お疲れさまでした。余力があれば、新しい問題にも進んでみましょう。",
    "がんばりすぎた日は、少し休むのも大切ですよ。続けることが、いちばんの力ですから。",
  ];
  const next = (state.qualifications || []).filter((q) => !q.acquired && q.examDate).map((q) => ({ q, d: daysUntil(q.examDate) })).filter((x) => x.d !== null && x.d >= 0).sort((a, b) => a.d - b.d)[0];
  if (next) lines.unshift(next.d === 0 ? `今日は${next.q.name}の試験日ですね。これまで積み重ねてきた力を、信じてください。` : `${next.q.name}の試験まで、あと${next.d}日です。今日の一問一問が、合格へつながっていますよ。`);
  // 合格力（最終決戦のゲージ）
  const qual = mainQual(state);
  const linked = qual && state.questionBanks.some((b) => b.qualId === qual.id);
  const pp = passPower(state, linked ? qual.id : null);
  const plan = examPlan(state, pp, qual);
  if (plan && plan.perDay > 0) lines.push(plan.done >= plan.perDay ? `今日の目標（新しい問題${plan.perDay}問）は達成です。試験日から逆算しても、順調ですよ。` : `試験日から逆算すると、今日は新しい問題をあと${plan.perDay - plan.done}問覚えると順調です。「今日の復習」から進めましょうね。`);
  if (pp.total > 0) lines.push(pp.power >= PASS_LINE ? `合格力は${pctTxt(pp.power)}。魔王を倒せる力が宿っています。この力を試験の日まで保ちましょうね。` : `いまの合格力は${pctTxt(pp.power)}です。合格ラインの${Math.round(PASS_LINE * 100)}%まで、一緒に進みましょう。`);
  return lines;
}
// 自分ルールを仲間が話す（2026年10月21日）：問題に書いた自分ルール（q.rule）を、加入した仲間がホームの吹き出しで思い出させる。
// 復習の日が近い問題・まちがいの多い問題のルールを先に
const RULE_SAYS = [
  "この前あなたが決めたルール、わたしも覚えましたよ。次の問題でも使いましょうね。",
  "まちがえたところから生まれたルールは、いちばん強い武器です。",
  "このひと言、試験の日にも思い出せるようにしておきましょう！",
  "このルールのおかげで、同じ罠にはもうかかりませんね。",
  "読み返すたびに、ルールが自分の言葉になっていきますよ。",
];
function myRules(state) {
  const soon = addDays(todayStr(), 3);
  const out = [];
  state.questionBanks.forEach((b) => (b.questions || []).forEach((q) => { if (q.rule && !q.excluded) out.push({ b, q, soon: q.sr_nextReview && q.sr_nextReview <= soon ? 1 : 0 }); }));
  return out.sort((x, y) => (y.soon - x.soon) || ((y.q.wrong || 0) - (x.q.wrong || 0))).slice(0, 12);
}
function ruleQuote(state, k) {
  const rules = myRules(state);
  if (!rules.length) return null;
  const { b, q } = rules[k % rules.length];
  const allies = alliesJoined(normRpg(state.rpg));
  const a = allies.length ? allies[k % allies.length] : null;
  const head = String(q.q || "").replace(/\s+/g, " ");
  return { t: q.rule, by: `あなたの自分ルール（${b.name}）`, say: `${a ? `${a.name}「` : ""}${RULE_SAYS[k % RULE_SAYS.length]}${a ? "」" : ""}　問題：${head.length > 34 ? head.slice(0, 34) + "…" : head}` };
}
const shuffled = (arr) => { const a = [...arr]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
// face：顔の位置（背景画像の位置 %）。override：メニューにカーソルを合わせたときの説明文
const MENTOR_STYLE = {
  white: { bubble: "#fdfbf5", border: "rgba(176,138,62,0.55)", ring: "#b08a3e", text: "#22335c", sub: "#5b6b8c", by: "#b08a3e", caret: "#b08a3e", font: "'Shippori Mincho B1', serif" },
  classic: { bubble: "#223463", border: "rgba(190,205,230,0.6)", ring: "#c9d3e6", text: "#eef1f6", sub: "#c9d4e2", by: "#dcbc6e", caret: "#c4d4e8", font: null },
};
function MentorBubble({ state, todayCount, theme = "white", avatar, face, override, faces }) {
  const S = MENTOR_STYLE[theme] || MENTOR_STYLE.white;
  const [deck] = useState(() => shuffled(STUDY_QUOTES.map((_, i) => i)));
  const [n, setN] = useState(0);
  // 4回に1回は、今日の様子に合わせたひとことを話す
  const status = n % 4 === 3 ? mentorStatusLines(state, todayCount) : null;
  // 4回に1回（2番目）は、自分ルールを仲間が話す（ルールがあるとき）
  const rule = !status && n % 4 === 1 ? ruleQuote(state, Math.floor(n / 4)) : null;
  // マイ名言（手帳の「名言」で登録したセリフ）：4回に1回（3番目）。登録が多いときは偉人の名言の番にもまぜる
  const mine = (state.myQuotes || []).filter((x) => x && x.t);
  const myQ = !status && !rule && mine.length && (n % 4 === 2 || (mine.length >= 10 && n % 4 === 0 && n > 0)) ? mine[Math.floor(n / 2) % mine.length] : null;
  const quote = status ? null : rule || (myQ ? { t: myQ.t, by: myQ.by || "マイ名言", say: myQ.say || "" } : null) || STUDY_QUOTES[deck[(n - Math.floor(n / 4)) % deck.length]];
  const font = S.font ? { fontFamily: S.font } : {};
  return (
    <div className="rpg-box px-3 py-3 md:px-4 jp">
      <div className="flex items-start gap-3">
        <div aria-hidden="true" key={faces ? `f${n}` : "f"} className="flex-shrink-0 w-16 h-16 md:w-20 md:h-20" style={{ borderRadius: "50%", backgroundColor: S.bubble, backgroundImage: `url(${faces ? faces[status ? (todayCount === 0 ? "smile" : todayCount >= 50 ? "serious" : "normal") : n === 0 ? "normal" : n % 3 === 1 ? "smile" : n % 5 === 2 ? "surprise" : "normal"] : avatar})`, backgroundSize: faces ? "cover" : "300% auto", backgroundPosition: faces ? "50% 22%" : `${face[0]}% ${face[1]}%`, animation: faces && n ? "sqFadeIn .3s ease-out" : undefined, backgroundRepeat: "no-repeat", border: `2px solid ${S.ring}`, boxShadow: "0 2px 6px rgba(0,0,0,0.18)" }} />
        <button onClick={() => setN(n + 1)} aria-label="次の言葉へ" className="relative flex-1 min-w-0 text-left" style={{ background: S.bubble, border: `1px solid ${S.border}`, borderRadius: 12, padding: "14px 34px 16px 18px", color: S.text, cursor: "pointer", minHeight: 80 }}>
          <span aria-hidden="true" style={{ position: "absolute", left: -7, top: 22, width: 12, height: 12, background: S.bubble, borderLeft: `1px solid ${S.border}`, borderBottom: `1px solid ${S.border}`, transform: "rotate(45deg)" }} />
          {override ? (
            <span className="text-[16px] md:text-[19px] leading-relaxed" style={{ ...font, fontWeight: 700 }}>{override}</span>
          ) : status ? (
            <span key={n} className="block text-[18px] md:text-[22px] leading-relaxed" style={{ ...font, fontWeight: 700, animation: "sqFadeIn .3s ease-out" }}>{status[Math.floor(n / 4) % status.length]}</span>
          ) : (
            <span key={n} className="block" style={{ animation: "sqFadeIn .3s ease-out" }}>
              <span className="block text-[21px] md:text-[27px] leading-snug" style={{ ...font, fontWeight: 800, letterSpacing: "0.03em" }}>「{quote.t}」</span>
              <span className="block text-right text-xs md:text-sm mt-1" style={{ color: S.by, fontWeight: 700 }}>― {quote.by}</span>
              <span className="block text-[15px] md:text-[18px] leading-relaxed mt-1.5" style={{ ...font, color: S.sub, fontWeight: 600 }}>{quote.say}</span>
            </span>
          )}
          <span aria-hidden="true" style={{ position: "absolute", right: 12, bottom: 8, fontSize: 11, color: S.caret, animation: "sqCaret 1.2s ease-in-out infinite" }}>{theme === "white" ? "◆" : "▼"}</span>
        </button>
      </div>
    </div>
  );
}

function SignpostHome({ state, todayCount, onCommand }) {
  const P = THEME_PAL.white;
  const [focus, setFocus] = useState(null);
  const [open, setOpen] = useState(null);
  const [imgOk, setImgOk] = useState(true);
  const player = state.player;
  const xpNeeded = getXpForNextLevel(player.level);
  const mainAch = player.mainTitleId ? player.achievements.find((a) => a.id === player.mainTitleId) : null;
  const title = mainAch ? mainAch.title : getLevelTitle(player.level);
  const cls = getClassInfo(state);
  const pet = getPetInfo(state);
  const aw = getAwakening(state);
  const r = normRpg(state.rpg);
  const eqRows = RPG_SLOTS.map((s) => { const inv = r.inventory.find((v) => v.u === r.equipped[s.id]); return { slot: s, it: rpgInvItem(inv) }; });
  const d = new Date();
  const code = `${String(d.getFullYear()).slice(2)}${String(d.getMonth() + 1).padStart(2, "0")}${String(d.getDate()).padStart(2, "0")}`;
  let doneToday = 0;
  for (const b of state.questionBanks) for (const q of b.questions || []) if (Array.isArray(q.ah) && q.ah.some((c) => c.startsWith(code))) doneToday++;
  const post = SIGNPOSTS.find((p) => p.id === focus);
  const tool = SIGN_TOOLS.find((t) => t.id === focus);
  const message = post ? post.desc(todayCount) : tool ? tool.desc : null;
  const stg = heroStage(player.level);
  const hc = homeCharOf(state); // ホームに出すキャラクター（設定で変えられる）
  const subLine = [`姿：${stg.name}`, cls ? `クラス：${cls.rankName}` : null, mainAch && mainAch.job ? `称号：${mainAch.job}` : null].filter(Boolean).join("　／　");
  const mincho = { fontFamily: "'Shippori Mincho B1', serif" };
  const clickPost = (p) => {
    setFocus(p.id);
    if (p.items.length === 1) onCommand(p.items[0].id);
    else setOpen(open === p.id ? null : p.id);
  };

  const HL = homeLayoutOf(state);
  const showMenu = !HL.hidden.has("top:menu"), showHero = !HL.hidden.has("top:hero"), showMentor = !HL.hidden.has("top:mentor");
  return (
    <div className="space-y-3 mb-4" style={{ color: P.text }}>
      <div className={showMenu && showHero ? "grid gap-3 md:grid-cols-[300px_1fr]" : "grid gap-3"}>
        {/* 道しるべ */}
        {showMenu && <div className="rpg-box p-3 order-2 md:order-1 flex flex-col gap-2" onMouseLeave={() => setFocus(null)}>
          <div className="flex items-center gap-2 text-[13px]" style={{ ...mincho, fontWeight: 700, color: "#b08a3e", letterSpacing: "0.3em" }}>
            <span style={{ flex: 1, height: 1, background: P.divider }} />道しるべ<span style={{ flex: 1, height: 1, background: P.divider }} />
          </div>
          {SIGNPOSTS.map((p) => {
            const on = focus === p.id || open === p.id;
            const badge = p.id === "knowledge" && todayCount > 0 ? todayCount : null;
            return (
              <div key={p.id}>
                <button onClick={() => clickPost(p)} onMouseEnter={() => setFocus(p.id)} onFocus={() => setFocus(p.id)} className="w-full text-left"
                  style={{ display: "block", padding: 1.5, border: "none", background: on ? "#b08a3e" : "rgba(176,138,62,0.55)", clipPath: "polygon(0 0, calc(100% - 22px) 0, 100% 50%, calc(100% - 22px) 100%, 0 100%)", cursor: "pointer" }}>
                  <span className="flex items-center gap-2" style={{ minHeight: 54, padding: "6px 32px 6px 10px", background: on ? "linear-gradient(90deg, #f6ead0 0%, #fdfaf2 70%)" : "linear-gradient(90deg, #fdfbf5 0%, #f8f4ea 100%)", clipPath: "polygon(0 0, calc(100% - 21px) 0, 100% 50%, calc(100% - 21px) 100%, 0 100%)" }}>
                    <span style={{ width: 12, fontSize: 11, color: on ? P.cursor : "transparent" }}>◆</span>
                    <span className="flex-1 min-w-0 flex flex-col">
                      <span style={{ ...mincho, fontSize: 19, fontWeight: 800, letterSpacing: "0.12em", color: P.text }}>{p.label}</span>
                      <span className="jp text-[11px] truncate" style={{ color: P.sub }}>{p.sub}</span>
                    </span>
                    {badge && <span className="jp text-[11px] px-1.5" style={{ background: P.badgeBg, color: "#ffffff", borderRadius: 999, minWidth: 22, textAlign: "center" }}>{badge}</span>}
                  </span>
                </button>
                {open === p.id && (
                  <div className="flex gap-1.5 mt-1.5 ml-5" style={{ animation: "sqFadeIn .25s ease-out" }}>
                    {p.items.map((it) => (
                      <button key={it.id + it.label} onClick={() => onCommand(it.id)} className="flex-1" style={{ minHeight: 44, padding: "0 8px", background: "#fdfbf5", border: "1px solid #b08a3e", borderRadius: 3, color: P.text, ...mincho, fontSize: 14, fontWeight: 700, cursor: "pointer" }}>
                        {it.label}{it.id === "today" && todayCount > 0 ? `（${todayCount}）` : ""}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
          <div style={{ height: 1, margin: "2px 0", background: P.divider }} />
          <div className="grid grid-cols-5 md:grid-cols-3 gap-1.5">
            {SIGN_TOOLS.map((t) => (
              <button key={t.id} onClick={() => { setFocus(t.id); onCommand(t.id); }} onMouseEnter={() => setFocus(t.id)} onFocus={() => setFocus(t.id)}
                style={{ minHeight: 42, padding: "0 4px", background: focus === t.id ? "#f6ead0" : "#fdfbf5", border: `1px solid ${focus === t.id ? "#b08a3e" : "rgba(176,138,62,0.45)"}`, borderRadius: 3, color: P.text, ...mincho, fontSize: 13, fontWeight: 700, cursor: "pointer" }}>{t.label}</button>
            ))}
          </div>
        </div>}

        {/* 主人公 */}
        {showHero && <div className="rpg-box p-3 md:p-5 order-1 md:order-2">
          <div className="flex flex-col sm:flex-row gap-4 md:gap-6">
            <button onClick={() => onCommand("status")} title="ステータス画面へ" className="flex-shrink-0 w-full sm:w-[230px] h-[280px] sm:h-[370px]" style={{ ...P.portraitFrame, position: "relative", marginTop: stg.crest ? 18 : 0, ...(stg.idx > 0 ? { background: stg.frame, boxShadow: stg.glow } : {}), cursor: "pointer" }}>
              <HeroDecor stage={stg} w={230} />
              <div className="w-full h-full overflow-hidden flex items-center justify-center" style={{ borderRadius: "145px 145px 2px 2px", background: "#e9e4d6" }}>
                {imgOk ? (hc.img
                  ? <img key={hc.id} src={hc.img} alt={hc.name} onError={() => setImgOk(false)} style={{ width: "100%", height: "100%", objectFit: "cover", objectPosition: hc.pos, display: "block", animation: "sqFadeIn .35s ease-out" }} />
                  : <StageHeroImg idx={stg.idx} onAllFail={() => setImgOk(false)} style={{ width: "100%", height: "100%", objectFit: "cover", objectPosition: "center 16%", display: "block" }} />
                ) : (
                  <HeroPortrait state={state} size={200} pixel />
                )}
              </div>
            </button>
            <div className="flex-1 min-w-0 flex flex-col gap-3 jp">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-xl md:text-[28px]" style={{ ...mincho, fontWeight: 800, letterSpacing: "0.06em" }}>{title}</span>
                {cls && <span className="text-xs px-2 py-0.5" style={{ ...P.classBadge, ...mincho, fontWeight: 700 }}>{cls.icon} {cls.name}</span>}
                <span className="ml-auto text-sm" style={P.label}>Lv</span><span className="text-3xl" style={{ ...P.gold, ...mincho, fontWeight: 800 }}>{player.level}</span>
              </div>
              {subLine && <div className="text-sm" style={{ color: P.sub }}>{subLine}</div>}
              <ClassicGauge theme="white" label="EXP" value={player.xp} max={xpNeeded} text={`${player.xp} / ${xpNeeded}`} colors={P.gaugeExp} />
              <ClassicGauge theme="white" label="今日の復習" value={doneToday} max={doneToday + todayCount} text={`${doneToday} / ${doneToday + todayCount}`} colors={P.gaugeToday} />
              <ClassicGauge theme="white" label={aw.next ? "記憶の定着（次の★まで）" : "記憶の定着"} value={aw.mastered} max={aw.next || aw.mastered || 1} text={aw.next ? `${aw.mastered} / ${aw.next}` : `${aw.mastered}問`} colors={P.gaugeMastery} />
              <div style={{ height: 1, background: P.divider }} />
              <div className="grid gap-x-3 gap-y-1.5 items-baseline" style={{ gridTemplateColumns: "88px 1fr" }}>
                {eqRows.map(({ slot, it }) => (
                  <Fragment key={slot.id}>
                    <span className="text-xs" style={P.label}>{slot.label}</span>
                    <span className="text-sm truncate" style={{ fontWeight: 700, color: it ? P.text : P.muted }}>{it ? <><GameIcon ch={it.icon} id={it.id} rarity={it.rarity} size={20} /> {it.label}</> : "なし"}{it && <span className="text-[11px] ml-2" style={{ color: P.sub, fontWeight: 400 }}>{fxText(it.fx)}</span>}</span>
                  </Fragment>
                ))}
                <span className="text-xs" style={P.label}>覚醒</span>
                <span style={{ ...P.gold, letterSpacing: 2 }}>{"★".repeat(aw.stars)}<span style={{ color: P.starOff }}>{"★".repeat(5 - aw.stars)}</span></span>
                <span className="text-xs" style={P.label}>相棒</span>
                <span className="text-sm truncate" style={{ fontWeight: 700 }}>{pet ? `${pet.icon} ${pet.name}（${pet.stageName}）` : "まだいません"}</span>
              </div>
            </div>
          </div>
        </div>}
      </div>

      {/* 吹き出し（名言・今日の様子。メニューに合わせると説明） */}
      {showMentor && <MentorBubble state={state} todayCount={todayCount} theme="white" avatar={hc.avatar} face={hc.face} faces={hc.expr ? HERO_FACES : null} override={message} />}
    </div>
  );
}

// ── 学習の工夫の設定 ──
function StudySettings({ ds, onChange }) {
  const st = { ...STUDY_DEFAULTS, ...(ds.study || {}) };
  const set = (patch) => onChange({ study: { ...st, ...patch } });
  const chip = (on) => ({ borderRadius: 999, border: `1px solid ${on ? "var(--gold)" : "var(--rule-soft)"}`, background: on ? "var(--cream)" : "var(--paper)", color: "var(--ink)", fontWeight: on ? 800 : 500, cursor: "pointer" });
  return (
    <div className="jp mb-3">
      <div className="text-xs mb-1" style={{ color: "var(--ink-soft)" }}>学習の工夫</div>
      <div className="px-2 py-2 space-y-2" style={{ background: "var(--paper)", border: "1px solid var(--rule-soft)", borderRadius: 8 }}>
        <div>
          <div className="text-[11px] mb-1" style={{ color: "var(--ink)" }}>答えを見る前の「ひとこと説明」</div>
          <div className="flex flex-wrap gap-1.5 text-[11px]">{[["off", "しない"], ["say", "声に出す（入力なし）"], ["write", "入力する"]].map(([id, l]) => <button key={id} onClick={() => set({ explain: id })} className="px-2.5 py-0.5" style={chip(st.explain === id)}>{l}</button>)}</div>
          <p className="text-[10px] mt-0.5" style={{ color: "var(--ink-mute)" }}>自分の言葉で理由を言ってから答えを見ると、記憶に残りやすくなります。入力した説明は答えの横に出て、メモにも残せます。</p>
        </div>
        <div>
          <div className="text-[11px] mb-1" style={{ color: "var(--ink)" }}>この秒数より長くかかった正解は「あやふや」扱い（早めに復習）</div>
          <div className="flex flex-wrap gap-1.5 text-[11px]">{[15, 25, 40, 60, 0].map((n) => <button key={n} onClick={() => set({ slowSec: n || 9999 })} className="px-2.5 py-0.5" style={chip((st.slowSec || 9999) === (n || 9999))}>{n ? `${n}秒` : "使わない"}</button>)}</div>
        </div>
        <div>
          <div className="text-[11px] mb-1" style={{ color: "var(--ink)" }}>○×・選択肢で正解したとき、自動で次の問題へ進むまで</div>
          <div className="flex flex-wrap gap-1.5 text-[11px]">{AUTO_NEXT_OPTS.map((n) => <button key={n} onClick={() => set({ autoNext: n })} className="px-2.5 py-0.5" style={chip(st.autoNext === n)}>{n ? `${n}秒${n === 1.2 ? "（はじめの設定）" : ""}` : "自動で進まない"}</button>)}</div>
          <p className="text-[10px] mt-0.5" style={{ color: "var(--ink-mute)" }}>「自動で進まない」にすると、正解のあと解説を読んでから「◎ 次へ」か「△ 自信なし」を押して進みます。</p>
        </div>
        <button onClick={() => set({ followUp: !st.followUp })} className="text-[11px] w-full text-left" style={{ background: "none", border: "none", color: "var(--ink)", cursor: "pointer" }}>{st.followUp ? "☑" : "☐"} まちがえたら、同じ条文の類題をすぐ出す（今日の復習）</button>
        <button onClick={() => set({ mix: !st.mix })} className="text-[11px] w-full text-left" style={{ background: "none", border: "none", color: "var(--ink)", cursor: "pointer" }}>{st.mix ? "☑" : "☐"} 今日の復習は、科目をまぜて出す（交互練習）</button>
      </div>
    </div>
  );
}

// ── ホームの並べ替え・非表示：displaySettings.homeLayout = { order:[ブロック], rows:[道しるべの行], hidden:[id] } ──
// hidden の id は、ブロックは "events" など、道しるべの行は "row:task"、主人公と道しるべの中は "top:hero" "top:menu" "top:mentor"
const HOME_BLOCKS = [
  { id: "top", name: "主人公と道しるべ", note: "白金テーマ。クラシックはメニュー" },
  { id: "events", name: "開催中のイベント" },
  { id: "guide", name: "今日の道しるべ" },
  { id: "quest", name: "今日のクエスト" },
  { id: "shelf", name: "資格の本棚" },
  { id: "quals", name: "資格の進捗" },
];
const HOME_TOP_PARTS = [{ id: "hero", name: "主人公の立ち絵とステータス" }, { id: "menu", name: "道しるべ（メニュー）" }, { id: "mentor", name: "吹き出し（名言）" }];
const HOME_ROWS = [
  { id: "task", name: "今日のタスク（学習計画）" }, { id: "review", name: "今日の復習" }, { id: "kijutsu", name: "記述式の復習（道場）" }, { id: "tataki", name: "申請書の叩き込み" }, { id: "hayami", name: "当日の確認カード（試験14日前から）" }, { id: "story", name: "ストーリーのつづき" },
  { id: "goal", name: "今日の目標（試験日から逆算）" }, { id: "final", name: "最終決戦" }, { id: "reflect", name: "今日のふりかえり" },
  { id: "quick", name: "忘れかけの3問" }, { id: "rival", name: "影の受験生" }, { id: "next", name: "次に取れそうな称号" }, { id: "stats", name: "今日の学習・連続学習・達成クエスト" },
];
// 2026年10月22日：今日タブと同じ行（今日のタスク・復習・記述式・叩き込み・今日の目標・忘れかけ）と、下のタブと同じメニューは、はじめは隠す。
// 設定で表示を変えると homeLayout.v2 が付き、そのあとは本人の選んだとおり
const HOME_HIDE_V2 = ["row:task", "row:review", "row:kijutsu", "row:tataki", "row:goal", "row:quick", "top:menu"];
function homeLayoutOf(state) {
  const hl = (state.displaySettings && state.displaySettings.homeLayout) || {};
  const fix = (list, all) => { const ids = all.map((x) => x.id); const got = (Array.isArray(list) ? list : []).filter((id) => ids.includes(id)); return [...got, ...ids.filter((id) => !got.includes(id))]; };
  const hid = Array.isArray(hl.hidden) ? hl.hidden : [];
  return { order: fix(hl.order, HOME_BLOCKS), rows: fix(hl.rows, HOME_ROWS), hidden: new Set(hl.v2 ? hid : [...hid, ...HOME_HIDE_V2]) };
}
function HomeLayoutSettings({ ds, onChange }) {
  const hl = ds.homeLayout || {};
  const L = homeLayoutOf({ displaySettings: ds });
  const save = (patch) => onChange({ homeLayout: { order: L.order, rows: L.rows, ...hl, hidden: [...L.hidden], v2: true, ...patch } });
  const toggle = (id) => { const h = new Set(L.hidden); if (h.has(id)) h.delete(id); else h.add(id); save({ hidden: [...h] }); };
  const move = (key, list, i, d) => { const a = [...list]; const j = i + d; if (j < 0 || j >= a.length) return; [a[i], a[j]] = [a[j], a[i]]; save({ [key]: a }); };
  const item = (label, hid, onUp, onDown, sub, indent) => (
    <div className="flex items-center gap-1.5 py-1" style={{ paddingLeft: indent ? 18 : 0, borderTop: "1px dashed var(--rule-soft)" }}>
      <button onClick={() => toggle(hid)} className="text-xs" style={{ background: "none", border: "none", cursor: "pointer", color: "var(--ink)" }}>{L.hidden.has(hid) ? "☐" : "☑"}</button>
      <span className="flex-1 text-[11px]" style={{ color: L.hidden.has(hid) ? "var(--ink-mute)" : "var(--ink)", textDecoration: L.hidden.has(hid) ? "line-through" : "none" }}>{label}{sub ? <span className="text-[10px] ml-1" style={{ color: "var(--ink-mute)" }}>{sub}</span> : null}</span>
      {onUp && <button onClick={onUp} aria-label="上へ" className="btn-ghost text-[10px] px-1.5 py-0">▲</button>}
      {onDown && <button onClick={onDown} aria-label="下へ" className="btn-ghost text-[10px] px-1.5 py-0">▼</button>}
    </div>
  );
  return (
    <div className="jp mb-3">
      <button onClick={() => onChange({ homeScene: ds.homeScene === false })} className="jp w-full text-left text-xs px-2 py-1.5 mb-2" style={{ background: "var(--paper)", color: "var(--ink)", border: "1px solid var(--rule-soft)" }}>{ds.homeScene === false ? "☐" : "☑"} ホームを街の絵にまとめる（絵の中の印をタップしてひらく。☐ で下のカードの並び）</button>
      <div className="flex items-center text-xs mb-1" style={{ color: "var(--ink-soft)" }}><span className="flex-1">ホームの表示（☑で表示・▲▼で並べ替え）</span><button onClick={() => onChange({ homeLayout: null })} className="text-[10px]" style={{ background: "none", border: "none", color: "var(--ink-mute)", textDecoration: "underline", cursor: "pointer" }}>元に戻す</button></div>
      <div className="px-2 py-1" style={{ background: "var(--paper)", border: "1px solid var(--rule-soft)", borderRadius: 8 }}>
        {L.order.map((id, i) => { const b = HOME_BLOCKS.find((x) => x.id === id); return (
          <div key={id}>
            {item(b.name, id, () => move("order", L.order, i, -1), () => move("order", L.order, i, 1), b.note)}
            {id === "top" && !L.hidden.has("top") && HOME_TOP_PARTS.map((t) => <div key={t.id}>{item(t.name, `top:${t.id}`, null, null, null, true)}</div>)}
            {id === "guide" && !L.hidden.has("guide") && L.rows.map((r, k) => <div key={r}>{item((HOME_ROWS.find((x) => x.id === r) || {}).name, `row:${r}`, () => move("rows", L.rows, k, -1), () => move("rows", L.rows, k, 1), null, true)}</div>)}
          </div>); })}
      </div>
    </div>
  );
}

// ── ホームのメニュー画面（コマンド・立ち絵・ゲージ・メッセージ） ──
const MENU_COMMANDS = [
  { id: "today", label: "今日の復習" },
  { id: "qbank", label: "問題集", desc: "問題集を選んで学習します。周回の記録や苦手問題の書き出しもここから。" },
  { id: "adventure", label: "冒険", desc: "装備・ショップ・ボス戦・転職の神殿・相棒の育成ができます。" },
  { id: "status", label: "ステータス", desc: "能力値、正答率、学習時間の推移を確認します。" },
  { id: "qual", label: "資格", desc: "目指す資格と試験日を管理します。" },
  { id: "task", label: "タスク", desc: "今日やることを登録して、クリアするとEXPがもらえます。" },
  { id: "timer", label: "タイマー", desc: "学習時間を計ります。" },
  { id: "memo", label: "メモ", desc: "フォルダごとに学習メモをまとめます。" },
  { id: "law", label: "条文", desc: "条文番号やキーワードで、条文と問題をまとめて探します。" },
  { id: "option", label: "設定", desc: "テーマ、文字の大きさ・フォント、タイトル画面の表示を変えられます。" },
];
function MenuHome({ state, todayCount, onCommand }) {
  const [focus, setFocus] = useState(null);
  const [imgOk, setImgOk] = useState(true);
  const player = state.player;
  const xpNeeded = getXpForNextLevel(player.level);
  const mainAch = player.mainTitleId ? player.achievements.find((a) => a.id === player.mainTitleId) : null;
  const title = mainAch ? mainAch.title : getLevelTitle(player.level);
  const cls = getClassInfo(state);
  const pet = getPetInfo(state);
  const aw = getAwakening(state);
  const r = normRpg(state.rpg);
  const eqRows = RPG_SLOTS.map((s) => { const inv = r.inventory.find((v) => v.u === r.equipped[s.id]); return { slot: s, it: rpgInvItem(inv) }; });
  // 今日すでに解いた問題数（回答の記録から）
  const d = new Date();
  const code = `${String(d.getFullYear()).slice(2)}${String(d.getMonth() + 1).padStart(2, "0")}${String(d.getDate()).padStart(2, "0")}`;
  let doneToday = 0;
  for (const b of state.questionBanks) for (const q of b.questions || []) if (Array.isArray(q.ah) && q.ah.some((c) => c.startsWith(code))) doneToday++;
  const active = focus || "today";
  const cmd = MENU_COMMANDS.find((c) => c.id === active);
  const message = focus ? (cmd.id === "today" ? (todayCount > 0 ? `期限が来た問題と未学習の問題に挑みます。今日の復習は あと${todayCount}問。` : "今日の復習は完了しています。未学習の問題に進むこともできます。") : cmd.desc) : null;
  const subLine = [cls ? `クラス：${cls.rankName}` : null, mainAch && mainAch.job ? `称号：${mainAch.job}` : null].filter(Boolean).join("　／　");

  return (
    <div className="space-y-3 mb-4">
      <div className="grid gap-3 md:grid-cols-[210px_1fr]">
        {/* コマンド */}
        <div className="flex flex-col gap-3 order-2 md:order-1">
          <div className="rpg-box p-2" onMouseLeave={() => setFocus(null)}>
            <div className="grid grid-cols-2 md:grid-cols-1 gap-0.5">
              {MENU_COMMANDS.map((c) => {
                const on = active === c.id;
                const badge = c.id === "today" && todayCount > 0 ? todayCount : null;
                return (
                  <button key={c.id} onClick={() => onCommand(c.id)} onMouseEnter={() => setFocus(c.id)} onFocus={() => setFocus(c.id)}
                    className="jp flex items-center gap-1.5 text-left" style={{ ...(on ? CL.rowOn : CL.rowOff), minHeight: 44, padding: "0 10px 0 6px", border: "none", borderRadius: 3, color: "#eef1f6", fontSize: 15, fontWeight: 700, cursor: "pointer" }}>
                    <span style={{ width: 12, fontSize: 11, color: on ? "#c8d6ea" : "transparent" }}>▶</span>
                    <span className="flex-1">{c.label}</span>
                    {badge && <span className="text-[11px] px-1.5" style={{ background: "#a24a45", color: "#fff", borderRadius: 999, minWidth: 22, textAlign: "center" }}>{badge}</span>}
                  </button>
                );
              })}
            </div>
          </div>
          <div className="rpg-box px-4 py-3 jp flex flex-col gap-1.5">
            <div className="flex justify-between items-baseline"><span className="text-xs" style={CL.label}>覚醒</span><span style={{ ...CL.gold, letterSpacing: 2 }}>{"★".repeat(aw.stars)}<span style={{ color: "#4c5a75" }}>{"★".repeat(5 - aw.stars)}</span></span></div>
            <div className="flex justify-between items-baseline gap-2"><span className="text-xs" style={CL.label}>相棒</span><span className="text-sm truncate" style={{ fontWeight: 700 }}>{pet ? `${pet.icon} ${pet.name}（${pet.stageName}）` : "まだいません"}</span></div>
          </div>
        </div>

        {/* パーティ */}
        <div className="rpg-box p-3 md:p-4 order-1 md:order-2">
          <div className="flex flex-col sm:flex-row gap-4">
            <button onClick={() => onCommand("status")} title="ステータス画面へ" className="flex-shrink-0 w-full sm:w-[220px] h-[240px] sm:h-[330px] overflow-hidden relative" style={{ border: "2px solid #e4e9f2", borderRadius: 4, boxShadow: "0 0 0 3px #0a1226, 0 0 0 4px rgba(160,185,215,0.6), 0 0 14px rgba(90,115,170,0.25)", background: "#141c36", padding: 0, cursor: "pointer" }}>
              {imgOk ? (
                <img src={HERO_URL} alt="主人公の立ち絵" onError={() => setImgOk(false)} style={{ width: "100%", height: "100%", objectFit: "cover", objectPosition: "center 12%", display: "block" }} />
              ) : (
                <div className="w-full h-full flex items-center justify-center"><HeroPortrait state={state} size={200} pixel /></div>
              )}
            </button>
            <div className="flex-1 min-w-0 flex flex-col gap-3 jp">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-xl md:text-2xl" style={{ fontWeight: 800, letterSpacing: 1 }}>{title}</span>
                {cls && <span className="text-xs px-2 py-0.5" style={{ background: "#34508c", border: "1px solid #b6c6e0", borderRadius: 3, fontWeight: 700 }}>{cls.icon} {cls.name}</span>}
                <span className="ml-auto text-sm" style={CL.label}>Lv</span><span className="text-3xl" style={{ ...CL.gold, fontWeight: 800 }}>{player.level}</span>
              </div>
              {subLine && <div className="text-sm" style={{ color: "#c9d4e2" }}>{subLine}</div>}
              <ClassicGauge label="EXP" value={player.xp} max={xpNeeded} text={`${player.xp} / ${xpNeeded}`} colors={["#3d5c9e", "#9db6dc"]} />
              <ClassicGauge label="今日の復習" value={doneToday} max={doneToday + todayCount} text={`${doneToday} / ${doneToday + todayCount}`} colors={["#a87d45", "#dcc287"]} />
              <ClassicGauge label={aw.next ? "記憶の定着（次の★まで）" : "記憶の定着"} value={aw.mastered} max={aw.next || aw.mastered || 1} text={aw.next ? `${aw.mastered} / ${aw.next}` : `${aw.mastered}問`} colors={["#3e7468", "#9cc8bb"]} />
              <div style={{ height: 1, background: "linear-gradient(90deg, rgba(160,185,215,0), rgba(160,185,215,0.55), rgba(160,185,215,0))" }} />
              <div>
                <div className="text-sm mb-1.5" style={{ ...CL.label, fontWeight: 700 }}>装備</div>
                <div className="grid gap-1.5" style={{ gridTemplateColumns: "88px 1fr" }}>
                  {eqRows.map(({ slot, it }) => (
                    <Fragment key={slot.id}>
                      <span className="text-xs" style={CL.label}>{slot.label}</span>
                      <span className="text-sm truncate" style={{ fontWeight: 700, color: it ? "#eef1f6" : "#7f8aa6" }}>{it ? `${it.icon} ${it.label}` : "なし"}{it && <span className="text-[11px] ml-2" style={{ color: "#c9d4e2", fontWeight: 400 }}>{fxText(it.fx)}</span>}</span>
                    </Fragment>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* 吹き出し（名言・今日の様子。メニューに合わせると説明） */}
      <MentorBubble state={state} todayCount={todayCount} theme="classic" avatar={HERO_URL} face={[52, 13]} override={message} />
    </div>
  );
}

// ============ 問題文の表示（フォント・文字サイズ） ============
const QFONTS = [
  { id: "dot", label: "標準（テーマに合わせる）", css: "'DotGothic16', 'Hiragino Kaku Gothic ProN', sans-serif" },
  { id: "mincho", label: "明朝体（BIZ UD明朝）", css: "'BIZ UDMincho', 'Yu Mincho', 'YuMincho', 'Hiragino Mincho ProN', 'MS Mincho', serif", web: "BIZ+UDMincho" },
  { id: "mincho-sys", label: "明朝体（端末の標準）", css: "'Yu Mincho', 'YuMincho', 'Hiragino Mincho ProN', 'MS Mincho', serif" },
  { id: "gothic", label: "ゴシック体（BIZ UDPゴシック）", css: "'BIZ UDPGothic', 'Yu Gothic', 'YuGothic', 'Hiragino Sans', 'Meiryo', sans-serif", web: "BIZ+UDPGothic" },
];
const QSIZES = [
  { id: "auto", label: "標準", px: null },
  { id: "s", label: "小", px: 15 },
  { id: "l", label: "大", px: 20 },
  { id: "xl", label: "特大", px: 23 },
];
const DISPLAY_DEFAULTS = { qFont: "dot", qSize: "auto", theme: "white", showTitle: true };
// テーマの一新：これまでの設定を一度だけ白金テーマに切り替える（その後は自由に選べる）
const migrateDisplay = (ds) => (ds.themeV >= 2 ? ds : { ...ds, theme: "white", themeV: 2 });

// 問題文・答え（class="qtext"）にフォントとサイズを当てる
function QTextStyle({ settings }) {
  const ds = { ...DISPLAY_DEFAULTS, ...(settings || {}) };
  let font = QFONTS.find((f) => f.id === ds.qFont) || QFONTS[0];
  // クラシックテーマでは「標準」を丸ゴシックにする
  if (font.id === "dot" && ds.theme === "classic") font = { id: "dot", css: "'M PLUS Rounded 1c', 'Hiragino Maru Gothic ProN', sans-serif" };
  if (font.id === "dot" && ds.theme === "white") font = { id: "dot", css: "'Zen Kaku Gothic New', 'Hiragino Kaku Gothic ProN', sans-serif" };
  const size = QSIZES.find((z) => z.id === ds.qSize) || QSIZES[0];
  useEffect(() => {
    if (!font.web) return;
    const id = "qfont-" + font.id;
    if (document.getElementById(id)) return;
    const link = document.createElement("link");
    link.id = id; link.rel = "stylesheet";
    link.href = `https://fonts.googleapis.com/css2?family=${font.web}:wght@400;700&display=swap`;
    document.head.appendChild(link);
  }, [font.id]);
  const css = `.qtext{font-family:${font.css} !important;${size.px ? `font-size:${size.px}px !important;` : ""}${font.id !== "dot" ? "line-height:1.85;" : ""}}
.qtext-list{font-family:${font.css} !important;}`;
  return <style>{css}</style>;
}

// 文字の設定パネル（画面上部の「Aa 文字」から開く）
// ── 通知（毎日のお知らせ）：この端末の宛先を userdata/{uid}/push/{端末id} に保存。送るのは GitHub の自動実行（scripts/notify） ──
const PUSH_SLOTS = [[7, "朝7時"], [12, "昼12時"], [20, "夜20時"], [22, "夜22時"]];
const pushDeviceId = () => { try { let id = localStorage.getItem("sq-push-device"); if (!id) { id = uid(); localStorage.setItem("sq-push-device", id); } return id; } catch (e) { return "device"; } };
function PushSettings({ uid: userId }) {
  const [doc, setDoc] = useState(undefined); // undefined=読み込み中 / null=未登録
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const dev = pushDeviceId();
  const ref = userId ? fbDb.collection("userdata").doc(userId).collection("push").doc(dev) : null;
  useEffect(() => { if (!ref) return; ref.get().then((sn) => setDoc(sn.exists ? sn.data() : null)).catch(() => setDoc(null)); }, [userId]);
  const ios = /iPhone|iPad|iPod/.test(navigator.userAgent);
  const standalone = window.navigator.standalone || (window.matchMedia && window.matchMedia("(display-mode: standalone)").matches);
  const supported = "Notification" in window && "serviceWorker" in navigator && "PushManager" in window;
  const enable = async () => {
    setBusy(true); setMsg("");
    try {
      const perm = await window.Notification.requestPermission();
      if (perm !== "granted") throw new Error("通知が許可されませんでした。端末の設定で、このアプリの通知を「許可」にしてください。");
      const token = await getPushToken();
      const data = { token, enabled: true, hours: (doc && doc.hours) || [20], ua: navigator.userAgent.slice(0, 120), updatedAt: new Date().toISOString() };
      await ref.set(data);
      setDoc(data); setMsg("この端末で通知を受け取れるようになりました！");
    } catch (e) { setMsg(String((e && e.message) || e)); }
    setBusy(false);
  };
  const save = async (patch) => { const data = { ...doc, ...patch, updatedAt: new Date().toISOString() }; setDoc(data); try { await ref.set(data); } catch (e) { setMsg("保存できませんでした。通信状態を確かめてください。"); } };
  const test = async () => { try { const reg = await navigator.serviceWorker.ready; await reg.showNotification("Study Quest（ためし）", { body: "通知はこのように表示されます。", icon: "icon-v2-192.png", tag: "sq-test" }); } catch (e) { setMsg("ためしの通知を出せませんでした。"); } };
  const box = { background: "var(--cream)", border: "1px solid var(--rule-soft)", borderRadius: 8, color: "var(--ink-soft)", lineHeight: 1.7 };
  return (
    <div className="jp mb-3">
      <div className="text-xs mb-1" style={{ color: "var(--ink-soft)" }}>毎日のお知らせ（通知）</div>
      <div className="text-[11px] px-3 py-2 space-y-2" style={box}>
        {!FCM_VAPID_KEY ? <div>通知の準備（鍵の設定）がまだです。設定が終わると、ここから申し込めるようになります。</div>
          : ios && !standalone ? <div>iPhone・iPad で通知を受け取るには、まず「ホーム画面に追加」して、ホーム画面のアイコンからこのアプリを開いてください。</div>
          : !supported ? <div>この端末・ブラウザは通知に対応していません。</div>
          : doc === undefined ? <div>読み込んでいます…</div>
          : !doc || !doc.enabled ? (
            <>
              <div>毎日決まった時刻に「今日の復習があと○問」などをお知らせします。</div>
              <button onClick={enable} disabled={busy} className="btn-primary w-full py-2 text-xs">{busy ? "申し込んでいます…" : "この端末で通知を受け取る"}</button>
            </>
          ) : (
            <>
              <div style={{ color: "var(--sage)", fontWeight: 800 }}>✓ この端末で通知を受け取っています</div>
              <div className="flex flex-wrap gap-1.5">
                {PUSH_SLOTS.map(([h, l]) => { const on = (doc.hours || []).includes(h); return <button key={h} onClick={() => save({ hours: on ? (doc.hours || []).filter((x) => x !== h) : [...(doc.hours || []), h].sort((a, b) => a - b) })} className="text-[11px] px-2.5 py-1" style={{ borderRadius: 999, border: `1px solid ${on ? "var(--gold)" : "var(--rule-soft)"}`, background: on ? "var(--paper)" : "transparent", color: "var(--ink)", fontWeight: on ? 800 : 500, cursor: "pointer" }}>{on ? "✓ " : ""}{l}</button>; })}
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                <button onClick={test} className="btn-ghost py-1.5 text-[11px]">ためしに表示</button>
                <button onClick={() => save({ enabled: false })} className="btn-ghost py-1.5 text-[11px]">通知を止める</button>
              </div>
              <div className="text-[10px]" style={{ color: "var(--ink-mute)" }}>※ 時刻は目安です（数分〜数十分ずれることがあります）。</div>
            </>
          )}
        {msg && <div style={{ color: "var(--gold)", fontWeight: 700 }}>{msg}</div>}
      </div>
    </div>
  );
}

// 記録（ステータス）を隠したときは、控えと健康診断を⚙設定に出す（parts/status.jsx から借りる）
const HealthPanelLazy = lazyPart(() => import("./parts/status.jsx"), "HealthPanel");
const BackupPanelLazy = lazyPart(() => import("./parts/status.jsx"), "BackupPanel");
function DisplaySettingsPanel({ settings, onChange, onClose, uid: userId, onReset, state }) {
  const ds = { ...DISPLAY_DEFAULTS, ...(settings || {}) };
  return (
    <div className="rpg-box mb-4 p-1">
      <div className="rpg-inner-border">
        <div className="flex items-center justify-between mb-2">
          <div className="jp text-sm" style={{ color: "var(--ink)" }}>Aa 表示の設定</div>
          <button onClick={onClose} className="jp text-[10px] px-1.5 py-0.5" style={{ border: "1px solid var(--rule-soft)", background: "var(--paper)", color: "var(--ink-soft)" }}>✕ 閉じる</button>
        </div>
        <div className="jp text-xs mb-1" style={{ color: "var(--ink-soft)" }}>テーマ</div>
        <div className="grid grid-cols-3 gap-1 mb-2">
          {[["white", "白金"], ["classic", "クラシック"], ["dot", "ドット（旧）"]].map(([id, label]) => (
            <button key={id} onClick={() => onChange({ theme: id })} className="jp py-1.5 px-1 text-xs" style={{ background: ds.theme === id ? "var(--sky-deep)" : "var(--paper)", color: ds.theme === id ? "var(--paper)" : "var(--ink)", border: "1px solid var(--rule)" }}>{label}</button>
          ))}
        </div>
        <button onClick={() => onChange({ showTitle: ds.showTitle === false })} className="jp w-full text-left text-xs px-2 py-1.5 mb-3" style={{ background: "var(--paper)", color: "var(--ink)", border: "1px solid var(--rule-soft)" }}>
          {ds.showTitle === false ? "☐" : "☑"} 起動時にタイトル画面を表示する（白金・クラシック）
        </button>
        {!(window.navigator.standalone || (window.matchMedia && window.matchMedia("(display-mode: standalone)").matches)) && (
          <div className="jp text-[11px] mb-3 px-3 py-2" style={{ background: "var(--cream)", border: "1px solid var(--rule-soft)", borderRadius: 8, color: "var(--ink-soft)", lineHeight: 1.7 }}>
            <b style={{ color: "var(--ink)" }}>アプリのように使う：</b>iPhone・iPad は Safari でこのページを開き、共有ボタン（□に↑）→「ホーム画面に追加」。PC の Chrome・Edge は、アドレス欄の右の「インストール」から。ホーム画面のアイコンから、画面いっぱいで開けます。
          </div>
        )}
        <PushSettings uid={userId} />
        <StudySettings ds={ds} onChange={onChange} />
        <FeatureSettings ds={ds} onChange={onChange} />
        <HomeLayoutSettings ds={ds} onChange={onChange} />
        <div className="jp text-xs mb-1" style={{ color: "var(--ink-soft)" }}>ホームのキャラクター（白金テーマ）</div>
        <div className="grid grid-cols-4 gap-1.5 mb-3">
          {HOME_CHARS.map((c) => {
            const on = (ds.homeChar || "hero") === c.id;
            return (
              <button key={c.id} onClick={() => onChange({ homeChar: c.id })} className="jp flex flex-col items-center gap-1 py-1.5" style={{ background: on ? "var(--cream)" : "var(--paper)", border: `1px solid ${on ? "var(--gold)" : "var(--rule-soft)"}`, borderRadius: 8, cursor: "pointer" }}>
                <span style={{ width: 40, height: 40, borderRadius: "50%", border: `2px solid ${on ? "#b08a3e" : "#d8c9a3"}`, backgroundColor: "#e9e4d6", backgroundImage: `url(${c.avatar})`, backgroundSize: "300% auto", backgroundPosition: `${c.face[0]}% ${c.face[1]}%` }} />
                <span className="text-[10px]" style={{ color: "var(--ink)", fontWeight: on ? 800 : 500 }}>{c.name}</span>
              </button>
            );
          })}
        </div>
        <div className="jp text-xs mb-1" style={{ color: "var(--ink-soft)" }}>上の帯のアイコン（現在地の横。アイコンをタップしても変えられます）</div>
        <div className="mb-3"><BarCharPicker cur={ds.barChar} onPick={(id) => onChange({ barChar: id })} /></div>
        <div className="jp text-xs mb-1" style={{ color: "var(--ink-soft)" }}>バトル</div>
        <button onClick={() => onChange({ battle: ds.battle === false })} className="jp w-full text-left text-xs px-2 py-1.5 mb-1" style={{ background: "var(--paper)", color: "var(--ink)", border: "1px solid var(--rule-soft)" }}>
          {ds.battle === false ? "☐" : "☑"} 問題を解くときにバトルの演出を出す
        </button>
        <div className="jp text-xs mb-1" style={{ color: "var(--ink-soft)" }}>ひっかけ言葉の印（問題文の「できない」「以外」「限り」などに点線）</div>
        <div className="grid grid-cols-3 gap-1.5 mb-3">
          {[[null, "自動"], [true, "オン"], [false, "オフ"]].map(([v, l]) => { const cur = ds.trapMark === undefined ? null : ds.trapMark; const on = cur === v; return <button key={l} onClick={() => onChange({ trapMark: v })} className="jp text-xs py-1.5" style={{ background: on ? "var(--sky-deep)" : "var(--paper)", color: on ? "var(--paper)" : "var(--ink)", border: "1px solid var(--rule-soft)", borderRadius: 6 }}>{l}</button>; })}
        </div>
        <p className="jp text-[10px] -mt-2 mb-3" style={{ color: "var(--ink-mute)" }}>自動：まちがえた原因に「👓 読み違い」を3回以上選ぶと、印がつくようになります。</p>
        <button onClick={() => { const on = !ds.sfx; SFX.enabled = on; if (on) SFX.play("hit"); onChange({ sfx: on }); }} className="jp w-full text-left text-xs px-2 py-1.5 mb-3" style={{ background: "var(--paper)", color: "var(--ink)", border: "1px solid var(--rule-soft)" }}>
          {ds.sfx ? "☑" : "☐"} 効果音を鳴らす（攻撃・会心・レベルアップなど）
        </button>
        <div className="jp text-xs mb-1" style={{ color: "var(--ink-soft)" }}>問題文のフォント</div>
        <div className="grid grid-cols-2 gap-1 mb-3">
          {QFONTS.map((f) => (
            <button key={f.id} onClick={() => onChange({ qFont: f.id })} className="py-1.5 px-1 text-xs" style={{ fontFamily: f.css, background: ds.qFont === f.id ? "var(--sky-deep)" : "var(--paper)", color: ds.qFont === f.id ? "var(--paper)" : "var(--ink)", border: "1px solid var(--rule)" }}>{f.label}</button>
          ))}
        </div>
        <div className="jp text-xs mb-1" style={{ color: "var(--ink-soft)" }}>文字の大きさ</div>
        <div className="grid grid-cols-4 gap-1 mb-3">
          {QSIZES.map((z) => (
            <button key={z.id} onClick={() => onChange({ qSize: z.id })} className="jp py-1.5 text-xs" style={{ background: ds.qSize === z.id ? "var(--sky-deep)" : "var(--paper)", color: ds.qSize === z.id ? "var(--paper)" : "var(--ink)", border: "1px solid var(--rule)" }}>{z.label}</button>
          ))}
        </div>
        <div className="jp text-[10px] mb-1" style={{ color: "var(--ink-mute)" }}>見本</div>
        <div className="qtext jp text-base md:text-lg p-2" style={{ background: "var(--paper)", border: "1px solid var(--rule-soft)", color: "var(--ink)" }}>
          甲建物の附属建物を分割して乙建物の附属建物に合併する建物の分割の登記及び建物の合併の登記の申請は、一の申請情報によってすることができる。
        </div>
        <p className="jp text-[10px] mt-2" style={{ color: "var(--ink-mute)" }}>フォントと大きさは問題文と答えの表示に使われます。設定はほかの端末にも同期されます。</p>
        {state && userId && featOffIn(ds.featuresOff, "noteStatus") && (
          <div className="mt-3">
            <div className="jp text-xs mb-1" style={{ color: "var(--ink-soft)" }}>データの健康診断・学習記録の控え（手帳の「記録」を隠しているあいだはここに）</div>
            <HealthPanelLazy state={state} />
            <BackupPanelLazy state={state} uid={userId} />
          </div>
        )}
        {onReset && <ResetPanel uid={userId} onReset={onReset} />}
      </div>
    </div>
  );
}

// 問題ごとの回答の記録（何回目を何日に解いたか）
function AnswerHistory({ q, compact = false }) {
  const ah = Array.isArray(q && q.ah) ? q.ah : [];
  if (ah.length === 0) return null;
  const mark = { s: "◎", u: "△", w: "✕" };
  const color = { s: "var(--sage)", u: "var(--slate)", w: "var(--brick)" };
  const items = compact ? ah.slice(-8) : ah;
  const offset = ah.length - items.length;
  return (
    <div className="flex flex-wrap gap-1 mt-1 items-center">
      <span className="jp text-[10px]" style={{ color: "var(--ink-mute)" }}>{compact ? "回答日" : "回答の記録"}</span>
      {offset > 0 && <span className="jp text-[10px]" style={{ color: "var(--ink-mute)" }}>…</span>}
      {items.map((c, i) => {
        const m = Number(c.slice(2, 4)), d = Number(c.slice(4, 6)), r = c[6];
        return (
          <span key={i} className="jp text-[10px] px-1" title={`${offset + i + 1}回目（20${c.slice(0, 2)}/${m}/${d}）`} style={{ border: `1px solid ${color[r] || "var(--rule-soft)"}`, color: color[r] || "var(--ink-soft)", background: "var(--paper)" }}>
            {compact ? "" : `${offset + i + 1}回目 `}{m}/{d}{mark[r] || ""}
          </span>
        );
      })}
    </div>
  );
}

// ============ 間隔反復（FSRS：Ankiの現行アルゴリズム） ============
// ボタンとAnkiの評価の対応：✕ 不正解 = Again / △ 自信なし = Hard / ◎ 確実 = Good
// 次の出題日は「YYYY-MM-DD」（端末の日付）で sr_nextReview に保存する。
// FSRSの記憶状態は問題ごとに fs = { s:安定度, d:難しさ, st:状態, r:回答回数, l:忘却回数, lr:前回の回答時刻 } で保存する。
const SR_DEFAULTS = { retention: 0.9, maxInterval: 365 }; // 目標記憶率90%（Ankiの標準）・最大間隔1年
const fsrsSchedulerCache = new Map();
// 試験前の仕上げ：いちばん近い試験日の30日前から、目標の記憶率を95%に上げる（設定 srSettings.finish で切りかえ。既定はオン）
const FINISH_DAYS = 30, FINISH_RETENTION = 0.95;
// ── 復習の山をならす（2026年10月26日）：srSettings.dailyCap（1日の上限。0＝しない）をこえた復習は、記憶率の高い問題から明日以降の7日間（上限に余裕のある日）へずらす。
//    次に出す日（sr_nextReview）だけを変え、FSRS の記録（fs）はそのまま。srSettings.autoLevel で毎朝自動（rpg.levelDay）──
const LEVEL_CAPS = [0, 50, 80, 120, 200];
const LEVEL_SPREAD = 7;
function levelPlan(state) {
  const cap = (state.srSettings || {}).dailyCap || 0;
  if (!cap) return null;
  const today = todayStr();
  const sc = studyScope(state);
  const sch = getFsrsScheduler(effectiveSr(state)), now = new Date();
  const due = [];
  const load = {};
  for (let i = 1; i <= LEVEL_SPREAD; i++) load[addDays(today, i)] = 0;
  state.questionBanks.forEach((b) => {
    if (!sc.inScope(b)) return;
    (b.questions || []).forEach((q) => {
      if (q.excluded || !q.sr_nextReview) return;
      if (load[q.sr_nextReview] !== undefined) { load[q.sr_nextReview]++; return; }
      if (q.sr_nextReview > today) return;
      let r = 0; try { r = sch.get_retrievability(toFsrsCard(q, now), now, false); } catch (e) { r = 0; }
      due.push({ id: q.id, r });
    });
  });
  if (due.length <= cap) return { cap, n: due.length, over: 0, shift: {} };
  due.sort((a, b) => a.r - b.r); // 忘れかけを今日に残す
  const extra = due.slice(cap);
  const days = Object.keys(load).sort();
  const shift = {};
  extra.forEach((x) => {
    const d = days.find((k) => load[k] < cap) || days.reduce((m, k) => (load[k] < load[m] ? k : m), days[0]);
    load[d]++; shift[x.id] = d;
  });
  return { cap, n: due.length, over: extra.length, shift };
}
const levelApply = (shift) => window.dispatchEvent(new CustomEvent("sq-sr-shift", { detail: { shift } }));
function finishInfo(state) {
  const sr = state.srSettings || {};
  if (sr.finish === false) return null;
  const qs = (state.qualifications || []).filter((q) => !q.acquired && q.examDate).sort((a, b) => (a.examDate < b.examDate ? -1 : 1));
  const d = qs[0] ? daysUntil(qs[0].examDate) : null;
  return d !== null && d >= 0 && d <= FINISH_DAYS ? { days: d, qual: qs[0] } : null;
}
function effectiveSr(state) {
  const base = { ...SR_DEFAULTS, ...(state.srSettings || {}) };
  return finishInfo(state) ? { ...base, retention: Math.max(base.retention, FINISH_RETENTION) } : base;
}
function getFsrsScheduler(settings) {
  const r = (settings && settings.retention) || SR_DEFAULTS.retention;
  const mi = (settings && settings.maxInterval) || SR_DEFAULTS.maxInterval;
  const key = `${r}_${mi}`;
  if (!fsrsSchedulerCache.has(key)) {
    fsrsSchedulerCache.set(key, createFsrs({ request_retention: r, maximum_interval: mi, enable_fuzz: false, enable_short_term: false }));
  }
  return fsrsSchedulerCache.get(key);
}
const localDateStr = (d) => `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-${String(d.getDate()).padStart(2,"0")}`;
const parseLocalDate = (str) => { const [y, m, d] = String(str).split("-").map(Number); return new Date(y, (m || 1) - 1, d || 1); };
const round3 = (n) => Math.round(n * 1000) / 1000;
// 問題ごとの回答の記録：「YYMMDD」＋結果（s=◎確実 / u=△自信なし / w=✕不正解）を直近20回まで保存
const AH_MAX = 20;
const answerHistCode = (now, correct, meta) => {
  const yymmdd = `${String(now.getFullYear()).slice(2)}${String(now.getMonth()+1).padStart(2,"0")}${String(now.getDate()).padStart(2,"0")}`;
  return yymmdd + (!correct ? "w" : (meta && meta.conf === "unsure" ? "u" : "s"));
};

// 問題データ → FSRSのカード
function toFsrsCard(q, now) {
  if (q.fs && typeof q.fs.s === "number") {
    return {
      ...createEmptyCard(now),
      stability: q.fs.s, difficulty: q.fs.d, state: q.fs.st,
      reps: q.fs.r || 0, lapses: q.fs.l || 0,
      scheduled_days: q.sr_interval || 0,
      last_review: q.fs.lr ? new Date(q.fs.lr) : undefined,
      due: q.sr_nextReview ? parseLocalDate(q.sr_nextReview) : now,
    };
  }
  if (q.sr_nextReview && (q.sr_interval || 0) > 0) {
    // 旧方式（1→3→7→14→30日）で予定済みの問題：今の間隔を引き継いで移行
    const due = parseLocalDate(q.sr_nextReview);
    return {
      ...createEmptyCard(now),
      stability: q.sr_interval, difficulty: 5, state: State.Review,
      reps: Math.max(1, q.sr_streak || 1), lapses: 0,
      scheduled_days: q.sr_interval,
      last_review: new Date(due.getTime() - q.sr_interval * 86400000),
      due,
    };
  }
  return createEmptyCard(now);
}
const ratingOf = (correct, meta) => !correct ? Rating.Again : (meta && meta.conf === "unsure" ? Rating.Hard : Rating.Good);

// 回答をFSRSで計算し、問題データに書き込む更新分を返す
function scheduleAnswer(q, correct, meta, settings, now) {
  const grade = ratingOf(correct, meta);
  const card = toFsrsCard(q, now);
  const nc = getFsrsScheduler(settings).next(card, now, grade).card;
  const maxIv = (settings && settings.maxInterval) || SR_DEFAULTS.maxInterval;
  const days = Math.min(maxIv, Math.max(1, nc.scheduled_days || 1));
  const due = new Date(now.getFullYear(), now.getMonth(), now.getDate() + days);
  queueReviewLog({ q: q.id, g: grade, t: now.getTime(), st: card.state, s: round3(card.stability), d: round3(card.difficulty), lr: q.fs ? q.fs.lr || null : null });
  return {
    sr_nextReview: localDateStr(due),
    sr_interval: days,
    sr_streak: correct ? (q.sr_streak || 0) + 1 : 0,
    ah: [...(Array.isArray(q.ah) ? q.ah : []), answerHistCode(now, correct, meta)].slice(-AH_MAX),
    fs: { s: round3(nc.stability), d: round3(nc.difficulty), st: nc.state, r: nc.reps, l: nc.lapses, lr: now.getTime() },
  };
}

// 各ボタンを押した場合の次回までの日数（ボタンに表示する）
function previewIntervals(q, settings) {
  if (!q) return null;
  try {
    const now = new Date();
    const card = toFsrsCard(q, now);
    const f = getFsrsScheduler(settings);
    const maxIv = (settings && settings.maxInterval) || SR_DEFAULTS.maxInterval;
    const days = (g) => Math.min(maxIv, Math.max(1, f.next(card, now, g).card.scheduled_days || 1));
    return { again: days(Rating.Again), hard: days(Rating.Hard), good: days(Rating.Good) };
  } catch (e) { return null; }
}
const fmtDays = (n) => n >= 365 ? `${Math.round(n / 36.5) / 10}年` : n >= 60 ? `${Math.round(n / 30)}か月` : `${n}日`;

// 回答履歴（将来、あなた専用にFSRSを最適化するための記録）
// userdata/{uid}/reviewlogs/{日付} に1日分ずつまとめて保存する
let reviewLogUid = null;
let reviewLogBuf = [];
let reviewLogTimer = null;
function queueReviewLog(entry) {
  if (!reviewLogUid) return;
  reviewLogBuf.push(entry);
  if (reviewLogTimer) return;
  reviewLogTimer = setTimeout(() => {
    const buf = reviewLogBuf; reviewLogBuf = []; reviewLogTimer = null;
    if (buf.length === 0) return;
    fbDb.collection("userdata").doc(reviewLogUid).collection("reviewlogs").doc(localDateStr(new Date()))
      .set({ logs: fbFieldValue.arrayUnion(...buf) }, { merge: true })
      .catch((e) => console.warn("Review log:", e));
  }, 5000);
}
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const shuffle = (arr) => { const a = [...arr]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };

// ============ 学習の工夫：答える前のひとこと説明・答えるまでの時間・自分ルール ============
// 設定は displaySettings.study = { explain: "off"|"say"|"write", slowSec, followUp, mix, autoNext }（StudyRPG が描くたびに STUDY_PREFS へ写す）
// autoNext：正解したとき自動で次へ進むまでの秒数（0＝自動で進まない。2026年11月30日）
const STUDY_DEFAULTS = { explain: "say", slowSec: 25, followUp: true, mix: true, autoNext: 1.2 };
const STUDY_PREFS = { ...STUDY_DEFAULTS };
// 機能のオン・オフ（2026年10月26日）：⚙設定の「使う機能」でオフにしたものは隠す（displaySettings.featuresOff = { id: true }。StudyRPG が描くたびに写す）
const FEATURES = [
  { id: "elite", name: "令和9年度の目標（上位1%）", where: "ホーム" },
  { id: "roadmap", name: "2027年 合格ロードマップの帯", where: "ホーム" },
  { id: "townReq", name: "街の依頼", where: "ホーム" },
  { id: "gap", name: "すきま時間", where: "今日" },
  { id: "special", name: "特別な出題（抜き打ち・寝る前・朝）", where: "今日" },
  { id: "confusion", name: "混同ペアの対比カード", where: "今日" },
  { id: "listen", name: "耳で聞く一問一答", where: "今日" },
  { id: "review", name: "ふりかえり・予報", where: "今日" },
  { id: "calcdrill", name: "計算ドリル（基本）", where: "計算の塔" },
  { id: "sakuzu", name: "作図ドリル", where: "計算の塔" },
  { id: "gacha", name: "召喚（ガチャ）", where: "冒険の塔" },
  { id: "rune", name: "ルーン", where: "冒険の塔" },
  { id: "tame", name: "魔物の仲間", where: "冒険の塔" },
  { id: "alchemy", name: "調合", where: "冒険の塔" },
  { id: "season", name: "月ごとのランク戦", where: "冒険の塔" },
  { id: "weekday", name: "曜日の迷宮", where: "冒険の塔" },
  { id: "errand", name: "相棒のおつかい", where: "冒険の塔" },
  { id: "studyGroup", name: "仲間の勉強会", where: "冒険の塔" },
  { id: "forest", name: "迷いの森", where: "冒険の塔" },
  { id: "endless", name: "無限回廊", where: "冒険の塔" },
  // 手帳の画面（2026年11月24日。はじめは隠す＝defOff。記録を隠すと、控えと健康診断は⚙設定の中に出る）
  { id: "noteStatus", name: "記録（ステータス）", where: "はじまりの街の手帳", defOff: true },
  { id: "noteTask", name: "タスク", where: "はじまりの街の手帳", defOff: true },
  { id: "noteTimer", name: "時間", where: "はじまりの街の手帳", defOff: true },
  { id: "noteMemo", name: "メモ", where: "はじまりの街の手帳", defOff: true },
  { id: "noteRules", name: "ルール帳", where: "はじまりの街の手帳", defOff: true },
];
const FEATURES_OFF = {};
const FEAT_DEF_OFF = new Set(FEATURES.filter((f) => f.defOff).map((f) => f.id));
// featuresOff の値：true＝隠す・false＝出す（defOff の機能を出すとき）・なし＝既定
const featOffIn = (off, id) => (off && id in off ? !!off[id] : FEAT_DEF_OFF.has(id));
const featOn = (id) => !featOffIn(FEATURES_OFF, id);
function FeatureSettings({ ds, onChange }) {
  const off = ds.featuresOff || {};
  const groups = [...new Set(FEATURES.map((f) => f.where))];
  const isOff = (id) => featOffIn(off, id);
  const toggle = (id) => { const nx = { ...off }; const v = !isOff(id); if (v === FEAT_DEF_OFF.has(id)) delete nx[id]; else nx[id] = v; onChange({ featuresOff: nx }); };
  const anyOff = FEATURES.some((f) => isOff(f.id));
  return (
    <div className="mb-3">
      <div className="jp text-xs mb-1 flex items-center" style={{ color: "var(--ink-soft)" }}><span className="flex-1">使う機能（☐ にした機能は画面から隠れます。記録は消えません）</span>{anyOff && <button onClick={() => onChange({ featuresOff: Object.fromEntries(FEATURES.map((f) => [f.id, false])) })} className="text-[10px] underline" style={{ background: "none", border: "none", color: "var(--sky-deep)", cursor: "pointer" }}>すべて表示にもどす</button>}</div>
      {groups.map((g) => (
        <div key={g} className="mb-1.5">
          <div className="jp text-[10px] mb-0.5" style={{ color: "var(--ink-mute)", fontWeight: 700 }}>{g}</div>
          <div className="grid grid-cols-2 gap-1">
            {FEATURES.filter((f) => f.where === g).map((f) => (
              <button key={f.id} onClick={() => toggle(f.id)} className="jp text-left text-[11px] px-2 py-1" style={{ background: "var(--paper)", color: isOff(f.id) ? "var(--ink-mute)" : "var(--ink)", border: "1px solid var(--rule-soft)", borderRadius: 6 }}>{isOff(f.id) ? "☐" : "☑"} {f.name}</button>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}
// 問題が出てから「答えを見る」までの秒数と、答える前に書いたひとこと（問題 id ごと。保存はしない）
const THINK = { id: null, t0: 0, sec: {}, note: {}, pick: {} };
// ── 4択の問題：問題文の最後に (1)〜(n) の選択肢が並び、答えが「答：(n)」で始まるもの（二陸特の CSV など）──
// 選択肢はボタンで選べ（RevealButton）、問題文は選択肢を1行ずつ並べ（renderQText）、答えの欄で正解・不正解を出す（AnswerPanel）
const toHalfNum = (s) => String(s).replace(/[０-９]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0));
const CHOICE_TOK = /[（(]([1-9１-９])[）)]/g;
const CHOICE_ANS = /^\s*答\s*[：:]?\s*[（(]([1-9１-９])[）)]/;
const choiceCache = new Map();
function choiceOf(text, ans) {
  if (!text || !ans) return null;
  const m = String(ans).match(CHOICE_ANS);
  if (!m) return null;
  const key = `${text}\u0000${m[1]}`;
  if (choiceCache.has(key)) return choiceCache.get(key);
  let res = null;
  const t = String(text);
  const toks = [...t.matchAll(CHOICE_TOK)].map((x) => ({ n: Number(toHalfNum(x[1])), i: x.index, len: x[0].length }));
  for (let s = toks.length - 1; s >= 0; s--) {
    if (toks[s].n !== 1) continue;
    // いちばん後ろの (1) から (2)(3)… と続き、文の終わりまでが選択肢
    const seq = [toks[s]];
    let j = s + 1;
    while (j < toks.length && toks[j].n === seq.length + 1) { seq.push(toks[j]); j++; }
    if (j === toks.length && seq.length >= 2) {
      const stem = t.slice(0, seq[0].i).trim();
      const opts = seq.map((x, k) => t.slice(x.i + x.len, k + 1 < seq.length ? seq[k + 1].i : t.length).trim());
      const correct = Number(toHalfNum(m[1]));
      if (stem && opts.every(Boolean) && correct <= opts.length) res = { stem, opts, correct };
    }
    break;
  }
  if (choiceCache.size > 5000) choiceCache.clear();
  choiceCache.set(key, res);
  return res;
}
// ── ○×の問題（2026年11月24日）：答えが ○ か × で始まるもの（4択でないもの）。○×のボタンで答え、アプリが判定する ──
const TF_O = /^\s*[○◯〇]/, TF_X = /^\s*[×✕✖]/;
function tfOf(q) {
  if (!q || !q.a || choiceOf(q.q, q.a)) return null;
  const a = String(q.a);
  return TF_O.test(a) ? "o" : TF_X.test(a) ? "x" : null;
}
const TF_MARK = { o: "○", x: "×" };
// 問題を id で書きかえる合図（自分ルール・メモへの追記など。StudyRPG が受け取る）
const patchQuestion = (qId, patch) => window.dispatchEvent(new CustomEvent("sq-q-patch", { detail: { qId, patch } }));
// PCのキーボードで答える（2026年10月21日）：文字を入力している欄・日本語の変換中・Ctrl などとの組み合わせは無視する
const HAS_KB = typeof window !== "undefined" && !!window.matchMedia && window.matchMedia("(hover: hover) and (pointer: fine)").matches;
function useAnswerKeys(onKey, deps) {
  useEffect(() => {
    const h = (e) => {
      if (e.isComposing || e.ctrlKey || e.metaKey || e.altKey || e.repeat) return;
      const t = e.target;
      if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.tagName === "SELECT" || t.isContentEditable)) return;
      if (document.body.classList.contains("sq-printing")) return;
      if (onKey(e.key)) e.preventDefault();
    };
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, deps);
}
const KeyHint = ({ children }) => (HAS_KB ? <div className="jp text-[10px] mt-1.5 text-center" style={{ color: "var(--ink-mute)" }}>⌨ {children}</div> : null);
// plain：穴埋め（cloze）を出しているときなど、○×・選択肢のボタンを出さない
function RevealButton({ q, onReveal, plain = false }) {
  const [text, setText] = useState("");
  useEffect(() => { if (q) { THINK.id = q.id; THINK.t0 = Date.now(); delete THINK.pick[q.id]; } setText(""); }, [q && q.id]);
  const mode = STUDY_PREFS.explain || "say";
  const ch = q && !plain ? choiceOf(q.q, q.a) : null;
  const tf = q && !plain && !ch ? tfOf(q) : null;
  const reveal = (pick) => {
    if (q) { THINK.sec[q.id] = Math.max(1, Math.round((Date.now() - THINK.t0) / 1000)); if (text.trim()) THINK.note[q.id] = text.trim(); else delete THINK.note[q.id]; }
    if (q && (typeof pick === "number" || pick === "o" || pick === "x")) THINK.pick[q.id] = pick; else if (q) delete THINK.pick[q.id];
    if (q) THINK.choiceQ = ch ? q.id : null; // 選択肢を問題文から外した問題（答えの欄で選択肢を並べる）
    onReveal();
  };
  // スペース・Enter で答えを見る、選択問題は数字キー、○×は 1・O／2・X
  useAnswerKeys((k) => {
    if (k === " " || k === "Enter") { reveal(null); return true; }
    if (ch && /^[1-9]$/.test(k) && Number(k) <= ch.opts.length) { reveal(Number(k)); return true; }
    if (tf && (k === "1" || k === "o" || k === "O")) { reveal("o"); return true; }
    if (tf && (k === "2" || k === "x" || k === "X")) { reveal("x"); return true; }
    return false;
  }, [q && q.id, text, !!ch, !!tf]);
  const say = mode === "write" ? (
    <input value={text} onChange={(e) => setText(e.target.value)} placeholder={tf ? "💭 なぜ ○／× ？ ひとことで（空でもOK）" : "💭 なぜその答え？ ひとことで（空でもOK）"} className="jp w-full mt-3 px-2 py-1.5 text-sm" style={{ background: "var(--paper)", border: "1px dashed var(--gold)", borderRadius: 6, color: "var(--ink)" }} />
  ) : null;
  const skipLink = <button onClick={() => reveal(null)} className="jp w-full text-[11px] mt-2" style={{ background: "none", border: "none", color: "var(--ink-mute)", textDecoration: "underline", cursor: "pointer" }}>選ばずに答えを見る</button>;
  // 選択問題（2026年11月24日）：選択肢を文章ごとのボタンに（問題文の欄には問題文だけ）
  if (ch) return (
    <>
      {say}
      <div className="jp text-[11px] mt-3 mb-1.5 text-center" style={{ color: "var(--ink-soft)" }}>👆 正しいと思うものをタップ</div>
      <div className="flex flex-col gap-1.5">
        {ch.opts.map((o, i) => (
          <button key={i} onClick={() => reveal(i + 1)} className="jp w-full text-left px-3 py-2.5 flex items-start gap-2.5" style={{ background: "var(--paper)", border: "1.5px solid var(--sky-deep)", borderRadius: 10, color: "var(--ink)", fontSize: 15, lineHeight: 1.6, cursor: "pointer" }}>
            <span style={{ flexShrink: 0, width: 26, height: 26, marginTop: 1, borderRadius: "50%", background: "var(--sky-deep)", color: "#fff", fontWeight: 800, fontSize: 14, display: "inline-flex", alignItems: "center", justifyContent: "center" }}>{i + 1}</span>
            <span className="flex-1 min-w-0 break-words">{TRAP_MARK.on ? markTraps(o, `b${i}`) : o}</span>
          </button>
        ))}
      </div>
      {skipLink}
      <KeyHint>数字キー 1〜{ch.opts.length} で選ぶ・スペースで選ばずに答えを見る</KeyHint>
    </>
  );
  // ○×の問題（2026年11月24日）：○ と × のボタン。押すとアプリが判定する
  if (tf) return (
    <>
      {say}
      <div className="grid grid-cols-2 gap-2.5 mt-3">
        <button onClick={() => reveal("o")} aria-label="○（正しい）" className="jp py-2.5 flex items-center justify-center" style={{ fontSize: 34, fontWeight: 900, lineHeight: 1.1, background: "var(--paper)", border: "2px solid #4f7a3a", color: "#4f7a3a", borderRadius: 12, cursor: "pointer" }}>○</button>
        <button onClick={() => reveal("x")} aria-label="×（誤り）" className="jp py-2.5 flex items-center justify-center" style={{ fontSize: 34, fontWeight: 900, lineHeight: 1.1, background: "var(--paper)", border: "2px solid #c9564e", color: "#c9564e", borderRadius: 12, cursor: "pointer" }}>×</button>
      </div>
      {skipLink}
      <KeyHint>1 か O で ○・2 か X で ×・スペースで選ばずに答えを見る</KeyHint>
    </>
  );
  return (
    <>
      {mode === "write" && (
        <input value={text} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && !e.nativeEvent.isComposing) reveal(); }}
          placeholder="💭 なぜ ○／× ？ ひとことで（空でもOK）" className="jp w-full mt-3 px-2 py-1.5 text-sm" style={{ background: "var(--paper)", border: "1px dashed var(--gold)", borderRadius: 6, color: "var(--ink)" }} />
      )}
      {mode === "say" && <div className="jp text-[10px] mt-3 text-center" style={{ color: "var(--ink-mute)" }}>💭 答えを開く前に「なぜ？」をひとこと言ってみよう</div>}
      <button onClick={reveal} className={`jp btn-info ${mode === "off" ? "mt-3" : "mt-1.5"} py-2 flex items-center justify-center gap-1`}><Eye size={16} /> 答えを見る</button>
      <KeyHint>スペース か Enter で答えを見る</KeyHint>
    </>
  );
}

// 自分ルール帳：2回目のまちがいで書いたルールを、フォルダ・問題集ごとに一覧にする
function RuleBook({ state }) {
  const [q, setQ] = useState("");
  const [open, setOpen] = useState(null);
  const folders = [...(state.folders || []).slice().sort((a, b) => (a.order ?? 0) - (b.order ?? 0)), { id: "", name: "フォルダなし" }];
  const kw = q.trim();
  const groups = folders.map((f) => ({ f, banks: state.questionBanks.filter((b) => (f.id ? b.folderId === f.id : !b.folderId)).map((b) => ({ b, qs: (b.questions || []).filter((x) => x.rule && (!kw || x.rule.includes(kw) || String(x.q).includes(kw))) })).filter((x) => x.qs.length) })).filter((g) => g.banks.length);
  const total = groups.reduce((t, g) => t + g.banks.reduce((u, x) => u + x.qs.length, 0), 0);
  return (
    <Box title={`自分ルール帳（${total}）`} icon={<Bookmark size={18} />}>
      <div className="jp space-y-2">
        <p className="text-[11px]" style={{ color: "var(--ink-soft)" }}>同じ問題を2回まちがえたときに書いた「次はまちがえないためのルール」です。試験の直前に読み返すと効果的です。ルールはその問題を解くとき、答えの下にも出ます。</p>
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="🔍 ルールや問題文で探す" className="w-full px-2 py-1.5 text-sm" style={{ background: "var(--paper)", border: "1px solid var(--rule-soft)", borderRadius: 6, color: "var(--ink)" }} />
        {!total && <p className="text-xs py-3 text-center" style={{ color: "var(--ink-mute)" }}>{kw ? "見つかりませんでした。" : "まだルールはありません。2回目にまちがえたとき、答えのボタンの所で書けます。"}</p>}
        {groups.map((g) => (
          <div key={g.f.id || "none"}>
            <div className="text-xs mt-2 mb-1" style={{ fontWeight: 800, color: "var(--ink)" }}>📁 {g.f.name}</div>
            {g.banks.map(({ b, qs }) => (
              <div key={b.id} className="mb-2">
                <div className="text-[10px] mb-0.5" style={{ color: "var(--ink-mute)" }}>{b.name}</div>
                {qs.map((x) => (
                  <button key={x.id} onClick={() => setOpen(open === x.id ? null : x.id)} className="w-full text-left px-2 py-1.5 mb-1" style={{ background: "var(--paper)", border: "1px solid var(--rule-soft)", borderLeft: "3px solid var(--gold)", borderRadius: 6, cursor: "pointer" }}>
                    <div className="text-sm" style={{ color: "var(--ink)", fontWeight: 700 }}>📏 {x.rule}</div>
                    {open === x.id && <div className="text-[11px] mt-1" style={{ color: "var(--ink-soft)" }}>問：{x.q}<br />答：{x.a}</div>}
                  </button>
                ))}
              </div>
            ))}
          </div>
        ))}
      </div>
    </Box>
  );
}

// 問題ごとの条文（問題のデータが変わらないかぎり覚えておく）と、条文ごとの問題の索引
const refsCache = new WeakMap();
const refsOfQ = (q) => { let r = refsCache.get(q); if (!r) { r = extractLawRefs([q.q, q.a]); refsCache.set(q, r); } return r; };
const lawIdxCache = new WeakMap();
function lawIndex(state) {
  const c = lawIdxCache.get(state.questionBanks);
  if (c) return c;
  const byArt = new Map();
  state.questionBanks.forEach((b) => (b.questions || []).forEach((q) => {
    const seen = new Set();
    refsOfQ(q).forEach((r) => { const k = `${r.law}:${r.art}`; if (seen.has(k)) return; seen.add(k); if (!byArt.has(k)) byArt.set(k, []); byArt.get(k).push({ b, q }); });
  }));
  lawIdxCache.set(state.questionBanks, byArt);
  return byArt;
}
// その週（月曜から今日まで）に答えた問題・今日まちがえた問題
const ymdCode = (d) => d.slice(2).replace(/-/g, "");

// ============ 確信度・間違いの種類 ============
const ERROR_TYPES = [
  { id: "knowledge", label: "知識不足", icon: "📕", hint: "覚えていなかった", advice: "解説と条文で覚え直そう" },
  { id: "confusion", label: "混同", icon: "🔀", hint: "似た知識と取り違えた", advice: "似た知識を表に並べて違いを比較しよう" },
  { id: "misread", label: "読み違い", icon: "👓", hint: "問題文を読み違えた", advice: "主語・否定語・数字に印をつけて読もう" },
  { id: "careless", label: "ケアレス", icon: "💨", hint: "分かっていたのにミス", advice: "解答前の見直し手順を決めよう" },
];
// 自動判定の苦手：不正解>正解 / 直近が「自信なし正解」/ 直近が「自信ありの不正解」
const isQuestionAutoWeak = (q) => !!q && ((q.wrong > 0 && q.correct < q.wrong) || q.lastConf === "unsure" || q.lastConf === "wrongSure");
// 苦手（自動判定 + ⭐手動マーク）
const isQuestionWeak = (q) => !!q && (isQuestionAutoWeak(q) || q.marked);
// 間違いの種類を「混同2・知識不足1」形式の文字列にする
const formatErrTypes = (errTypes) => ERROR_TYPES.filter((t) => errTypes && errTypes[t.id]).map((t) => `${t.label}${errTypes[t.id]}`).join("・");
// 回答時の確信度・間違いの種類を問題データに反映（meta が無ければ何もしない）
function applyAnswerMeta(q, correct, meta) {
  if (!meta) return q;
  const next = { ...q };
  if (meta.sec) next.ts = [...(Array.isArray(q.ts) ? q.ts : []), Math.min(600, meta.sec)].slice(-5);
  if (meta.rule) next.rule = meta.rule;
  if (correct) {
    next.lastConf = meta.conf === "unsure" ? "unsure" : "sure";
    if (meta.conf === "unsure") next.unsureCnt = (q.unsureCnt || 0) + 1;
  } else {
    next.lastConf = meta.confident ? "wrongSure" : "wrong";
    if (meta.confident) next.cwCnt = (q.cwCnt || 0) + 1;
    if (meta.errType) next.errTypes = { ...(q.errTypes || {}), [meta.errType]: ((q.errTypes || {})[meta.errType] || 0) + 1 };
  }
  return next;
}

function calculateStatus(state) {
  const dates = new Set([...state.studyLog.map((l) => l.date), ...((state.rpg && Array.isArray(state.rpg.restDays)) ? state.rpg.restDays : [])]); // お休みチケットの日も含む
  let currentStreak = 0;
  const today = new Date(); today.setHours(0,0,0,0);
  for (let i = 0; i < 365; i++) {
    const d = new Date(today); d.setDate(d.getDate() - i);
    const key = `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-${String(d.getDate()).padStart(2,"0")}`;
    if (dates.has(key)) currentStreak++;
    else if (i > 0) break;
  }
  const totalMin = state.studyLog.reduce((a, b) => a + b.minutes, 0);
  const totalHours = totalMin / 60;
  const totalCorrect = state.questionBanks.reduce((a, b) => a + b.questions.reduce((aa, q) => aa + q.correct, 0), 0);
  const longestQaStreak = state.player.bestQaStreak || 0;
  const acquiredQuals = state.qualifications.filter((q) => q.acquired).length;
  const totalClears = state.questionBanks.reduce((a, b) => a + (b.clears || 0), 0);
  const taskClearTotal = Object.values(state.taskClears || {}).reduce((a, b) => a + b, 0);
  const hp = Math.floor(50 + currentStreak * 10);
  const mp = Math.floor(30 + state.player.level * 5);
  const atk = Math.floor(state.player.totalCompleted * 2 + taskClearTotal);
  const def = Math.floor(totalHours * 1.5);
  const int = Math.floor(totalCorrect + totalClears * 5);
  const luk = Math.floor(longestQaStreak * 3 + acquiredQuals * 10);
  return { hp, mp, atk, def, int, luk, totalHours, totalCorrect, currentStreak, acquiredQuals, totalClears, taskClearTotal, longestQaStreak };
}

// ============ Initial state ============
const INIT = {
  player: { level: 1, xp: 0, totalCompleted: 0, totalQaAnswered: 0, achievements: [], mainTitleId: null, seededProfile: false, bestQaStreak: 0 },
  qualifications: [], tasks: [], taskPresets: [], taskClears: {}, studyLog: [], questionBanks: [],
  folders: [],
  studyNotes: [], // {id, folderId, title, content, createdAt, updatedAt}
  sessionResume: null, // {bankId, mode, queueIds, stats, savedAt} | null
  timer: { qualId: null, startMs: null, autoMode: null },
};
const SEED_ACHIEVEMENTS = [
  { id: "seed-surveyor", title: "大地を読む者", job: "測量士", icon: "🗺️", color: "#6d8454", source: "qualification", description: "測量士の資格を有する者の証。", earnedAt: new Date().toISOString() },
  { id: "seed-eng-asst", title: "工学の従者", job: "技術士補", icon: "⚙️", color: "#5d7894", source: "qualification", description: "技術士補の証。", earnedAt: new Date().toISOString() },
];

// ============ Local Storage helpers ============
function loadLocalState() {
  try {
    const v = localStorage.getItem(STORAGE_KEY);
    if (v) return JSON.parse(v);
    for (const k of LEGACY_KEYS) {
      const legacy = localStorage.getItem(k);
      if (legacy) return JSON.parse(legacy);
    }
  } catch {}
  return null;
}
function saveLocalState(uid, s) {
  try { localStorage.setItem(`${STORAGE_KEY}:${uid}`, JSON.stringify(s)); } catch (e) { console.error(e); }
}
function loadUserLocalState(uid) {
  try {
    const v = localStorage.getItem(`${STORAGE_KEY}:${uid}`);
    if (v) return JSON.parse(v);
  } catch {}
  return null;
}

// ============ Auth Screen ============
function AuthScreen({ onAuthed, theme = "dot" }) {
  const classic = theme === "classic" || theme === "white";
  const AP = THEME_PAL[theme === "white" ? "white" : "classic"];
  const [mode, setMode] = useState("login"); // login | signup
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  const submit = async (e) => {
    if (e) e.preventDefault();
    if (!email.trim() || !password) return;
    setBusy(true); setErr("");
    try {
      if (mode === "login") {
        await fbAuth.signInWithEmailAndPassword(email.trim(), password);
      } else {
        await fbAuth.createUserWithEmailAndPassword(email.trim(), password);
      }
      // onAuthed will fire via listener
    } catch (e) {
      const msg = mapAuthError(e.code || "");
      setErr(msg || e.message || "エラーが発生しました");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center p-4">
      <div className="rpg-box p-1 w-full max-w-md">
        <div className="rpg-inner-border">
          <div className="text-center mb-4">
            {classic ? (
              <>
                <div className="text-[13px] mb-1" style={{ ...AP.mincho, fontWeight: 700, letterSpacing: "0.35em" }}>学びの冒険</div>
                <h1 className="m-0 text-[40px]" style={{ ...AP.logo, lineHeight: 1.05 }}>STUDY QUEST</h1>
                {AP.title.copy && <p className="m-0 mt-1 text-[13px]" style={{ fontFamily: "'Shippori Mincho B1', serif", fontWeight: 700, letterSpacing: "0.12em", color: AP.text }}>{AP.title.copy}</p>}
              </>
            ) : (
              <>
                <h1 className="pixel text-base md:text-xl mb-1" style={{ color: "var(--sky-deep)", textShadow: "1px 1px 0 var(--ink)" }}>
                  STUDY QUEST
                </h1>
                <p className="jp text-xs" style={{ color: "var(--ink-soft)" }}>～ 学びの冒険 ～</p>
              </>
            )}
          </div>

          <div className="grid grid-cols-2 gap-1 p-1 mb-4" style={{ background: "var(--paper)", border: "1px solid var(--rule)" }}>
            <button onClick={() => { setMode("login"); setErr(""); }} className="jp py-2 text-sm transition"
              style={{ background: mode === "login" ? "var(--sky-deep)" : "transparent", color: mode === "login" ? "var(--paper)" : "var(--ink)" }}>
              ログイン
            </button>
            <button onClick={() => { setMode("signup"); setErr(""); }} className="jp py-2 text-sm transition"
              style={{ background: mode === "signup" ? "var(--sky-deep)" : "transparent", color: mode === "signup" ? "var(--paper)" : "var(--ink)" }}>
              新規登録
            </button>
          </div>

          <form onSubmit={submit}>
            <label className="jp text-xs block mb-1" style={{ color: "var(--ink-soft)" }}>メールアドレス</label>
            <input type="email" autoComplete="email" required className="rpg-input mb-3"
              placeholder="example@example.com" value={email} onChange={(e) => setEmail(e.target.value)} />

            <label className="jp text-xs block mb-1" style={{ color: "var(--ink-soft)" }}>
              パスワード {mode === "signup" && <span style={{ color: "var(--ink-mute)" }}>(6文字以上)</span>}
            </label>
            <input type="password" autoComplete={mode === "login" ? "current-password" : "new-password"}
              required minLength={6} className="rpg-input mb-3"
              placeholder="••••••••" value={password} onChange={(e) => setPassword(e.target.value)} />

            {err && (
              <div className="jp text-xs p-2 mb-3" style={{ background: "rgba(160,72,72,0.15)", border: "1px solid var(--brick)", color: "var(--brick)" }}>
                {err}
              </div>
            )}

            <button type="submit" disabled={busy || !email.trim() || password.length < 6}
              className="jp btn-primary w-full py-3 mb-2">
              {busy ? "処理中..." : (mode === "login" ? "ログイン" : "新規アカウント作成")}
            </button>
          </form>

          {mode === "signup" && (
            <p className="jp text-[10px] mt-3 text-center leading-relaxed" style={{ color: "var(--ink-mute)" }}>
              新規登録後、3端末すべてで同じメールアドレスでログインすれば<br />
              データが自動同期されます。
            </p>
          )}

          <div className="mt-4 p-2 jp text-[10px] leading-relaxed" style={{ background: "var(--sky-pale)", border: "1px solid var(--rule-soft)", color: "var(--ink-soft)" }}>
            🔒 メールアドレスはFirebase（Google）に保存されます。<br />
            個人利用のため、本物のメールでも、ダミーでも構いません<br />
            （例: <code>study@example.com</code>）。<br />
            パスワードを忘れないようメモを推奨。
          </div>
        </div>
      </div>
    </div>
  );
}

function mapAuthError(code) {
  const m = {
    "auth/invalid-email": "メールアドレスの形式が正しくありません",
    "auth/user-not-found": "このメールアドレスは登録されていません",
    "auth/wrong-password": "パスワードが違います",
    "auth/invalid-credential": "メールアドレスまたはパスワードが違います",
    "auth/email-already-in-use": "このメールアドレスは既に使われています",
    "auth/weak-password": "パスワードは6文字以上にしてください",
    "auth/network-request-failed": "ネットワークエラー。インターネット接続を確認してください",
    "auth/too-many-requests": "試行回数が多すぎます。しばらく待ってください",
  };
  return m[code] || "";
}

// ============ App Wrapper ============
function App() {
  const [user, setUser] = useState(null);
  const [authChecked, setAuthChecked] = useState(false);

  useEffect(() => {
    const unsub = fbAuth.onAuthStateChanged((u) => {
      setUser(u);
      setAuthChecked(true);
    });
    return () => unsub();
  }, []);

  const themePre = readPref("sq-theme", "white");
  if (!authChecked) {
    return <><ClassicThemeStyle theme={themePre} /><div className="boot">CHECKING AUTH...</div></>;
  }
  if (!user) return <><ClassicThemeStyle theme={themePre} /><AuthScreen theme={themePre} /></>;
  return <StudyRPG user={user} />;
}

// ============ Main StudyRPG ============
const MAX_TIMER_MS = 6 * 60 * 60 * 1000; // 6時間（異常タイマー検知の閾値）
const NOTE_TABS = ["status", "task", "timer", "memo", "rules", "quotes", "qual"]; // 下のタブ「手帳」にまとめた画面（記録＝ステータスもここに）
const NOTE_LABEL = { status: "記録", task: "タスク", timer: "時間", memo: "メモ", rules: "ルール帳", quotes: "名言", qual: "資格" };
const NOTE_FEAT = { status: "noteStatus", task: "noteTask", timer: "noteTimer", memo: "noteMemo", rules: "noteRules" }; // 使う機能で隠せる手帳の画面
const noteTabOn = (t) => !NOTE_FEAT[t] || featOn(NOTE_FEAT[t]);
const noteTabsOn = () => NOTE_TABS.filter(noteTabOn);
// 下のタブ「周回」にまとめた画面（2026年10月22日）：問題集・計画と記録・記述式・計算・弱点と分析。laps は中の画面 lapView で分ける
const LAP_TABS = [["qbank", null, "問題集"], ["laps", "plan", "計画・記録"], ["laps", "kijutsu", "記述式"], ["laps", "weak", "弱点・分析"]];
// 学びの地図（2026年10月22日）：タイトル画面で試験を選んだあとの画面。塔をタップすると、その画面へ（下のタブは 地図・今日・手帳 だけ）
// x・y・w・h は絵（public/art/townmap.webp、16:9）の上の場所（%）。tab は行き先、cx・cy は塔の画面の見出しで寄せる位置
const LEARN_TOWNS = [
  { id: "home", name: "はじまりの街", icon: "🏘", tab: "home", x: 37, y: 18, w: 26, h: 33, cx: 50, cy: 33, sub: "ホーム（目標・ロードマップ・相棒と名言）・今日の学習・手帳（記録・タスク・時間・メモ・資格）" },
  { id: "laps", name: "周回の塔", icon: "🔁", tab: "laps", x: 9, y: 0, w: 22, h: 36, cx: 21, cy: 14, sub: "問題集・学習計画と周回の記録・記述式と叩き込み・弱点集" },
  { id: "calc", name: "計算の塔", icon: "📐", tab: "calc", x: 66, y: 0, w: 25, h: 36, cx: 77, cy: 13, sub: "本試験の計算・電卓の型・計算ドリルと作図" },
  { id: "train", name: "修練の塔", icon: "🛡", tab: "train", x: 2, y: 36, w: 26, h: 46, cx: 13, cy: 56, sub: "本番リハーサル・申請書の穴埋め・組合せ問題・時間配分・条文" },
  { id: "sanko", name: "図書の塔", icon: "📖", tab: "sanko", x: 74, y: 40, w: 24, h: 44, cx: 86, cy: 62, sub: "参考書（暗記の章・隠して覚える・クイズ）" },
  { id: "adventure", name: "冒険の塔", icon: "🏰", tab: "adventure", x: 32, y: 54, w: 30, h: 45, cx: 49, cy: 74, sub: "ストーリー・試練の塔・仲間・クエスト・魔王城" },
];
// 塔の外観の絵（2026年10月22日、イラストフォルダの *_tower_exterior.png → public/art/towers/。学びの地図の下の一覧）
const TOWER_ART = { laps: "laps.webp", calc: "calc.webp", sanko: "sanko.webp", adventure: "adventure.webp", train: "train.webp" };
const TOWN_OF_TAB = { home: "home", today: "home", qbank: "laps", laps: "laps", calc: "calc", train: "train", sanko: "sanko", adventure: "adventure", ...Object.fromEntries(NOTE_TABS.map((t) => [t, "home"])) };
// はじまりの街の中の切り替え：ホーム・今日・手帳（2026年10月22日、下のタブから街の中へ移した）
const TOWN_TABS = [["home", "🏠 ホーム"], ["today", "📅 今日"], ["notebook", "🔖 手帳"]];
function StudyRPG({ user }) {
  const [state, setState] = useState(INIT);
  const [loaded, setLoaded] = useState(false);
  const [tab, setTab] = useState("map"); // はじめは学びの地図
  const [quickPreset, setQuickPreset] = useState(null); // 忘れかけの3問（ホーム → 今日タブ）
  const [openBankReq, setOpenBankReq] = useState(null); // 今日のタスクの「解く」→ 問題タブでその問題集の開始画面を開く
  const lastNoteTab = useRef("status"); // 「手帳」タブで最後に開いていた画面（資格・タスク・時間・メモ）
  const [lapView, setLapView] = useState("plan"); // 「周回」タブの中の画面（plan・kijutsu・weak）
  const [homeSheet, setHomeSheet] = useState(null); // 街の絵のホームで、ひらいている物（house・desk など）
  useEffect(() => { setHomeSheet(null); }, [tab]);
  const lastLap = useRef(["laps", "plan"]); // 「周回」タブで最後に開いていた画面
  useEffect(() => { if (NOTE_TABS.includes(tab)) lastNoteTab.current = tab; }, [tab]);
  // 使う機能で隠した手帳の画面は開かない（ステータスへのリンクなどからはホームへ）
  const noteOffKey = JSON.stringify((state && state.displaySettings && state.displaySettings.featuresOff) || {});
  useEffect(() => { if (NOTE_TABS.includes(tab) && !noteTabOn(tab)) setTab("home"); }, [tab, noteOffKey]);
  Object.assign(STUDY_PREFS, STUDY_DEFAULTS, (state.displaySettings && state.displaySettings.study) || {});
  Object.keys(FEATURES_OFF).forEach((k) => { delete FEATURES_OFF[k]; }); Object.assign(FEATURES_OFF, (state.displaySettings && state.displaySettings.featuresOff) || {});
  // 問題を id で書きかえる（自分ルール・メモへの追記）。patch は値か、問題を受け取って値を返す関数
  useEffect(() => {
    const on = (e) => {
      const { qId, patch } = e.detail || {};
      if (!qId) return;
      setState((s) => ({ ...s, questionBanks: s.questionBanks.map((b) => (b.questions || []).some((x) => x.id === qId) ? { ...b, questions: b.questions.map((x) => (x.id === qId ? { ...x, ...(typeof patch === "function" ? patch(x) : patch) } : x)) } : b) }));
    };
    window.addEventListener("sq-q-patch", on);
    return () => window.removeEventListener("sq-q-patch", on);
  }, []);
  // 復習の山をならす：問題ごとに次に出す日だけを書きかえる（一度の setState で）
  useEffect(() => {
    const on = (e) => {
      const shift = (e.detail || {}).shift || {};
      if (!Object.keys(shift).length) return;
      setState((s) => ({ ...s, questionBanks: s.questionBanks.map((b) => (b.questions || []).some((q) => shift[q.id]) ? { ...b, questions: b.questions.map((q) => (shift[q.id] ? { ...q, sr_nextReview: shift[q.id] } : q)) } : b) }));
    };
    window.addEventListener("sq-sr-shift", on);
    return () => window.removeEventListener("sq-sr-shift", on);
  }, []);
  // 毎朝、自動でならす（srSettings.autoLevel。1日1回 rpg.levelDay）
  useEffect(() => {
    if (!loaded || !(state.srSettings || {}).autoLevel) return;
    const r = normRpg(state.rpg);
    if (r.levelDay === todayStr()) return;
    const plan = levelPlan(state);
    updateRpg((x) => ({ ...x, levelDay: todayStr() }));
    if (plan && plan.over) { levelApply(plan.shift); setTimeout(() => showRpgToast(`📉 復習の山をならしました：上限${plan.cap}問をこえた${plan.over}問を、明日からの${LEVEL_SPREAD}日間へ`, "#4f6fa8"), 2000); }
  }, [loaded]);
  // 言葉の一括置換（問題タブ）：文字だけを置き換え、学習の記録は残す
  useEffect(() => {
    const on = (e) => {
      const { from, to, where } = e.detail || {};
      if (!from) return;
      const swap = (t) => String(t || "").split(from).join(to);
      setState((s) => ({ ...s, questionBanks: s.questionBanks.map((b) => (b.questions || []).some((q) => (where !== "a" && String(q.q || "").includes(from)) || (where !== "q" && String(q.a || "").includes(from)))
        ? { ...b, questions: b.questions.map((q) => ({ ...q, ...(where !== "a" && String(q.q || "").includes(from) ? { q: swap(q.q) } : {}), ...(where !== "q" && String(q.a || "").includes(from) ? { a: swap(q.a) } : {}) })) }
        : b) }));
    };
    window.addEventListener("sq-bulk-replace", on);
    return () => window.removeEventListener("sq-bulk-replace", on);
  }, []);
  const recordRef = useRef(null);
  useEffect(() => {
    const on = (e) => { const d = e.detail || {}; if (d.bankId && d.qId && recordRef.current) recordRef.current(d.bankId, d.qId, !!d.correct, d.meta || null); };
    window.addEventListener("sq-record-answer", on);
    return () => window.removeEventListener("sq-record-answer", on);
  }, []);
  // 合格ロードマップを開く合図（ホーム・周回の部屋の帯の「計画をひらく」）
  useEffect(() => {
    const on = () => setShowRoadmap(true);
    window.addEventListener("sq-roadmap-open", on);
    return () => window.removeEventListener("sq-roadmap-open", on);
  }, []);
  // 勉強の範囲など、表示の設定を変える合図（sq-display-set）
  useEffect(() => {
    const on = (e) => { if (e.detail && typeof e.detail === "object") updateDisplaySettings(e.detail); };
    window.addEventListener("sq-display-set", on);
    return () => window.removeEventListener("sq-display-set", on);
  }, []);
  // 問題集の資格をまとめて付け替える合図（無線の問題集が調査士の側に入っているとき。own＝その資格を「自分の世界」に）
  useEffect(() => {
    const on = (e) => {
      const d = e.detail || {};
      if (!d.ids || !d.ids.length || !d.qualId) return;
      if (cloudLoadFailed.current) { alert("クラウドの読み込みに失敗しているあいだは変更できません。読み直してからやり直してください。"); return; }
      setState((s) => ({
        ...s,
        qualifications: d.own ? (s.qualifications || []).map((q) => (q.id === d.qualId ? { ...q, world: "own" } : q)) : s.qualifications,
        questionBanks: s.questionBanks.map((b) => (d.ids.includes(b.id) ? { ...b, qualId: d.qualId } : b)),
      }));
    };
    window.addEventListener("sq-banks-qual", on);
    return () => window.removeEventListener("sq-banks-qual", on);
  }, []);
  // 条文の画面などの「この問題を解く」：sq-study-items の合図で、今日タブですぐ始める
  useEffect(() => {
    const on = (e) => { const d = e.detail; const n = Array.isArray(d) ? d.length : d && d.items ? d.items.length : 0; if (n) { setQuickPreset(d); setTab("today"); } };
    window.addEventListener("sq-study-items", on);
    return () => window.removeEventListener("sq-study-items", on);
  }, []);
  // 記述式の道場 ⇄ 計算の部屋：sq-open-past の合図で、その年度を開く（{to: "calc"|"laps", key}）
  const [pastReq, setPastReq] = useState(null);
  const [sankoReq, setSankoReq] = useState(null); // 参考書の章を開く合図（sq-open-sanko）
  useEffect(() => {
    const on = (e) => { setSankoReq(e.detail || null); setTab("sanko"); window.scrollTo(0, 0); };
    window.addEventListener("sq-open-sanko", on);
    return () => window.removeEventListener("sq-open-sanko", on);
  }, []);
  useEffect(() => {
    const on = (e) => { const d = e.detail || {}; if (d.to) { setPastReq({ ...d, t: Date.now() }); if (d.to === "laps" && d.view === "train") { setTab("train"); return; } if (d.to === "laps") setLapView(d.view || (d.key || d.tataki ? "kijutsu" : "plan")); setTab(d.to); } };
    window.addEventListener("sq-open-past", on);
    return () => window.removeEventListener("sq-open-past", on);
  }, []);
  const [showDisplaySettings, setShowDisplaySettings] = useState(false); // 「⚙ 設定」パネル（もとは「Aa 文字」）
  const [showDataMenu, setShowDataMenu] = useState(false); // 画面上部の「データ」メニュー（クラウド・ファイル）
  const [showLawSearch, setShowLawSearch] = useState(false);             // 「📜 条文」パネル
  const [showRoadmap, setShowRoadmap] = useState(false);                 // 「📅 計画」2027年 合格ロードマップ
  const [titleOpen, setTitleOpen] = useState(() => readPref("sq-title", "on") !== "off"); // 起動時のタイトル画面
  const [showLevelUp, setShowLevelUp] = useState(null);
  const [showAchievement, setShowAchievement] = useState(null);
  const [floatXp, setFloatXp] = useState([]);
  const [now, setNow] = useState(Date.now());
  const [syncStatus, setSyncStatus] = useState("syncing"); // synced | syncing | offline | error
  const skipNextSave = useRef(true); // skip the very first save after load
  const saveTimeout = useRef(null);
  const isSaving = useRef(false);         // Firestoreへの書き込み中フラグ
  const lastSaveTime = useRef(0);          // 最後にクラウド保存が完了した時刻
  const lastSavedBanks = useRef(null);     // 前回保存時のバンク参照スナップショット（差分保存用）
  const lastSavedMainHash = useRef(null);  // 前回保存時のメインstateハッシュ
  const cloudLoadFailed = useRef(false);   // クラウド読込に失敗した → 初期データでクラウドを上書きしないよう保存を止める
  const SAVE_COOLDOWN_MS = 20000;          // 保存後20秒はリスナーの上書きを無視

  // Load: Firestore (main doc + questionbanks subcollection) -> migrate from local if needed
  useEffect(() => {
    let mounted = true;
    (async () => {
      try {
        const ref = fbDb.collection("userdata").doc(user.uid);
        const banksRef = ref.collection("questionbanks");

        // Fetch main state, question banks, and session resume in parallel
        const [snap, banksSnap, sessionSnap] = await Promise.all([
          ref.get(),
          banksRef.get(),
          // 途中再開データの読込失敗はアプリ全体の読込失敗にしない
          ref.collection("sessions").doc("current").get().catch((e) => { console.warn("Session load skipped:", e); return null; }),
        ]);
        const cloudBanks = banksSnap.docs.map((d) => d.data());
        const cloudResume = sessionSnap && sessionSnap.exists ? sessionSnap.data() : null;

        let merged = { ...INIT };
        if (snap.exists) {
          const cloud = snap.data().state || {};
          // Prefer subcollection banks (no size limit) over inline banks
          const banks = cloudBanks.length > 0 ? cloudBanks : (cloud.questionBanks || []);
          merged = applyDefaults({ ...cloud, questionBanks: banks, sessionResume: cloudResume ?? cloud.sessionResume ?? null });
          setSyncStatus("synced");
        } else {
          // Migrate from local storage
          const local = loadLocalState();
          if (local) {
            merged = applyDefaults(local);
            // Save main state (without questionBanks) to main doc
            const { questionBanks: banks, ...mainState } = merged;
            await ref.set({ state: { ...mainState, questionBanks: [] }, updatedAt: fbFieldValue.serverTimestamp() });
            // Save each bank to subcollection
            if (banks && banks.length > 0) {
              const batch = fbDb.batch();
              banks.forEach((b) => batch.set(banksRef.doc(b.id), b));
              await batch.commit();
            }
            setSyncStatus("synced");
          } else {
            merged = applyDefaults(merged);
            await ref.set({ state: { ...merged, questionBanks: [] }, updatedAt: fbFieldValue.serverTimestamp() });
            setSyncStatus("synced");
          }
        }
        if (mounted) {
          // 異常タイマーの自動リセット（6時間以上は確実にバグ）
          const MAX_TIMER_MS = 6 * 60 * 60 * 1000;
          if (merged.timer?.startMs && (Date.now() - merged.timer.startMs) > MAX_TIMER_MS) {
            console.warn("Stale timer detected, resetting.");
            merged = { ...merged, timer: { qualId: null, startMs: null, autoMode: null } };
          }
          setState(merged);
          setLoaded(true);
          skipNextSave.current = true;
        }
      } catch (e) {
        console.error("Load error:", e);
        // 【初期化ガード】クラウドの読込に失敗した状態でクラウドへ保存すると、
        // 本来のデータを初期データで上書きしてしまう。再読込するまでクラウド保存を止める。
        cloudLoadFailed.current = true;
        const local = loadUserLocalState(user.uid) || loadLocalState() || INIT;
        if (mounted) {
          setState(applyDefaults(local));
          setLoaded(true);
          skipNextSave.current = true;
          setSyncStatus("error");
        }
      }
    })();
    return () => { mounted = false; };
  }, [user.uid]);

  // Save: debounced, both local + cloud（差分保存）
  useEffect(() => {
    if (!loaded) return;
    if (skipNextSave.current) { skipNextSave.current = false; return; }

    saveLocalState(user.uid, state);

    // 【初期化ガード】クラウド読込に失敗している間はクラウドへ書き込まない
    if (cloudLoadFailed.current) { setSyncStatus("error"); return; }

    if (saveTimeout.current) clearTimeout(saveTimeout.current);
    setSyncStatus("syncing");
    saveTimeout.current = setTimeout(async () => {
      isSaving.current = true;
      try {
        const ref = fbDb.collection("userdata").doc(user.uid);
        const banksRef = ref.collection("questionbanks");
        const { questionBanks, ...mainState } = state;
        const { _localVersion, ...cleanState } = mainState;

        // ── メインドキュメント差分チェック ──
        const mainHash = JSON.stringify(cleanState);
        if (mainHash !== lastSavedMainHash.current) {
          await ref.set({
            state: { ...cleanState, questionBanks: [] },
            updatedAt: fbFieldValue.serverTimestamp(),
          });
          lastSavedMainHash.current = mainHash;
        }

        // ── バンク差分保存（変更のあったバンクだけ保存）──
        const prevBanks = lastSavedBanks.current;
        const changedBanks = prevBanks === null
          ? questionBanks  // 初回：全保存
          : questionBanks.filter(b => {
              const prev = prevBanks.find(p => p.id === b.id);
              return prev !== b;  // 参照が変わったバンクだけ保存
            });

        // 削除されたバンクをFirestoreからも削除
        if (prevBanks !== null) {
          const deletedIds = prevBanks
            .filter(p => !questionBanks.find(b => b.id === p.id))
            .map(p => p.id);
          if (deletedIds.length > 0) {
            const delBatch = fbDb.batch();
            deletedIds.forEach(id => delBatch.delete(banksRef.doc(id)));
            await delBatch.commit();
          }
        }

        // 変更バンクを400件ずつバッチ保存
        if (changedBanks.length > 0) {
          const CHUNK = 400;
          for (let i = 0; i < changedBanks.length; i += CHUNK) {
            const chunk = changedBanks.slice(i, i + CHUNK);
            const batch = fbDb.batch();
            chunk.forEach((b) => batch.set(banksRef.doc(b.id), b));
            await batch.commit();
          }
        }

        // 保存完了後にスナップショット更新
        lastSavedBanks.current = [...questionBanks];
        lastSaveTime.current = Date.now();
        setSyncStatus("synced");
      } catch (e) {
        console.error("Save error:", e);
        setSyncStatus(navigator.onLine ? "error" : "offline");
      } finally {
        isSaving.current = false;
        saveTimeout.current = null;
      }
    }, 2000);  // 800ms → 2秒に延長（複数の操作をまとめて1回の保存に）

    return () => { if (saveTimeout.current) clearTimeout(saveTimeout.current); };
  }, [state, loaded]);

  // Online/offline indicator
  useEffect(() => {
    const onOnline = () => setSyncStatus("synced");
    const onOffline = () => setSyncStatus("offline");
    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);
    if (!navigator.onLine) setSyncStatus("offline");
    return () => {
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
    };
  }, []);

  // Real-time listener for updates from other devices
  useEffect(() => {
    if (!loaded) return;
    const ref = fbDb.collection("userdata").doc(user.uid);
    const banksRef = ref.collection("questionbanks");

    // 自分のエコーをブロックすべきか判定
    const shouldBlock = () =>
      isSaving.current ||
      saveTimeout.current !== null ||
      (Date.now() - lastSaveTime.current < SAVE_COOLDOWN_MS);

    // Listen to main state changes
    const unsubMain = ref.onSnapshot((snap) => {
      if (!snap.exists) return;
      if (snap.metadata.hasPendingWrites || snap.metadata.fromCache) return;
      if (shouldBlock()) return;

      banksRef.get().then((banksSnap) => {
        const cloudBanks = banksSnap.docs.map((d) => d.data());
        const cloud = snap.data().state || {};
        const { _localVersion, ...cleanCloud } = cloud;
        const merged = applyDefaults({ ...cleanCloud, questionBanks: cloudBanks });
        skipNextSave.current = true;
        cloudLoadFailed.current = false; // クラウドの本データを受信できたので保存を再開
        setState(merged);
        setSyncStatus("synced");
      }).catch((e) => console.warn("Banks reload error:", e));
    }, (err) => console.warn("Snapshot error:", err));

    // Listen to question bank changes
    const unsubBanks = banksRef.onSnapshot((snap) => {
      if (snap.metadata.hasPendingWrites || snap.metadata.fromCache) return;
      if (shouldBlock()) return;

      const cloudBanks = snap.docs.map((d) => d.data());
      setState((s) => {
        try {
          // ローカルにしかないバンク（未保存）がある場合は無視
          const allInCloud = s.questionBanks.every((b) => cloudBanks.find((cb) => cb.id === b.id));
          if (!allInCloud) return s;
          skipNextSave.current = true;
          return { ...s, questionBanks: applyDefaults({ ...s, questionBanks: cloudBanks }).questionBanks };
        } catch {}
        return s;
      });
    }, (err) => console.warn("Banks snapshot error:", err));

    // Listen to session resume changes（他端末での途中再開データを即時反映）
    const unsubSession = ref.collection("sessions").doc("current").onSnapshot((snap) => {
      if (snap.metadata.hasPendingWrites) return;
      const resume = snap.exists ? snap.data() : null;
      setState((s) => {
        if (JSON.stringify(s.sessionResume) === JSON.stringify(resume)) return s;
        skipNextSave.current = true;
        return { ...s, sessionResume: resume };
      });
    }, (err) => console.warn("Session snapshot error:", err));

    return () => { unsubMain(); unsubBanks(); unsubSession(); };
  }, [loaded, user.uid]);

  useEffect(() => {
    if (!state.timer.startMs) return;
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [state.timer.startMs]);

  const stateRef = useRef(state);
  stateRef.current = state; // イベント処理の中で最新の状態を参照するため

  const awardXp = (amount) => {
    if (amount <= 0) return;
    // 装備・ステータスによるボーナス（会心の一撃でEXP2倍）とゴールド
    const bonus = getRpgBonuses(stateRef.current);
    let gain = Math.round(amount * (1 + bonus.xpPct / 100));
    const crit = amount >= 2 && Math.random() * 100 < bonus.critPct;
    if (crit) gain *= 2;
    const gold = Math.max(1, Math.round(amount * 0.3 * (1 + bonus.goldPct / 100)));
    setState((s) => {
      let xp = s.player.xp + gain, lv = s.player.level, leveled = false;
      const prevLv = s.player.level;
      while (xp >= getXpForNextLevel(lv)) { xp -= getXpForNextLevel(lv); lv++; leveled = true; }
      if (leveled) {
        const newTitle = getLevelTitle(lv);
        const prevTier = getCharacterTier(prevLv);
        const newTier = getCharacterTier(lv);
        const tierChanged = prevTier !== newTier;
        const dotTheme = ((s.displaySettings && s.displaySettings.theme) || "white") === "dot";
        // ドットテーマは従来の「装備が進化した」、白金・クラシックはレベルアップのあとに進化の演出
        setShowLevelUp({ level: lv, title: newTitle, tierChanged: tierChanged && dotTheme, newTier });
        setTimeout(() => setShowLevelUp(null), tierChanged && dotTheme ? 4000 : 2800);
        if (tierChanged && !dotTheme) {
          const fromIdx = Math.max(0, TIER_ORDER.indexOf(prevTier)), from = HERO_STAGES[fromIdx], toIdx = Math.max(0, TIER_ORDER.indexOf(newTier));
          setTimeout(() => showEvolution({ big: "進化", from: from.name, to: HERO_STAGES[toIdx].name, sub: `Lv${HERO_STAGE_LV[toIdx]}に到達。${HERO_NAME}が新しい姿になった！`, stage: { ...HERO_STAGES[toIdx], idx: toIdx }, art: heroEvoArt(toIdx), prevArt: heroEvoArt(fromIdx) }), 2900);
        }
      }
      const r = normRpg(s.rpg);
      return { ...s, player: { ...s.player, xp, level: lv }, rpg: { ...r, gold: r.gold + gold, goldEarned: r.goldEarned + gold, crits: r.crits + (crit ? 1 : 0) } };
    });
    const id = uid();
    setFloatXp((arr) => [...arr, { id, amount: gain, crit, gold }]);
    setTimeout(() => setFloatXp((arr) => arr.filter((f) => f.id !== id)), 1600);
    // まれにアイテムが落ちる
    if (amount >= 2 && Math.random() < 0.012) setTimeout(() => grantItem(rollRpgItem(0), "ドロップ"), 400);
  };

  // ── 冒険（RPG）──
  const [rpgToast, setRpgToast] = useState(null);
  const showRpgToast = (text, color) => {
    const id = uid();
    setRpgToast({ id, text, color });
    setTimeout(() => setRpgToast((t) => (t && t.id === id ? null : t)), 3200);
  };
  const updateRpg = (fn) => setState((s) => ({ ...s, rpg: fn(normRpg(s.rpg)) }));
  const grantItem = (itemId, reason) => {
    const it = rpgItemById(itemId);
    if (!it) return;
    updateRpg((r) => ({ ...r, inventory: invCap([...r.inventory, { u: uid(), i: itemId }], r.equipped) }));
    showRpgToast(`${it.icon} ${it.name}（${it.rarity}）を手に入れた！${reason ? `［${reason}］` : ""}`, RARITY[it.rarity].color);
  };
  const rpgActions = {
    buy: (kind, id) => {
      const r = normRpg(stateRef.current.rpg);
      if (kind === "consumable") {
        const c = RPG_CONSUMABLES.find((x) => x.id === id);
        if (!c) return "";
        if (r.gold < c.price) return "ゴールドが足りません";
        updateRpg((x) => (x.gold < c.price ? x : { ...x, gold: x.gold - c.price, consumables: { ...x.consumables, [id]: (x.consumables[id] || 0) + 1 } }));
        return `${c.icon} ${c.name}を買った！`;
      }
      const it = rpgItemById(id);
      if (!it || !it.price) return "";
      if (r.gold < it.price) return "ゴールドが足りません";
      updateRpg((x) => (x.gold < it.price ? x : { ...x, gold: x.gold - it.price, inventory: invCap([...x.inventory, { u: uid(), i: id }], x.equipped) }));
      return `${it.icon} ${it.name}を買った！`;
    },
    sell: (u) => updateRpg((x) => {
      const v = x.inventory.find((y) => y.u === u);
      if (!v) return x;
      const it = rpgItemById(v.i);
      const eq = { ...x.equipped };
      Object.keys(eq).forEach((k) => { if (eq[k] === u) eq[k] = null; });
      return { ...x, gold: x.gold + (it ? RARITY[it.rarity].sell : 0), inventory: x.inventory.filter((y) => y.u !== u), equipped: eq };
    }),
    equip: (slot, u) => {
      const cur = stateRef.current;
      const r0 = normRpg(cur.rpg);
      const before = combatPower(cur);
      const after = combatPower({ ...cur, rpg: { ...r0, equipped: { ...r0.equipped, [slot]: u } } });
      updateRpg((x) => ({ ...x, equipped: { ...x.equipped, [slot]: u } }));
      if (after !== before) showRpgToast(`戦闘力 ${before.toLocaleString()} → ${after.toLocaleString()}（${after > before ? "+" : ""}${(after - before).toLocaleString()}）`, after > before ? "#b08a3e" : "#8696b0");
    },
    // 召喚：count は 1 か 10。結果の一覧を返す（ゴールドが足りなければ文字）
    gachaPull: (count) => {
      const r = normRpg(stateRef.current.rpg);
      const cost = GACHA_COST[count];
      if (!cost) return "";
      if (r.gold < cost) return "ゴールドが足りません";
      const g = r.gacha || { n: 0, since: 0 };
      let since = g.since || 0;
      const owned = new Set(r.inventory.map((v) => v.i));
      const out = [];
      for (let k = 0; k < count; k++) {
        const pity = since + 1 >= GACHA_PITY;
        const needSr = count === 10 && k === count - 1 && !out.some((o) => RARITY_RANK[rpgItemById(o.i).rarity] >= 2);
        const i = gachaRoll(pity ? "SSR" : needSr ? "SR" : null);
        const it = rpgItemById(i);
        since = it.rarity === "SSR" ? 0 : since + 1;
        out.push({ u: uid(), i, isNew: !owned.has(i) });
        owned.add(i);
      }
      updateRpg((x) => (x.gold < cost ? x : { ...x, gold: x.gold - cost, inventory: invCap([...x.inventory, ...out.map(({ u, i }) => ({ u, i }))], x.equipped), gacha: { n: (g.n || 0) + count, since } }));
      return out;
    },
    // 装備していない N・R をまとめて売る
    sellBulk: (rars) => {
      const r = normRpg(stateRef.current.rpg);
      const eq = new Set(Object.values(r.equipped).filter(Boolean));
      const list = r.inventory.filter((v) => !eq.has(v.u) && !(v.p > 0) && rars.includes((rpgItemById(v.i) || {}).rarity));
      if (!list.length) return "売れるものがありません";
      const gold = list.reduce((t, v) => t + RARITY[rpgItemById(v.i).rarity].sell, 0);
      const ids = new Set(list.map((v) => v.u));
      updateRpg((x) => ({ ...x, gold: x.gold + gold, inventory: x.inventory.filter((v) => !ids.has(v.u)) }));
      return `${list.length}個を売って ${gold}G になりました`;
    },
    useConsumable: (id) => {
      const cur = stateRef.current;
      const r = normRpg(cur.rpg);
      if (!(r.consumables[id] > 0)) return "持っていません";
      const dec = (x) => ({ ...x.consumables, [id]: Math.max(0, (x.consumables[id] || 0) - 1) });
      if (id === "xpBook") {
        updateRpg((x) => ({ ...x, consumables: dec(x), boosts: { ...x.boosts, xpUntil: Math.max(Date.now(), x.boosts.xpUntil || 0) + 30 * 60000 } }));
        return "📕 30分間、獲得EXPが2倍になった！";
      }
      if (id === "restTicket") {
        const y = new Date(); y.setDate(y.getDate() - 1);
        const ys = localDateStr(y);
        if (cur.studyLog.some((l) => l.date === ys) || r.restDays.includes(ys)) return "昨日は学習済みなので、使う必要はありません";
        updateRpg((x) => ({ ...x, consumables: dec(x), restDays: [...x.restDays, ys].slice(-60) }));
        return "🎫 昨日を連続学習日数に数えました";
      }
      updateRpg((x) => ({ ...x, consumables: dec(x) })); // 回復薬（ボス戦の中で使う）
      return "";
    },
    setClass: (id) => {
      const c = classById(id);
      const r = normRpg(stateRef.current.rpg);
      if (!c) return "";
      if (stateRef.current.player.level < 10) return "Lv10から転職できます";
      const cost = r.classId ? CLASS_CHANGE_COST : 0;
      if (r.gold < cost) return "ゴールドが足りません";
      updateRpg((x) => ({ ...x, gold: x.gold - cost, classId: id }));
      showRpgEvent({ icon: c.icon, title: `${c.name}に転職した！`, sub: c.bonusText(classRankIndex(stateRef.current.player.level)) });
      return "";
    },
    adoptPet: (type, name) => {
      if (!PET_TYPES[type] || !name) return "";
      const base = calculateStatus(stateRef.current).totalCorrect;
      updateRpg((x) => ({ ...x, pet: { type, name, since: todayStr(), baseCorrect: base }, seen: { ...x.seen, pet: 0 } }));
      return `🥚 ${name}を迎えた！ 勉強を続けると生まれます`;
    },
    renamePet: (name) => updateRpg((x) => (x.pet ? { ...x, pet: { ...x.pet, name } } : x)),
    // 相棒の種類（姿）を変える。育成ポイントの元（迎えた日・正解数）はそのまま
    changePetType: (type) => { if (PET_TYPES[type]) updateRpg((x) => (x.pet ? { ...x, pet: { ...x.pet, type } } : x)); },
    bossFinish: ({ won, bossId, loop, gold, xp, itemId }) => {
      updateRpg((x) => ({
        ...x, gold: x.gold + gold, goldEarned: x.goldEarned + gold,
        bossWins: x.bossWins + (won ? 1 : 0), bossLosses: x.bossLosses + (won ? 0 : 1),
        bossLog: [...x.bossLog, { d: todayStr(), b: bossId, w: won, l: loop }].slice(-30),
        inventory: itemId ? invCap([...x.inventory, { u: uid(), i: itemId }], x.equipped) : x.inventory,
      }));
      if (xp) setTimeout(() => awardXp(xp), 300);
    },
    // スキルを覚える（同じ道の1つ前を覚えていて、ポイントが足りるとき）
    learnSkill: (id) => {
      const cur = stateRef.current;
      const r = normRpg(cur.rpg);
      const node = skillNodes.find((n) => n.id === id);
      if (!node || r.skills.includes(id)) return "";
      const prev = node.idx > 0 ? node.branch.nodes[node.idx - 1].id : null;
      if (prev && !r.skills.includes(prev)) return "ひとつ前のスキルを先に覚えてください";
      if (skillPointsTotal(cur) - skillPointsUsed(r) < node.cost) return "スキルポイントが足りません";
      updateRpg((x) => (x.skills.includes(id) ? x : { ...x, skills: [...x.skills, id] }));
      return `${node.name}を覚えた！`;
    },
    // スキルを忘れてポイントを戻す（ゴールドが必要）
    resetSkills: () => {
      const r = normRpg(stateRef.current.rpg);
      if (r.skills.length === 0) return "";
      if (r.gold < SKILL_RESET_COST) return "ゴールドが足りません";
      updateRpg((x) => ({ ...x, gold: x.gold - SKILL_RESET_COST, skills: [] }));
      return "スキルポイントが戻りました";
    },
    // 装備を1段階強化する。成功・失敗にかかわらず素材とゴールドは使う（失敗しても段階は下がらない）
    forge: (u) => {
      const cur = stateRef.current;
      const r = normRpg(cur.rpg);
      const v = r.inventory.find((y) => y.u === u);
      const it = v ? rpgItemById(v.i) : null;
      if (!it) return { ok: false, msg: "" };
      const p = v.p || 0;
      if (p >= FORGE_MAX) return { ok: false, msg: "これ以上は強化できません", lack: true };
      const c = forgeCost(it, p, getRpgBonuses(cur).forgePct);
      if (r.gold < c.gold || fragCount(r.materials) < c.frag || (r.materials["m-star"] || 0) < c.star || (r.materials["m-sage"] || 0) < c.sage) return { ok: false, msg: "素材かゴールドが足りません", lack: true };
      const success = Math.random() * 100 < c.rate;
      updateRpg((x) => {
        const mats = takeFrags(x.materials, c.frag);
        if (!mats || x.gold < c.gold) return x;
        mats["m-star"] = (mats["m-star"] || 0) - c.star;
        mats["m-sage"] = (mats["m-sage"] || 0) - c.sage;
        return {
          ...x, gold: x.gold - c.gold, materials: mats,
          inventory: success ? x.inventory.map((y) => (y.u === u ? { ...y, p: (y.p || 0) + 1 } : y)) : x.inventory,
          forgeLog: { ok: x.forgeLog.ok + (success ? 1 : 0), ng: x.forgeLog.ng + (success ? 0 : 1) },
        };
      });
      return { ok: success, plus: success ? p + 1 : p, msg: success ? `${it.name} +${p + 1} に強化成功！` : "強化に失敗…（素材は失われました）" };
    },
    // 週替わりボスの結果（勝てば星霊石・賢者の結晶も。勝てるのは週に1回）
    // まちづくり：税収（1日1回）・建物を建てる・段階の記録
    townTax: ({ gold, potion }) => {
      if ((normRpg(stateRef.current.rpg).town || {}).taxDay === todayStr()) return;
      updateRpg((x) => ({ ...x, gold: x.gold + gold, goldEarned: x.goldEarned + gold, consumables: { ...x.consumables, potion: ((x.consumables || {}).potion || 0) + (potion || 0) }, town: { ...(x.town || {}), taxDay: todayStr() } }));
      SFX.play("drop");
      showRpgToast(`💰 街の税収 ${gold}G${potion ? "・回復薬1つ" : ""}`, "#b08a3e");
    },
    townBuild: (b) => {
      const r0 = normRpg(stateRef.current.rpg);
      if (((r0.town || {}).built || {})[b.id] || r0.gold < b.gold) return;
      if (Object.entries(b.mats).some(([k, v]) => ((r0.materials || {})[k] || 0) < v)) return;
      updateRpg((x) => {
        const m = { ...x.materials };
        Object.entries(b.mats).forEach(([k, v]) => { m[k] = (m[k] || 0) - v; });
        return { ...x, gold: x.gold - b.gold, materials: m, town: { ...(x.town || {}), built: { ...((x.town || {}).built || {}), [b.id]: todayStr() } } };
      });
      SFX.play("stamp");
      showRpgToast(`🏗 ${b.name}が建ちました！ ${b.fxText}`, "#4f7a3a");
    },
    // 試験の前日・当日・試験後
    examDaySet: (key, patch) => updateRpg((x) => { const e = x.examDay || {}; return { ...x, examDay: { ...e, [key]: { ...(e[key] || {}), ...patch } } }; }),
    examDayAfter: (key, q, a) => {
      updateRpg((x) => { const e = x.examDay || {}; return { ...x, gold: x.gold + 100, goldEarned: (x.goldEarned || 0) + 100, examDay: { ...e, [key]: { ...(e[key] || {}), after: { ...a, d: todayStr() } } } }; });
      const feelLine = a.feel === "good" ? "手応えあり、なんですね。その感覚は、毎日の積み重ねがくれたものです。" : a.feel === "hard" ? "きびしかった……そう感じられるのは、最後まで真剣に向き合った証拠です。" : "五分五分。結果が出るまで、どきどきしますね。";
      rpgActions.openTalk({ title: `${q.name}　おつかれさま`, lines: [["hero", `${q.name}の試験、ほんとうにおつかれさまでした！`], ["hero", feelLine], ...(a.note ? [["hero", `「${a.note}」……ちゃんと書き残しておきました。`]] : []), ["pet", "（相棒が、そっと寄り添ってくる）"], ["hero", "今日はゆっくり休んでください。合格したら、手帳の資格で「取得済み」にするのを忘れずに。街に記念の建物が建ちますよ。"]] });
    },
    // 連続学習のお守り（休息のランタン）を街の欄で買う（2つまで）
    buyCharm: () => {
      if ((normRpg(stateRef.current.rpg).consumables.restTicket || 0) >= CHARM_MAX) return;
      const m = rpgActions.buy("consumable", "restTicket");
      if (m) showRpgToast(m, "#6c5a96");
    },
    // 上級職へ昇格
    promoteClass: () => {
      const r0 = normRpg(stateRef.current.rpg);
      const id = r0.classId;
      if (!id || classAdvOf(r0, id)) return "";
      if (stateRef.current.player.level < ADV_NEED.level || (r0.bossWins || 0) < ADV_NEED.bossWins) return "まだ条件を満たしていません";
      if (r0.gold < ADV_NEED.gold) return "ゴールドが足りません";
      updateRpg((x) => ({ ...x, gold: x.gold - ADV_NEED.gold, classAdv: { ...(x.classAdv || {}), [id]: todayStr() } }));
      const ad = ADV_CLASSES[id];
      setTimeout(() => showEvolution({ big: "上級職", from: classById(id).name, to: ad.name, sub: `専用の技「${ad.skill.name}」を覚えた（ボス戦のコマンド）`, stage: heroStage(stateRef.current.player.level) }), 300);
      return `👑 ${ad.name}に昇格した！`;
    },
    // ルーンをはめる（欠片5つと100G。前のルーンは消える）
    setRune: (slot, mat) => {
      const r0 = normRpg(stateRef.current.rpg);
      if (((r0.materials || {})[mat] || 0) < RUNE_FRAG || r0.gold < RUNE_GOLD) return;
      updateRpg((x) => { const rs = [...(x.runes || [])]; while (rs.length < RUNE_SLOTS) rs.push(null); rs[slot] = mat; return { ...x, gold: x.gold - RUNE_GOLD, materials: { ...x.materials, [mat]: (x.materials[mat] || 0) - RUNE_FRAG }, runes: rs }; });
      SFX.play("stamp");
      showRpgToast(`💠 ${runeName(mat)}をはめた！ ${runeRegions(mat).join("・")}の問題で力を発揮します`, "#4f6fa8");
    },
    // 連れていく魔物の仲間
    setTame: (img) => updateRpg((x) => ({ ...x, tameActive: x.tameActive === img ? null : img })),
    // 調合
    brew: (id) => {
      const rc = BREW_RECIPES.find((x) => x.id === id);
      const r0 = normRpg(stateRef.current.rpg);
      if (!rc || r0.gold < rc.gold || ((r0.materials || {})["m-star"] || 0) < rc.star || fragCount(r0.materials) < rc.frag) return;
      updateRpg((x) => {
        let m = takeFrags(x.materials, rc.frag);
        if (!m) return x;
        if (rc.star) m = { ...m, "m-star": (m["m-star"] || 0) - rc.star };
        const base = { ...x, gold: x.gold - rc.gold, materials: m };
        return id === "potion" ? { ...base, consumables: { ...x.consumables, potion: (x.consumables.potion || 0) + 1 } } : { ...base, brew: { ...(x.brew || {}), [id]: ((x.brew || {})[id] || 0) + 1 } };
      });
      SFX.play("drop");
      showRpgToast(`${rc.icon} ${rc.name}ができた！`, "#6c5a96");
    },
    useBrew: (id) => updateRpg((x) => ({ ...x, brew: { ...(x.brew || {}), [id]: Math.max(0, ((x.brew || {})[id] || 0) - 1) } })),
    // 迷いの森：集めたものを受け取る（1日1回）
    forestFinish: ({ cleared, floor, loot }) => {
      updateRpg((x) => {
        const m = { ...x.materials };
        Object.entries(loot.mats || {}).forEach(([k, v]) => { m[k] = (m[k] || 0) + v; });
        const f = x.forest || {};
        return { ...x, gold: x.gold + (loot.gold || 0), goldEarned: (x.goldEarned || 0) + (loot.gold || 0), materials: m, forest: { d: todayStr(), best: Math.max(f.best || 0, floor), clears: (f.clears || 0) + (cleared ? 1 : 0), last: { floor, cleared, gold: loot.gold || 0 } } };
      });
      if (loot.xp) setTimeout(() => awardXp(loot.xp), 300);
      SFX.play(cleared ? "victory" : "result");
    },
    // 仲間の試練に合格したら加入（出会いの会話は recruit の useEffect）
    allyTrialFinish: ({ allyId, acc }) => {
      if (acc < ALLY_TRIAL_PASS) return;
      updateRpg((x) => { const rc = x.recruit || { base: recruitNow(normRpg(x)), seen: {} }; return { ...x, recruit: { ...rc, trial: { ...(rc.trial || {}), [allyId]: todayStr() } } }; });
    },
    // 街に住む仲間のおみやげ（1日1回ずつ）
    townGift: (allyId) => {
      const r0 = normRpg(stateRef.current.rpg);
      const g = r0.townGift && r0.townGift.d === todayStr() ? r0.townGift : { d: todayStr(), got: [] };
      if (g.got.includes(allyId)) return;
      updateRpg((x) => addBond({ ...townGain(x, ALLY_GIFT.xp), gold: x.gold + ALLY_GIFT.gold, goldEarned: (x.goldEarned || 0) + ALLY_GIFT.gold, townGift: { d: todayStr(), got: [...g.got, allyId] } }, allyId, ALLY_GIFT.bond));
      SFX.play("drop");
      showRpgToast(`🎁 ${(allyById(allyId) || {}).name || "仲間"}からおみやげ：${ALLY_GIFT.gold}G・絆+${ALLY_GIFT.bond}`, "#4f6fa8");
    },
    // 建物を強くする（Lv2・Lv3）
    townUpgrade: (b) => {
      const r0 = normRpg(stateRef.current.rpg);
      const T = r0.town || {};
      const lv = ((T.lv || {})[b.id]) || 1;
      if (!(T.built || {})[b.id] || lv >= BUILD_LV_MAX) return;
      const c = buildUpCost(b, lv + 1);
      if ((T.stage ?? 0) < c.stage || r0.gold < c.gold || Object.entries(c.mats).some(([k, v]) => ((r0.materials || {})[k] || 0) < v)) return;
      updateRpg((x) => {
        const m = { ...x.materials };
        Object.entries(c.mats).forEach(([k, v]) => { m[k] = (m[k] || 0) - v; });
        return { ...x, gold: x.gold - c.gold, materials: m, town: { ...(x.town || {}), lv: { ...((x.town || {}).lv || {}), [b.id]: lv + 1 } } };
      });
      SFX.play("stamp");
      showRpgToast(`🏗 ${b.name}が Lv${lv + 1} になりました！ ${fxText(buildFx(b, lv + 1))}`, "#4f7a3a");
    },
    townReq: (id, todayIds) => {
      const r0 = normRpg(stateRef.current.rpg);
      const rec = r0.townReq && r0.townReq.d === todayStr() ? r0.townReq : { d: todayStr(), got: [], bonus: false };
      if (rec.got.includes(id)) return;
      const got = [...rec.got, id];
      const bonus = !rec.bonus && todayIds.every((x) => got.includes(x));
      updateRpg((x) => {
        let out = { ...townGain(x, TOWN_REQ_XP + (bonus ? TOWN_REQ_BONUS_XP : 0)), gold: x.gold + TOWN_REQ_GOLD, goldEarned: (x.goldEarned || 0) + TOWN_REQ_GOLD, townReq: { d: todayStr(), got, bonus: rec.bonus || bonus } };
        if (bonus) out = { ...out, materials: { ...(out.materials || {}), "m-star": ((out.materials || {})["m-star"] || 0) + 1 } };
        return out;
      });
      SFX.play("drop");
      showRpgToast(bonus ? `📜 依頼を全部こなしました！ 街の経験値+${TOWN_REQ_XP + TOWN_REQ_BONUS_XP}・${TOWN_REQ_GOLD}G・星霊石` : `📜 依頼の報酬：街の経験値+${TOWN_REQ_XP}・${TOWN_REQ_GOLD}G`, "#b08a3e");
    },
    townSetStage: (stage) => updateRpg((x) => ({ ...x, town: { ...(x.town || {}), stage, v: 2 } })),
    // 無限回廊：たどり着いた階（正解した数）。1階5G・EXP3、自己ベスト更新で+100G
    endlessFinish: (cleared) => {
      const e0 = normRpg(stateRef.current.rpg).endless || {};
      const isBest = cleared > (e0.best || 0);
      const gold = cleared * 5 + (isBest && cleared ? 100 : 0);
      updateRpg((x) => { const e = x.endless || {}; return { ...x, gold: x.gold + gold, goldEarned: x.goldEarned + gold, endless: { best: Math.max(e.best || 0, cleared), n: (e.n || 0) + 1, log: [...(e.log || []), { d: todayStr(), f: cleared }].slice(-30), bestAt: isBest ? todayStr() : e.bestAt } }; });
      if (cleared) setTimeout(() => awardXp(cleared * 3), 200);
      return `報酬：${gold}G・EXP${cleared * 3}${isBest && cleared ? "（自己ベスト更新ボーナス100G）" : ""}`;
    },
    // 季節の限定ボス：その月にはじめて倒したら、限定の称号と装備
    seasonBossFinish: ({ won, gold, xp, itemId, boss, first }) => {
      updateRpg((x) => ({
        ...x, gold: x.gold + gold, goldEarned: x.goldEarned + gold,
        inventory: first && itemId ? invCap([...x.inventory, { u: uid(), i: itemId }], x.equipped) : x.inventory,
        seasonBoss: first ? { ...(x.seasonBoss || {}), [boss.ym]: todayStr() } : x.seasonBoss,
      }));
      if (won && xp) setTimeout(() => awardXp(xp), 300);
      if (first) setTimeout(() => awardAchievement({ id: `season-${boss.ym}`, title: boss.title, job: "季節の討伐者", icon: boss.icon, color: "#b08a3e", source: "season", description: `${boss.month}月の限定ボス「${boss.name}」を倒した証。`, earnedAt: new Date().toISOString() }), 900);
    },
    weeklyFinish: ({ won, gold, xp, itemId }) => {
      const wk = weekKey();
      updateRpg((x) => {
        const already = x.weekly && x.weekly.week === wk && x.weekly.won;
        const win = won && !already;
        return {
          ...x, gold: x.gold + (already ? 0 : gold), goldEarned: x.goldEarned + (already ? 0 : gold),
          materials: win ? { ...x.materials, "m-star": (x.materials["m-star"] || 0) + WEEKLY_REWARD.star, "m-sage": (x.materials["m-sage"] || 0) + WEEKLY_REWARD.sage } : x.materials,
          inventory: win && itemId ? invCap([...x.inventory, { u: uid(), i: itemId }], x.equipped) : x.inventory,
          weekly: { week: wk, won: !!(already || won), tries: ((x.weekly && x.weekly.week === wk && x.weekly.tries) || 0) + 1 },
        };
      });
      if (won && xp) setTimeout(() => awardXp(xp), 300);
      if (won) setTimeout(() => showRpgToast(`星霊石×${WEEKLY_REWARD.star}・賢者の結晶×${WEEKLY_REWARD.sage} を手に入れた！［週替わりボス］`, "#b08a3e"), 1200);
    },
    // 模試の塔の結果：正答率に応じたゴールドと欠片。合格圏（85%）で踏破ボーナス。最高記録を残す
    dungeonFinish: ({ n, acc }) => {
      const passed = acc >= PASS_LINE;
      const gold = Math.round(n * 3 * acc) + (passed ? 100 : 0);
      const frag = Math.round(n * acc / 5);
      const fid = FRAG_IDS[Math.floor(Math.random() * FRAG_IDS.length)];
      const wid = curWorld(stateRef.current).id;
      updateRpg((x) => {
        const dg = x.dungeon || {};
        const best = { ...dungeonBestOf(x, wid) };
        best[n] = Math.max(best[n] || 0, Math.round(acc * 1000) / 1000);
        return { ...x, gold: x.gold + gold, goldEarned: x.goldEarned + gold, materials: frag ? { ...x.materials, [fid]: (x.materials[fid] || 0) + frag } : x.materials, dungeon: { ...dg, ...(wid === "home" ? { best } : { bestW: { ...(dg.bestW || {}), [wid]: best } }), runs: (dg.runs || 0) + 1, clears: (dg.clears || 0) + (passed ? 1 : 0) } };
      });
      if (passed) setTimeout(() => grantItem(rollRpgItem(1.5), "模試の塔の踏破"), 800);
      return `報酬：${gold}G${frag ? `・${(matById(fid) || {}).name}×${frag}` : ""}${passed ? "・踏破の装備" : ""}`;
    },
    // デイリークエストの報酬（ゴールドと欠片）
    claimQuest: (id) => {
      const cur = stateRef.current;
      const r = normRpg(cur.rpg);
      const d = dailyOf(r);
      const qst = questsToday().find((q) => q.id === id);
      if (!qst || d.claimed.includes(id)) return "";
      if (questProgress(qst, d, getTodayReviewItems().length) < qst.target) return "まだ達成していません";
      const frag = FRAG_IDS[hashStr(todayStr() + id) % (FRAG_IDS.length - 1)];
      updateRpg((x) => {
        const dd = dailyOf(x);
        if (dd.claimed.includes(id)) return x;
        return { ...x, gold: x.gold + QUEST_REWARD.gold, goldEarned: x.goldEarned + QUEST_REWARD.gold, materials: { ...x.materials, [frag]: (x.materials[frag] || 0) + QUEST_REWARD.frag }, daily: { ...dd, claimed: [...dd.claimed, id] } };
      });
      return `クエスト達成！ ${QUEST_REWARD.gold}G と ${(matById(frag) || {}).name}×${QUEST_REWARD.frag}`;
    },
    // 3つ全部受け取ったら宝箱（ゴールド・星霊石・まれに装備）
    claimChest: () => {
      const r = normRpg(stateRef.current.rpg);
      const d = dailyOf(r);
      if (d.chest || !questsToday().every((q) => d.claimed.includes(q.id))) return "";
      const item = Math.random() < CHEST_REWARD.itemChance;
      updateRpg((x) => {
        const dd = dailyOf(x);
        if (dd.chest) return x;
        return { ...x, gold: x.gold + CHEST_REWARD.gold, goldEarned: x.goldEarned + CHEST_REWARD.gold, materials: { ...x.materials, "m-star": (x.materials["m-star"] || 0) + CHEST_REWARD.star }, daily: { ...dd, chest: true } };
      });
      if (item) setTimeout(() => grantItem(rollRpgItem(1), "宝箱"), 500);
      return `宝箱を開けた！ ${CHEST_REWARD.gold}G と 星霊石×${CHEST_REWARD.star}${item ? " と 装備！" : ""}`;
    },
    // 地域の守護者との戦いの結果：勝てば地域を解放し、紋章を得る
    guardianFinish: ({ won, region, gold, xp, itemId }) => {
      const already = regionCleared(normRpg(stateRef.current.rpg), region);
      updateRpg((x) => ({
        ...x, gold: x.gold + gold, goldEarned: x.goldEarned + gold,
        inventory: won && itemId ? invCap([...x.inventory, { u: uid(), i: itemId }], x.equipped) : x.inventory,
        regions: won ? { ...x.regions, [region]: { cleared: true, at: todayStr() } } : x.regions,
      }));
      if (won && xp) setTimeout(() => awardXp(xp), 300);
      if (won && !already) {
        const info = regionInfo(region);
        const newAlly = null; // 仲間の加入は rpg.recruit の useEffect でまとめて出す
        setTimeout(() => showEvolution({ big: "地域解放", from: null, to: region, sub: `${info.emblem.name}を手に入れた（${fxText(info.emblem.fx)}）`, stage: heroStage(stateRef.current.player.level), afterTalk: { title: `${region}　解放`, lines: [...(REGION_TALK[region] || []).map((t) => ["hero", t]), ...(newAlly ? [["hero", "……あれ？ だれか、こちらへ駆けてきます。"], ...newAlly.intro.map((t) => [newAlly.id, t]), ["hero", `${newAlly.name}さんが、仲間になってくれました！ これからよろしくお願いしますね。`]] : [])] } }), 1500);
        if (newAlly) setTimeout(() => showRpgToast(`${newAlly.name}（${newAlly.role}）が仲間になった！ ${fxText(newAlly.fx)}`, "#b08a3e"), 1800);
      }
    },
    // 冒険の世界（星詠みの書）を切り替える
    setActiveQual: (id) => updateDisplaySettings({ activeQual: id, studyScope: id === "all" ? "all" : null }),
    // 魔王城を1階攻略する（条件を満たしたときだけ）
    castleClimb: () => {
      const cur = stateRef.current;
      const r = normRpg(cur.rpg);
      const qual = mainQual(cur);
      const linked = qual && cur.questionBanks.some((b) => b.qualId === qual.id);
      const pp = passPower(cur, linked ? qual.id : null);
      const wid = curWorld(cur).id;
      const floor = castleFloorOf(r, wid);
      const f = CASTLE_FLOORS[floor];
      if (!f || !f.test(castleCtx(cur, pp))) return;
      const rw = f.reward;
      updateRpg((x) => ({
        ...x, gold: x.gold + (rw.gold || 0), goldEarned: x.goldEarned + (rw.gold || 0),
        materials: { ...x.materials, "m-star": (x.materials["m-star"] || 0) + (rw.star || 0), "m-sage": (x.materials["m-sage"] || 0) + (rw.sage || 0) },
        ...(wid === "home" ? { castle: { ...x.castle, floor: Math.max(x.castle.floor || 0, floor + 1), [`f${floor + 1}`]: todayStr() } }
          : { castleByWorld: { ...(x.castleByWorld || {}), [wid]: { ...((x.castleByWorld || {})[wid] || {}), floor: Math.max(castleFloorOf(x, wid), floor + 1), [`f${floor + 1}`]: todayStr() } } }),
      }));
      const last = floor + 1 >= CASTLE_FLOORS.length;
      setTimeout(() => showEvolution({ big: last ? "魔王討伐" : "突破", from: null, to: last ? "試験の魔王を打ち倒した！" : `魔王城 ${f.name}`, sub: `報酬：${rewardText(rw)}`, stage: heroStage(cur.player.level),
        afterTalk: last ? { title: "魔王城　玉座の間", lines: [["hero", "……終わりましたね。"], ["hero", "でも、本当の試験はこれからです。今日の力を、試験の日までそのまま保ちましょう。"], ["pet", "（相棒が、そっと寄り添ってきた）"], ["hero", "あなたなら、きっと大丈夫です。"]] } : null }), 300);
      if (last) awardAchievement({ id: "castle-maou", title: "境界を取り戻した者", job: "魔王討伐者", icon: "👑", color: "#b08a3e", source: "rpg", description: "魔王城の最上階で、試験の魔王を打ち倒した。", earnedAt: new Date().toISOString() });
    },
    // カテゴリの長期クエストの報酬（★を1つ進める）
    claimCat: (bankId) => {
      const cur = stateRef.current;
      const r = normRpg(cur.rpg);
      const b = cur.questionBanks.find((x) => x.id === bankId);
      if (!b) return "";
      const got = r.cats[bankId] || 0;
      const tier = CAT_TIERS[got];
      const c = catCounts(b);
      if (!tier || c.n === 0 || !tier.test(c)) return "";
      const rw = tier.reward;
      const fid = FRAG_IDS[hashStr(bankId) % FRAG_IDS.length];
      updateRpg((x) => {
        if ((x.cats[bankId] || 0) !== got) return x;
        return {
          ...x, gold: x.gold + (rw.gold || 0), goldEarned: x.goldEarned + (rw.gold || 0),
          materials: { ...x.materials, [fid]: (x.materials[fid] || 0) + (rw.frag || 0), "m-star": (x.materials["m-star"] || 0) + (rw.star || 0), "m-sage": (x.materials["m-sage"] || 0) + (rw.sage || 0) },
          cats: { ...x.cats, [bankId]: got + 1 },
        };
      });
      if (got + 1 === 5) awardAchievement({ id: `cat-${bankId}`, title: `${b.name}の達人`, job: "カテゴリ制覇", icon: "🏅", color: "#b08a3e", source: "rpg", description: `「${b.name}」のすべての問題を制覇した証。`, earnedAt: new Date().toISOString() });
      return `${b.name} ★${got + 1} 達成！ 報酬：${rewardText({ ...rw, frag: rw.frag })}`;
    },
    openTalk: (t) => setTalk(t),
    // 節の守護者（問題集のすべての話をクリアすると挑める）。80%で撃破：その節を制覇
    secBossFinish: ({ bankId, bankName, region, acc }) => {
      const r = normRpg(stateRef.current.rpg);
      const passed = acc >= SEC_PASS;
      const first = passed && !(r.secBoss[bankId] && r.secBoss[bankId].won);
      updateRpg((x) => {
        const p0 = x.secBoss[bankId] || {};
        return {
          ...x, gold: x.gold + (first ? 200 : 0), goldEarned: x.goldEarned + (first ? 200 : 0),
          materials: { ...x.materials, "m-star": (x.materials["m-star"] || 0) + (first ? 1 : 0) },
          secBoss: { ...x.secBoss, [bankId]: { won: !!(p0.won || passed), best: Math.max(p0.best || 0, Math.round(acc * 1000) / 1000), at: passed && !p0.won ? todayStr() : p0.at } },
        };
      });
      if (first) {
        setTimeout(() => awardXp(50), 200);
        setTimeout(() => showEvolution({ big: "節を制覇", from: null, to: bankName, sub: "200G・星霊石×1", stage: heroStage(stateRef.current.player.level), afterTalk: { title: `${region}　${bankName}`, lines: worldArc(region).sec(bankName) } }), 900);
      }
      return { headline: first ? `「${bankName}」の守護者を倒した！ 節を制覇しました。` : passed ? "守護者を倒しました。" : null, msg: first ? "報酬：200G・星霊石×1・EXP50" : "" };
    },
    // 仲間の勉強会の結果：7割以上で、その週はじめてのクリアなら絆+30・80G・特別なせりふ
    studyGroupFinish: ({ allyId, acc }) => {
      const wk = weekKey();
      const r = normRpg(stateRef.current.rpg);
      const sg = r.studyGroup && r.studyGroup.week === wk ? r.studyGroup : { week: wk, allyId, cleared: false, best: 0 };
      const passed = acc >= STUDY_GROUP_PASS;
      const first = passed && !sg.cleared;
      const a = allyById(allyId);
      updateRpg((x) => {
        let nx = { ...x, studyGroup: { week: wk, allyId, cleared: sg.cleared || passed, best: Math.max(sg.best || 0, Math.round(acc * 1000) / 1000) } };
        if (first) nx = addBond({ ...nx, gold: nx.gold + 80, goldEarned: nx.goldEarned + 80 }, allyId, 30);
        return nx;
      });
      if (first) {
        setTimeout(() => awardXp(30), 200);
        if (a) setTimeout(() => setTalk({ title: `${a.name}の勉強会`, lines: STUDY_GROUP_TALK[allyId] || [[allyId, a.cheer]] }), 1200);
      }
      return { headline: first ? `${a ? a.name : "仲間"}の勉強会をクリア！` : passed ? "今週の勉強会は、もうクリアしています。" : null, msg: first ? "報酬：絆+30・80G・EXP30" : passed ? "" : `7割（${Math.round(STUDY_GROUP_PASS * 100)}%）でクリアです。もう一度挑戦できます。` };
    },
    // 特別な出題の結果：週末の抜き打ちテスト・寝る前の復習・朝の確認
    finishSpecial: (info, result) => {
      const ok = result.sure + result.unsure, n = ok + result.wrong, d = todayStr();
      if (info.kind === "weekday" && normRpg(stateRef.current.rpg).weekdayDone !== d) {
        const gold = ok * 20, fid = (MON_THEMES.find((t) => t.region === info.region) || PRESET_REGIONS.get(info.region) || MON_THEME_DEFAULT).mat;
        updateRpg((x) => ({ ...x, weekdayDone: d, gold: x.gold + gold, goldEarned: x.goldEarned + gold, materials: { ...x.materials, [fid]: ((x.materials || {})[fid] || 0) + Math.max(1, Math.ceil(ok / 2)) } }));
        if (ok) setTimeout(() => awardXp(ok * 6), 200);
        setTimeout(() => showRpgToast(`🗓 曜日の迷宮をクリア！ 報酬2倍：${gold}G・${(matById(fid) || {}).name}×${Math.max(1, Math.ceil(ok / 2))}`, "#b08a3e"), 400);
      }
      // 論点ごとの横断周回：その論点を済みに。全部の論点が済んだら1周
      if (info.kind === "ronten" && info.key) {
        const R0 = normRpg(stateRef.current.rpg).ronten || {};
        const lapUp = info.total && Object.keys({ ...(R0.done || {}), [info.key]: d }).length >= info.total ? R0.lap || 1 : 0;
        updateRpg((x) => {
          const R = x.ronten || {};
          let done = { ...(R.done || {}), [info.key]: d }, lap = R.lap || 1, at = R.at || [];
          const up = info.total && Object.keys(done).length >= info.total;
          if (up) { lap += 1; done = {}; at = [...at, d]; }
          return { ...x, ronten: { lap, done, at }, ...(up ? { gold: x.gold + 300, goldEarned: x.goldEarned + 300 } : {}) };
        });
        setTimeout(() => { if (lapUp) { SFX.play("stamp"); showRpgToast(`📚 論点ごとの横断周回を${lapUp}周しました！ 300G`, "#b08a3e"); } }, 400);
      }
      if (info.kind === "weekly") updateRpg((x) => { const wt = { ...(x.weeklyTest || {}), [info.wk]: { ok, n, d } }; const keys = Object.keys(wt).sort().slice(-26); return { ...x, weeklyTest: Object.fromEntries(keys.map((k) => [k, wt[k]])) }; });
      if (info.kind === "night") updateRpg((x) => ({ ...x, sleep: { date: d, ids: info.ids || [], night: { ok, n } } }));
      if (info.kind === "morning") updateRpg((x) => ({ ...x, sleep: { ...(x.sleep || {}), morning: d, mres: { ok, n } } }));
    },
    logKumiai: ({ n, ok }) => {
      updateRpg((x) => ({ ...x, gold: x.gold + ok * 15, goldEarned: x.goldEarned + ok * 15, kumiai: { log: [...((x.kumiai && x.kumiai.log) || []), { d: todayStr(), n, ok }].slice(-60) } }));
      if (ok) setTimeout(() => awardXp(ok * 8), 200);
      return ok ? `報酬：${ok * 15}G・EXP${ok * 8}` : "";
    },
    teachFinish: ({ allyId, n, ok }) => {
      updateRpg((x) => addBond({ ...x, gold: x.gold + ok * 10, goldEarned: x.goldEarned + ok * 10, teach: { log: [...((x.teach && x.teach.log) || []), { d: todayStr(), a: allyId, n, ok }].slice(-60) } }, allyId, ok * 2));
      if (ok) setTimeout(() => awardXp(ok * 5), 200);
      return ok ? `報酬：${ok * 10}G・絆+${ok * 2}・EXP${ok * 5}` : "";
    },
    claimBounty: (qId, prize) => {
      updateRpg((x) => { const m = { ...x.materials, "m-star": ((x.materials || {})["m-star"] || 0) + BOUNTY_REWARD.star }; return { ...x, gold: x.gold + prize, goldEarned: x.goldEarned + prize, materials: m, bounty: { done: { ...((x.bounty || {}).done || {}), [qId]: ymdCode(todayStr()) }, n: ((x.bounty || {}).n || 0) + 1 } }; });
      setTimeout(() => awardXp(BOUNTY_REWARD.xp), 150);
      SFX.play("victory");
      showRpgToast(`💀 賞金首を討伐！ ${prize}G・星霊石×${BOUNTY_REWARD.star}・EXP${BOUNTY_REWARD.xp}`, "#b08a3e");
    },
    logPace: (rec) => updateRpg((x) => ({ ...x, pace: { log: [...(((x.pace || {}).log) || []), { d: todayStr(), ...rec }].slice(-40) } })),
    // 今日やること3つ（その日の朝に選んだもの）
    setToday3: (v) => updateRpg((x) => ({ ...x, today3: v })),
    // パーティ編成：region が null ならふだんの編成、地域名ならその地域の編成（空にすると、ふだんの編成にもどる）
    setParty: ({ region, ids }) => updateRpg((x) => {
      const pt = x.party || {};
      if (!region) return { ...x, party: { ...pt, members: ids } };
      return { ...x, party: { ...pt, byRegion: { ...(pt.byRegion || {}), [region]: ids } } };
    }),
    // 申請書の叩き込み：カードの答え（grade：ok＝正解・言えた／hard＝あやふや／ng＝まちがい。again＝同じ回のやり直しなら箱は動かさない）
    // 全カードに1回ずつ正解すると1周（300G）。周回の完了は答える前の記録で判定する
    deckAnswer: ({ id, grade, again, total }) => {
      const today = todayStr();
      const k0 = normRpg(stateRef.current.rpg).kjDeck || {};
      const lap0 = { no: 1, ok: {}, at: [], ...(k0.lap || {}) };
      const lapUp = grade !== "ng" && total && !lap0.ok[id] && Object.keys(lap0.ok).length + 1 >= total ? lap0.no : 0;
      updateRpg((x) => {
        const k = x.kjDeck || {};
        const c = { ...(k.c || {}) };
        const r0 = c[id];
        if (!again) c[id] = { ...deckNext(r0, grade, today, addDays), n: ((r0 || {}).n || 0) + 1, ok: ((r0 || {}).ok || 0) + (grade === "ng" ? 0 : 1), d0: (r0 && r0.d0) || today };
        let lap = { no: 1, ok: {}, at: [], ...(k.lap || {}) };
        if (grade !== "ng" && !lap.ok[id]) lap = { ...lap, ok: { ...lap.ok, [id]: 1 } };
        if (total && Object.keys(lap.ok).length >= total) lap = { no: lap.no + 1, ok: {}, at: [...(lap.at || []), today] };
        const nd = k.newDay && k.newDay.d === today ? k.newDay : { d: today, k: 0 };
        let out = { ...x, kjDeck: { ...k, c, lap, newDay: !r0 && !again ? { d: today, k: nd.k + 1 } : nd, total: total || k.total } };
        if (lapUp) out = { ...out, gold: out.gold + 300, goldEarned: out.goldEarned + 300 };
        return out;
      });
      if (grade !== "ng") setTimeout(() => awardXp(2), 100);
      if (lapUp) setTimeout(() => { SFX.play("stamp"); showRpgToast(`📜 申請書の叩き込みを${lapUp}周しました！ 300G`, "#b08a3e"); }, 400);
    },
    deckSetNew: (n) => updateRpg((x) => ({ ...x, kjDeck: { ...(x.kjDeck || {}), newPer: n } })),
    // 無線工学の計算ドリル：種類ごとの正解率と最近の結果。正解1問 5G・EXP3、カイとの絆
    logRadioCalc: (recs) => {
      const ok = recs.filter((x) => x.ok).length;
      updateRpg((x) => {
        const c = x.radioCalc || {}, st = { ...(c.stats || {}) };
        recs.forEach((r) => { const v = st[r.type] || {}; st[r.type] = { n: (v.n || 0) + 1, ok: (v.ok || 0) + (r.ok ? 1 : 0) }; });
        let out = tdBump({ ...x, gold: x.gold + ok * 5, goldEarned: x.goldEarned + ok * 5, radioCalc: { ...c, stats: st, log: [...(c.log || []), { d: todayStr(), n: recs.length, ok }].slice(-40) } }, "calc", recs.length);
        if (ok) out = addBond(out, "kai", 1);
        return out;
      });
      if (ok) setTimeout(() => awardXp(ok * 3), 200);
      return ok ? `報酬：${ok * 5}G・EXP${ok * 3}` : "";
    },
    // ブロック図の並べ替え：図ごとの回数・最少まちがい・ノーミス。ノーミスは初回 30G、毎回 EXP8
    logBlocks: (id, miss) => {
      const prev = (normRpg(stateRef.current.rpg).blocks || {})[id] || {};
      const firstPerfect = !miss && !prev.perfect;
      updateRpg((x) => {
        const all = x.blocks || {}, cur = all[id] || {};
        return { ...x, gold: x.gold + (firstPerfect ? 30 : 0), goldEarned: x.goldEarned + (firstPerfect ? 30 : 0), blocks: { ...all, [id]: { n: (cur.n || 0) + 1, best: Math.min(cur.best ?? 99, miss), perfect: cur.perfect || !miss } } };
      });
      setTimeout(() => awardXp(8), 200);
      return firstPerfect ? "はじめてのノーミス：30G・EXP8" : "EXP8";
    },
    // 資格の世界の本番モード：結果を世界ごとに残す（rpg.worldExam[世界id] = {log, best, passes}）。合格で 200G・EXP60、不合格でも EXP20
    worldExamFinish: ({ wid, parts, sec, passed }) => {
      const total = parts.reduce((t, x) => t + x.ok, 0);
      updateRpg((x) => {
        const all = x.worldExam || {}, cur = all[wid] || {};
        return { ...x, gold: x.gold + (passed ? 200 : 0), goldEarned: x.goldEarned + (passed ? 200 : 0),
          worldExam: { ...all, [wid]: { log: [...(cur.log || []), { d: todayStr(), parts, sec, passed }].slice(-30), best: Math.max(cur.best || 0, total), passes: (cur.passes || 0) + (passed ? 1 : 0) } } };
      });
      setTimeout(() => awardXp(passed ? 60 : 20), 300);
      return passed ? "報酬：200G・EXP60" : "EXP20";
    },
    logLawListen: (n, ok) => { updateRpg((x) => ({ ...x, lawListen: { n: ((x.lawListen || {}).n || 0) + n, ok: ((x.lawListen || {}).ok || 0) + ok } })); if (ok) setTimeout(() => awardXp(ok * 4), 150); },
    logNumQuiz: (n, ok) => { updateRpg((x) => ({ ...x, numQuiz: { n: ((x.numQuiz || {}).n || 0) + n, ok: ((x.numQuiz || {}).ok || 0) + ok } })); if (ok) setTimeout(() => awardXp(ok * 4), 150); },
    logShoCheck: (miss) => updateRpg((x) => ({ ...x, shoCheck: { log: [...(((x.shoCheck || {}).log) || []), { d: todayStr(), miss }].slice(-60) } })),
    addMock: (m) => updateRpg((x) => ({ ...x, mocks: [...(x.mocks || []), m].sort((a, b) => (a.d < b.d ? -1 : 1)).slice(-60) })),
    removeMock: (id) => updateRpg((x) => ({ ...x, mocks: (x.mocks || []).filter((m) => m.id !== id) })),
    claimErrand: (ans) => {
      const r0 = normRpg(stateRef.current.rpg);
      if (r0.errand === todayStr()) return;
      const fid = FRAG_IDS[Math.floor(Math.random() * FRAG_IDS.length)];
      const gold = ans >= 60 ? 150 : ans >= 30 ? 100 : 50, frag = ans >= 30 ? 3 : 2, star = ans >= 30 ? 1 : 0, potion = ans >= 60 ? 1 : 0;
      updateRpg((x) => ({ ...x, errand: todayStr(), gold: x.gold + gold, goldEarned: x.goldEarned + gold, materials: { ...x.materials, [fid]: ((x.materials || {})[fid] || 0) + frag, ...(star ? { "m-star": ((x.materials || {})["m-star"] || 0) + star } : {}) }, consumables: { ...x.consumables, potion: (x.consumables.potion || 0) + potion } }));
      SFX.play("drop");
      showRpgToast(`🐾 おつかいの成果：${gold}G・${(matById(fid) || {}).name}×${frag}${star ? "・星霊石×1" : ""}${potion ? "・回復薬×1" : ""}`, "#b08a3e");
    },
    logCalc2: ({ type, id, ok, fixed, hints = 0, sec = 0 }) => {
      let lapUp = false, lapNo = 0;
      const prevBest = ((normRpg(stateRef.current.rpg).calc2 || {}).best || {})[type];
      const isBest = ok && !hints && sec > 0 && (!prevBest || sec < prevBest);
      updateRpg((x) => {
        const c = x.calc2 || {};
        const stats = { ...(c.stats || {}), [type]: { n: ((c.stats || {})[type] || {}).n + 1 || 1, ok: (((c.stats || {})[type] || {}).ok || 0) + (ok ? 1 : 0) } };
        let fx = c.fixed || { lap: 1, done: {}, res: {} };
        if (fixed && id) {
          const res = { ...(fx.res || {}), [id]: { n: (((fx.res || {})[id] || {}).n || 0) + 1, ok: (((fx.res || {})[id] || {}).ok || 0) + (ok ? 1 : 0), last: ok ? 1 : 0, d: todayStr() } };
          let done = { ...(fx.done || {}), [id]: 1 };
          let lap = fx.lap || 1;
          if (Object.keys(done).length >= CALC2_ALL.length * FIXED_PER_TYPE) { lapUp = true; lapNo = lap; lap += 1; done = {}; }
          fx = { ...fx, res, done, lap };
        }
        const bestMap = isBest ? { ...(c.best || {}), [type]: sec } : c.best || {};
        const typeLast = { ...(c.typeLast || {}), [type]: { d: todayStr(), s: ok ? (((c.typeLast || {})[type] || {}).s || 0) + 1 : 0 } };
        if (lapUp) fx = { ...fx, lapsAt: [...(fx.lapsAt || []), todayStr()] };
        let out = tdBump({ ...x, calc2: { ...c, stats, fixed: fx, best: bestMap, hints: (c.hints || 0) + hints, typeLast } }, "calc");
        if (ok) out = addBond(out, "kai", 1);
        if (lapUp) out = { ...out, gold: out.gold + 300, goldEarned: out.goldEarned + 300 };
        return out;
      });
      if (ok) setTimeout(() => awardXp(6), 100);
      if (lapUp) setTimeout(() => { SFX.play("stamp"); showRpgToast(`🧮 計算問題集を${lapNo}周しました！ 300G`, "#b08a3e"); }, 400);
      return isBest;
    },
    logCalcMiss: (type, kind) => updateRpg((x) => { const c = x.calc2 || {}; return { ...x, calc2: { ...c, miss: { ...(c.miss || {}), [kind]: ((c.miss || {})[kind] || 0) + 1 }, missByType: { ...(c.missByType || {}), [type]: { ...((c.missByType || {})[type] || {}), [kind]: (((c.missByType || {})[type] || {})[kind] || 0) + 1 } } } }; }),
    // 電卓の型を磨く：mode＝keys（最短手順）／mem（変数メモリ）／build（手順の組み立て）。results＝[{ok, extra}]
    logCraft: (mode, results) => {
      const ok = results.filter((r) => r.ok).length;
      updateRpg((x) => {
        const c = x.calc2 || {}, cr = c.craft || {}, o = cr[mode] || {};
        const rec = mode === "keys" ? { n: (o.n || 0) + results.length, same: (o.same || 0) + ok, extra: (o.extra || 0) + results.reduce((t, r) => t + (r.extra || 0), 0) } : { n: (o.n || 0) + results.length, ok: (o.ok || 0) + ok };
        return addBond({ ...x, calc2: { ...c, craft: { ...cr, [mode]: rec } } }, "kai", ok);
      });
      if (ok) setTimeout(() => awardXp(ok * 3), 100);
    },
    logCalcDrill: (sec, miss) => {
      const prev = ((normRpg(stateRef.current.rpg).calc2 || {}).drill || {}).best;
      const best = !miss && (!prev || sec < prev);
      updateRpg((x) => { const c = x.calc2 || {}; const d = c.drill || {}; return { ...x, calc2: { ...c, drill: { n: (d.n || 0) + 1, best: best ? sec : d.best, log: [...(d.log || []), { d: todayStr(), sec, miss }].slice(-30) } } }; });
      setTimeout(() => awardXp(10), 100);
      return best;
    },
    // 本試験の計算（土地の座標 L:年度・建物の床面積 F:年度）。40題そろうと1周で500G
    logPastCalc: ({ key, ok, sec = 0, hints = 0, splits = [], verified = null }) => {
      const prev = ((((normRpg(stateRef.current.rpg).calc2 || {}).past || {}).res || {})[key] || {}).best;
      const isBest = ok && !hints && sec > 0 && (!prev || sec < prev);
      let lapUp = false, lapNo = 0;
      updateRpg((x) => {
        const c = x.calc2 || {};
        const p = c.past || { res: {}, done: {}, lap: 1 };
        const r0 = (p.res || {})[key] || {};
        const res = { ...(p.res || {}), [key]: { n: (r0.n || 0) + 1, ok: (r0.ok || 0) + (ok ? 1 : 0), last: ok ? 1 : 0, d: todayStr(), best: isBest ? sec : r0.best } };
        let done = ok ? { ...(p.done || {}), [key]: 1 } : p.done || {};
        let lap = p.lap || 1;
        let lapsAt = p.lapsAt || [];
        if (Object.keys(done).length >= PAST_TOTAL) { lapUp = true; lapNo = lap; lap += 1; done = {}; lapsAt = [...lapsAt, todayStr()]; }
        // 工程ごとの時間（区間タイム）と、検算した回・しなかった回の正解率
        const stepT = { ...(p.stepT || {}) };
        splits.forEach((s2) => { if (s2.sec > 0) { const v = stepT[s2.type] || {}; stepT[s2.type] = { n: (v.n || 0) + 1, sec: (v.sec || 0) + s2.sec }; } });
        const vf = { ...(p.verify || {}) };
        if (verified !== null) { const kk = verified ? "y" : "n"; const v = vf[kk] || {}; vf[kk] = { n: (v.n || 0) + 1, ok: (v.ok || 0) + (ok ? 1 : 0) }; }
        let out = { ...x, calc2: { ...c, past: { ...p, res, done, lap, lapsAt, stepT, verify: vf } } };
        if (ok) out = addBond(out, "kai", 2);
        if (lapUp) out = { ...out, gold: out.gold + 500, goldEarned: out.goldEarned + 500 };
        return out;
      });
      if (ok) setTimeout(() => awardXp(15), 100);
      if (lapUp) setTimeout(() => { SFX.play("stamp"); showRpgToast(`📐 本試験の計算を${lapNo}周しました！ 500G`, "#b08a3e"); }, 400);
      return isBest;
    },
    // 記述式の答案（本試験の年度ごと）：自己採点の点・はまった落とし穴
    logKijutsu: ({ id, score, pits = [], marks = {} }) => {
      updateRpg((x) => {
        const k = x.kijutsu || {};
        const r0 = (k.res || {})[id] || {};
        const fm = {};
        Object.entries(marks).forEach(([f, m]) => { fm[kjCanon(f)] = m; });
        const res = { ...(k.res || {}), [id]: { n: (r0.n || 0) + 1, last: score, best: Math.max(r0.best || 0, score), d: todayStr(), hist: [...(r0.hist || []), { d: todayStr(), s: score }].slice(-10), fm: { ...(r0.fm || {}), ...fm } } };
        const pit = { ...(k.pit || {}) };
        pits.forEach((p) => { pit[`${id}#${p}`] = (pit[`${id}#${p}`] || 0) + 1; });
        const fields = { ...(k.fields || {}) };
        Object.entries(fm).forEach(([f, m]) => { const a = fields[f] || { n: 0, pts: 0 }; fields[f] = { n: a.n + 1, pts: a.pts + (m === "o" ? 1 : m === "s" ? 0.5 : 0) }; });
        let out = { ...x, kijutsu: { ...k, res, pit, fields } };
        if (score >= 80) out = { ...out, gold: out.gold + 80, goldEarned: out.goldEarned + 80 };
        return out;
      });
      setTimeout(() => awardXp(score >= 80 ? 30 : 15), 100);
      if (score >= 80) showRpgToast(`📜 答案 ${score}点！ 80G`, "#b08a3e");
    },
    // 欄ドリル：1つの欄だけの ○△✕（年度の点数・復習日は変えない）
    logKijutsuField: ({ id, field, mark }) => {
      const f = kjCanon(field);
      updateRpg((x) => {
        const k = x.kijutsu || {};
        const r0 = (k.res || {})[id];
        const res = r0 ? { ...(k.res || {}), [id]: { ...r0, fm: { ...(r0.fm || {}), [f]: mark } } } : k.res || {};
        const fd = { ...(k.fdrill || {}), [`${id}#${f}`]: mark };
        const a = (k.fields || {})[f] || { n: 0, pts: 0 };
        return { ...x, kijutsu: { ...k, res, fdrill: fd, fields: { ...(k.fields || {}), [f]: { n: a.n + 1, pts: a.pts + (mark === "o" ? 1 : mark === "s" ? 0.5 : 0) } } } };
      });
      if (mark === "o") setTimeout(() => awardXp(4), 100);
    },
    // 参考書道場：読んだ章・覚えた行・クイズ
    sankoRead: (chKey) => updateRpg((x) => { const k = x.sanko || {}; if ((k.read || {})[chKey] === todayStr()) return x; return tdBump({ ...x, sanko: { ...k, read: { ...(k.read || {}), [chKey]: todayStr() } } }, "sanko"); }),
    sankoMark: (key, on) => updateRpg((x) => { const k = x.sanko || {}; const known = { ...(k.known || {}) }; if (on) known[key] = todayStr(); else delete known[key]; return { ...x, sanko: { ...k, known } }; }),
    sankoQuizLog: (key, ok) => {
      updateRpg((x) => { const k = x.sanko || {}; const q = k.quiz || {}; const miss = { ...(q.miss || {}) }; if (!ok) miss[key] = (miss[key] || 0) + 1; return { ...x, sanko: { ...k, quiz: { n: (q.n || 0) + 1, ok: (q.ok || 0) + (ok ? 1 : 0), miss } } }; });
      if (ok) setTimeout(() => awardXp(3), 100);
    },
    setKijutsuFigs: (key, ids) => updateRpg((x) => { const k = x.kijutsu || {}; return { ...x, kijutsu: { ...k, figs: { ...(k.figs || {}), [key]: ids } } }; }),
    logKijutsuDrill: (kind, ok, key) => updateRpg((x) => {
      const k = x.kijutsu || {};
      const d = k[kind] || {};
      return { ...x, kijutsu: { ...k, [kind]: { n: (d.n || 0) + 1, ok: (d.ok || 0) + (ok ? 1 : 0), miss: ok ? d.miss || {} : { ...(d.miss || {}), [key]: ((d.miss || {})[key] || 0) + 1 }, done: ok ? { ...(d.done || {}), [key]: 1 } : d.done || {} } } };
    }),
    markArc:(region, key) => updateRpg((x) => ({ ...x, arcSeen: { ...x.arcSeen, [`${region}:${key}`]: todayStr() } })),
    // 試練の塔の結果：80%で突破。初突破でゴールド・欠片、試練の間（10の倍数の階）で星霊石と演出、50・100階で賢者の結晶
    towerFinish: ({ floor, acc }) => {
      const r = normRpg(stateRef.current.rpg);
      const tw = r.tower || { floor: 0, best: {} };
      const passed = acc >= TOWER_PASS;
      const first = passed && floor > (tw.floor || 0);
      let gold = 0, frag = 0, star = 0, sage = 0;
      if (first) { gold = 20 + floor; frag = 1; if (isCheckpoint(floor)) { gold += 130; star = 1; } if (floor === 50 || floor === TOWER_MAX) sage = 1; }
      const fid = FRAG_IDS[floor % FRAG_IDS.length];
      updateRpg((x) => {
        const t = { floor: 0, best: {}, ...(x.tower || {}) };
        return {
          ...x, gold: x.gold + gold, goldEarned: x.goldEarned + gold,
          materials: { ...x.materials, [fid]: (x.materials[fid] || 0) + frag, "m-star": (x.materials["m-star"] || 0) + star, "m-sage": (x.materials["m-sage"] || 0) + sage },
          tower: { ...t, floor: passed ? Math.max(t.floor || 0, floor) : (t.floor || 0), best: { ...t.best, [floor]: Math.max(t.best[floor] || 0, Math.round(acc * 1000) / 1000) } },
        };
      });
      if (first) setTimeout(() => awardXp(15 + Math.floor(floor / 2)), 200);
      const meet = null; // 仲間の加入は rpg.recruit の useEffect でまとめて出す
      if (meet) setTimeout(() => { showRpgToast(`${meet.name}（${meet.role}）が仲間になった！ ${fxText(meet.fx)}`, "#4f6fa8"); setTalk({ title: `${meet.name}との出会い`, lines: ACADEMY_MEET[meet.id] || meet.intro.map((t) => [meet.id, t]) }); }, 1600);
      if (first && isCheckpoint(floor)) {
        const top = floor >= TOWER_MAX;
        setTimeout(() => showEvolution({ big: top ? "塔の頂" : "試練突破", from: null, to: top ? "試練の塔 100階 踏破" : `${towerLayer(floor)}の番人を倒した`, sub: top ? "すべての層の試練を乗り越えました！" : `次は ${towerLayer(floor + 1)}（第${floor + 1}階〜）`, stage: heroStage(stateRef.current.player.level),
          afterTalk: { title: top ? "試練の塔　頂" : `試練の塔　${towerLayer(floor)}`, lines: top ? [["hero", "ここが、塔のいちばん上……。国じゅうの境界線が、ぜんぶ見えます。"], ["hero", "100の階で出会った問題は、どれもあなたの力になりました。"], ...ALLIES.map((a) => [a.id, a.cheer])] : [["hero", `${towerLayer(floor)}を越えました！ 下の階で覚えたことが、ちゃんと残っている証拠です。`], ["hero", "この先も、下の階の問題がときどき顔を出します。忘れかけたころの復習が、いちばん効くんですよ。"]] } }), 900);
        if (top) awardAchievement({ id: "tower-100", title: "試練の塔の踏破者", job: "塔の覇者", icon: "🗼", color: "#8c79c8", source: "rpg", description: "試練の塔の100階すべてを突破した証。", earnedAt: new Date().toISOString() });
      }
      const parts = [gold && `${gold}G`, frag && `${(matById(fid) || {}).name}×${frag}`, star && `星霊石×${star}`, sage && `賢者の結晶×${sage}`].filter(Boolean);
      return { headline: first ? `第${floor}階を突破！ ${floor < TOWER_MAX ? `第${floor + 1}階が開きました。` : ""}` : passed ? "突破しました。" : null, msg: parts.length ? `報酬：${parts.join("・")}` : "" };
    },
    // 書式（記述式）の練習の記録：EXP・書式の欠片、8割以上なら星霊石
    logShoshiki: (e) => {
      const good = e.score / (e.max || 25) >= 0.8;
      updateRpg((x) => addBond({
        ...x, shoshiki: [...(x.shoshiki || []), { ...e, id: uid(), d: todayStr() }].slice(-300),
        materials: { ...x.materials, "m-shoshiki": (x.materials["m-shoshiki"] || 0) + 2, "m-star": (x.materials["m-star"] || 0) + (good ? 1 : 0) },
      }, "mira", 3));
      setTimeout(() => awardXp(20), 200);
      return `記録しました！ EXP20・書式の欠片×2${good ? "・星霊石×1（8割以上！）" : ""}`;
    },
    // 本番リハーサルの結果：rpg.rehearsal.log = [{id, d, full, mcOk, mcN, mc, desc, total, min, pass}]
    rehearsalFinish: ({ full, mcOk, mcN, land, bldg, min, split = null, years = null }) => {
      const cfg = rehearsalCfg(stateRef.current);
      const mc = Math.round((mcOk / Math.max(1, mcN)) * 50 * 10) / 10;
      const desc = full ? Math.round(((Number(land) || 0) + (Number(bldg) || 0)) * 10) / 10 : null;
      const total = full ? Math.round((mc + desc) * 10) / 10 : null;
      const mcOkLine = mc >= cfg.mcBase, descOkLine = full ? desc >= cfg.descBase : null;
      const pass = full ? mcOkLine && descOkLine && total >= cfg.pass : mcOkLine;
      const gold = 60 + (full ? 60 : 0) + (pass ? 200 : 0), star = pass ? 1 : 0;
      updateRpg((x) => {
        const rh = { log: [], cfg: null, ...(x.rehearsal || {}) };
        return {
          ...x, gold: x.gold + gold, goldEarned: x.goldEarned + gold,
          materials: { ...x.materials, "m-star": (x.materials["m-star"] || 0) + star },
          rehearsal: { ...rh, log: [...(rh.log || []), { id: uid(), d: todayStr(), h: new Date().getHours(), full, mcOk, mcN, mc, desc, total, min: Math.round(min), pass, ...(split ? { split } : {}), ...(years ? { years } : {}) }].slice(-100) },
        };
      });
      setTimeout(() => awardXp(full ? 80 : 40), 300);
      if (pass && full) setTimeout(() => grantItem(rollRpgItem(2), "本番リハーサルで合格ライン突破"), 900);
      return { mc, desc, total, mcOkLine, descOkLine, pass, cfg, reward: `報酬：EXP${full ? 80 : 40}・${gold}G${star ? "・星霊石×1" : ""}${pass && full ? "・合格ライン突破の装備" : ""}` };
    },
    setRehearsalCfg: (cfg) => updateRpg((x) => ({ ...x, rehearsal: { log: [], ...(x.rehearsal || {}), cfg } })),
    // 条文の穴埋めの結果：rpg.cloze = { log:[{id,d,law,n,ok}], miss:{"法:条": まちがえた回数} }
    logCloze: ({ law, n, ok, items }) => {
      const gold = ok * 3;
      const fid = { "fudosan-ho": "m-chiban", "fudosan-rei": "m-chiban", "fudosan-kisoku": "m-chiban", minpo: "m-keiyaku", kubun: "m-kyoyo", chosashi: "m-chokai" }[law] || "m-chiban";
      const frag = ok >= Math.ceil(n * 0.8) ? 2 : ok > 0 ? 1 : 0;
      updateRpg((x) => {
        const c = { log: [], miss: {}, ...(x.cloze || {}) };
        const miss = { ...(c.miss || {}) };
        const got = { ...(c.got || {}) };
        (items || []).forEach(({ key, good }) => { const v = (miss[key] || 0) + (good ? -1 : 1); if (v > 0) miss[key] = v; else delete miss[key]; if (good) got[key] = (got[key] || 0) + 1; });
        return addBond({
          ...x, gold: x.gold + gold, goldEarned: x.goldEarned + gold,
          materials: { ...x.materials, [fid]: (x.materials[fid] || 0) + frag },
          cloze: { ...c, miss, got, log: [...(c.log || []), { id: uid(), d: todayStr(), law, n, ok }].slice(-300) },
        }, law === "minpo" || law === "chosashi" ? "mira" : "rine", ok);
      });
      if (ok > 0) setTimeout(() => awardXp(ok * 3), 200);
      return [ok > 0 && `EXP${ok * 3}`, gold && `${gold}G`, frag && `${(matById(fid) || {}).name}×${frag}`].filter(Boolean).join("・");
    },
    // 条文図鑑：法令の「よく出る条文」をすべて集めたら称号（rpg.cloze.dexDone[法令] = 日付）
    claimLawDex: (law) => {
      const nm = LAW_BY_KEY[law].name;
      updateRpg((x) => ({ ...x, gold: x.gold + 300, goldEarned: x.goldEarned + 300, cloze: { ...(x.cloze || {}), dexDone: { ...((x.cloze || {}).dexDone || {}), [law]: todayStr() } } }));
      awardAchievement({ id: `lawdex-${law}`, title: `${nm}の語り部`, job: "条文の語り部", icon: "📜", color: "#b08a3e", source: "rpg", description: `条文図鑑で「${nm}」の、問題によく出る条文をすべて集めた証。`, earnedAt: new Date().toISOString() });
      SFX.play("levelup");
      showRpgToast(`条文図鑑「${nm}」完成！ 称号と300Gを手に入れた`, "#b08a3e");
    },
    // 月ごとのランク戦：その月に届いたランクの報酬を受け取る（rpg.season = { month, claimed:[ランクid], history:[{month, pts, rank}] }）
    claimSeason: (rankId) => {
      const ym = todayStr().slice(0, 7);
      const rk = SEASON_RANKS.find((x) => x.id === rankId);
      const r0 = normRpg(stateRef.current.rpg);
      const ss = r0.season && r0.season.month === ym ? r0.season : { month: ym, claimed: [], history: (r0.season && r0.season.history) || [] };
      if (!rk || ss.claimed.includes(rankId)) return;
      const rw = rk.reward;
      updateRpg((x) => {
        const cur = x.season && x.season.month === ym ? x.season : { month: ym, claimed: [], history: (x.season && x.season.history) || [] };
        if (cur.claimed.includes(rankId)) return x;
        const fid = FRAG_IDS[hashStr(ym + rankId) % FRAG_IDS.length];
        return {
          ...x, gold: x.gold + (rw.gold || 0), goldEarned: x.goldEarned + (rw.gold || 0),
          materials: { ...x.materials, [fid]: (x.materials[fid] || 0) + (rw.frag || 0), "m-star": (x.materials["m-star"] || 0) + (rw.star || 0), "m-sage": (x.materials["m-sage"] || 0) + (rw.sage || 0) },
          season: { ...cur, claimed: [...cur.claimed, rankId] },
        };
      });
      if (rw.item) setTimeout(() => grantItem(rollRpgItem(2), `${rk.name}ランクの報酬`), 600);
      if (rankId === "legend") awardAchievement({ id: "season-legend", title: "月の伝説", job: "伝説の挑戦者", icon: "🏆", color: "#c9a6e8", source: "rpg", description: "月ごとのランク戦で、はじめてレジェンドに届いた証。", earnedAt: new Date().toISOString() });
      SFX.play("forgeOk");
      showRpgToast(`${rk.name}ランクの報酬：${seasonRewardText(rw)}`, rk.color);
    },
    // 申請書の穴埋めの結果：rpg.shinsei = [{id, d, n, ok, miss:[場面id]}]
    logShinsei: ({ n, ok, miss }) => {
      const gold = ok * 8, frag = ok >= Math.ceil(n * 0.8) ? 2 : ok > 0 ? 1 : 0;
      updateRpg((x) => addBond({
        ...x, gold: x.gold + gold, goldEarned: x.goldEarned + gold,
        shinsei: [...(x.shinsei || []), { id: uid(), d: todayStr(), n, ok, miss }].slice(-300),
        materials: { ...x.materials, "m-shoshiki": (x.materials["m-shoshiki"] || 0) + frag },
      }, "mira", ok * 2));
      if (ok > 0) setTimeout(() => awardXp(ok * 6), 200);
      return [ok > 0 && `EXP${ok * 6}`, gold && `${gold}G`, frag && `書式の欠片×${frag}`].filter(Boolean).join("・");
    },
    // 混同ペア：違いを整理できた問題（rpg.pairsOk[問題id] = 日付）。また「混同」でまちがえると、もう一度出る
    resolvePair: (qid) => updateRpg((x) => ({ ...x, pairsOk: { ...(x.pairsOk || {}), [qid]: todayStr() } })),
    // 作図ドリルの結果：rpg.sakuzu = [{id, d, type, n, ok, sec}]
    logSakuzu: ({ type, n, ok, sec }) => {
      const perfect = ok === n;
      const gold = ok * 3 + (perfect ? 30 : 0);
      updateRpg((x) => addBond({
        ...x, gold: x.gold + gold, goldEarned: x.goldEarned + gold,
        sakuzu: [...(x.sakuzu || []), { id: uid(), d: todayStr(), type, n, ok, sec: Math.round(sec) }].slice(-300),
        materials: { ...x.materials, "m-zahyo": (x.materials["m-zahyo"] || 0) + (perfect ? 2 : ok > 0 ? 1 : 0) },
      }, "kai", ok));
      updateRpg((x) => addBond(x, "raven", ok));
      const xp = ok * 2 + (perfect ? 15 : 0);
      if (xp) setTimeout(() => awardXp(xp), 200);
      return [xp && `EXP${xp}`, gold && `${gold}G`, `座標の欠片×${perfect ? 2 : ok > 0 ? 1 : 0}`].filter(Boolean).join("・");
    },
    // 計算ドリルの結果：rpg.drill = [{id, d, type, n, ok, sec}]。正解数に応じてEXP・ゴールド・座標の欠片、全問正解で星霊石
    logDrill: ({ type, n, ok, sec }) => {
      const gold = ok * 5, frag = ok >= Math.ceil(n * 0.8) ? 2 : ok > 0 ? 1 : 0, star = ok === n && n >= 5 ? 1 : 0;
      updateRpg((x) => addBond({
        ...x, gold: x.gold + gold, goldEarned: x.goldEarned + gold,
        drill: [...(x.drill || []), { id: uid(), d: todayStr(), type, n, ok, sec: Math.round(sec) }].slice(-300),
        materials: { ...x.materials, "m-zahyo": (x.materials["m-zahyo"] || 0) + frag, "m-star": (x.materials["m-star"] || 0) + star },
      }, "kai", ok));
      updateRpg((x) => addBond(x, "raven", ok));
      if (ok > 0) setTimeout(() => awardXp(ok * 4), 200);
      return [ok > 0 && `EXP${ok * 4}`, gold && `${gold}G`, frag && `座標の欠片×${frag}`, star && "星霊石×1（全問正解！）"].filter(Boolean).join("・");
    },
    // ログインボーナスを受け取る（その日1回）
    claimLogin: () => {
      const r = normRpg(stateRef.current.rpg);
      const lg = r.login || { count: 0 };
      if (lg.last === todayStr()) return;
      const rw = LOGIN_REWARDS[(lg.count || 0) % 7];
      const fid = FRAG_IDS[hashStr(todayStr()) % FRAG_IDS.length];
      updateRpg((x) => {
        const l = x.login || { count: 0 };
        if (l.last === todayStr()) return x;
        return {
          ...x, gold: x.gold + (rw.gold || 0), goldEarned: x.goldEarned + (rw.gold || 0),
          consumables: { ...x.consumables, potion: (x.consumables.potion || 0) + (rw.potion || 0) },
          materials: { ...x.materials, [fid]: (x.materials[fid] || 0) + (rw.frag || 0), "m-star": (x.materials["m-star"] || 0) + (rw.star || 0), "m-sage": (x.materials["m-sage"] || 0) + (rw.sage || 0) },
          login: { last: todayStr(), count: (l.count || 0) + 1 },
        };
      });
      SFX.play("forgeOk");
      showRpgToast(`ログインのしるし：${loginRewardText(rw)}`, "#b08a3e");
    },
    deleteShoshiki: (id) => updateRpg((x) => ({ ...x, shoshiki: (x.shoshiki || []).filter((e) => e.id !== id) })),
    // ストーリークエスト（1話）の結果：★の記録、初クリアの報酬、地域の地図の完成
    storyQuestFinish: ({ key, acc, n, mat, region, regionKeys }) => {
      const r = normRpg(stateRef.current.rpg);
      const prev = r.sq[key] || {};
      const prevStars = prev.stars || 0;
      const stars = sqStarsOf(acc);
      const first = prevStars < 1 && stars >= 1;
      const better = stars > prevStars && !first;
      let gold = 0, frag = 0, star = 0;
      if (first) { gold += 40 + n * 2; frag += 2; }
      if (stars >= 2 && prevStars < 2) gold += 40;
      if (stars >= 3 && prevStars < 3) star += 1;
      const wasDone = regionKeys.length > 0 && regionKeys.every((k) => ((r.sq[k] && r.sq[k].stars) || 0) >= 1);
      const nowDone = regionKeys.length > 0 && regionKeys.every((k) => (k === key ? Math.max(prevStars, stars) : ((r.sq[k] && r.sq[k].stars) || 0)) >= 1);
      const complete = !wasDone && nowDone;
      if (complete) gold += 300;
      const fid = mat || "m-meikyu";
      updateRpg((x) => {
        const p = x.sq[key] || {};
        return {
          ...x, gold: x.gold + gold, goldEarned: x.goldEarned + gold,
          materials: { ...x.materials, [fid]: (x.materials[fid] || 0) + frag, "m-star": (x.materials["m-star"] || 0) + star, "m-sage": (x.materials["m-sage"] || 0) + (complete ? 1 : 0) },
          sq: { ...x.sq, [key]: { stars: Math.max(p.stars || 0, stars), best: Math.max(p.best || 0, Math.round(acc * 1000) / 1000), clears: (p.clears || 0) + (stars >= 1 ? 1 : 0), at: todayStr() } },
        };
      });
      if (first) setTimeout(() => awardXp(30), 200);
      // ストーリーの仲間との出会い（クリアした話の数が storyNeed に届いたとき）
      const meetS = null; // 仲間の加入は rpg.recruit の useEffect でまとめて出す
      if (meetS) setTimeout(() => { showRpgToast(`${meetS.name}（${meetS.role}）が仲間になった！ ${fxText(meetS.fx)}`, "#4f6fa8"); setTalk({ title: `${meetS.name}との出会い`, lines: [...meetS.intro.map((t) => [meetS.id, t]), ["hero", `${meetS.name}さん、よろしくお願いします！ いっしょに進みましょう。`], [meetS.id, meetS.cheer]] }); }, complete ? 4200 : 1600);
      if (complete) {
        setTimeout(() => showEvolution({ big: "地図完成", from: null, to: `${region}の地図`, sub: `すべての話をクリアしました！ 300G・賢者の結晶×1`, stage: heroStage(stateRef.current.player.level),
          afterTalk: { title: `${region}　地図完成`, lines: [["hero", "見てください、この地域の地図が、すべて描きあがりました！"], ["hero", "一話ずつ進んできた道のりが、そのまま知識の地図になっているんです。"], ["pet", "（相棒が、地図の上をうれしそうに歩き回っている）"], ["hero", "描いた土地は、★を集め直して、もっと確かなものにしていきましょうね。"]] } }), 1200);
        awardAchievement({ id: `map-${region}`, title: `${region}の地図製作者`, job: "地図製作者", icon: "🗺️", color: "#b08a3e", source: "rpg", description: `${region}のストーリーをすべてクリアした証。`, earnedAt: new Date().toISOString() });
      }
      const parts = [gold && `${gold}G`, frag && `${(matById(fid) || {}).name}×${frag}`, star && `星霊石×${star}`, complete && "賢者の結晶×1"].filter(Boolean);
      return { first, better, msg: parts.length ? `報酬：${parts.join("・")}${first ? "・EXP30" : ""}` : "" };
    },
  };

  // 合格力の記録（1日1件。同じ日は最新の値で上書き）と、週のはじめの週報
  useEffect(() => {
    if (!loaded) return;
    const qual = mainQual(state);
    const linked = qual && state.questionBanks.some((b) => b.qualId === qual.id);
    const pp = passPower(state, linked ? qual.id : null);
    if (pp.total === 0) return;
    const r = normRpg(state.rpg);
    const d = todayStr();
    const p = Math.round(pp.power * 1000) / 1000;
    const qid = (qual || {}).id || "";
    const legacy = (autoMainQual(state) || {}).id || "";
    const mine = r.powerLog.filter((e) => (e.q || legacy) === qid);
    const last = mine[mine.length - 1];
    if (r.powerLog.some((e) => !e.q) || !(last && last.d === d && Math.abs(last.p - p) < 0.001)) {
      const g = Object.fromEntries(pp.regions.filter((x) => x.total > 0).map((x) => [x.name, Math.round(x.power * 1000) / 1000]));
      updateRpg((x) => {
        const lg = (x.powerLog || []).map((e) => (e.q ? e : { ...e, q: legacy }));
        const e = { d, p, g, q: qid };
        const at = lg.findIndex((y) => y.d === d && y.q === qid);
        if (at >= 0) lg[at] = e; else lg.push(e);
        return { ...x, powerLog: lg.slice(-1200) };
      });
    }
    // 影の受験生：試験日が決まったら現れる。追い抜いた・抜かれたときに会話
    if (qual && qual.examDate && daysUntil(qual.examDate) > 0) {
      const rv = r.rival;
      if (!rv || rv.exam !== qual.examDate) {
        const saved = (r.rivalByExam || {})[qual.examDate];
        updateRpg((x) => ({ ...x, rival: saved || { exam: qual.examDate, t0: d, p0: p, last: "tie", lastEvent: d }, rivalByExam: { ...(x.rivalByExam || {}), ...(x.rival && x.rival.exam ? { [x.rival.exam]: x.rival } : {}) } }));
        if (!rv) setTimeout(() => setTalk({ title: "影の受験生", lines: RIVAL_TALK.appear }), 4000);
      } else {
        const st = rivalStatus(state, pp, qual);
        if (st && st.status !== "tie" && st.status !== rv.last) {
          const over = st.status === "ahead" && rv.last === "behind";
          const under = st.status === "behind" && rv.last === "ahead";
          updateRpg((x) => ({ ...x, rival: { ...x.rival, last: st.status, lastEvent: d }, ...(over ? { gold: x.gold + 50, goldEarned: x.goldEarned + 50 } : {}) }));
          if (over) setTimeout(() => { setTalk({ title: "影の受験生", lines: RIVAL_TALK.overtake }); showRpgToast("影の受験生を追い抜いた！ 50G", "#6c5a96"); }, 3000);
          else if (under) setTimeout(() => setTalk({ title: "影の受験生", lines: RIVAL_TALK.overtaken }), 3000);
        }
      }
    }
    // 月ごとのランク戦：月が変わったら、先月の結果を記録に残す
    const ym = d.slice(0, 7);
    if (!r.season || r.season.month !== ym) {
      const prev = r.season && r.season.month;
      const hist = [...((r.season && r.season.history) || [])];
      if (prev && !hist.some((h) => h.month === prev)) { const pts = seasonPoints(state, prev).pts; hist.push({ month: prev, pts, rank: seasonRank(pts).id }); }
      updateRpg((x) => ({ ...x, season: { month: ym, claimed: [], history: hist.slice(-24) } }));
      if (prev) { const last = hist[hist.length - 1]; const rk = SEASON_RANKS.find((k) => k.id === last.rank); setTimeout(() => setTalk({ title: "月ごとのランク戦", lines: [["hero", `${Number(prev.slice(5, 7))}月のランク戦は「${rk.name}」でした（${last.pts}点）。おつかれさまでした！`], ["hero", `${Number(ym.slice(5, 7))}月の戦いが始まります。今月もブロンズから、一緒に駆け上がりましょう。`]] }), 3500); }
    }
    // 月報：月が変わってはじめて開いたとき、先月の分を話す（はじめての月は記録だけ）
    if (r.reportMonth !== ym) {
      updateRpg((x) => ({ ...x, reportMonth: ym }));
      if (r.reportMonth) { const rep = monthlyReport(state, prevMonthOf(ym)); if (rep) setTimeout(() => setTalk(rep), 5000); }
    }
    const wk = weekKey();
    if (r.reportWeek !== wk) {
      const rep = weeklyReport(state, wk);
      updateRpg((x) => ({ ...x, reportWeek: wk }));
      if (rep) setTimeout(() => setTalk(rep), 2500);
    }
  }, [state.questionBanks, loaded]);

  // 試験日までのカウントダウン：100・50・30・14・7・3日前、前日、当日、試験のあと（1週間以内）に演出と会話。rpg.countdown = { exam, seen:[d] }
  const examDateOfMain = (mainQual(state) || {}).examDate || "";
  useEffect(() => {
    if (!loaded || !examDateOfMain) return;
    const qual = mainQual(state);
    const days = daysUntil(examDateOfMain);
    const r = normRpg(state.rpg);
    const cd = r.countdown && r.countdown.exam === examDateOfMain ? r.countdown : { exam: examDateOfMain, seen: (r.countdownByExam || {})[examDateOfMain] || [] };
    const seen = new Set(cd.seen || []);
    const m = days < 0 ? (days >= -7 ? COUNTDOWN_TALKS.find((x) => x.d === -1) : null)
      : COUNTDOWN_TALKS.filter((x) => x.d >= days && x.d >= 0).sort((a, b) => a.d - b.d)[0];
    const ok = m && !seen.has(m.d) && (m.d <= 1 ? m.d === Math.max(-1, Math.min(days, 1)) || (m.d === -1 && days < 0) : m.d - days <= (m.d >= 30 ? 3 : m.d >= 7 ? 1 : 0));
    // 過ぎてしまった節目は、まとめて「見た」ことにする
    const passed = COUNTDOWN_TALKS.filter((x) => (days < 0 ? true : x.d >= days)).map((x) => x.d);
    if (passed.some((d) => !seen.has(d)) || !r.countdown || r.countdown.exam !== examDateOfMain) {
      const gold = ok ? (m.d === -1 ? 300 : 100) : 0;
      updateRpg((x) => ({ ...x, gold: x.gold + gold, goldEarned: x.goldEarned + gold, countdown: { exam: examDateOfMain, seen: [...new Set([...seen, ...passed])] }, countdownByExam: { ...(x.countdownByExam || {}), ...(x.countdown && x.countdown.exam ? { [x.countdown.exam]: x.countdown.seen || [] } : {}), [examDateOfMain]: [...new Set([...seen, ...passed])] } }));
      if (ok) {
        const big = m.d >= 2 ? `あと${days}日` : m.big;
        setTimeout(() => {
          showEvolution({ big, from: null, to: `${qual.name}の試験${m.d >= 0 ? "まで" : ""}`, sub: `${m.sub}（記念に${gold}G）`, stage: heroStage(stateRef.current.player.level), afterTalk: { title: m.d >= 0 ? `決戦まで ${m.d === 0 ? "今日" : big.replace("あと", "あと ")}` : "試験のあとで", lines: m.lines.map(([w, t]) => [w, m.d >= 30 ? t.replace(`あと${m.d}日`, `あと${days}日`) : t]) } });
        }, 2200);
      }
    }
  }, [loaded, examDateOfMain]);

  // 科目ごとのジョブ：称号が上がったら演出（初めて記録するときは今の称号を覚えるだけ）
  useEffect(() => {
    if (!loaded || state.timer.startMs) return;
    const r = normRpg(state.rpg);
    const jr = r.jobRank || {};
    const jobs = subjectJobs(state);
    if (!jobs.length) return;
    const first = Object.keys(jr).length === 0;
    const ups = jobs.filter((j) => jr[j.region] !== undefined && j.rankLv > jr[j.region]);
    const changed = jobs.some((j) => jr[j.region] !== j.rankLv);
    if (changed) updateRpg((x) => ({ ...x, jobRank: Object.fromEntries(jobs.map((j) => [j.region, j.rankLv])) }));
    if (!first) ups.forEach((j, i) => setTimeout(() => showEvolution({ big: "ジョブ昇格", from: null, to: j.title, sub: `${j.region}　Lv${j.lv}`, stage: heroStage(stateRef.current.player.level) }), 1200 + i * 300));
  }, [state.questionBanks, loaded, !!state.timer.startMs]);

  // 集中タイマー（25分集中＋5分休憩）：rpg.focusRun = { phase: "focus"|"break"|"ready", endAt, own }、rpg.focus = { day, n, total }
  const focusRun = normRpg(state.rpg).focusRun || null;
  const focusActions = {
    start: () => {
      const own = !stateRef.current.timer.startMs;
      if (own) startTimer(null);
      updateRpg((x) => ({ ...x, focusRun: { phase: "focus", endAt: Date.now() + FOCUS_MIN * 60000, own } }));
    },
    stop: () => {
      const fr = normRpg(stateRef.current.rpg).focusRun;
      if (fr && fr.phase === "focus" && fr.own && stateRef.current.timer.startMs) stopTimer();
      updateRpg((x) => ({ ...x, focusRun: null }));
    },
  };
  useEffect(() => {
    if (!loaded || !focusRun || focusRun.phase === "ready") return undefined;
    const t = setTimeout(() => {
      const fr = normRpg(stateRef.current.rpg).focusRun;
      if (!fr || fr.phase === "ready" || Date.now() < fr.endAt - 50) return;
      focusChime();
      if (fr.phase === "focus") {
        if (fr.own && stateRef.current.timer.startMs) stopTimer();
        const day = todayStr();
        const cur = normRpg(stateRef.current.rpg).focus || {};
        const n = (cur.day === day ? cur.n || 0 : 0) + 1;
        const star = n % 4 === 0 ? 1 : 0;
        updateRpg((x) => ({ ...x, gold: x.gold + 10, goldEarned: x.goldEarned + 10, materials: { ...x.materials, "m-star": (x.materials["m-star"] || 0) + star }, focus: { day, n, total: ((x.focus || {}).total || 0) + 1 }, focusRun: { phase: "break", endAt: Date.now() + FOCUS_BREAK_MIN * 60000, own: false } }));
        setTimeout(() => awardXp(10), 200);
        showRpgToast(`集中${n}回目、達成！ 集中の結晶 +1・10G${star ? "・星霊石" : ""}　5分休憩しましょう`, "#4f8eb3");
      } else {
        updateRpg((x) => ({ ...x, focusRun: { phase: "ready", endAt: 0, own: false } }));
        showRpgToast("休憩おわり！ 次の集中をはじめましょう", "#6d8454");
      }
    }, Math.max(0, focusRun.endAt - Date.now()) + 100);
    return () => clearTimeout(t);
  }, [loaded, focusRun && focusRun.phase, focusRun && focusRun.endAt]);

  // 今日のふりかえり：20時以降、学習していないときに1日1回だけ（1分ごとに確かめる）
  useEffect(() => {
    if (!loaded) return undefined;
    const check = () => {
      const cur = stateRef.current;
      if (new Date().getHours() < REFLECT_HOUR || cur.timer.startMs) return;
      if (normRpg(cur.rpg).reflectDay === todayStr()) return;
      updateRpg((x) => ({ ...x, reflectDay: todayStr() }));
      setTimeout(() => setTalk(reflectionTalk(stateRef.current)), 2500);
    };
    const first = setTimeout(check, 6000);
    const iv = setInterval(check, 60000);
    return () => { clearTimeout(first); clearInterval(iv); };
  }, [loaded]);

  // 学習記録の自動バックアップ：アプリを開いて20秒後、前の控えから7日以上たっていたら控えを取る
  const backupTried = useRef(false);
  useEffect(() => {
    if (!loaded || backupTried.current) return undefined;
    backupTried.current = true;
    const t = setTimeout(async () => {
      try {
        const cur = stateRef.current;
        const nQ = cur.questionBanks.reduce((n, b) => n + (b.questions || []).length, 0);
        if (cloudLoadFailed.current || nQ < 10) return; // 読み込み失敗中・空っぽのときは控えを取らない
        const ids = (await backupCol(user.uid).get()).docs.map((d) => d.id).sort();
        const last = ids[ids.length - 1];
        if (last && (parseLocalDate(todayStr()) - parseLocalDate(last)) / 86400000 < 7) return;
        await makeBackup(user.uid, stateRef.current);
      } catch (e) { console.warn("自動バックアップ:", e); }
    }, 20000);
    return () => clearTimeout(t);
  }, [loaded]);

  // 仲間との絆が深まったら、その仲間の物語を1話ひらく（学習の途中＝時間を計っている間は待ち、終わってから出す）
  useEffect(() => {
    if (!loaded || state.timer.startMs) return;
    const r = normRpg(state.rpg);
    alliesJoined(r).forEach((a, i) => {
      const lv = bondLevel(r.bonds[a.id]);
      const seen = r.bondSeen[a.id] || 1;
      if (lv > seen) {
        updateRpg((x) => ({ ...x, bondSeen: { ...(x.bondSeen || {}), [a.id]: lv } }));
        const ep = (BOND_TALKS[a.id] || [])[lv - 2];
        setTimeout(() => { showRpgToast(`${a.name}との絆が Lv${lv} になった！ 仲間の効果が強くなった`, "#c9667e"); if (ep) setTalk({ title: `${a.name}との絆 Lv${lv}「${ep.title}」`, lines: ep.lines }); }, 1500 + i * 400);
      }
    });
  }, [state.rpg && state.rpg.bonds, loaded, !!state.timer.startMs]);

  // 地域の制覇（全話・節の守護者・地域の守護者）と、三つの柱（不動産登記法・民法・調査士法）の制覇を祝う
  useEffect(() => {
    if (!loaded) return;
    const qual = mainQual(state);
    const linked = qual && state.questionBanks.some((b) => b.qualId === qual.id);
    const pp = passPower(state, linked ? qual.id : null);
    const r = normRpg(state.rpg);
    const newly = pp.regions.filter((g) => g.total > 0 && !r.conquered[g.name] && regionConquest(g, r).done);
    if (newly.length) {
      const g = newly[0];
      const short = g.name.replace(/の(王都|古の森|双子塔|砦|星見台|迷宮|地)$/, "").replace(/^未踏$/, "未踏の地");
      updateRpg((x) => ({ ...x, gold: x.gold + 500, goldEarned: x.goldEarned + 500, materials: { ...x.materials, "m-sage": (x.materials["m-sage"] || 0) + 2 }, conquered: { ...x.conquered, [g.name]: todayStr() } }));
      setTimeout(() => showEvolution({ big: "地域制覇", from: null, to: g.name, sub: "すべての話・節・守護者を制覇！ 500G・賢者の結晶×2", stage: heroStage(state.player.level), afterTalk: { title: `${g.name}　制覇`, lines: worldArc(g.name).finale } }), 1200);
      awardAchievement({ id: `conquer-${g.name}`, title: `${short}マスター`, job: "地域の覇者", icon: "🏆", color: "#b08a3e", source: "rpg", description: `${g.name}のストーリー・節の守護者・地域の守護者をすべて制覇した証。`, earnedAt: new Date().toISOString() });
      return;
    }
    if (!r.conquered.__trinity && TRINITY_REGIONS.every((n) => r.conquered[n])) {
      updateRpg((x) => ({ ...x, gold: x.gold + 1000, goldEarned: x.goldEarned + 1000, materials: { ...x.materials, "m-sage": (x.materials["m-sage"] || 0) + 3 }, conquered: { ...x.conquered, __trinity: todayStr() } }));
      setTimeout(() => showEvolution({ big: "三つの柱", from: null, to: "不動産登記法・民法・調査士法を制覇", sub: "1000G・賢者の結晶×3", stage: heroStage(state.player.level), afterTalk: { title: "特別章　三つの柱", lines: TRINITY_TALK } }), 1500);
      awardAchievement({ id: "trinity", title: "境界の三賢", job: "三本柱の覇者", icon: "👑", color: "#8c79c8", source: "rpg", description: "不動産登記法・民法・土地家屋調査士法の地域をすべて制覇した証。", earnedAt: new Date().toISOString() });
    }
  }, [state.rpg, state.questionBanks, loaded]);

  // 物語：合格力が上がって新しい章が開いたら、全画面で知らせる
  useEffect(() => {
    if (!loaded) return;
    const qual = mainQual(state);
    const linked = qual && state.questionBanks.some((b) => b.qualId === qual.id);
    const world = worldOfQual(qual);
    if (world.id !== "home" && !linked) return; // 資格の世界は、問題集を紐付けてから
    const pp = passPower(state, linked ? qual.id : null);
    if (pp.total === 0) return;
    const chs = worldChapters(world);
    const idx = chapterIndex(chs, pp.power);
    const r = normRpg(state.rpg);
    if (idx > storySeenOf(r, world.id)) {
      updateRpg((x) => (world.id === "home" ? { ...x, storySeen: idx } : { ...x, storySeenByWorld: { ...(x.storySeenByWorld || {}), [world.id]: idx } }));
      const ch = chs[idx];
      const lines = world.id === "home" ? (STORY_TALKS[idx] || []) : ch.text.split("\n").map((t) => ["hero", t]);
      setTimeout(() => showEvolution({ big: idx === 0 ? (world.id === "home" ? "物語の始まり" : `新しい世界　${world.name}`) : "新しい章", from: null, to: ch.title.replace("　", " "), sub: ch.text.split("\n")[0], stage: heroStage(state.player.level), afterTalk: { title: ch.title, lines: [...lines, ...ALLIES.map((a) => [a.id, a.cheer])] } }), 1200);
    }
  }, [state.questionBanks, state.qualifications, (state.displaySettings || {}).activeQual, loaded]);

  // 戦闘の戦利品（素材・必殺技のEXP）を記録する（BattleStage から battleBus で届く）
  useEffect(() => {
    if (!battleBus) return undefined;
    const on = (e) => {
      const { mats, xp, stat, gold: gold0, hl } = e.detail || {};
      // 宝箱のゴールドと、今日のハイライト（討伐・連撃・先制など）
      if (gold0) updateRpg((x) => ({ ...x, gold: x.gold + gold0, goldEarned: x.goldEarned + gold0 }));
      if (hl) updateRpg((x) => hlMerge(x, hl));
      if ((mats && Object.keys(mats).length) || stat) updateRpg((x) => {
        const m = { ...x.materials };
        Object.entries(mats || {}).forEach(([k, n]) => { m[k] = (m[k] || 0) + n; });
        if (!stat) return { ...x, materials: m };
        // デイリークエストの進み具合（日付が変わったら0から）
        const d = dailyOf(x);
        const k = { ...d.k };
        k.defeated = (k.defeated || 0) + 1;
        if (stat.elite) k.elite = (k.elite || 0) + 1;
        if (stat.fresh) k.fresh = (k.fresh || 0) + 1;
        if (stat.crit) k.crits = (k.crits || 0) + 1;
        k.maxCombo = Math.max(k.maxCombo || 0, stat.combo || 0);
        // 旅路：魔物を JOURNEY_PER 体倒すごとに1マス進み、マスのできごとの贈り物を受け取る
        const jn = { ...x.journey, log: [...(x.journey.log || [])] };
        let gold = 0;
        jn.acc = (jn.acc || 0) + 1;
        if (jn.acc >= JOURNEY_PER) {
          jn.acc -= JOURNEY_PER;
          jn.pos = (jn.pos || 0) + 1;
          if (jn.pos >= JOURNEY_LEN) {
            gold += 300; jn.log.push(`🏰 魔王城の門にたどり着いた！ 300G（${(jn.lap || 0) + 2}周目の旅へ）`);
            jn.pos = 0; jn.lap = (jn.lap || 0) + 1;
          } else {
            const ev = journeyEvent(jn.pos);
            if (ev) {
              const rw = ev.reward;
              gold += rw.gold || 0;
              if (rw.frag) { const fid = FRAG_IDS[jn.pos % FRAG_IDS.length]; m[fid] = (m[fid] || 0) + rw.frag; }
              if (rw.star) m["m-star"] = (m["m-star"] || 0) + rw.star;
              jn.log.push(`${ev.icon} ${jn.pos}マス目：${ev.name}${ev.quote ? `「${ev.quote.t}」` : ""} → ${rewardText(rw)}`);
            } else jn.log.push(`👣 ${jn.pos}マス目に進んだ`);
          }
          jn.log = jn.log.slice(-10);
        }
        // 種族ごとの討伐数（モンスター図鑑のメダル）
        let kills = x.kills || {};
        let tamed = x.tamed || {};
        if (stat.kind) {
          const before = kills[stat.kind] || 0, after = before + 1;
          kills = { ...kills, [stat.kind]: after };
          if (after >= TAME_AT && !tamed[stat.kind]) {
            tamed = { ...tamed, [stat.kind]: todayStr() };
            const spT = monSpecies(stat.kind);
            setTimeout(() => showRpgToast(`🐾 ${spT ? spT.name : "魔物"}が仲間になりたそうにこちらを見ている……仲間になった！（冒険の拠点で連れていけます）`, "#6c5a96"), 2600);
          }
          const tier = KILL_TIERS.find((t) => t.n === after);
          if (tier) { gold += tier.gold; const sp = [...MON_PAINTED, ...MON_BOSS].find((z) => z.img === stat.kind); setTimeout(() => showRpgToast(`🏅 ${sp ? sp.name : "魔物"}を${after}体討伐！ 図鑑に${tier.name}メダル（${tier.gold}G）`, tier.color), 900); }
        }
        let out = { ...x, gold: x.gold + gold, goldEarned: x.goldEarned + gold, materials: m, daily: { ...d, k }, journey: jn, kills, tamed };
        ALLIES.filter((a) => stat.region && a.likes.includes(stat.region)).forEach((a) => { out = addBond(out, a.id, 1); });
        return out;
      });
      // 旅路のできごとを知らせる（宝箱・旅人・祠・町のマスに着いたとき）
      if (stat) {
        const jr = normRpg(stateRef.current.rpg).journey;
        if ((jr.acc || 0) + 1 >= JOURNEY_PER) {
          const ev = journeyEvent((jr.pos || 0) + 1);
          if (ev) setTimeout(() => showRpgToast(`${ev.icon} 旅路：${ev.name}${ev.kind === "town" ? "に着いた" : "に出会った"}！ ${rewardText(ev.reward)}`, "#b08a3e"), 700);
        }
      }
      if (xp) setTimeout(() => awardXp(xp), 120);
    };
    battleBus.addEventListener("reward", on);
    return () => battleBus.removeEventListener("reward", on);
  }, []);

  // テーマ設定を端末にも保存（次回の起動時、読み込み前から反映するため）
  useEffect(() => {
    if (!loaded) return;
    const ds = state.displaySettings || {};
    writePref("sq-theme", ds.theme || "white");
    writePref("sq-title", ds.showTitle === false ? "off" : "on");
  }, [loaded, state.displaySettings && state.displaySettings.theme, state.displaySettings && state.displaySettings.showTitle]);

  // 効果音のオン・オフ（設定）と、レベルアップの音
  useEffect(() => { SFX.enabled = !!(state.displaySettings && state.displaySettings.sfx); }, [state.displaySettings && state.displaySettings.sfx]);
  // ひっかけ言葉の印：設定（オン／オフ）か、自動なら「読み違い」でまちがえた回数が3回以上でオン
  TRAP_MARK.on = trapMarkOn(state);
  useEffect(() => { if (showLevelUp) SFX.play("levelup"); }, [showLevelUp]);

  // 覚醒・相棒の進化のお知らせ
  const [rpgEvent, setRpgEvent] = useState(null);
  const showRpgEvent = (ev) => {
    const id = uid();
    setRpgEvent({ ...ev, id });
    setTimeout(() => setRpgEvent((e) => (e && e.id === id ? null : e)), 3400);
  };
  // 進化の演出（主人公の姿・覚醒・相棒）。テーマに合わせた主人公の顔を使う
  const [evolution, setEvolution] = useState(null);
  const evoQ = useRef([]); // 演出が重なったときの順番待ち（前の演出と会話が終わってから出す）
  const [lapStamp, setLapStamp] = useState(null); // 周回スタンプの演出 { id, bankName, laps }
  const [talkQ, setTalkQ] = useState([]); // 会話の画面（物語・地域の解放・週報）。重なったときは順番に出す
  const talk = talkQ[0] || null;
  const setTalk = (t) => { if (t && t.lines && t.lines.length) setTalkQ((q) => [...q, { ...t, id: uid() }]); };
  // 順番待ちの演出：いまの演出と会話が終わったら、次を出す
  useEffect(() => {
    if (evolution || talk || !evoQ.current.length) return undefined;
    const t = setTimeout(() => setEvolution((cur) => cur || evoQ.current.shift() || null), 500);
    return () => clearTimeout(t);
  }, [evolution, talk]);
  const showEvolution = (ev) => {
    const th = BATTLE_THEME[(stateRef.current.displaySettings && stateRef.current.displaySettings.theme) || "white"] || BATTLE_THEME.white;
    const e = { avatar: th.avatar, face: th.face, ...ev, id: uid() };
    setEvolution((cur) => { if (cur) { evoQ.current.push(e); return cur; } return e; });
  };
  // まちづくり：レベルと人口がそろって段階が上がったら、街の発展の演出
  useEffect(() => {
    if (!loaded) return;
    const r = normRpg(state.rpg);
    const ts = townStatus(state);
    // はじめは小屋から。すでに育つ条件がそろっていれば、小屋からいまの段階まで一度に発展する演出
    if ((r.town || {}).stage !== undefined && !(r.town || {}).v) { rpgActions.townSetStage(0); return; }
    const cur = (r.town || {}).stage ?? 0;
    if ((r.town || {}).stage === undefined && ts.stage === 0) { rpgActions.townSetStage(0); return; }
    if (ts.stage > cur) {
      rpgActions.townSetStage(ts.stage);
      showEvolution({ big: "街の発展", from: `はじまりの${TOWN_STAGES[cur].name}`, to: `はじまりの${TOWN_STAGES[ts.stage].name}`, sub: `${TOWN_STAGES[ts.stage].text}（街の経験値 ${ts.xp.toLocaleString()}）`, stage: heroStage(state.player.level),
        afterTalk: { title: `はじまりの${TOWN_STAGES[ts.stage].name}`, lines: [["hero", `見てください！ 街が「${TOWN_STAGES[ts.stage].name}」に育ちました。`], ["hero", "毎日の勉強の積み重ねで、人が集まってくれたんです。"], ["pet", "（相棒が、新しい通りをうれしそうに走っていく）"], ["hero", "新しい建物も建てられるようになりました。街の「建物」をのぞいてみましょう。"]] } });
    }
  }, [loaded, (normRpg(state.rpg).town || {}).xp, (normRpg(state.rpg).town || {}).v]);
  // 連続学習のお守り（2026年10月26日）：学習できなかった日があって連続が切れそうなとき、休息のランタンを自動で使って守る（1日1回の確認）
  useEffect(() => {
    if (!loaded) return;
    const r = normRpg(state.rpg);
    const d = todayStr();
    if (r.charmDay === d) return;
    const studied = (x) => state.studyLog.some((l) => l.date === x) || r.restDays.includes(x);
    const have = r.consumables.restTicket || 0;
    const miss = [];
    for (let k = 1; k <= have; k++) { const x = addDays(d, -k); if (studied(x)) break; miss.push(x); }
    const use = miss.length && miss.length <= have && studied(addDays(d, -(miss.length + 1))) ? miss : [];
    updateRpg((x) => ({ ...x, charmDay: d, ...(use.length ? { consumables: { ...x.consumables, restTicket: Math.max(0, (x.consumables.restTicket || 0) - use.length) }, restDays: [...x.restDays, ...use].slice(-60) } : {}) }));
    if (use.length) setTimeout(() => showRpgToast(`🎫 休息のランタンが、学習できなかった${use.length}日の連続学習を守りました`, "#6c5a96"), 2500);
  }, [loaded]);
  // 仲間の加入：はじめて開いたときに出発点を記録（はじめの仲間だけ加入済み）。そのあと条件に届いた仲間は、出会いの会話とともに加わる
  useEffect(() => {
    if (!loaded) return;
    const r = normRpg(state.rpg);
    if (!r.recruit) {
      const seen = Object.fromEntries(alliesJoined(r).map((a) => [a.id, todayStr()]));
      updateRpg((x) => (x.recruit ? x : { ...x, recruit: { base: recruitNow(normRpg(x)), seen } }));
      return;
    }
    // 試練を待つ仲間ができたら、1回だけお知らせ
    const rdy = alliesReady(r).filter((a) => !(r.recruit.readySeen || {})[a.id]);
    if (rdy.length) {
      updateRpg((x) => { const rc = x.recruit || {}; return { ...x, recruit: { ...rc, readySeen: { ...(rc.readySeen || {}), ...Object.fromEntries(rdy.map((a) => [a.id, todayStr()])) } } }; });
      rdy.forEach((a, i) => setTimeout(() => showRpgToast(`⚔ ${a.name}が試練を待っています（冒険の塔のパーティの欄から）`, "#b08a3e"), 1200 + i * 600));
    }
    const fresh = alliesJoined(r).filter((a) => !(r.recruit.seen || {})[a.id]);
    if (!fresh.length) return;
    updateRpg((x) => { const rc = x.recruit || {}; return { ...x, recruit: { ...rc, seen: { ...(rc.seen || {}), ...Object.fromEntries(fresh.map((a) => [a.id, todayStr()])) } } }; });
    fresh.forEach((a, i) => setTimeout(() => {
      showRpgToast(`${a.name}（${a.role}）が仲間になった！ ${fxText(a.fx)}`, "#4f6fa8");
      setTalk({ title: `${a.name}との出会い`, lines: ACADEMY_MEET[a.id] || [...(a.intro || []).map((t) => [a.id, t]), ["hero", `${a.name}さん、よろしくお願いします！ いっしょに進みましょう。`], ...(a.cheer ? [[a.id, a.cheer]] : [])] });
    }, 1600 + i * 500));
  }, [loaded, storyClears(normRpg(state.rpg)), (normRpg(state.rpg).tower || {}).floor, clearedCount(normRpg(state.rpg)), !!normRpg(state.rpg).recruit, Object.keys((normRpg(state.rpg).recruit || {}).trial || {}).length]);
  useEffect(() => {
    if (!loaded) return;
    const r = normRpg(state.rpg);
    const aw = getAwakening(state);
    if (aw.stars > (r.seen.stars || 0)) {
      updateRpg((x) => ({ ...x, seen: { ...x.seen, stars: aw.stars } }));
      showEvolution({ big: "覚醒", from: aw.stars > 1 ? `★${aw.stars - 1}` : null, to: `覚醒 ★${aw.stars}`, sub: `しっかり覚えた問題が${aw.mastered}問に！ EXP+${aw.stars * 3}%・会心率+${aw.stars}%`, stage: heroStage(state.player.level) });
      return;
    }
    const pet = getPetInfo(state);
    if (pet && pet.stage > (r.seen.pet || 0)) {
      updateRpg((x) => ({ ...x, seen: { ...x.seen, pet: pet.stage } }));
      const prev = pet.type.stages[Math.max(0, pet.stage - 1)];
      showEvolution({ big: pet.stage === 1 ? "誕生" : "進化", from: prev[1], to: `${pet.name}（${pet.stageName}）`, sub: pet.type.bonusText(pet.stage), icon: pet.icon, prevIcon: prev[0], avatar: null });
    }
  }, [state, loaded]);

  // 冒険の実績：条件を満たしたら1つずつ称号として付与
  const rpgAwardedRef = useRef(new Set());
  useEffect(() => {
    if (!loaded) return;
    const r = normRpg(state.rpg);
    const st = calculateStatus(state);
    const have = new Set(state.player.achievements.map((a) => a.id));
    for (const a of RPG_ACHIEVEMENTS) {
      if (have.has(a.id) || rpgAwardedRef.current.has(a.id)) continue;
      if (a.test({ state, r, st })) {
        rpgAwardedRef.current.add(a.id);
        awardAchievement({ id: a.id, title: a.title, job: "冒険者", icon: a.icon, color: a.color, source: "rpg", description: a.desc, earnedAt: new Date().toISOString() });
        break;
      }
    }
  }, [state, loaded]);
  const updateBestStreak = (newStreak) => setState((s) => ({ ...s, player: { ...s.player, bestQaStreak: Math.max(s.player.bestQaStreak || 0, newStreak) } }));
  const awardAchievement = (achievement) => {
    setState((s) => {
      if (s.player.achievements.some((a) => a.id === achievement.id)) return s;
      return { ...s, player: { ...s.player, achievements: [...s.player.achievements, achievement] } };
    });
    setShowAchievement(achievement);
    setTimeout(() => setShowAchievement(null), 3200);
  };
  const setMainTitle = (id) => setState((s) => ({ ...s, player: { ...s.player, mainTitleId: id } }));

  const addTask = (name, difficulty, qualId, presetId = null) => setState((s) => ({ ...s, tasks: [...s.tasks, { id: uid(), name, difficulty, qualId: qualId || null, presetId: presetId || null }] }));
  const completeTask = (task) => {
    const gain = DIFFICULTIES[task.difficulty].xp;
    const clearKey = task.presetId || `inline:${task.name}`;
    setState((s) => ({ ...s, tasks: s.tasks.filter((t) => t.id !== task.id), taskClears: { ...s.taskClears, [clearKey]: (s.taskClears[clearKey] || 0) + 1 }, player: { ...s.player, totalCompleted: s.player.totalCompleted + 1 } }));
    awardXp(gain);
  };
  const deleteTask = (id) => setState((s) => ({ ...s, tasks: s.tasks.filter((t) => t.id !== id) }));
  const addPreset = (preset) => setState((s) => ({ ...s, taskPresets: [...s.taskPresets, { id: uid(), ...preset }] }));
  const deletePreset = (id) => setState((s) => ({ ...s, taskPresets: s.taskPresets.filter((p) => p.id !== id) }));
  const updatePreset = (id, patch) => setState((s) => ({ ...s, taskPresets: s.taskPresets.map((p) => p.id === id ? { ...p, ...patch } : p) }));

  const addQual = (q) => setState((s) => ({ ...s, qualifications: [...s.qualifications, { id: uid(), name: q.name, examDate: q.examDate, targetHours: Number(q.targetHours) || 0, color: QUAL_COLORS[s.qualifications.length % QUAL_COLORS.length], acquired: false, world: q.world || "own" }] }));
  // 資格の本棚（state.qualShelf = {items, meta}）
  const updateQualShelf = (fn) => setState((s) => ({ ...s, qualShelf: fn(s.qualShelf || {}) }));
  const deleteQual = (id) => setState((s) => ({ ...s, qualifications: s.qualifications.filter((q) => q.id !== id), tasks: s.tasks.map((t) => t.qualId === id ? { ...t, qualId: null } : t), taskPresets: s.taskPresets.map((p) => p.qualId === id ? { ...p, qualId: null } : p), questionBanks: s.questionBanks.map((b) => b.qualId === id ? { ...b, qualId: null } : b), studyLog: s.studyLog.filter((l) => l.qualId !== id) }));
  const updateQual = (id, patch) => setState((s) => ({ ...s, qualifications: s.qualifications.map((q) => q.id === id ? { ...q, ...patch } : q) }));
  const acquireQual = (qual) => {
    const t = lookupQualTitle(qual.name);
    const ach = { id: `q-${qual.id}`, title: t.title, job: t.job, icon: t.icon, color: qual.color, source: "qualification", description: `${qual.name}の試験に合格した証。`, earnedAt: new Date().toISOString() };
    updateQual(qual.id, { acquired: true, acquiredAt: new Date().toISOString() });
    awardXp(XP_QUAL_ACQUIRE);
    setTimeout(() => awardAchievement(ach), 200);
    // 街に記念の建物（2026年10月23日）：街の経験値+300・500G
    const mo = monumentOf(qual);
    updateRpg((x) => ({ ...townGain(x, MONUMENT_XP), gold: x.gold + MONUMENT_GOLD, goldEarned: (x.goldEarned || 0) + MONUMENT_GOLD }));
    setTimeout(() => showEvolution({ big: "資格取得", from: null, to: `${qual.name} 合格`, sub: `街に記念の建物「${mo.icon} ${mo.name}」が建ちました（街の経験値+${MONUMENT_XP}・${MONUMENT_GOLD}G）`, stage: heroStage(stateRef.current.player.level),
      afterTalk: { title: `${qual.name} 合格`, lines: [["hero", `${qual.name}、合格です！ ほんとうに、おつかれさまでした。`], ["hero", `街の広場に「${mo.name}」を建てました。ここまでの毎日が、ちゃんと形になったんです。`], ["pet", "（相棒が、記念の建物のまわりをうれしそうに回っている）"], ["hero", "次の目標も、この街から一緒に始めましょう。"]] } }), 900);
  };

  const startTimer = (qualId, autoMode = null) => setState((s) => ({ ...s, timer: { qualId, startMs: Date.now(), autoMode } }));
  const stopTimer = () => {
    setState((s) => {
      if (!s.timer.startMs) return s;
      const elapsed = (Date.now() - s.timer.startMs) / 60000;
      // 異常値チェック：6時間(360分)超はタイマー暴走とみなしキャンセル
      if (elapsed < 0.1 || elapsed > MAX_TIMER_MS / 60000) return { ...s, timer: { qualId: null, startMs: null, autoMode: null } };
      const log = { id: uid(), date: todayStr(), qualId: s.timer.qualId, minutes: elapsed, source: "timer" };
      const xpGain = Math.floor(elapsed * XP_TIMER_PER_MIN);
      if (xpGain > 0) setTimeout(() => awardXp(xpGain), 100);
      return { ...s, rpg: townGain(s.rpg, Math.floor(elapsed / 2)), studyLog: [...s.studyLog, log], timer: { qualId: null, startMs: null, autoMode: null } };
    });
  };
  // 記録せずにタイマーをキャンセル（誤操作対応）
  const cancelTimer = () => {
    setState((s) => ({ ...s, timer: { qualId: null, startMs: null, autoMode: null } }));
  };
  const addManualLog = (entry) => {
    setState((s) => ({ ...s, rpg: townGain(s.rpg, Math.floor((Number(entry.minutes) || 0) / 2)), studyLog: [...s.studyLog, { ...entry, source: "manual", id: uid() }] }));
    const xpGain = Math.floor(entry.minutes * XP_TIMER_PER_MIN);
    if (xpGain > 0) awardXp(xpGain);
  };
  const deleteLog = (idOrIdx) => setState((s) => ({ ...s, studyLog: s.studyLog.filter((l, i) => l.id ? l.id !== idOrIdx : i !== idOrIdx) }));

  const addQuestionBank = (bank) => setState((s) => ({ ...s, questionBanks: [...s.questionBanks, { ...bank, clears: 0, order: s.questionBanks.length, folderId: bank.folderId || null }] }));
  const deleteBank = (id) => setState((s) => ({ ...s, questionBanks: s.questionBanks.filter((b) => b.id !== id) }));
  // 問題集をまとめて削除（2026年10月29日）：消す前に控え（バックアップ）を取る。読み込みに失敗しているあいだは消さない
  const deleteBanks = async (ids) => {
    if (!ids || !ids.length) return false;
    if (cloudLoadFailed.current) { alert("クラウドの読み込みに失敗しているあいだは削除できません。読み直してからやり直してください。"); return false; }
    try { await makeBackup(user.uid, stateRef.current); }
    catch (e) { if (!confirm("控え（バックアップ）を取れませんでした。それでも削除しますか？")) return false; }
    setState((s) => ({ ...s, questionBanks: s.questionBanks.filter((b) => !ids.includes(b.id)) }));
    return true;
  };

  // 直したCSVに差し替える（2026年12月24日）：問題文と解答だけを変え、解いた記録は残す。先に控えを取る。照合と書きかえの中身は game/csvswap.js
  const swapQuestions = async (patch) => {
    if (cloudLoadFailed.current) { alert("クラウドの読み込みに失敗しているあいだは差し替えできません。読み直してからやり直してください。"); return false; }
    if (!navigator.onLine) { alert("インターネットにつながっていないので、控えを取れません。つながってからやり直してください。"); return false; }
    try { await makeBackup(user.uid, stateRef.current); }
    catch (e) { if (!confirm("控え（バックアップ）を取れませんでした。それでも差し替えますか？")) return false; }
    setState((s) => ({ ...s, questionBanks: applyPatch(s.questionBanks, patch) }));
    return true;
  };

  // ── フォルダ操作 ──
  const addFolder = (name) => setState((s) => ({
    ...s, folders: [...(s.folders || []), { id: uid(), name, order: (s.folders || []).length }]
  }));
  const deleteFolder = (folderId) => setState((s) => ({
    ...s,
    folders: (s.folders || []).filter((f) => f.id !== folderId),
    questionBanks: s.questionBanks.map((b) => b.folderId === folderId ? { ...b, folderId: null } : b),
  }));
  const renameFolder = (folderId, name) => setState((s) => ({
    ...s, folders: (s.folders || []).map((f) => f.id === folderId ? { ...f, name } : f)
  }));
  const reorderFolders = (orderedIds) => setState((s) => ({
    ...s, folders: (s.folders || []).map((f) => ({ ...f, order: orderedIds.indexOf(f.id) }))
  }));
  const addStudyNote = (folderId, title, content) => setState((s) => ({
    ...s, studyNotes: [...(s.studyNotes || []), { id: uid(), folderId: folderId || null, title: title || "", content: content || "", createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() }]
  }));
  const updateStudyNote = (noteId, patch) => setState((s) => ({
    ...s, studyNotes: (s.studyNotes || []).map((n) => n.id === noteId ? { ...n, ...patch, updatedAt: new Date().toISOString() } : n)
  }));
  const deleteStudyNote = (noteId) => setState((s) => ({
    ...s, studyNotes: (s.studyNotes || []).filter((n) => n.id !== noteId)
  }));
  // 問題集の資格を付け替える（ids の問題集をまとめて。学習の記録はそのまま）
  const setBanksQual = (ids, qualId) => setState((s) => ({
    ...s, questionBanks: s.questionBanks.map((b) => (ids.includes(b.id) ? { ...b, qualId: qualId || null } : b))
  }));
  const moveBankToFolder = (bankId, folderId) => setState((s) => ({
    ...s, questionBanks: s.questionBanks.map((b) => b.id !== bankId ? b : { ...b, folderId: folderId || null })
  }));

  // 問題集に問題を1件追加
  const addQuestionToBank = (bankId, q, a) => {
    setState((s) => ({ ...s, questionBanks: s.questionBanks.map((b) => b.id !== bankId ? b : {
      ...b, questions: [...b.questions, { id: uid(), q, a, correct: 0, wrong: 0, marked: false, q_formats: [], a_formats: [], sr_nextReview: null, sr_interval: 0, sr_streak: 0, clozes: [] }]
    })}));
  };

  // 問題を編集（問題文・答えを更新）
  const editQuestion = (bankId, qId, q, a) => {
    setState((s) => ({ ...s, questionBanks: s.questionBanks.map((b) => b.id !== bankId ? b : {
      ...b, questions: b.questions.map((x) => x.id !== qId ? x : { ...x, q, a })
    })}));
  };

  // 習得済み除外フラグをトグル
  const toggleQuestionExclude = (bankId, qId) => {
    setState((s) => ({ ...s, questionBanks: s.questionBanks.map((b) => b.id !== bankId ? b : {
      ...b, questions: b.questions.map((x) => x.id !== qId ? x : { ...x, excluded: !x.excluded })
    })}));
  };

  // 問題の画像リストを更新（updater は現在の配列を受け取り新しい配列を返す）
  const updateQuestionImages = (bankId, qId, updater) => {
    setState((s) => ({ ...s, questionBanks: s.questionBanks.map((b) => b.id !== bankId ? b : {
      ...b, questions: b.questions.map((x) => x.id !== qId ? x : { ...x, images: updater(Array.isArray(x.images) ? x.images : []) })
    })}));
  };

  // 問題メモを更新
  const updateQuestionMemo = (bankId, qId, memo) => {
    setState((s) => ({ ...s, questionBanks: s.questionBanks.map((b) => b.id !== bankId ? b : {
      ...b, questions: b.questions.map((x) => x.id !== qId ? x : { ...x, memo })
    })}));
  };

  // 問題を削除
  const deleteQuestion = (bankId, qId) => {
    setState((s) => ({ ...s, questionBanks: s.questionBanks.map((b) => b.id !== bankId ? b : {
      ...b, questions: b.questions.filter((x) => x.id !== qId)
    })}));
  };

  // 問題を別の問題集に移動
  const moveQuestions = (fromBankId, qIds, toBankId) => {
    setState((s) => {
      const fromBank = s.questionBanks.find((b) => b.id === fromBankId);
      if (!fromBank) return s;
      const moving = fromBank.questions.filter((q) => qIds.includes(q.id));
      return { ...s, questionBanks: s.questionBanks.map((b) => {
        if (b.id === fromBankId) return { ...b, questions: b.questions.filter((q) => !qIds.includes(q.id)) };
        if (b.id === toBankId) return { ...b, questions: [...b.questions, ...moving] };
        return b;
      })};
    });
  };

  // 問題集のメタデータ（名前・年度・資格）を編集
  const editBankMeta = (bankId, patch) => {
    setState((s) => ({ ...s, questionBanks: s.questionBanks.map((b) => b.id !== bankId ? b : { ...b, ...patch }) }));
  };

  // 穴あき問題から新しい問題集を作成
  const createClozeBank = (sourceQualIds, bankName, bankYear, bankQualId) => {
    const questions = [];
    state.questionBanks.forEach((b) => {
      const bKey = b.qualId || "_none_";
      const include = sourceQualIds === "all" || sourceQualIds.includes(bKey);
      if (!include) return;
      b.questions.forEach((q) => {
        (q.clozes || []).forEach((c) => {
          if (!c.text || !c.blanks || c.blanks.length === 0) return;
          // 穴あきプレビュー → 問題文
          const sorted = [...c.blanks].sort((a, b) => a.from - b.from);
          let qText = ""; let cursor = 0;
          sorted.forEach((bl) => { qText += c.text.slice(cursor, bl.from) + "【　　　】"; cursor = bl.to; });
          qText += c.text.slice(cursor);
          // 答え
          const aText = sorted.map((bl, i) => sorted.length === 1 ? bl.answer : `(${i+1}) ${bl.answer}`).join(" / ");
          questions.push({ id: uid(), q: qText, a: aText, correct: 0, wrong: 0, marked: c.marked || false, clozes: [] });
        });
      });
    });
    if (questions.length === 0) return 0;
    const newBank = { id: uid(), name: bankName, year: bankYear || "", qualId: bankQualId || null, questions, clearHistory: [] };
    addQuestionBank(newBank);
    return questions.length;
  };
  // ── 学習計画（今日のタスク）の操作 ──
  const addPlan = (plan) => setState((s) => ({ ...s, studyPlans: [...(s.studyPlans || []), { ...plan, id: uid(), done: {}, createdAt: todayStr() }] }));
  const removePlan = (id) => setState((s) => ({ ...s, studyPlans: (s.studyPlans || []).filter((p) => p.id !== id) }));
  const finishPlanIfDone = (before, after, wait = 1200) => {
    after.forEach((p) => {
      const was = before.find((x) => x.id === p.id);
      if (p.finishedAt && was && !was.finishedAt) setTimeout(() => { SFX.play("levelup"); showEvolution({ big: "計画達成", from: null, to: p.name, sub: `${planTotal(p)}項目をやりとげました！`, stage: heroStage(stateRef.current.player.level) }); }, wait);
    });
  };
  const togglePlanItem = (planId, k) => {
    const before = stateRef.current.studyPlans || [];
    const after = before.map((p) => {
      if (p.id !== planId) return p;
      const done = { ...(p.done || {}) };
      if (done[k]) delete done[k]; else done[k] = todayStr();
      const full = Object.keys(done).length >= planTotal(p);
      return { ...p, done, finishedAt: full ? (p.finishedAt || todayStr()) : null };
    });
    setState((s) => ({ ...s, studyPlans: after }));
    finishPlanIfDone(before, after);
  };
  // 問題集を最後まで解いたら、計画の中でいちばん早い「まだの回」を済みにする
  const markPlanBank = (bankId, weakOnlyRun = false) => {
    const before = stateRef.current.studyPlans || [];
    if (!before.length) return;
    const after = before.map((p) => {
      if (p.finishedAt || !p.bankIds.includes(bankId)) return p;
      if (weakOnlyRun && !p.weakOnly) return p; // 苦手だけの学習は「苦手だけ」の計画にだけ数える
      const done = { ...(p.done || {}) };
      const n = p.bankIds.length;
      for (let k = 0; k < planTotal(p); k++) if (p.bankIds[k % n] === bankId && !done[k] && (!weakOnlyRun || k >= n)) { done[k] = todayStr(); break; }
      const full = Object.keys(done).length >= planTotal(p);
      return { ...p, done, finishedAt: full ? todayStr() : null };
    });
    setState((s) => ({ ...s, studyPlans: after }));
    finishPlanIfDone(before, after, 6000); // 周回スタンプの演出（約5秒）が終わってから
  };
  const planActions = { addPlan, removePlan, togglePlanItem, openBank: (bankId, mode) => { setOpenBankReq(mode ? { id: bankId, mode } : bankId); setTab("qbank"); }, goRoom: () => { setLapView("plan"); setTab("laps"); } };

  const incrementBankClears = (id) => {
    markPlanBank(id);
    setState((s) => ({ ...s, rpg: townGain(s.rpg, 30), questionBanks: s.questionBanks.map((b) => b.id === id ? { ...b, clears: (b.clears || 0) + 1 } : b) }));
    // 周回スタンプを押す演出（完全制覇のたび）
    const b = stateRef.current.questionBanks.find((x) => x.id === id);
    if (b) setTimeout(() => setLapStamp({ id: uid(), bankName: b.name, laps: (b.clears || 0) + 1 }), 600);
  };
  const moveBank = (id, direction) => setState((s) => {
    const target = s.questionBanks.find((b) => b.id === id);
    if (!target) return s;
    const groupKey = target.qualId || "_none_";
    const group = s.questionBanks.filter((b) => (b.qualId || "_none_") === groupKey).sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
    const idx = group.findIndex((b) => b.id === id);
    const newIdx = idx + direction;
    if (newIdx < 0 || newIdx >= group.length) return s;
    const a = group[idx], bb = group[newIdx];
    return { ...s, questionBanks: s.questionBanks.map((b) => { if (b.id === a.id) return { ...b, order: bb.order ?? newIdx }; if (b.id === bb.id) return { ...b, order: a.order ?? idx }; return b; }) };
  });
  const recordAnswer = (bankId, qId, correct, meta) => {
    const now = new Date();
    setState((s) => {
      const bank = s.questionBanks.find((b) => b.id === bankId);
      if (!bank) return s;
      const q = bank.questions.find((x) => x.id === qId);
      const isFirst = (q.correct + q.wrong) === 0;
      const xpGain = correct ? (isFirst ? XP_QA_FIRST : XP_QA_REVIEW) : 0;
      if (xpGain > 0) setTimeout(() => awardXp(xpGain), 50);
      return { ...s, player: hourBump(s.player, correct), rpg: townGain(s.rpg, correct ? 2 : 1), questionBanks: s.questionBanks.map((b) => b.id !== bankId ? b : { ...b, questions: b.questions.map((x) => x.id !== qId ? x : { ...applyAnswerMeta(x, correct, meta), correct: x.correct + (correct ? 1 : 0), wrong: x.wrong + (correct ? 0 : 1), ...scheduleAnswer(x, correct, meta, effectiveSr(s), now) }) }) };
    });
  };
  const recordRevengeAnswer = (bankId, qId, correct, meta) => {
    const now = new Date();
    setState((s) => ({ ...s, player: hourBump(s.player, correct), rpg: townGain(s.rpg, correct ? 2 : 1), questionBanks: s.questionBanks.map((b) => b.id !== bankId ? b : { ...b, questions: b.questions.map((x) => x.id !== qId ? x : { ...applyAnswerMeta(x, correct, meta), correct: x.correct + (correct ? 1 : 0), wrong: x.wrong + (correct ? 0 : 1), ...scheduleAnswer(x, correct, meta, effectiveSr(s), now) }) }) }));
    if (correct) setTimeout(() => awardXp(XP_QA_REVENGE), 50);
  };

  // === Cloze (穴あき問題) operations ===
  const addCloze = (bankId, qId, clozeData) => {
    setState((s) => ({ ...s, questionBanks: s.questionBanks.map((b) => b.id !== bankId ? b : {
      ...b, questions: b.questions.map((x) => x.id !== qId ? x : {
        ...x, clozes: [...(x.clozes || []), { id: uid(), text: clozeData.text, blanks: clozeData.blanks, correct: 0, wrong: 0, marked: false }]
      })
    })}));
  };
  const deleteCloze = (bankId, qId, clozeId) => {
    setState((s) => ({ ...s, questionBanks: s.questionBanks.map((b) => b.id !== bankId ? b : {
      ...b, questions: b.questions.map((x) => x.id !== qId ? x : {
        ...x, clozes: (x.clozes || []).filter((c) => c.id !== clozeId)
      })
    })}));
  };
  const recordClozeAnswer = (bankId, qId, clozeId, correct) => {
    setState((s) => {
      const bank = s.questionBanks.find((b) => b.id === bankId);
      if (!bank) return s;
      const q = bank.questions.find((x) => x.id === qId);
      const c = (q.clozes || []).find((cl) => cl.id === clozeId);
      const isFirst = c && (c.correct + c.wrong) === 0;
      const xpGain = correct ? (isFirst ? XP_QA_FIRST : XP_QA_REVIEW) : 0;
      if (xpGain > 0) setTimeout(() => awardXp(xpGain), 50);
      return { ...s, player: hourBump(s.player, correct), rpg: townGain(s.rpg, correct ? 2 : 1), questionBanks: s.questionBanks.map((b) => b.id !== bankId ? b : {
        ...b, questions: b.questions.map((x) => x.id !== qId ? x : {
          ...x, clozes: (x.clozes || []).map((cl) => cl.id !== clozeId ? cl : { ...cl, correct: cl.correct + (correct ? 1 : 0), wrong: cl.wrong + (correct ? 0 : 1) })
        })
      })};
    });
  };
  const recordClozeRevengeAnswer = (bankId, qId, clozeId, correct) => {
    setState((s) => ({ ...s, player: hourBump(s.player, correct), rpg: townGain(s.rpg, correct ? 2 : 1), questionBanks: s.questionBanks.map((b) => b.id !== bankId ? b : {
      ...b, questions: b.questions.map((x) => x.id !== qId ? x : {
        ...x, clozes: (x.clozes || []).map((cl) => cl.id !== clozeId ? cl : { ...cl, correct: cl.correct + (correct ? 1 : 0), wrong: cl.wrong + (correct ? 0 : 1) })
      })
    })}));
    if (correct) setTimeout(() => awardXp(XP_QA_REVENGE), 50);
  };

  // === Manual review mark (要復習マーク) ===
  const toggleQuestionMark = (bankId, qId) => {
    setState((s) => ({ ...s, questionBanks: s.questionBanks.map((b) => b.id !== bankId ? b : {
      ...b, questions: b.questions.map((x) => x.id !== qId ? x : { ...x, marked: !x.marked })
    })}));
  };
  const toggleClozeMark = (bankId, qId, clozeId) => {
    setState((s) => ({ ...s, questionBanks: s.questionBanks.map((b) => b.id !== bankId ? b : {
      ...b, questions: b.questions.map((x) => x.id !== qId ? x : {
        ...x, clozes: (x.clozes || []).map((cl) => cl.id !== clozeId ? cl : { ...cl, marked: !cl.marked })
      })
    })}));
  };

  // === Clear history snapshot for accuracy graph ===
  const recordClearSnapshot = (bankId, snapshot) => {
    setState((s) => ({ ...s, questionBanks: s.questionBanks.map((b) => b.id !== bankId ? b : {
      ...b, clearHistory: [...(b.clearHistory || []), snapshot]
    })}));
    // 完全制覇の報酬：100ゴールドと装備1つ
    setTimeout(() => {
      updateRpg((x) => ({ ...x, gold: x.gold + 100, goldEarned: x.goldEarned + 100 }));
      grantItem(rollRpgItem(1), "完全制覇の報酬");
    }, 900);
  };

  // 問題文の表示設定（フォント・文字サイズ）
  const updateDisplaySettings = (patch) => setState((s) => ({ ...s, displaySettings: { ...DISPLAY_DEFAULTS, ...(s.displaySettings || {}), ...patch } }));
  // 合格ロードマップの書きこみ（目標の周回数・自分で数える回数・選んだフォルダ・メモ・自分の項目）
  const updateRoadmap = (fn) => setState((s) => ({ ...s, roadmap: fn(s.roadmap || {}) }));

  // 間隔反復の設定（目標記憶率など）
  const updateSrSettings = (patch) => setState((s) => ({ ...s, srSettings: { ...SR_DEFAULTS, ...(s.srSettings || {}), ...patch } }));

  // 今日の復習での回答記録（FSRSで次回の出題日を計算）
  const recordSRAnswer = (bankId, qId, correct, meta) => {
    const now = new Date();
    setState((s) => {
      const bank = s.questionBanks.find((b) => b.id === bankId);
      if (!bank) return s;
      const q = bank.questions.find((x) => x.id === qId);
      if (!q) return s;
      const xpGain = correct ? XP_QA_REVIEW : 0;
      if (xpGain > 0) setTimeout(() => awardXp(xpGain), 50);
      return { ...s,
        player: hourBump(s.player, correct), rpg: townGain(s.rpg, correct ? 2 : 1),
        questionBanks: s.questionBanks.map((b) => b.id !== bankId ? b : {
          ...b, questions: b.questions.map((x) => x.id !== qId ? x : {
            ...applyAnswerMeta(x, correct, meta),
            correct: x.correct + (correct ? 1 : 0),
            wrong: x.wrong + (correct ? 0 : 1),
            ...scheduleAnswer(x, correct, meta, effectiveSr(s), now),
          })
        })
      };
    });
  };

  recordRef.current = recordSRAnswer;
  // 間隔反復：今日の問題を収集
  const getTodayReviewItems = () => {
    const today = todayStr();
    const items = [];
    const sc = studyScope(state);
    state.questionBanks.forEach((b) => {
      if (!sc.inScope(b)) return;
      b.questions.forEach((q) => {
        if (q.excluded) return; // 習得済み（除外）は対象外
        // 未スケジュール（初回）or 今日以前が対象
        if (!q.sr_nextReview || q.sr_nextReview <= today) {
          items.push({ type: "q", bankId: b.id, bankName: b.name, qualId: b.qualId, qId: q.id });
        }
      });
    });
    return items;
  };

  // 書式設定（マーカー・太字・下線）
  const updateQuestionFormats = (bankId, qId, q_formats, a_formats) => {
    setState((s) => ({ ...s, questionBanks: s.questionBanks.map((b) => b.id !== bankId ? b : {
      ...b, questions: b.questions.map((x) => x.id !== qId ? x : { ...x, q_formats, a_formats })
    })}));
  };

  // 途中再開セッションの保存・クリア
  // session resume をFirestoreに即座に保存（他端末がすぐ受け取れるように）
  // 途中再開セッションをFirestoreの専用パスに即時保存（クロスデバイス同期）
  const _sessionRef = () => fbDb.collection("userdata").doc(user.uid).collection("sessions").doc("current");
  const saveSessionResume = (resume) => {
    setState((s) => ({ ...s, sessionResume: resume }));
    _sessionRef().set(resume).catch((e) => console.warn("SR save:", e));
  };
  const clearSessionResume = () => {
    setState((s) => ({ ...s, sessionResume: null }));
    _sessionRef().delete().catch((e) => console.warn("SR clear:", e));
  };

  // 周回スタンプ数の手動編集
  const editBankClears = (bankId, clears) => {
    setState((s) => ({
      ...s,
      questionBanks: s.questionBanks.map((b) => b.id !== bankId ? b : {
        ...b, clears: Math.max(0, parseInt(clears) || 0)
      })
    }));
  };

  // JSONエクスポート（Firebaseを使わずデータをファイルとして保存）
  const exportJson = async () => {
    try {
      const { questionBanks, ...mainState } = state;
      const exportData = { version: 1, exportedAt: new Date().toISOString(), mainState, questionBanks };
      // 画像（問題に付けたスクショ・写真）も書き出すか確認
      const imgIds = [...new Set(questionBanks.flatMap((b) => (b.questions || []).flatMap((q) => (q.images || []).map((im) => im.id))))];
      let imgNote = "";
      if (imgIds.length > 0 && confirm(`問題に付けた画像が${imgIds.length}枚あります。\n画像も一緒に書き出しますか？（ファイルが大きくなります）`)) {
        const images = {};
        for (const id of imgIds) {
          try {
            const d = await qImageCol(user.uid).doc(id).get();
            if (d.exists) images[id] = d.data();
          } catch (e) { console.warn("Image export:", id, e); }
        }
        exportData.images = images;
        imgNote = `\n（画像${Object.keys(images).length}枚を含みます）`;
      }
      const blob = new Blob([JSON.stringify(exportData, null, 2)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `studyquest_backup_${todayStr()}.json`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      alert("✅ データをJSONファイルとして書き出しました。" + imgNote + "\nこのファイルを他の端末でインポートしてください。");
    } catch (e) {
      alert("書き出しに失敗しました: " + e.message);
    }
  };

  // JSONインポート（ファイルからデータを読み込み、Firestoreにも保存）
  const importJson = () => {
    if (!confirm("JSONファイルからデータを読み込みます。\n現在のデータは上書きされます。よろしいですか？")) return;
    const input = document.createElement("input");
    input.type = "file";
    input.accept = ".json,application/json";
    input.onchange = async (e) => {
      const file = e.target.files[0];
      if (!file) return;
      try {
        const text = await file.text();
        const parsed = JSON.parse(text);
        if (!parsed.mainState) { alert("不正なファイル形式です。"); return; }
        const merged = applyDefaults({ ...parsed.mainState, questionBanks: parsed.questionBanks || [] });
        setState(merged);
        setSyncStatus("syncing");
        alert("✅ データを読み込みました。\nFirestoreへの保存を開始します...");
        // バックアップに画像が含まれていれば、クラウドに書き戻す
        const imgEntries = parsed.images && typeof parsed.images === "object" ? Object.entries(parsed.images) : [];
        if (imgEntries.length > 0) {
          let restored = 0;
          for (const [id, data] of imgEntries) {
            try { await qImageCol(user.uid).doc(id).set(data); qImageCache.delete(id); restored++; }
            catch (err) { console.warn("Image import:", id, err); }
          }
          alert(`🖼 画像${restored}枚を復元しました。`);
        }
      } catch (e) {
        alert("読み込みに失敗しました: " + e.message);
      }
    };
    document.body.appendChild(input);
    input.click();
    document.body.removeChild(input);
  };

  // このデータをクラウドに強制保存（他端末のデータを上書き）
  const forcePush = async () => {
    if (!confirm("この端末のデータをクラウドに強制保存します。\n他の端末のデータは上書きされます。よろしいですか？")) return;
    if (saveTimeout.current) { clearTimeout(saveTimeout.current); saveTimeout.current = null; }
    // Firebase接続を一度リセットして再接続
    try { await fbDb.enableNetwork(); } catch (_) {};
    setSyncStatus("syncing");
    isSaving.current = true;
    try {
      const ref = fbDb.collection("userdata").doc(user.uid);
      const banksRef = ref.collection("questionbanks");
      const { questionBanks, ...mainState } = state;
      const { _localVersion, ...cleanState } = mainState;
      // studyLog異常値（6時間=360分超）を除去してから保存
      const cleanedState = { ...cleanState, studyLog: (cleanState.studyLog || []).filter((l) => typeof l.minutes === "number" && l.minutes > 0 && l.minutes <= 360) };

      // ① メインドキュメントを保存
      await Promise.race([
        ref.set({
          state: { ...cleanedState, questionBanks: [] },
          updatedAt: fbFieldValue.serverTimestamp(),
        }),
        new Promise((_, reject) => setTimeout(() => reject(new Error("タイムアウト（30秒）")), 30000)),
      ]);

      // ② バンクを分割して保存（500件ずつ。existingSnapの取得を省略して高速化）
      const CHUNK = 400;
      for (let i = 0; i < questionBanks.length; i += CHUNK) {
        const chunk = questionBanks.slice(i, i + CHUNK);
        const batch = fbDb.batch();
        chunk.forEach((b) => batch.set(banksRef.doc(b.id), b));
        await Promise.race([
          batch.commit(),
          new Promise((_, reject) => setTimeout(() => reject(new Error("バンク保存タイムアウト")), 30000)),
        ]);
      }

      lastSavedBanks.current = [...questionBanks];  // 差分保存スナップショットを更新
      lastSavedMainHash.current = null;               // メインhashもリセット
      lastSaveTime.current = Date.now();
      setSyncStatus("synced");
      alert(`✅ 保存完了！\n${questionBanks.length}件の問題集を保存しました。\n他の端末でログアウト→ログインしてください。`);
    } catch (e) {
      console.error("Force push error:", e);
      setSyncStatus("error");
      alert("保存に失敗しました: " + e.message + "\nネットワーク状態を確認して再度お試しください。");
    } finally {
      isSaving.current = false;
    }
  };

  // クラウドから強制再読み込み（手動同期）
  const forceSync = async () => {
    if (!confirm("クラウドから最新データを強制的に読み込みます。\nこの端末のデータはクラウドのデータで上書きされます。よろしいですか？")) return;
    // 保存待ちをキャンセル
    if (saveTimeout.current) { clearTimeout(saveTimeout.current); saveTimeout.current = null; }
    // Firebase接続を一度リセットして再接続
    try { await fbDb.enableNetwork(); } catch (_) {};
    setSyncStatus("syncing");
    try {
      const ref = fbDb.collection("userdata").doc(user.uid);
      const banksRef = ref.collection("questionbanks");
      const [snap, banksSnap] = await Promise.all([ref.get(), banksRef.get()]);
      const cloudBanks = banksSnap.docs.map((d) => d.data());
      const cloud = snap.data()?.state || {};
      const { _localVersion, ...cleanCloud } = cloud;
      const merged = applyDefaults({ ...cleanCloud, questionBanks: cloudBanks });
      // skipNextSaveを設定しない → 読み込んだデータをすぐFirestoreにも保存して確定させる
      setState(merged);
      setSyncStatus("synced");
      alert("✅ クラウドから最新データを読み込みました\nこのデータをFirestoreに保存しています...");
    } catch (e) {
      console.error("Force sync error:", e);
      setSyncStatus("error");
      alert("読み込みに失敗しました。ネットワークを確認してください。\n" + e.message);
    }
  };

  const logout = async () => {
    if (!confirm("ログアウトしますか？\n（次回ログイン時にデータは復元されます）")) return;
    try { await fbAuth.signOut(); } catch (e) { console.error(e); }
  };

  useEffect(() => {
    if (!loaded) return;
    if (state.timer.startMs && (Date.now() - state.timer.startMs) > MAX_TIMER_MS) {
      setState((s) => ({ ...s, timer: { qualId: null, startMs: null, autoMode: null } }));
    }
  }, [loaded]);

  // テーマ（読み込み前は端末に保存した設定を使う）
  syncFolderIndex(state); // 科目（地域）の判定にフォルダ名を使うため
  const themeNow = loaded ? ((state.displaySettings && state.displaySettings.theme) || "white") : readPref("sq-theme", "white");
  const classic = themeNow === "classic";
  const isWhite = themeNow === "white";
  const fancy = classic || isWhite; // 新しいデザイン（白金・クラシック）
  const PAL = THEME_PAL[isWhite ? "white" : "classic"];
  const showTitleNow = fancy && titleOpen && (loaded ? !(state.displaySettings && state.displaySettings.showTitle === false) : true);

  if (!loaded) {
    if (showTitleNow) return <><ClassicThemeStyle theme={themeNow} /><TitleScreen loading={true} theme={themeNow} /></>;
    return <div className="min-h-screen flex items-center justify-center jp" style={{color: "var(--sky-deep)"}}>
      <ClassicThemeStyle theme={themeNow} />
      <div className="text-center">
        <div className="pixel text-sm mb-2">SYNCING...</div>
        <div className="jp text-xs" style={{ color: "var(--ink-soft)" }}>クラウドからデータを読み込んでいます</div>
      </div>
    </div>;
  }

  const player = state.player;
  const xpNeeded = getXpForNextLevel(player.level);
  const xpPercent = Math.min((player.xp / xpNeeded) * 100, 100);
  const rawLiveSeconds = state.timer.startMs ? Math.max(0, (now - state.timer.startMs) / 1000) : 0; // 開始直後に負の値にならないように
  const liveSeconds = rawLiveSeconds > (MAX_TIMER_MS / 1000) ? 0 : rawLiveSeconds;
  const mainAch = player.mainTitleId ? player.achievements.find((a) => a.id === player.mainTitleId) : null;
  const displayTitle = mainAch ? mainAch.title : getLevelTitle(player.level);
  const displayJob = mainAch ? mainAch.job : null;
  const displayIcon = mainAch ? mainAch.icon : "🧙";

  const qImageCtx = { uid: user.uid, updateQuestionImages, banks: state.questionBanks };
  // ホームのメニュー（コマンド・道しるべ）から各画面へ
  const homeCommand = (id) => {
    if (id === "law") setShowLawSearch(true);
    else if (id === "option") setShowDisplaySettings(true);
    else setTab(id);
    window.scrollTo(0, 0);
  };
  reviewLogUid = user.uid; // 回答履歴の保存先

  return (
    <QImageContext.Provider value={qImageCtx}>
    <div className="min-h-screen w-full pb-24 relative overflow-hidden">
      <ClassicThemeStyle theme={themeNow} />
      {showTitleNow && (
        <TitleScreen
          loading={false}
          theme={themeNow}
          saveInfo={`${(RPG_SCENES[getCharacterTier(player.level)] || RPG_SCENES.tier1).name}　Lv${player.level}　${displayTitle}　連続${calculateStatus(state).currentStreak}日`}
          books={starBooks(state)}
          onPickBook={(id) => { updateDisplaySettings({ activeQual: id, studyScope: id === "all" ? "all" : null }); setTitleOpen(false); setTab("map"); }}
          onNewBook={() => { setTitleOpen(false); setTab("qual"); }}
          onContinue={() => { setTitleOpen(false); setTab("map"); }}
          onSettings={() => { setTitleOpen(false); setShowDisplaySettings(true); }}
          onLogout={logout}
        />
      )}
      <DecorSwirls />

      <div className={`${fancy ? "max-w-5xl" : "max-w-3xl"} mx-auto px-3 md:px-6 pt-4 relative z-10`}>
        {fancy ? (
          <div className="text-center mb-2">
            <div className="text-[11px]" style={{ ...PAL.mincho, fontWeight: 700, letterSpacing: "0.35em" }}>学びの冒険</div>
            <h1 className="m-0 text-[26px] md:text-[32px]" style={{ ...PAL.logo, lineHeight: 1.1, letterSpacing: "0.04em" }}>STUDY QUEST</h1>
          </div>
        ) : (
          <div className="text-center mb-2">
            <h1 className="pixel text-base md:text-2xl" style={{ color: "var(--sky-deep)", textShadow: "1px 1px 0 var(--ink), 3px 3px 0 rgba(53,65,86,0.16)" }}>STUDY QUEST</h1>
            <p className="jp text-xs mt-1" style={{ color: "var(--ink-soft)" }}>～ 学びの冒険 ～</p>
          </div>
        )}

        {/* Sync + user bar */}
        <div className="flex flex-wrap items-center justify-between gap-y-1.5 mb-3 jp text-[10px]" style={{ color: "var(--ink-soft)" }}>
          <div className="flex flex-wrap items-center gap-1">
            <span className={`sync-dot ${syncStatus}`}></span>
            <span className="whitespace-nowrap">
              {syncStatus === "synced" && "同期済み"}
              {syncStatus === "syncing" && "同期中..."}
              {syncStatus === "offline" && "オフライン"}
              {syncStatus === "error" && (cloudLoadFailed.current ? "読込失敗・保存停止中（再読込してください）" : "同期エラー")}
            </span>
            {/* データ（クラウドとファイル）は1つのメニューに（2026年10月22日） */}
            <span className="relative ml-1">
              <button onClick={() => setShowDataMenu(!showDataMenu)} title="クラウドへの保存・読み直し、ファイルへの書き出し・読み込み" className={`sq-tool${showDataMenu ? " on" : ""} px-1.5 py-0.5 text-[10px] whitespace-nowrap`} style={{ background: showDataMenu ? "var(--sky-deep)" : "var(--paper)", border: "1px solid var(--sky-deep)", color: showDataMenu ? "var(--paper)" : "var(--sky-deep)", cursor: "pointer" }}><Ico ch="🗂" size={12} /> データ ▾</button>
              {showDataMenu && <span aria-hidden="true" onClick={() => setShowDataMenu(false)} style={{ position: "fixed", inset: 0, zIndex: 59 }} />}
              {showDataMenu && (
                <span className="jp absolute left-0 mt-1 flex flex-col" style={{ zIndex: 60, top: "100%", minWidth: 210, background: "var(--paper)", border: "1px solid var(--sky-deep)", borderRadius: 8, boxShadow: "0 6px 18px rgba(34,51,92,0.2)", overflow: "hidden" }}>
                  {[["☁ クラウドへ保存する", "いまのデータで、クラウドの記録を上書き", forcePush], ["☁ クラウドから読み直す", "ほかの端末の更新を取り込む", forceSync], ["📦 ファイルに書き出す", "データをファイルに保存（端末の引っ越し・控え）", exportJson], ["📂 ファイルから読み込む", "書き出したファイルから戻す", importJson]].map(([l, sub, fn]) => (
                    <button key={l} onClick={() => { setShowDataMenu(false); fn(); }} className="text-left px-3 py-2" style={{ background: "none", border: "none", borderBottom: "1px solid var(--rule-soft)", cursor: "pointer", color: "var(--ink)" }}><span className="block text-[12px]" style={{ fontWeight: 700 }}>{l}</span><span className="block text-[10px]" style={{ color: "var(--ink-mute)" }}>{sub}</span></button>
                  ))}
                </span>
              )}
            </span>
            <button onClick={() => setShowDisplaySettings(!showDisplaySettings)} title="文字・テーマ・学習の工夫・ホームの表示などの設定" className={`sq-tool${showDisplaySettings ? " on" : ""} px-1.5 py-0.5 text-[10px] whitespace-nowrap`} style={{ background: showDisplaySettings ? "var(--sky-deep)" : "var(--paper)", border: "1px solid var(--sky-deep)", color: showDisplaySettings ? "var(--paper)" : "var(--sky-deep)", cursor: "pointer" }}>⚙ 設定</button>
            {rmShow(state) && <button onClick={() => setShowRoadmap(true)} title="2027年 合格ロードマップ" className="sq-tool px-1.5 py-0.5 text-[10px] whitespace-nowrap" style={{ background: "linear-gradient(180deg, #cfae62, #a8833a)", border: "none", color: "#fffdf6", cursor: "pointer", fontWeight: 700 }}>📅 計画</button>}
            <button onClick={() => setShowLawSearch(!showLawSearch)} title="条文・キーワード検索" className={`sq-tool${showLawSearch ? " on" : ""} px-1.5 py-0.5 text-[10px] whitespace-nowrap`} style={{ background: showLawSearch ? "var(--gold)" : "var(--paper)", border: "1px solid var(--gold)", color: showLawSearch ? "var(--paper)" : "var(--gold)", cursor: "pointer" }}><Ico ch="📜" size={12} /> 条文</button>
          </div>
          <div className="flex items-center gap-2">
            <span className="truncate max-w-[140px] md:max-w-[240px]">{user.email}</span>
            <button onClick={logout} className="jp btn-ghost sq-tool px-2 py-1 text-[10px] whitespace-nowrap">
              <LogoutIcon size={10} /> ログアウト
            </button>
          </div>
        </div>

        <QTextStyle settings={state.displaySettings} />
        {showDisplaySettings && <DisplaySettingsPanel state={state} settings={state.displaySettings} onChange={updateDisplaySettings} onClose={() => setShowDisplaySettings(false)} uid={user.uid} onReset={async (parts) => { if (cloudLoadFailed.current) throw new Error("クラウドの記録を読めていません"); await makeBackup(user.uid, stateRef.current); setState((s) => resetProgress(s, parts)); setTab("map"); }} />}
        {showLawSearch && <LawSearchPanel banks={state.questionBanks} onClose={() => setShowLawSearch(false)} />}
        {showRoadmap && <RoadmapModal state={state} updateRoadmap={updateRoadmap} onClose={() => setShowRoadmap(false)} />}

        {fancy && <ClassicInfoBar theme={themeNow} state={state} liveSeconds={liveSeconds} onStatus={() => setTab("status")} onChar={(id) => updateDisplaySettings({ barChar: id })} />}
        {/* Status bar */}
        {!fancy && <div className="rpg-box mb-4 p-1">
          <div className="rpg-inner-border">
            <div className="flex items-center gap-3">
              <button onClick={() => setTab("status")} className="flex-shrink-0" title="ステータス画面へ" style={{ background: "transparent", border: "none", padding: 0, cursor: "pointer" }}>
                <CharacterDisplay level={player.level} job={displayJob} icon={displayIcon} size={48} showAura={true} />
              </button>
              <div className="flex-1 min-w-0">
                <div className="flex items-baseline gap-2 flex-wrap">
                  <span className="jp text-sm md:text-base" style={{ color: "var(--ink)" }}>{displayTitle}</span>
                  {displayJob && <span className="jp text-[10px] px-1.5" style={{ background: "var(--sky-deep)", color: "var(--paper)" }}>{displayJob}</span>}
                  <span className="pixel text-xs" style={{ color: "var(--gold)" }}>Lv.{player.level}</span>
                </div>
                <div className="mt-1 h-3 border relative overflow-hidden" style={{ background: "var(--sky-pale)", borderColor: "var(--rule)" }}>
                  <div className="h-full xp-shimmer transition-all duration-500" style={{ width: `${xpPercent}%` }} />
                </div>
                <div className="pixel text-[10px] mt-0.5" style={{ color: "var(--ink-soft)" }}>{player.xp} / {xpNeeded} EXP <span style={{ color: "var(--gold)" }}>💰{normRpg(state.rpg).gold.toLocaleString()}G</span></div>
              </div>
              {state.timer.startMs && (
                <div className="text-right">
                  <div className="pixel text-[10px] blink" style={{ color: "var(--brick)" }}>⏱ 学習中</div>
                  <div className="pixel text-xs" style={{ color: "var(--sky-deep)" }}>{fmtSec(liveSeconds)}</div>
                </div>
              )}
            </div>
          </div>
        </div>}

        <div className="mb-4">
          {tab === "map" && <TownMap state={state} onGo={(t) => { if (t === "laps") { const [lt, lv] = lastLap.current; if (lv) setLapView(lv); setTab(lt); } else setTab(t); window.scrollTo(0, 0); }} todayN={getTodayReviewItems().length} todayMin={estimateMinutes(state, getTodayReviewItems())} />}
          {TOWN_OF_TAB[tab] && <TowerHead map={curWorld(state).townmap} stage={townShownStage(state)} town={LEARN_TOWNS.find((x) => x.id === TOWN_OF_TAB[tab])} onMap={() => { setTab("map"); window.scrollTo(0, 0); }} />}
          {TOWN_OF_TAB[tab] === "home" && (
            <div className="grid grid-cols-3 gap-1 p-1 mb-3" style={{ background: "var(--paper)", border: "1px solid var(--rule-soft)", borderRadius: 999 }}>
              {TOWN_TABS.map(([id, label]) => { const on = id === "notebook" ? NOTE_TABS.includes(tab) : tab === id; const n = id === "today" ? getTodayReviewItems().length : 0; return (
                <button key={id} onClick={() => { setTab(id === "notebook" ? (noteTabOn(lastNoteTab.current) ? lastNoteTab.current : noteTabsOn()[0] || "qual") : id); window.scrollTo(0, 0); }} className="jp py-1.5 text-xs relative" style={{ borderRadius: 999, border: "none", fontWeight: 700, cursor: "pointer", whiteSpace: "nowrap", background: on ? "linear-gradient(180deg, #cfae62, #a8833a)" : "transparent", color: on ? "#fffdf6" : "var(--ink-soft)" }}>
                  {label}{n > 0 && <span className="ml-1 px-1.5 text-[10px]" style={{ background: "var(--brick)", color: "#fff", borderRadius: 999 }}>{n}</span>}
                </button>
              ); })}
            </div>
          )}
          {tab === "train" && <TrainingRoom state={state} actions={rpgActions} recordAnswer={recordAnswer} startTimer={startTimer} stopTimer={stopTimer} />}
          {tab === "home" && (() => {
            // ホームの並べ替え・非表示（設定の「ホームの表示」）。今日の道しるべと今日のクエストが隣り合うときは、PCでは横に並べる
            const HL = homeLayoutOf(state);
            const vis = HL.order.filter((id) => !HL.hidden.has(id));
            const dash = (part) => <HomeDashboard key={part} part={part} state={state} actions={rpgActions} todayCount={getTodayReviewItems().length} liveSeconds={liveSeconds} onGo={(t) => setTab(t)} planActions={planActions} onQuick={() => { const list = forgettingItems(state, 3); if (list.length) { setQuickPreset(list); setTab("today"); } }} />;
            const blocks = (ids) => { const out = [];
            for (let i = 0; i < ids.length; i++) {
              const id = ids[i]; const vis = ids;
              if (id === "top") out.push(classic ? <MenuHome key="top" state={state} todayCount={getTodayReviewItems().length} onCommand={homeCommand} /> : isWhite ? <SignpostHome key="top" state={state} todayCount={getTodayReviewItems().length} onCommand={homeCommand} /> : null);
              else if (id === "guide" && vis[i + 1] === "quest") { out.push(dash("guide+quest")); i++; }
              else if (id === "quest" && vis[i + 1] === "guide") { out.push(<div key="qg" className="grid gap-3 md:grid-cols-2 items-start mb-4">{dash("quest")}{dash("guide")}</div>); i++; }
              else if (id === "events" || id === "guide" || id === "quest") out.push(dash(id));
              else if (id === "shelf") out.push(<QualShelf key="shelf" state={state} onUpdate={updateQualShelf} />);
              else if (id === "quals") out.push(<div key="quals"><HomeTab state={state} liveSeconds={liveSeconds} setMainTitle={setMainTitle} setTab={setTab} todayCount={getTodayReviewItems().length} hideBanner dashboard /></div>);
            }
            return out; };
            const starBar = (state.qualifications || []).length ? <StarBookBar key="book" state={state} onPick={(id) => updateDisplaySettings({ activeQual: id, studyScope: id === "all" ? "all" : null })} onNew={() => setTab("qual")} /> : null;
            if (homeSceneOn(state)) {
              // 街の絵のホーム：物をタップすると中身をひらく
              const items = getTodayReviewItems();
              const goals = [rmShow(state) && featOn("elite") && <EliteGoalCard key="elite" state={state} />, rmShow(state) && featOn("roadmap") && <RoadmapBanner key="roadmap" state={state} />].filter(Boolean);
              const SHEETS = {
                house: ["📚", "家（資格の本棚）", () => <>{starBar}<QualShelf state={state} onUpdate={updateQualShelf} /></>],
                desk: ["📖", "机（今日の学習）", () => <>{state.questionBanks.length > 0 ? <TodayLink state={state} dueN={items.length} dueMin={estimateMinutes(state, items)} onGo={() => setTab("today")} /> : <div className="text-[12px] py-2" style={{ color: "var(--ink-mute)" }}>まだ問題集がありません。周回の塔の「問題集」から加えてください。</div>}<button onClick={() => setTab("today")} className="btn-primary w-full py-2 text-sm">▶ 今日の学習をはじめる</button></>],
                tripod: ["🧭", "三脚（道しるべ・今日のクエスト）", () => <>{blocks(vis.filter((id) => id !== "shelf" && id !== "quals"))}</>],
                tent: ["⛺", "テント（仲間）", () => <><AllyOmen state={state} onTrial={(id) => { setTab("adventure"); setTimeout(() => startAllyTrial(id), 500); }} /><TentAllies state={state} actions={rpgActions} /><button onClick={() => setTab("adventure")} className="btn-ghost w-full text-[12px] py-1.5 mt-2">⚔ 冒険の塔でパーティを見る</button></>],
                well: ["💰", "井戸（街の依頼・税収）", () => <TownPanel state={state} actions={rpgActions} part="well" />],
                shed: ["🪵", "薪小屋（建物を建てる・強くする）", () => <TownPanel state={state} actions={rpgActions} part="shed" />],
                field: ["🌱", "畑（資格の進捗）", () => <HomeTab state={state} liveSeconds={liveSeconds} setMainTitle={setMainTitle} setTab={setTab} todayCount={items.length} hideBanner dashboard />],
                stones: ["🎯", "境界の石（目標）", () => goals.length ? <>{goals}</> : <div className="text-[12px] py-3 text-center" style={{ color: "var(--ink-mute)" }}>目標（上位1%・合格ロードマップ）は、土地家屋調査士の資格を選んでいるときに出ます。</div>],
                exam: ["📣", "試験のお知らせ", () => <ExamDayCard state={state} actions={rpgActions} />],
              };
              const sh = homeSheet && SHEETS[homeSheet];
              return [
                <TownScene key="scene" state={state} dueN={items.length} alert={examDayInfo(state) ? "試験のお知らせ" : null}
                  onSpot={(id) => { if (id === "bridge") { setTab("map"); window.scrollTo(0, 0); } else setHomeSheet(id); }}
                  onToday={() => { setTab("today"); window.scrollTo(0, 0); }} onCards={() => updateDisplaySettings({ homeScene: false })} />,
                sh ? <SceneSheet key="sheet" icon={sh[0]} title={sh[1]} onClose={() => setHomeSheet(null)}>{sh[2]()}</SceneSheet> : null,
              ];
            }
            const out = blocks(vis);
            out.unshift(<AllyOmen key="omen" state={state} onTrial={(id) => { setTab("adventure"); setTimeout(() => startAllyTrial(id), 500); }} />);
            if (state.questionBanks.length) { const items = getTodayReviewItems(); out.unshift(<TodayLink key="todaylink" state={state} dueN={items.length} dueMin={estimateMinutes(state, items)} onGo={() => setTab("today")} />); }
            if (rmShow(state) && featOn("roadmap")) out.unshift(<RoadmapBanner key="roadmap" state={state} />);
            if (rmShow(state) && featOn("elite")) out.unshift(<EliteGoalCard key="elite" state={state} />);
            out.unshift(<TownPanel key="town" state={state} actions={rpgActions} />);
            if (examDayInfo(state)) out.unshift(<ExamDayCard key="examday" state={state} actions={rpgActions} />);
            if (starBar) out.unshift(starBar);
            return out;
          })()}
          {tab === "today" && <TodayTab header={<>{rmShow(state) && <TodayThree state={state} actions={rpgActions} />}{state.questionBanks.length > 0 && featOn("gap") && <GapTime state={state} />}</>} state={state} recordSRAnswer={recordSRAnswer} updateSrSettings={updateSrSettings} startTimer={startTimer} stopTimer={stopTimer} toggleQuestionMark={toggleQuestionMark} rpgActionsForPairs={rpgActions} preset={quickPreset} onPresetUsed={() => setQuickPreset(null)} planActions={planActions} />}
          {tab === "adventure" && <AdventureTab state={state} actions={rpgActions} recordAnswer={recordAnswer} startTimer={startTimer} stopTimer={stopTimer} todayCount={getTodayReviewItems().length} />}
          {NOTE_TABS.includes(tab) && (
            <div className="grid gap-1 p-1 mb-3" style={{ gridTemplateColumns: `repeat(${noteTabsOn().length}, minmax(0, 1fr))`, background: "var(--paper)", border: "1px solid var(--rule-soft)", borderRadius: 999 }}>
              {noteTabsOn().map((id) => [id, NOTE_LABEL[id]]).map(([id, label]) => (
                <button key={id} onClick={() => { lastNoteTab.current = id; setTab(id); }} className="jp py-1.5 text-[10px] md:text-xs" style={{ whiteSpace: "nowrap", borderRadius: 999, border: "none", fontWeight: 700, cursor: "pointer", background: tab === id ? "linear-gradient(180deg, #cfae62, #a8833a)" : "transparent", color: tab === id ? "#fffdf6" : "var(--ink-soft)" }}>{label}</button>
              ))}
            </div>
          )}
          {tab === "status" && <StatusTab state={state} setMainTitle={setMainTitle} uid={user.uid} onTalk={rpgActions.openTalk} />}
          {tab === "qual" && <QualTab state={state} addQual={addQual} updateQual={updateQual} deleteQual={deleteQual} acquireQual={acquireQual} />}
          {tab === "task" && <TaskTab state={state} addTask={addTask} completeTask={completeTask} deleteTask={deleteTask} addPreset={addPreset} deletePreset={deletePreset} updatePreset={updatePreset} />}
          {tab === "timer" && <TimerTab state={state} liveSeconds={liveSeconds} startTimer={startTimer} stopTimer={stopTimer} cancelTimer={cancelTimer} addManualLog={addManualLog} deleteLog={deleteLog} focusActions={focusActions} />}
          {tab === "memo" && <MemoTab state={state} addStudyNote={addStudyNote} updateStudyNote={updateStudyNote} deleteStudyNote={deleteStudyNote} addFolder={addFolder} deleteFolder={deleteFolder} renameFolder={renameFolder} reorderFolders={reorderFolders} />}
          {(tab === "qbank" || tab === "laps") && (
            <div className={`grid ${homeSide(state) ? "grid-cols-4" : "grid-cols-3"} gap-1 p-1 mb-3`} style={{ background: "var(--paper)", border: "1px solid var(--rule-soft)", borderRadius: 999 }}>
              {LAP_TABS.filter(([, v]) => v !== "kijutsu" || homeSide(state)).map(([t, v, label]) => { const on = tab === t && (!v || lapView === v); return (
                <button key={label} onClick={() => { lastLap.current = [t, v]; if (v) setLapView(v); setTab(t); }} className="jp py-1.5 text-[10px] md:text-xs" style={{ borderRadius: 999, border: "none", fontWeight: 700, cursor: "pointer", whiteSpace: "nowrap", background: on ? "linear-gradient(180deg, #cfae62, #a8833a)" : "transparent", color: on ? "#fffdf6" : "var(--ink-soft)" }}>{label}</button>
              ); })}
            </div>
          )}
          {tab === "calc" && <CalcTab state={state} actions={rpgActions} startTimer={startTimer} stopTimer={stopTimer} pastReq={pastReq && pastReq.to === "calc" ? pastReq : null} onPastOpened={() => setPastReq(null)} />}
          {tab === "laps" && <LapRoom view={lapView} recordAnswer={recordAnswer} state={state} actions={planActions} rpgActions={rpgActions} pastReq={pastReq && pastReq.to === "laps" ? pastReq : null} onPastOpened={() => setPastReq(null)} startTimer={startTimer} stopTimer={stopTimer} />}
          {tab === "rules" && <RuleBook state={state} />}
          {tab === "quotes" && <MyQuotes state={state} onChange={(list) => setState((s) => ({ ...s, myQuotes: list }))} />}
          {tab === "sanko" && <SankoTab state={state} actions={rpgActions} onCreateBank={addQuestionBank} req={sankoReq} onReq={() => setSankoReq(null)} />}
          {tab === "qbank" && <QBankTab openBankReq={openBankReq} onOpenedBank={() => setOpenBankReq(null)} onPlanWeakDone={(id) => markPlanBank(id, true)} state={state} addBank={addQuestionBank} deleteBank={deleteBank} deleteBanks={deleteBanks} swapQuestions={swapQuestions} recordAnswer={recordAnswer} recordRevengeAnswer={recordRevengeAnswer} awardXp={awardXp} startTimer={startTimer} stopTimer={stopTimer} incrementBankClears={incrementBankClears} updateBestStreak={updateBestStreak} moveBank={moveBank} addCloze={addCloze} deleteCloze={deleteCloze} recordClozeAnswer={recordClozeAnswer} recordClozeRevengeAnswer={recordClozeRevengeAnswer} toggleQuestionMark={toggleQuestionMark} toggleClozeMark={toggleClozeMark} recordClearSnapshot={recordClearSnapshot} createClozeBank={createClozeBank} updateQuestionFormats={updateQuestionFormats} addQuestionToBank={addQuestionToBank} editQuestion={editQuestion} deleteQuestion={deleteQuestion} moveQuestions={moveQuestions} editBankMeta={editBankMeta} addFolder={addFolder} deleteFolder={deleteFolder} renameFolder={renameFolder} reorderFolders={reorderFolders} addStudyNote={addStudyNote} updateStudyNote={updateStudyNote} deleteStudyNote={deleteStudyNote} moveBankToFolder={moveBankToFolder} setBanksQual={setBanksQual} saveSessionResume={saveSessionResume} clearSessionResume={clearSessionResume} editBankClears={editBankClears} updateQuestionMemo={updateQuestionMemo} toggleQuestionExclude={toggleQuestionExclude} />}
        </div>
      </div>

      <nav className="fixed bottom-0 left-0 right-0 z-40" style={{ background: classic ? "linear-gradient(180deg, rgba(39,63,120,0.97), rgba(23,37,72,0.98))" : isWhite ? "linear-gradient(180deg, rgba(253,251,245,0.97), rgba(246,240,226,0.98))" : "var(--paper)", borderTop: isWhite ? "1px solid #b08a3e" : "2px solid var(--rule)", boxShadow: classic ? "inset 0 2px 0 #0a1226, inset 0 3px 0 rgba(160,185,215,0.5)" : isWhite ? "inset 0 3px 0 #fdfbf5, inset 0 4px 0 rgba(176,138,62,0.45), 0 -4px 14px rgba(40,50,80,0.08)" : "none", paddingBottom: "env(safe-area-inset-bottom)" }}>
        <div className="max-w-3xl mx-auto grid grid-cols-2">
          {[
            { id: "map",    label: "地図",        icon: <MapIcon size={18} /> }, // 学びの地図（はじまりの街・周回・計算・修練・図書・冒険の塔へ）
            { id: "town",   label: "はじまりの街", icon: <Home size={18} /> }, // ホーム・今日・手帳
          ].map((t) => {
            const badge = t.id === "town" ? getTodayReviewItems().length : 0;
            const on = t.id === "town" ? TOWN_OF_TAB[tab] === "home" : tab === "map" || (!!TOWN_OF_TAB[tab] && TOWN_OF_TAB[tab] !== "home");
            const go = () => { setTab(t.id === "town" ? "home" : "map"); window.scrollTo(0, 0); };
            return (
              <button key={t.id} onClick={go} className="jp flex flex-col items-center gap-0.5 py-2 transition relative"
                style={on ? (classic ? { ...CL.rowOn, color: "#ffffff" } : isWhite ? { ...THEME_PAL.white.rowOn, color: "#22335c" } : { background: "var(--sky-deep)", color: "var(--paper)" }) : { background: "transparent", color: "var(--ink)" }}>
                {t.icon}
                <span className="text-[10px] md:text-[11px]" style={{ whiteSpace: "nowrap", letterSpacing: t.label.length > 4 ? "-0.06em" : undefined }}>{t.label}</span>
                {badge > 0 && (
                  <span className="absolute top-1 right-2 pixel text-[9px] px-1 min-w-[16px] text-center" style={{ background: "var(--brick)", color: "var(--paper)", borderRadius: "2px", lineHeight: "14px" }}>{badge}</span>
                )}
              </button>
            );
          })}
        </div>
      </nav>

      {floatXp.map((f) => (
        <div key={f.id} className="float-xp pixel fixed left-1/2 top-1/3 z-50 text-2xl md:text-3xl pointer-events-none" style={{ color: "var(--sky-deep)", textShadow: "2px 2px 0 var(--paper)", textAlign: "center" }}>{f.crit && <div className="text-sm" style={{ color: "var(--brick)" }}>💥 会心の一撃！</div>}+{f.amount} EXP!{f.gold ? <div className="text-xs" style={{ color: "var(--gold)" }}>+{f.gold} G</div> : null}</div>
      ))}

      {rpgToast && (
        <div key={rpgToast.id} className="milestone-toast fixed left-1/2 top-20 z-50 pointer-events-none jp text-sm px-3 py-2" style={{ background: "var(--paper)", border: `2px solid ${rpgToast.color || "var(--gold)"}`, color: "var(--ink)", boxShadow: "2px 2px 0 rgba(0,0,0,0.15)", whiteSpace: "nowrap" }}>{rpgToast.text}</div>
      )}

      {lapStamp && !showTitleNow && <LapStampScene key={lapStamp.id} ev={lapStamp} onClose={() => setLapStamp(null)} />}
      {evolution && !showTitleNow && <EvolutionScene key={evolution.id} ev={evolution} onClose={() => { const t = evolution.afterTalk; setEvolution((e) => (e && e.id === evolution.id ? null : e)); if (t) setTalk(t); }} />}
      {loaded && !showTitleNow && !evolution && !talk && ((normRpg(state.rpg).login || {}).last !== todayStr()) && <LoginBonus state={state} onClaim={rpgActions.claimLogin} />}
      {talk && !showTitleNow && !evolution && <StoryTalk key={talk.id} state={state} talk={talk} onClose={() => setTalkQ((q) => q.slice(1))} />}

      {rpgEvent && (
        <div key={rpgEvent.id} className="fixed inset-0 z-50 pointer-events-none flex items-center justify-center">
          <div className="absolute inset-0" style={{ background: "rgba(214,168,78,0.12)" }} />
          <div className="level-up-anim absolute left-1/2 top-1/2 text-center" style={{ transform: "translate(-50%, -50%)" }}>
            <div className="rpg-box p-1 inline-block">
              <div className="rpg-inner-border px-6 py-5 md:px-10 md:py-7" style={{ minWidth: "260px" }}>
                <div className="text-center text-4xl md:text-5xl mb-2" style={{ color: "#d6a84e", textShadow: "0 0 8px rgba(255,215,94,0.9)" }}>{rpgEvent.icon}</div>
                <div className="jp text-base md:text-xl mb-1" style={{ color: "var(--ink)", fontWeight: "bold" }}>{rpgEvent.title}</div>
                {rpgEvent.sub && <div className="jp text-xs" style={{ color: "var(--ink-soft)" }}>{rpgEvent.sub}</div>}
              </div>
            </div>
          </div>
        </div>
      )}

      {showLevelUp && (
        <div className="fixed inset-0 z-50 pointer-events-none flex items-center justify-center">
          <div className="absolute inset-0" style={{ background: "rgba(126,182,214,0.12)" }} />
          <div className="level-up-anim absolute left-1/2 top-1/2 text-center" style={{ transform: "translate(-50%, -50%)" }}>
            <div className="rpg-box p-1 inline-block">
              <div className="rpg-inner-border px-6 py-4 md:px-8 md:py-6">
                <div className="text-center mb-2"><Sparkles size={36} /></div>
                <div className="pixel text-xl md:text-3xl mb-2" style={{ color: "var(--sky-deep)", textShadow: "2px 2px 0 var(--paper)" }}>LEVEL UP!</div>
                <div className="jp text-sm md:text-lg" style={{ color: "var(--ink)" }}>Lv.{showLevelUp.level} <span style={{ color: "var(--gold)" }}>{showLevelUp.title}</span></div>
                {showLevelUp.tierChanged && (
                  <div className="mt-3 pt-3" style={{ borderTop: "1px dashed var(--rule-soft)" }}>
                    <div className="pixel text-sm md:text-base mb-2" style={{ color: "var(--gold)", textShadow: "1px 1px 0 var(--paper)" }}>⚔ 装備が進化した！</div>
                    <div className="equip-anim inline-block">
                      <CharacterDisplay level={showLevelUp.level} job="" icon="" size={90} showAura={true} />
                    </div>
                    <div className="jp text-xs mt-1" style={{ color: "var(--brick)" }}>{getTierLabel(showLevelUp.newTier)}級に到達</div>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {showAchievement && (
        <div className="fixed inset-0 z-50 pointer-events-none flex items-center justify-center">
          <div className="absolute inset-0" style={{ background: "rgba(109,132,84,0.10)" }} />
          <div className="level-up-anim absolute left-1/2 top-1/2 text-center" style={{ transform: "translate(-50%, -50%)" }}>
            <div className="rpg-box p-1 inline-block">
              <div className="rpg-inner-border px-6 py-5 md:px-10 md:py-7" style={{ minWidth: "260px" }}>
                <div className="text-center text-4xl md:text-5xl mb-2">{showAchievement.icon}</div>
                <div className="pixel text-base md:text-xl mb-2" style={{ color: "var(--sky-deep)", textShadow: "1px 1px 0 var(--paper)" }}>⭐ 称号獲得！</div>
                <div className="jp text-base md:text-xl mb-1" style={{ color: "var(--ink)", fontWeight: "bold" }}>{showAchievement.title}</div>
                {showAchievement.job && (<div className="jp text-xs" style={{ color: "var(--ink-soft)" }}>ジョブ: {showAchievement.job}</div>)}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
    </QImageContext.Provider>
  );
}

function applyDefaults(s) {
  let merged = {
    ...INIT, ...s,
    player: { ...INIT.player, ...(s.player || {}) },
    qualifications: s.qualifications || [],
    tasks: s.tasks || [],
    taskPresets: s.taskPresets || [],
    taskClears: s.taskClears || {},
    studyPlans: Array.isArray(s.studyPlans) ? s.studyPlans : [],
    studyLog: (s.studyLog || []).filter((l) => typeof l.minutes === "number" && l.minutes > 0 && l.minutes <= 360),
    folders: (s.folders || []).map((f, i) => ({ ...f, order: typeof f.order === "number" ? f.order : i })),
    sessionResume: s.sessionResume || null,
    srSettings: { ...SR_DEFAULTS, ...(s.srSettings || {}) },
    displaySettings: migrateDisplay({ ...DISPLAY_DEFAULTS, ...(s.displaySettings || {}) }),
    rpg: normRpg(s.rpg),
    questionBanks: (s.questionBanks || []).map((b, i) => ({
      ...b,
      clears: b.clears || 0,
      order: typeof b.order === "number" ? b.order : i,
      folderId: b.folderId || null,
      clearHistory: Array.isArray(b.clearHistory) ? b.clearHistory : [],
      questions: (b.questions || []).map((q) => ({
        ...q,
        marked: typeof q.marked === "boolean" ? q.marked : false,
        q_formats: Array.isArray(q.q_formats) ? q.q_formats : [],
        a_formats: Array.isArray(q.a_formats) ? q.a_formats : [],
        sr_nextReview: q.sr_nextReview || null,   // "YYYY-MM-DD" | null
        sr_interval: q.sr_interval || 0,           // days until next review
        sr_streak: q.sr_streak || 0,               // consecutive correct count
        memo: q.memo || "",                             // 問題メモ
        excluded: q.excluded || false,                    // 習得済み除外フラグ
        clozes: Array.isArray(q.clozes) ? q.clozes.map((c) => ({
          ...c,
          correct: c.correct || 0,
          wrong: c.wrong || 0,
          marked: typeof c.marked === "boolean" ? c.marked : false,
          sr_nextReview: c.sr_nextReview || null,
          sr_interval: c.sr_interval || 0,
          sr_streak: c.sr_streak || 0,
        })) : [],
      })),
    })),
    timer: s.timer || { qualId: null, startMs: null, autoMode: null },
  };
  if (!merged.player.seededProfile) {
    merged.player.achievements = [...SEED_ACHIEVEMENTS, ...(merged.player.achievements || [])];
    merged.player.mainTitleId = "seed-surveyor";
    merged.player.seededProfile = true;
  }
  return merged;
}

// ── データの健康診断：クラウドの保存の上限（1つ1MB）に近い問題集・学習記録、二重登録、空の問題を点検する（読むだけで変えない） ──
const DOC_LIMIT = 1048576;
const byteLen = (v) => { try { return new TextEncoder().encode(JSON.stringify(v)).length; } catch (e) { return JSON.stringify(v).length * 3; } };
const healthCache = new WeakMap();
function healthReport(state) {
  const c = healthCache.get(state.questionBanks);
  if (c && c.main === state.rpg && c.log === state.studyLog) return c.res;
  const { questionBanks, ...mainState } = state;
  const level = (n) => (n >= DOC_LIMIT * 0.9 ? "danger" : n >= DOC_LIMIT * 0.7 ? "warn" : "ok");
  const banks = questionBanks.map((b) => { const n = byteLen(b); return { b, bytes: n, level: level(n) }; }).sort((a, b) => b.bytes - a.bytes);
  const mainBytes = byteLen(mainState);
  const norm = (t) => String(t || "").replace(/\s+/g, "").replace(/[。．.、，,]/g, "");
  const seen = new Map();
  const empties = [];
  questionBanks.forEach((b) => (b.questions || []).forEach((q, i) => {
    if (!String(q.q || "").trim() || !String(q.a || "").trim()) empties.push({ b, i, which: !String(q.q || "").trim() ? "問題文" : "答え" });
    const k = norm(q.q);
    if (k.length < 6) return;
    if (!seen.has(k)) seen.set(k, []);
    seen.get(k).push({ b, i, q });
  }));
  const dups = [...seen.values()].filter((l) => l.length > 1);
  const res = { banks, mainBytes, mainLevel: level(mainBytes), dups, empties, danger: banks.filter((x) => x.level === "danger").length + (level(mainBytes) === "danger" ? 1 : 0) };
  healthCache.set(state.questionBanks, { main: state.rpg, log: state.studyLog, res });
  return res;
}

// ── 学習記録の控え（自動バックアップ）：userdata/{uid}/backups/{日付} に、書出と同じ中身を小分けにして保存 ──
// ・7日ごとに自動（アプリを開いて20秒後）。新しい4回分を残す。読み込みに失敗しているとき（cloudLoadFailed）は取らない
// ・戻すときは「ファイルに書き出す」→ 画面上の「読込」でそのファイルを選ぶ（いつもの読み込みと同じ）
const BACKUP_KEEP = 4;
const BACKUP_CHUNK = 250000; // 1つの保存単位の文字数（日本語でも1MBの上限に収まる大きさ）
const backupCol = (uid) => fbDb.collection("userdata").doc(uid).collection("backups");
async function makeBackup(uid, state) {
  const { questionBanks, ...mainState } = state;
  const date = todayStr();
  const ref = backupCol(uid).doc(date);
  const pieces = [["main", JSON.stringify(mainState)], ...questionBanks.map((b) => [b.id, JSON.stringify(b)])];
  const old = await ref.collection("parts").get();
  for (const d of old.docs) await d.ref.delete();
  let n = 0;
  for (const [k, str] of pieces) for (let i = 0; i * BACKUP_CHUNK < str.length || i === 0; i++) { await ref.collection("parts").doc(`${n++}`).set({ k, i, s: str.slice(i * BACKUP_CHUNK, (i + 1) * BACKUP_CHUNK) }); }
  await ref.set({ createdAt: new Date().toISOString(), banks: questionBanks.map((b) => ({ id: b.id, name: b.name, n: (b.questions || []).length })), nQ: questionBanks.reduce((t, b) => t + (b.questions || []).length, 0), parts: n });
  // 古い控えを片付ける
  const all = (await backupCol(uid).get()).docs.map((d) => d.id).sort().reverse();
  for (const id of all.slice(BACKUP_KEEP)) {
    const r = backupCol(uid).doc(id);
    const ps = await r.collection("parts").get();
    for (const d of ps.docs) await d.ref.delete();
    await r.delete();
  }
  return date;
}

// ── 冒険の記録書：これまでの学び・冒険・鍛錬・仲間を、ページをめくる本の形で見せる ──
function longestStudyStreak(state) {
  const days = [...new Set(state.studyLog.map((l) => l.date).filter(Boolean))].sort();
  let best = 0, cur = 0, prev = null;
  days.forEach((d) => { cur = prev && addDays(prev, 1) === d ? cur + 1 : 1; best = Math.max(best, cur); prev = d; });
  return { best, days: days.length, first: days[0] || null };
}
// StatusTab：src/parts/status.jsx（開いたときに読み込む）
const StatusTab = lazyPart(() => import("./parts/status.jsx"), "StatusTab");

// ============ Home Tab ============
function HomeTab({ state, liveSeconds, setMainTitle, setTab, todayCount, hideBanner = false, dashboard = false }) {
  const today = todayStr();
  const todayMin = state.studyLog.filter((l) => l.date === today).reduce((a, b) => a + b.minutes, 0) + (state.timer.startMs ? liveSeconds / 60 : 0);
  const acquiredQuals = state.qualifications.filter((q) => q.acquired);
  const status = calculateStatus(state);

  return (
    <div className="space-y-4">

      {/* 今日の問題バナー */}
      {hideBanner ? null : todayCount > 0 ? (
        <button onClick={() => setTab("today")} className="w-full text-left" style={{ background: "linear-gradient(135deg, var(--sky-deep), var(--plum))", border: "none", padding: 0 }}>
          <div className="p-3 flex items-center gap-3">
            <div className="text-3xl">📅</div>
            <div className="flex-1">
              <div className="pixel text-sm" style={{ color: "var(--paper)" }}>今日の復習問題</div>
              <div className="pixel text-2xl font-bold" style={{ color: "var(--paper)" }}>{todayCount}<span className="text-base ml-1">問</span></div>
            </div>
            <div className="jp text-xs px-2 py-1" style={{ background: "rgba(255,255,255,0.2)", color: "var(--paper)" }}>タップして開始 →</div>
          </div>
        </button>
      ) : (
        <div className="p-3 flex items-center gap-3" style={{ background: "var(--sky-pale)", border: "1px solid var(--sky-deep)" }}>
          <div className="text-2xl">✅</div>
          <div className="jp text-sm" style={{ color: "var(--sky-deep)" }}>今日の復習は完了！また明日。</div>
        </div>
      )}

      {/* 試験日カウントダウン（新しいホームではダッシュボードに表示） */}
      {!dashboard && state.qualifications.filter((q) => !q.acquired && q.examDate).map((qual) => {
        const days = daysUntil(qual.examDate);
        if (days === null || days < 0) return null;
        const totalQ = state.questionBanks.filter((b) => b.qualId === qual.id).reduce((a, b) => a + b.questions.length, 0);
        const doneQ = state.questionBanks.filter((b) => b.qualId === qual.id).reduce((a, b) => a + b.questions.filter((q) => (q.sr_streak || 0) >= 2).length, 0);
        const perDay = days > 0 && totalQ > doneQ ? Math.ceil((totalQ - doneQ) / days) : 0;
        const urgentColor = days <= 7 ? "var(--brick)" : days <= 30 ? "#c07820" : "var(--sage)";
        return (
          <div key={qual.id} className="p-3" style={{ background: "var(--paper)", border: `2px solid ${urgentColor}` }}>
            <div className="flex justify-between items-start gap-2 flex-wrap">
              <div>
                <div className="jp text-xs mb-0.5" style={{ color: "var(--ink-soft)" }}>{qual.name}</div>
                <div className="pixel text-2xl font-bold" style={{ color: urgentColor }}>あと{days}日</div>
                <div className="jp text-[11px] mt-0.5" style={{ color: "var(--ink-soft)" }}>📅 {qual.examDate}</div>
              </div>
              <div className="text-right">
                <div className="jp text-[10px] mb-0.5" style={{ color: "var(--ink-soft)" }}>定着済み / 全問題</div>
                <div className="pixel text-base" style={{ color: urgentColor }}>{doneQ} / {totalQ}</div>
                {perDay > 0 && <div className="jp text-[10px] mt-0.5" style={{ color: "var(--ink-soft)" }}>1日約<span style={{ color: urgentColor, fontWeight: "bold" }}>{perDay}問</span>ペースで</div>}
              </div>
            </div>
          </div>
        );
      })}

      {!dashboard && <Box title="今日の冒険" icon={<Calendar size={18} />}>
        <div className="grid grid-cols-3 gap-2">
          <Stat label="今日" value={fmtMin(todayMin)} accent="var(--sky-deep)" />
          <Stat label="連続学習" value={`${status.currentStreak}日`} accent="var(--sage)" />
          <Stat label="クエスト" value={state.player.totalCompleted} accent="var(--brick)" />
        </div>
      </Box>}

      {state.qualifications.filter((q) => !q.acquired).length > 0 && (
        <Box title="資格の進捗" icon={<Award size={18} />}>
          <div className="space-y-3">
            {state.qualifications.filter((q) => !q.acquired).map((q) => <QualProgressRow key={q.id} qual={q} state={state} />)}
          </div>
        </Box>
      )}

      {acquiredQuals.length > 0 && (
        <Box title="取得済み資格" icon={<Award size={18} />}>
          <div className="flex flex-wrap gap-2">
            {acquiredQuals.map((q) => (<span key={q.id} className="jp text-xs px-2 py-1" style={{ background: q.color, color: "var(--paper)", border: "1px solid var(--rule)" }}>✓ {q.name}</span>))}
          </div>
        </Box>
      )}
    </div>
  );
}

function QualProgressRow({ qual, state }) {
  const totalMin = state.studyLog.filter((l) => l.qualId === qual.id).reduce((a, b) => a + b.minutes, 0);
  const targetMin = qual.targetHours * 60;
  const pct = targetMin > 0 ? Math.min((totalMin / targetMin) * 100, 100) : 0;
  const days = daysUntil(qual.examDate);
  const remainMin = Math.max(targetMin - totalMin, 0);
  const requiredPerDay = days > 0 ? remainMin / days : 0;
  return (
    <div className="p-2" style={{ border: `1px solid ${qual.color}`, background: "var(--paper)" }}>
      <div className="flex justify-between items-baseline gap-2 mb-1">
        <span className="jp text-sm truncate" style={{ color: "var(--ink)" }}>{qual.name}</span>
        <span className="pixel text-[10px]" style={{ color: qual.color }}>{days !== null ? (days >= 0 ? `あと${days}日` : "試験終了") : "日付未設定"}</span>
      </div>
      <div className="h-2 mb-1 relative" style={{ background: "var(--sky-pale)", border: "1px solid var(--rule-soft)" }}>
        <div className="h-full transition-all" style={{ width: `${pct}%`, background: qual.color }} />
      </div>
      <div className="flex justify-between pixel text-[10px]" style={{ color: "var(--ink-soft)" }}>
        <span>{fmtMin(totalMin)} / {qual.targetHours}h</span>
        {requiredPerDay > 0 && days > 0 && <span>必要: {fmtMin(requiredPerDay)}/日</span>}
      </div>
    </div>
  );
}

// ============ Qualifications Tab ============
function QualTab({ state, addQual, updateQual, deleteQual, acquireQual }) {
  const [name, setName] = useState("");
  const [examDate, setExamDate] = useState("");
  const [targetHours, setTargetHours] = useState("");
  const [editId, setEditId] = useState(null);
  const [world, setWorld] = useState("own"); // 冒険の世界：own＝この資格だけの世界／home＝王都の世界（土地家屋調査士と同じ地図）
  const submit = () => {
    if (!name.trim()) return;
    if (editId) { updateQual(editId, { name: name.trim(), examDate, targetHours: Number(targetHours) || 0, world }); setEditId(null); }
    else { addQual({ name: name.trim(), examDate, targetHours, world }); }
    setName(""); setExamDate(""); setTargetHours(""); setWorld("own");
  };
  const startEdit = (q) => { setEditId(q.id); setName(q.name); setExamDate(q.examDate || ""); setTargetHours(q.targetHours); setWorld(worldOfQual(q).id === "home" ? "home" : "own"); };
  const cancelEdit = () => { setEditId(null); setName(""); setExamDate(""); setTargetHours(""); setWorld("own"); };

  return (
    <div className="space-y-4">
      <Box title={editId ? "資格を編集" : "資格を登録"} icon={<Award size={18} />}>
        <input className="rpg-input mb-2" placeholder="資格名（例: 簿記2級）" value={name} onChange={(e) => setName(e.target.value)} />
        <div className="grid grid-cols-2 gap-2 mb-2">
          <div>
            <label className="jp text-[10px] block mb-1" style={{ color: "var(--ink-soft)" }}>試験日</label>
            <input type="date" className="rpg-input" value={examDate} onChange={(e) => setExamDate(e.target.value)} />
          </div>
          <div>
            <label className="jp text-[10px] block mb-1" style={{ color: "var(--ink-soft)" }}>目標時間（h）</label>
            <input type="number" min="0" className="rpg-input" placeholder="100" value={targetHours} onChange={(e) => setTargetHours(e.target.value)} />
          </div>
        </div>
        <label className="jp text-[10px] block mb-1" style={{ color: "var(--ink-soft)" }}>冒険の世界</label>
        <select className="rpg-input mb-2" value={world} onChange={(e) => setWorld(e.target.value)}>
          <option value="own">この資格だけの世界（地図・物語・魔王城が別になる）</option>
          <option value="home">王都の世界（土地家屋調査士と同じ地図に入れる）</option>
        </select>
        <div className="flex gap-2">
          <button onClick={submit} disabled={!name.trim()} className="jp btn-primary flex-1 py-2 flex items-center justify-center gap-1">
            <Plus size={16} /> {editId ? "更新" : "登録"}
          </button>
          {editId && <button onClick={cancelEdit} className="jp btn-ghost px-4 py-2">キャンセル</button>}
        </div>
      </Box>

      <Box title={`登録済み資格 (${state.qualifications.length})`} icon={<ScrollIcon size={18} />}>
        {state.qualifications.length === 0 ? <p className="jp text-sm text-center py-4" style={{ color: "var(--ink-mute)" }}>まだ資格は登録されていない</p> : (
          <div className="space-y-3">
            {state.qualifications.map((q) => (
              <QualDetailCard key={q.id} qual={q} state={state}
                onEdit={() => startEdit(q)}
                onDelete={() => { if (confirm(`「${q.name}」を削除しますか？関連する学習ログも削除されます。`)) deleteQual(q.id); }}
                onAcquire={() => { if (confirm(`「${q.name}」を取得済みにしますか？\n+${XP_QUAL_ACQUIRE} EXPと称号が贈られます。`)) acquireQual(q); }} />
            ))}
          </div>
        )}
      </Box>
    </div>
  );
}

function QualDetailCard({ qual, state, onEdit, onDelete, onAcquire }) {
  const totalMin = state.studyLog.filter((l) => l.qualId === qual.id).reduce((a, b) => a + b.minutes, 0);
  const targetMin = qual.targetHours * 60;
  const pct = targetMin > 0 ? Math.min((totalMin / targetMin) * 100, 100) : 0;
  const days = daysUntil(qual.examDate);
  const remainMin = Math.max(targetMin - totalMin, 0);
  const requiredPerDay = days > 0 ? remainMin / days : 0;
  const dates = [...new Set(state.studyLog.filter((l) => l.qualId === qual.id).map((l) => l.date))];
  const avgPerDay = dates.length > 0 ? totalMin / dates.length : 0;
  return (
    <div className="p-3" style={{ border: `1px solid ${qual.color}`, background: qual.acquired ? "var(--sky-pale)" : "var(--paper)" }}>
      <div className="flex justify-between items-start mb-2">
        <h3 className="jp text-base flex-1" style={{ color: "var(--ink)" }}>
          {qual.acquired && <span className="text-xs mr-1">✓</span>}{qual.name}
          {qual.acquired && <span className="jp text-[10px] ml-2 px-1" style={{ background: "var(--sage)", color: "var(--paper)" }}>取得済</span>}
        </h3>
        <div className="flex gap-1">
          <button onClick={onEdit} className="p-1" style={{ color: "var(--slate)" }} title="編集"><Pencil size={14} /></button>
          <button onClick={onDelete} className="p-1" style={{ color: "var(--brick)" }} title="削除"><Trash2 size={14} /></button>
        </div>
      </div>
      <div className="h-3 mb-1 relative" style={{ background: "var(--sky-pale)", border: "1px solid var(--rule-soft)" }}>
        <div className="h-full transition-all" style={{ width: `${pct}%`, background: qual.color }} />
      </div>
      <div className="flex justify-between pixel text-[10px] mb-3" style={{ color: "var(--ink-soft)" }}>
        <span>{fmtMin(totalMin)} / {qual.targetHours}h ({pct.toFixed(0)}%)</span>
      </div>
      <div className="grid grid-cols-2 gap-2 text-xs mb-2">
        <Mini label="試験日" value={qual.examDate || "未設定"} />
        <Mini label="残り日数" value={days !== null ? (days >= 0 ? `${days}日` : "終了") : "—"} />
        <Mini label="必要/日" value={days > 0 ? fmtMin(requiredPerDay) : "—"} highlight={days > 0 && requiredPerDay > 0} />
        <Mini label="平均/日" value={avgPerDay > 0 ? fmtMin(avgPerDay) : "—"} />
      </div>
      {!qual.acquired && (
        <button onClick={onAcquire} className="jp btn-success w-full py-1.5 text-sm flex items-center justify-center gap-1">
          <Crown size={14} /> 取得済みにする (+{XP_QUAL_ACQUIRE} EXP + 称号)
        </button>
      )}
    </div>
  );
}

function Mini({ label, value, highlight }) {
  return (
    <div className="p-1.5" style={{ background: "var(--sky-pale)", border: highlight ? "1px solid var(--gold)" : "1px solid var(--rule-soft)" }}>
      <div className="jp text-[10px]" style={{ color: "var(--ink-soft)" }}>{label}</div>
      <div className="jp text-sm" style={{ color: highlight ? "var(--gold)" : "var(--ink)" }}>{value}</div>
    </div>
  );
}

// ============ Tasks Tab ============
function TaskTab({ state, addTask, completeTask, deleteTask, addPreset, deletePreset, updatePreset }) {
  const [mode, setMode] = useState("active");
  const [name, setName] = useState("");
  const [diff, setDiff] = useState("normal");
  const [qualId, setQualId] = useState("");
  const [editPresetId, setEditPresetId] = useState(null);
  const activeQuals = state.qualifications.filter((q) => !q.acquired);
  const addAsTask = () => { if (!name.trim()) return; addTask(name.trim(), diff, qualId || null); setName(""); };
  const saveAsPreset = () => {
    if (!name.trim()) return;
    if (editPresetId) { updatePreset(editPresetId, { name: name.trim(), difficulty: diff, qualId: qualId || null }); setEditPresetId(null); }
    else { addPreset({ name: name.trim(), difficulty: diff, qualId: qualId || null }); }
    setName(""); setDiff("normal"); setQualId("");
  };
  const startEditPreset = (p) => { setEditPresetId(p.id); setName(p.name); setDiff(p.difficulty); setQualId(p.qualId || ""); setMode("preset"); };
  const cancelEdit = () => { setEditPresetId(null); setName(""); setDiff("normal"); setQualId(""); };
  const useFromPreset = (p) => { addTask(p.name, p.difficulty, p.qualId || null, p.id); };

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-1 p-1" style={{ background: "var(--paper)", border: "1px solid var(--rule)" }}>
        <button onClick={() => setMode("active")} className="jp py-2 text-sm transition" style={{ background: mode === "active" ? "var(--sky-deep)" : "transparent", color: mode === "active" ? "var(--paper)" : "var(--ink)" }}>⚔️ クエスト</button>
        <button onClick={() => setMode("preset")} className="jp py-2 text-sm transition" style={{ background: mode === "preset" ? "var(--sky-deep)" : "transparent", color: mode === "preset" ? "var(--paper)" : "var(--ink)" }}>🔖 プリセット ({state.taskPresets.length})</button>
      </div>

      {mode === "active" ? (
        <>
          {state.taskPresets.length > 0 && (
            <Box title="プリセットから追加" icon={<Bookmark size={18} />}>
              <p className="jp text-[11px] mb-2" style={{ color: "var(--ink-soft)" }}>タップでクエストに追加</p>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                {state.taskPresets.map((p) => {
                  const d = DIFFICULTIES[p.difficulty];
                  const qual = state.qualifications.find((q) => q.id === p.qualId);
                  const clears = state.taskClears[p.id] || 0;
                  return (
                    <button key={p.id} onClick={() => useFromPreset(p)} className="jp text-left p-2 transition" style={{ background: "var(--paper)", border: `1px solid ${d.color}` }}>
                      <div className="flex items-center gap-2">
                        <GameIcon ch={d.icon} size={28} />
                        <span className="text-sm flex-1 break-words" style={{ color: "var(--ink)" }}>{p.name}</span>
                        {clears > 0 && <span className="pixel text-[10px] px-1" style={{ background: "var(--brick)", color: "var(--paper)" }}>×{clears}</span>}
                      </div>
                      <div className="flex flex-wrap gap-1 mt-1">
                        <span className="pixel text-[10px]" style={{ color: d.color }}>+{d.xp}EXP</span>
                        {qual && <span className="jp text-[10px] px-1" style={{ border: `1px solid ${qual.color}`, color: qual.color }}>{qual.name}</span>}
                      </div>
                    </button>
                  );
                })}
              </div>
            </Box>
          )}

          <Box title="あたらしいクエスト" icon={<ScrollIcon size={18} />}>
            <input className="rpg-input mb-2" placeholder="例: 数学のドリル 10ページ" value={name} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === "Enter" && addAsTask()} />
            {activeQuals.length > 0 && (
              <select className="rpg-input mb-2" value={qualId} onChange={(e) => setQualId(e.target.value)}>
                <option value="">— 資格に紐付けない —</option>
                {activeQuals.map((q) => <option key={q.id} value={q.id}>{q.name}</option>)}
              </select>
            )}
            <div className="grid grid-cols-2 md:grid-cols-4 gap-2 mb-2">
              {Object.entries(DIFFICULTIES).map(([k, d]) => (
                <button key={k} onClick={() => setDiff(k)} className="jp px-2 py-2 text-xs transition-all" style={{ background: diff === k ? d.color : "var(--paper)", color: diff === k ? "var(--paper)" : d.color, border: `1px solid ${d.color}`, fontWeight: diff === k ? "bold" : "normal" }}>
                  <div className="flex items-center justify-center gap-1"><GameIcon ch={d.icon} size={22} />{d.label}</div>
                  <div className="pixel text-[10px] mt-0.5">+{d.xp} EXP</div>
                </button>
              ))}
            </div>
            <div className="grid grid-cols-2 gap-2">
              <button onClick={addAsTask} disabled={!name.trim()} className="jp btn-primary py-2 flex items-center justify-center gap-1"><Plus size={14} /> 追加</button>
              <button onClick={saveAsPreset} disabled={!name.trim()} className="jp btn-sky py-2 flex items-center justify-center gap-1"><Bookmark size={14} /> プリセット保存</button>
            </div>
          </Box>

          <Box title={`クエスト一覧 (${state.tasks.length})`} icon={<Sword size={18} />}>
            {state.tasks.length === 0 ? (
              <div className="text-center py-6">
                <div className="text-3xl mb-1">📜</div>
                <p className="jp text-sm" style={{ color: "var(--ink-mute)" }}>クエストはまだない<span className="blink">▼</span></p>
              </div>
            ) : (
              <ul className="space-y-2">
                {state.tasks.map((t) => {
                  const d = DIFFICULTIES[t.difficulty];
                  const qual = state.qualifications.find((q) => q.id === t.qualId);
                  const key = t.presetId || `inline:${t.name}`;
                  const clears = state.taskClears[key] || 0;
                  return (
                    <li key={t.id} className="p-2 flex items-center gap-2" style={{ background: "var(--paper)", border: `1px solid ${d.color}` }}>
                      <GameIcon ch={d.icon} size={32} />
                      <div className="flex-1 min-w-0">
                        <div className="jp text-sm break-words" style={{ color: "var(--ink)" }}>
                          {t.name}
                          {clears > 0 && <span className="pixel text-[10px] ml-2 px-1" style={{ background: "var(--brick)", color: "var(--paper)" }}>周回×{clears}</span>}
                        </div>
                        <div className="flex flex-wrap items-center gap-1 mt-0.5">
                          <span className="jp text-[10px] px-1" style={{ background: d.color, color: "var(--paper)" }}>{d.label}</span>
                          <span className="pixel text-[10px]" style={{ color: d.color }}>+{d.xp}EXP</span>
                          {qual && <span className="jp text-[10px] px-1" style={{ border: `1px solid ${qual.color}`, color: qual.color }}>{qual.name}</span>}
                        </div>
                      </div>
                      <button onClick={() => completeTask(t)} title="完了" className="btn-success p-2"><Check size={16} /></button>
                      <button onClick={() => deleteTask(t.id)} title="削除" className="btn-ghost p-1.5" style={{ color: "var(--brick)" }}><Trash2 size={14} /></button>
                    </li>
                  );
                })}
              </ul>
            )}
          </Box>

          <TaskStampBoard state={state} />
        </>
      ) : (
        <>
          <Box title={editPresetId ? "プリセットを編集" : "新規プリセット"} icon={<Bookmark size={18} />}>
            <p className="jp text-[11px] mb-2" style={{ color: "var(--ink-soft)" }}>よく使うタスクをここに保存。</p>
            <input className="rpg-input mb-2" placeholder="例: 過去問 1年分 / 単語帳 10ページ" value={name} onChange={(e) => setName(e.target.value)} />
            {activeQuals.length > 0 && (
              <select className="rpg-input mb-2" value={qualId} onChange={(e) => setQualId(e.target.value)}>
                <option value="">— 資格に紐付けない —</option>
                {activeQuals.map((q) => <option key={q.id} value={q.id}>{q.name}</option>)}
              </select>
            )}
            <div className="grid grid-cols-2 md:grid-cols-4 gap-2 mb-2">
              {Object.entries(DIFFICULTIES).map(([k, d]) => (
                <button key={k} onClick={() => setDiff(k)} className="jp px-2 py-2 text-xs" style={{ background: diff === k ? d.color : "var(--paper)", color: diff === k ? "var(--paper)" : d.color, border: `1px solid ${d.color}`, fontWeight: diff === k ? "bold" : "normal" }}>
                  <div className="flex items-center justify-center gap-1"><GameIcon ch={d.icon} size={22} />{d.label}</div>
                  <div className="pixel text-[10px] mt-0.5">+{d.xp} EXP</div>
                </button>
              ))}
            </div>
            <div className="flex gap-2">
              <button onClick={saveAsPreset} disabled={!name.trim()} className="jp btn-primary flex-1 py-2 flex items-center justify-center gap-1"><Plus size={14} /> {editPresetId ? "更新" : "プリセット保存"}</button>
              {editPresetId && <button onClick={cancelEdit} className="jp btn-ghost px-4 py-2">キャンセル</button>}
            </div>
          </Box>

          <Box title={`プリセット一覧 (${state.taskPresets.length})`} icon={<ScrollIcon size={18} />}>
            {state.taskPresets.length === 0 ? <p className="jp text-sm text-center py-4" style={{ color: "var(--ink-mute)" }}>まだプリセットはない</p> : (
              <ul className="space-y-2">
                {state.taskPresets.map((p) => {
                  const d = DIFFICULTIES[p.difficulty];
                  const qual = state.qualifications.find((q) => q.id === p.qualId);
                  const clears = state.taskClears[p.id] || 0;
                  return (
                    <li key={p.id} className="p-2" style={{ background: "var(--paper)", border: `1px solid ${d.color}` }}>
                      <div className="flex items-center gap-2">
                        <GameIcon ch={d.icon} size={32} />
                        <div className="flex-1 min-w-0">
                          <div className="jp text-sm break-words" style={{ color: "var(--ink)" }}>{p.name}</div>
                          <div className="flex flex-wrap items-center gap-1 mt-0.5">
                            <span className="jp text-[10px] px-1" style={{ background: d.color, color: "var(--paper)" }}>{d.label}</span>
                            <span className="pixel text-[10px]" style={{ color: d.color }}>+{d.xp}EXP</span>
                            {qual && <span className="jp text-[10px] px-1" style={{ border: `1px solid ${qual.color}`, color: qual.color }}>{qual.name}</span>}
                            <span className="pixel text-[10px] px-1" style={{ background: clears > 0 ? "var(--brick)" : "var(--rule-soft)", color: "var(--paper)" }}>周回 {clears}</span>
                          </div>
                        </div>
                        <button onClick={() => useFromPreset(p)} title="クエストに追加" className="btn-sky p-1.5"><Plus size={14} /></button>
                        <button onClick={() => startEditPreset(p)} title="編集" className="btn-ghost p-1.5" style={{ color: "var(--slate)" }}><Pencil size={14} /></button>
                        <button onClick={() => { if (confirm(`プリセット「${p.name}」を削除しますか？`)) deletePreset(p.id); }} title="削除" className="btn-ghost p-1.5" style={{ color: "var(--brick)" }}><Trash2 size={14} /></button>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </Box>
        </>
      )}
    </div>
  );
}

function TaskStampBoard({ state }) {
  const presetEntries = state.taskPresets.map((p) => ({ key: p.id, name: p.name, difficulty: p.difficulty, qualId: p.qualId, clears: state.taskClears[p.id] || 0 }));
  const inlineKeys = Object.keys(state.taskClears).filter((k) => k.startsWith("inline:"));
  const inlineEntries = inlineKeys.map((k) => ({ key: k, name: k.replace("inline:", ""), difficulty: "normal", qualId: null, clears: state.taskClears[k] || 0 }));
  const all = [...presetEntries, ...inlineEntries].filter((e) => e.clears > 0).sort((a, b) => b.clears - a.clears);
  if (all.length === 0) {
    return <Box title="周回スタンプ表" icon={<StarIcon size={18} />}><p className="jp text-sm text-center py-4" style={{ color: "var(--ink-mute)" }}>クエストを完了するとスタンプが押される</p></Box>;
  }
  return (
    <Box title="周回スタンプ表" icon={<StarIcon size={18} />}>
      <p className="jp text-[11px] mb-3" style={{ color: "var(--ink-soft)" }}>各タスクをクリアした回数。10回ごとに金、20回ごとに緑に進化。</p>
      <ul className="space-y-3">{all.map((e) => <StampRow key={e.key} entry={e} state={state} />)}</ul>
    </Box>
  );
}

function StampRow({ entry, state }) {
  const d = DIFFICULTIES[entry.difficulty];
  const qual = state.qualifications.find((q) => q.id === entry.qualId);
  const visible = Math.min(entry.clears, 20);
  const overflow = entry.clears - visible;
  const stampClass = (i) => i < 5 ? "stamp" : i < 10 ? "stamp gold" : "stamp sage";
  return (
    <li className="p-2" style={{ background: "var(--sky-pale)", border: "1px solid var(--rule-soft)" }}>
      <div className="flex items-baseline justify-between gap-2 mb-2">
        <div className="flex items-baseline gap-2 min-w-0">
          <GameIcon ch={d.icon} size={22} />
          <span className="jp text-sm truncate" style={{ color: "var(--ink)" }}>{entry.name}</span>
          {qual && <span className="jp text-[10px] px-1 flex-shrink-0" style={{ border: `1px solid ${qual.color}`, color: qual.color }}>{qual.name}</span>}
        </div>
        <span className="pixel text-xs flex-shrink-0" style={{ color: "var(--brick)" }}>×{entry.clears}</span>
      </div>
      <div className="flex flex-wrap gap-1.5 items-center">
        {Array.from({ length: visible }).map((_, i) => <span key={i} className={stampClass(i)}>✓</span>)}
        {overflow > 0 && <span className="pixel text-xs ml-2" style={{ color: "var(--ink-soft)" }}>+{overflow}</span>}
      </div>
    </li>
  );
}

// ============ Timer Tab ============
// ── 集中タイマー：25分集中（学習時間として記録）→ 5分休憩 をくり返す。集中1回ごとに「集中の結晶」 ──
const FOCUS_MIN = 25, FOCUS_BREAK_MIN = 5;
// 区切りを知らせる音（タイマーとして必要なので、効果音の設定がオフでも鳴らす）。振動できる端末はふるわせる
function focusChime() {
  try {
    const C = window.AudioContext || window.webkitAudioContext;
    if (C) {
      const ac = SFX.ctx || (SFX.ctx = new C());
      if (ac.state === "suspended") ac.resume();
      [784, 988, 1319].forEach((f, i) => { const o = ac.createOscillator(), g = ac.createGain(), t0 = ac.currentTime + i * 0.18; o.type = "triangle"; o.frequency.value = f; g.gain.setValueAtTime(0.12, t0); g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.5); o.connect(g); g.connect(ac.destination); o.start(t0); o.stop(t0 + 0.55); });
    }
    if (navigator.vibrate) navigator.vibrate([200, 100, 200]);
  } catch (e) { /* 音が出せなくてもタイマーは続ける */ }
}
function FocusTimer({ state, actions }) {
  const r = normRpg(state.rpg);
  const fr = r.focusRun || null;
  const [, tick] = useState(0);
  useEffect(() => { if (!fr || fr.phase === "ready") return undefined; const iv = setInterval(() => tick((n) => n + 1), 1000); return () => clearInterval(iv); }, [fr && fr.phase, fr && fr.endAt]);
  const f = r.focus || {};
  const todayN = f.day === todayStr() ? f.n || 0 : 0;
  const phase = fr ? fr.phase : "idle";
  const len = (phase === "break" ? FOCUS_BREAK_MIN : FOCUS_MIN) * 60000;
  const left = fr && fr.endAt ? Math.max(0, fr.endAt - Date.now()) : len;
  const prog = phase === "focus" || phase === "break" ? 1 - left / len : 0;
  const mm = `${Math.floor(left / 60000)}:${String(Math.floor((left % 60000) / 1000)).padStart(2, "0")}`;
  const color = phase === "break" ? "#6d8454" : "#4f8eb3";
  const R = 54, CIRC = 2 * Math.PI * R;
  const pet = getPetInfo(state);
  const msg = phase === "focus" ? "集中しています。通知や他のことは、あとで大丈夫。" : phase === "break" ? "休憩中です。目を閉じたり、のびをしたりしましょう。" : phase === "ready" ? "休憩おわり！ 次の集中をはじめましょう。" : "25分集中して、5分休む。これをくり返すと、集中が長続きします。";
  return (
    <Box title="集中タイマー（25分＋5分休憩）" icon={<Clock size={18} />}>
      <div className="jp flex flex-col items-center gap-2">
        <div style={{ position: "relative", width: 140, height: 140 }}>
          <svg viewBox="0 0 140 140" width="140" height="140" aria-hidden="true">
            <circle cx="70" cy="70" r={R} fill="none" stroke="var(--beige)" strokeWidth="10" />
            <circle cx="70" cy="70" r={R} fill="none" stroke={color} strokeWidth="10" strokeLinecap="round" strokeDasharray={CIRC} strokeDashoffset={CIRC * (1 - prog)} transform="rotate(-90 70 70)" style={{ transition: "stroke-dashoffset .9s linear" }} />
          </svg>
          <div style={{ position: "absolute", inset: 0, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center" }}>
            <div className="text-[10px]" style={{ color, fontWeight: 800 }}>{phase === "focus" ? "集中" : phase === "break" ? "休憩" : phase === "ready" ? "準備OK" : "はじめる前"}</div>
            <div style={{ fontSize: 30, fontWeight: 800, color: "var(--ink)", fontVariantNumeric: "tabular-nums" }}>{phase === "ready" ? `${FOCUS_MIN}:00` : mm}</div>
          </div>
        </div>
        <div className="flex items-center gap-2">
          {pet && pet.type.art && pet.stage > 0 && <PetIcon pet={pet} size={34} />}
          <p className="text-[11px] text-center" style={{ color: "var(--ink-soft)" }}>{msg}</p>
        </div>
        <div className="flex items-center gap-1" aria-label={`今日の集中の結晶 ${todayN}個`}>
          {Array.from({ length: Math.max(4, Math.ceil((todayN + 1) / 4) * 4) }, (_, i) => <span key={i} style={{ width: 16, height: 16, transform: "rotate(45deg)", borderRadius: 3, background: i < todayN ? "linear-gradient(135deg, #bfe3ff, #4f8eb3)" : "var(--beige)", border: `1px solid ${i < todayN ? "#4f8eb3" : "var(--rule-soft)"}`, boxShadow: i < todayN ? "0 0 6px rgba(79,142,179,0.6)" : "none" }} />)}
          <span className="text-[10px] ml-2" style={{ color: "var(--ink-mute)" }}>今日 {todayN}個・これまで {f.total || 0}個</span>
        </div>
        {phase === "idle" || phase === "ready"
          ? <button onClick={actions.start} className="btn-primary w-full py-2.5 flex items-center justify-center gap-1"><Play size={16} /> {phase === "ready" ? "次の集中をはじめる" : "集中をはじめる"}</button>
          : <button onClick={() => { if (confirm(phase === "focus" ? "集中を中断しますか？（ここまでの時間は学習時間として記録されます）" : "休憩をやめて、タイマーを止めますか？")) actions.stop(); }} className="btn-ghost w-full py-2 text-sm">{phase === "focus" ? "中断する" : "タイマーを止める"}</button>}
        {phase === "ready" && <button onClick={actions.stop} className="text-[11px]" style={{ background: "none", border: "none", color: "var(--ink-mute)", textDecoration: "underline", cursor: "pointer" }}>今日はここまでにする</button>}
        <p className="text-[10px] text-center" style={{ color: "var(--ink-mute)" }}>集中1回ごとに 集中の結晶・10G・EXP、4回ごとに星霊石。集中の時間は学習時間として記録されます。ほかの画面に移っても止まりません。</p>
      </div>
    </Box>
  );
}

function TimerTab({ state, liveSeconds, startTimer, stopTimer, cancelTimer, addManualLog, deleteLog, focusActions }) {
  const [pickQual, setPickQual] = useState("");
  const [showManual, setShowManual] = useState(false);
  const active = state.timer.startMs !== null;
  const activeQual = state.qualifications.find((q) => q.id === state.timer.qualId);
  const activeQuals = state.qualifications.filter((q) => !q.acquired);
  return (
    <div className="space-y-4">
      {focusActions && <FocusTimer state={state} actions={focusActions} />}
      <Box title="学習タイマー" icon={<Clock size={18} />}>
        {!active ? (
          <>
            <label className="jp text-xs block mb-1" style={{ color: "var(--ink-soft)" }}>どの資格の勉強？</label>
            <select className="rpg-input mb-3" value={pickQual} onChange={(e) => setPickQual(e.target.value)}>
              <option value="">— 資格なしで計測 —</option>
              {activeQuals.map((q) => <option key={q.id} value={q.id}>{q.name}</option>)}
            </select>
            <button onClick={() => startTimer(pickQual || null)} className="jp btn-success w-full py-3 flex items-center justify-center gap-2"><Play size={18} /> 学習スタート</button>
          </>
        ) : (
          <div className="text-center">
            <div className="jp text-sm mb-2" style={{ color: "var(--slate)" }}>
              学習中: {activeQual ? activeQual.name : "（資格なし）"}
              {state.timer.autoMode === "qa" && <span className="text-[10px] ml-1" style={{ color: "var(--gold)" }}>（問題集連動）</span>}
            </div>
            <div className="pixel my-4 text-3xl md:text-5xl" style={{ color: "var(--sky-deep)", textShadow: "2px 2px 0 var(--paper)" }}>{fmtSec(liveSeconds)}</div>
            <div className="pixel text-xs mb-4" style={{ color: "var(--ink-soft)" }}>+{Math.floor(liveSeconds / 60 * XP_TIMER_PER_MIN)} EXP 獲得予定</div>
            <button onClick={stopTimer} className="jp btn-danger w-full py-3 flex items-center justify-center gap-2 mb-2"><Pause size={18} /> 終了して記録</button>
            <button onClick={() => { if (confirm("タイマーをキャンセルします。\nこの時間は記録されません。よろしいですか？")) cancelTimer(); }} className="jp w-full py-2 flex items-center justify-center gap-2 text-sm" style={{ background: "var(--paper)", border: "1px solid var(--rule-soft)", color: "var(--ink-soft)" }}><XIcon size={14} /> キャンセル（記録しない）</button>
          </div>
        )}
        <div className="jp text-[10px] mt-3 text-center" style={{ color: "var(--ink-mute)" }}>1分につき {XP_TIMER_PER_MIN} EXP ・ 紐付けた資格の進捗時間にも自動加算</div>
      </Box>

      <Box title="手動で時間を記録" icon={<Pencil size={18} />}>
        {!showManual ? (
          <button onClick={() => setShowManual(true)} className="jp btn-sky w-full py-2 flex items-center justify-center gap-1"><Plus size={14} /> 過去の学習時間を入力</button>
        ) : (
          <ManualEntryForm state={state} activeQuals={activeQuals} onCancel={() => setShowManual(false)} onSubmit={(entry) => { addManualLog(entry); setShowManual(false); }} />
        )}
      </Box>

      <Box title="今日の学習ログ" icon={<TrendingUp size={18} />}>
        {(() => {
          const today = todayStr();
          const logs = state.studyLog.map((l, idx) => ({ ...l, _idx: idx })).filter((l) => l.date === today);
          if (logs.length === 0) return <p className="jp text-sm text-center py-2" style={{ color: "var(--ink-mute)" }}>今日の記録はまだ無い</p>;
          return (
            <ul className="space-y-1">
              {logs.map((l) => {
                const q = state.qualifications.find((x) => x.id === l.qualId);
                return (
                  <li key={l._idx} className="flex justify-between items-center px-2 py-1" style={{ background: "var(--sky-pale)", border: "1px solid var(--rule-soft)" }}>
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="text-xs">{l.source === "manual" ? "✎" : "⏱"}</span>
                      <span className="jp text-sm truncate" style={{ color: q?.color || "var(--ink)" }}>{q ? q.name : "—"}</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="pixel text-xs" style={{ color: "var(--sky-deep)" }}>{fmtMin(l.minutes)}</span>
                      <button onClick={() => { if (confirm("この記録を削除しますか？")) deleteLog(l.id || l._idx); }} className="text-xs p-1" style={{ color: "var(--brick)" }} title="削除"><Trash2 size={12} /></button>
                    </div>
                  </li>
                );
              })}
            </ul>
          );
        })()}
      </Box>
    </div>
  );
}

function ManualEntryForm({ state, activeQuals, onCancel, onSubmit }) {
  const [date, setDate] = useState(todayStr());
  const [hours, setHours] = useState("");
  const [minutes, setMinutes] = useState("");
  const [qualId, setQualId] = useState("");
  const totalMin = (Number(hours) || 0) * 60 + (Number(minutes) || 0);
  const valid = totalMin > 0 && date;
  const submit = () => { if (!valid) return; onSubmit({ date, qualId: qualId || null, minutes: totalMin }); };
  return (
    <div>
      <div className="grid grid-cols-1 md:grid-cols-2 gap-2 mb-2">
        <div>
          <label className="jp text-[10px] block mb-1" style={{ color: "var(--ink-soft)" }}>日付</label>
          <input type="date" className="rpg-input" value={date} onChange={(e) => setDate(e.target.value)} max={todayStr()} />
        </div>
        <div>
          <label className="jp text-[10px] block mb-1" style={{ color: "var(--ink-soft)" }}>資格</label>
          <select className="rpg-input" value={qualId} onChange={(e) => setQualId(e.target.value)}>
            <option value="">— 資格なし —</option>
            {activeQuals.map((q) => <option key={q.id} value={q.id}>{q.name}</option>)}
          </select>
        </div>
      </div>
      <label className="jp text-[10px] block mb-1" style={{ color: "var(--ink-soft)" }}>勉強時間</label>
      <div className="grid grid-cols-2 gap-2 mb-3">
        <div className="flex items-center gap-1">
          <input type="number" min="0" className="rpg-input" placeholder="0" value={hours} onChange={(e) => setHours(e.target.value)} />
          <span className="jp text-sm" style={{ color: "var(--ink)" }}>時間</span>
        </div>
        <div className="flex items-center gap-1">
          <input type="number" min="0" max="59" className="rpg-input" placeholder="30" value={minutes} onChange={(e) => setMinutes(e.target.value)} />
          <span className="jp text-sm" style={{ color: "var(--ink)" }}>分</span>
        </div>
      </div>
      {totalMin > 0 && <div className="jp text-[11px] mb-2 text-center" style={{ color: "var(--sky-deep)" }}>合計 {fmtMin(totalMin)} ・ +{Math.floor(totalMin * XP_TIMER_PER_MIN)} EXP</div>}
      <div className="flex gap-2">
        <button onClick={submit} disabled={!valid} className="jp btn-primary flex-1 py-2 flex items-center justify-center gap-1"><Plus size={14} /> 記録する</button>
        <button onClick={onCancel} className="jp btn-ghost px-4 py-2">キャンセル</button>
      </div>
    </div>
  );
}

// ============ Question Bank Tab ============
function MemoTab({ state, addStudyNote, updateStudyNote, deleteStudyNote, addFolder, deleteFolder, renameFolder, reorderFolders }) {
  const folders = (state.folders || []).slice().sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
  const notes = (state.studyNotes || []).slice().sort((a, b) => (b.updatedAt || "").localeCompare(a.updatedAt || ""));

  // フォーム関連
  const [editingId, setEditingId] = useState(null);
  const [title, setTitle] = useState("");
  const [noteContent, setNoteContent] = useState("");
  const [folderSelect, setFolderSelect] = useState(null);
  const [filterFolder, setFilterFolder] = useState("__all__");
  const [expandedId, setExpandedId] = useState(null);

  // フォルダ管理
  const [folderManagerOpen, setFolderManagerOpen] = useState(false);
  const [newFolderName, setNewFolderName] = useState("");
  const [renamingFolderId, setRenamingFolderId] = useState(null);
  const [renamingValue, setRenamingValue] = useState("");

  const resetForm = () => { setEditingId(null); setTitle(""); setNoteContent(""); setFolderSelect(null); };

  const handleSave = () => {
    if (!noteContent.trim() && !title.trim()) return;
    if (editingId) {
      updateStudyNote(editingId, { title, content: noteContent, folderId: folderSelect });
    } else {
      addStudyNote(folderSelect, title, noteContent);
    }
    resetForm();
  };

  // フォルダ単位でテキストエクスポート
  const exportFolder = (folderId) => {
    const folder = folders.find((f) => f.id === folderId);
    const folderName = folder ? folder.name : "未分類";
    const folderNotes = notes.filter((n) => (folderId === null ? !n.folderId : n.folderId === folderId));
    if (folderNotes.length === 0) {
      alert("このフォルダにメモがありません");
      return;
    }
    let text = "📁 " + folderName + " のメモ一覧\n";
    text += "エクスポート日: " + new Date().toLocaleString("ja-JP") + "\n";
    text += "件数: " + folderNotes.length + "件\n";
    text += "\n══════════════════════════════════\n\n";
    folderNotes.forEach((n, i) => {
      text += "【" + (n.title || "(無題)") + "】\n";
      text += "更新: " + (n.updatedAt || n.createdAt || "").substring(0, 10) + "\n\n";
      text += (n.content || "") + "\n";
      if (i < folderNotes.length - 1) text += "\n══════════════════════════════════\n\n";
    });
    const blob = new Blob([text], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    const safeName = folderName.replace(/[\/:*?"<>|]/g, "_");
    a.download = "メモ_" + safeName + "_" + new Date().toISOString().substring(0, 10) + ".txt";
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  // 全フォルダのメモを一括エクスポート
  const exportAll = () => {
    if (notes.length === 0) {
      alert("メモがありません");
      return;
    }
    let text = "📁 全メモ一覧\n";
    text += "エクスポート日: " + new Date().toLocaleString("ja-JP") + "\n";
    text += "件数: " + notes.length + "件\n";
    text += "\n══════════════════════════════════\n";
    // フォルダごとにグループ化
    const groups = [...folders, { id: null, name: "未分類" }];
    groups.forEach((g) => {
      const gNotes = notes.filter((n) => (g.id === null ? !n.folderId : n.folderId === g.id));
      if (gNotes.length === 0) return;
      text += "\n■ フォルダ: " + g.name + " (" + gNotes.length + "件)\n";
      text += "──────────────────────────────────\n\n";
      gNotes.forEach((n, i) => {
        text += "【" + (n.title || "(無題)") + "】\n";
        text += "更新: " + (n.updatedAt || n.createdAt || "").substring(0, 10) + "\n\n";
        text += (n.content || "") + "\n";
        if (i < gNotes.length - 1) text += "\n─────\n\n";
      });
      text += "\n══════════════════════════════════\n";
    });
    const blob = new Blob([text], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "全メモ_" + new Date().toISOString().substring(0, 10) + ".txt";
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  // フィルタ適用
  const filteredNotes = notes.filter((n) => {
    if (filterFolder === "__all__") return true;
    if (filterFolder === "__none__") return !n.folderId;
    return n.folderId === filterFolder;
  });

  return (
    <div className="space-y-3">
      {/* ── フォルダ管理パネル ── */}
      <Box title="フォルダ管理" icon={<FolderIcon size={18} />}>
        <button onClick={() => setFolderManagerOpen(!folderManagerOpen)} className="jp text-xs flex items-center gap-1" style={{ background: "none", border: "1px solid var(--rule)", padding: "4px 8px", color: "var(--ink-soft)" }}>
          {folderManagerOpen ? "▼ 閉じる" : "▶ フォルダを管理"} ({folders.length})
        </button>
        {folderManagerOpen && (
          <div className="mt-2 space-y-2">
            <div className="flex gap-1">
              <input className="rpg-input flex-1 text-sm" value={newFolderName} onChange={(e) => setNewFolderName(e.target.value)} placeholder="新規フォルダ名" />
              <button onClick={() => { if (newFolderName.trim()) { addFolder(newFolderName.trim()); setNewFolderName(""); } }} className="jp btn-primary px-3 text-xs">＋追加</button>
            </div>
            <ul className="space-y-1">
              {folders.map((f) => (
                <li key={f.id} className="flex items-center gap-2 p-2" style={{ background: "var(--paper)", border: "1px solid var(--rule-soft)" }}>
                  {renamingFolderId === f.id ? (
                    <>
                      <input className="rpg-input flex-1 text-sm" value={renamingValue} onChange={(e) => setRenamingValue(e.target.value)} autoFocus />
                      <button onClick={() => { if (renamingValue.trim()) { renameFolder(f.id, renamingValue.trim()); setRenamingFolderId(null); } }} className="jp btn-primary px-2 py-0.5 text-[10px]">💾</button>
                      <button onClick={() => setRenamingFolderId(null)} className="jp btn-ghost px-2 py-0.5 text-[10px]">✕</button>
                    </>
                  ) : (
                    <>
                      <span className="jp text-sm flex-1">{f.name}</span>
                      <span className="pixel text-[10px]" style={{ color: "var(--ink-mute)" }}>{notes.filter((n) => n.folderId === f.id).length}件</span>
                      <div className="flex flex-col gap-0.5">
                        <button onClick={() => { const ids = folders.map((x) => x.id); const i = ids.indexOf(f.id); if (i <= 0) return; [ids[i - 1], ids[i]] = [ids[i], ids[i - 1]]; reorderFolders(ids); }} className="jp text-[10px] px-1 leading-none" style={{ color: folders.indexOf(f) === 0 ? "var(--ink-mute)" : "var(--ink)", border: "1px solid var(--rule-soft)" }}>▲</button>
                        <button onClick={() => { const ids = folders.map((x) => x.id); const i = ids.indexOf(f.id); if (i >= ids.length - 1) return; [ids[i], ids[i + 1]] = [ids[i + 1], ids[i]]; reorderFolders(ids); }} className="jp text-[10px] px-1 leading-none" style={{ color: folders.indexOf(f) === folders.length - 1 ? "var(--ink-mute)" : "var(--ink)", border: "1px solid var(--rule-soft)" }}>▼</button>
                      </div>
                      <button onClick={() => exportFolder(f.id)} className="jp text-[10px] px-1.5 py-0.5" style={{ background: "var(--sky-deep)", color: "var(--paper)" }} title="このフォルダのメモをエクスポート">📥</button>
                      <button onClick={() => { setRenamingFolderId(f.id); setRenamingValue(f.name); }} className="jp text-[10px] px-1.5 py-0.5" style={{ color: "var(--sky-deep)", border: "1px solid var(--sky-deep)" }} title="フォルダ名を編集">✏ 名前</button>
                      <button onClick={() => { if (confirm("フォルダ「" + f.name + "」を削除しますか？\n中のメモ・問題集は「未分類」に移動されます。")) deleteFolder(f.id); }} style={{ color: "var(--brick)" }} title="フォルダを削除"><Trash2 size={13} /></button>
                    </>
                  )}
                </li>
              ))}
            </ul>
            {/* 未分類のメモがある場合のエクスポート */}
            {notes.filter((n) => !n.folderId).length > 0 && (
              <div className="flex items-center gap-2 p-2" style={{ background: "var(--rule-soft)", border: "1px solid var(--rule-soft)" }}>
                <span className="jp text-sm flex-1">📂 未分類</span>
                <span className="pixel text-[10px]" style={{ color: "var(--ink-mute)" }}>{notes.filter((n) => !n.folderId).length}件</span>
                <button onClick={() => exportFolder(null)} className="jp text-[10px] px-1.5 py-0.5" style={{ background: "var(--sky-deep)", color: "var(--paper)" }} title="未分類のメモをエクスポート">📥</button>
              </div>
            )}
          </div>
        )}
      </Box>

      {/* ── メモ作成・編集フォーム ── */}
      <Box title={editingId ? "メモを編集" : "新規メモ"} icon={<Bookmark size={18} />}>
        <input className="rpg-input w-full text-sm mb-2" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="タイトル（任意）" />
        <textarea className="rpg-input w-full text-sm mb-2" rows={5} value={noteContent} onChange={(e) => setNoteContent(e.target.value)} placeholder="メモを入力..." style={{ resize: "vertical" }} />
        <div className="flex gap-1 items-center mb-2 flex-wrap">
          <label className="jp text-[10px]" style={{ color: "var(--ink-soft)" }}>📁 保存先:</label>
          <select className="rpg-input text-xs py-0.5 flex-1 min-w-0" value={folderSelect || ""} onChange={(e) => setFolderSelect(e.target.value || null)}>
            <option value="">（未分類）</option>
            {folders.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}
          </select>
        </div>
        <div className="flex gap-1">
          <button onClick={handleSave} className="jp btn-primary flex-1 py-1 text-xs" disabled={!noteContent.trim() && !title.trim()}>💾 {editingId ? "更新" : "保存"}</button>
          {editingId && <button onClick={resetForm} className="jp btn-ghost px-3 py-1 text-xs">キャンセル</button>}
        </div>
      </Box>

      {/* ── メモ一覧 ── */}
      <Box title="メモ一覧" icon={<Bookmark size={18} />}>
        <div className="flex gap-1 items-center mb-2 flex-wrap">
          <label className="jp text-[10px]" style={{ color: "var(--ink-soft)" }}>表示:</label>
          <select className="rpg-input text-xs py-0.5 flex-1 min-w-0" value={filterFolder} onChange={(e) => setFilterFolder(e.target.value)}>
            <option value="__all__">すべて</option>
            <option value="__none__">（未分類）のみ</option>
            {folders.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}
          </select>

        </div>
        {filteredNotes.length === 0 ? (
          <p className="jp text-sm text-center py-4" style={{ color: "var(--ink-mute)" }}>メモがありません</p>
        ) : (
          <ul className="space-y-1">
            {filteredNotes.map((n) => {
              const folder = folders.find((f) => f.id === n.folderId);
              const isExpanded = expandedId === n.id;
              return (
                <li key={n.id} className="p-2" style={{ background: "var(--sky-pale)", border: "1px solid var(--rule-soft)" }}>
                  <button onClick={() => setExpandedId(isExpanded ? null : n.id)} className="w-full text-left" style={{ background: "none", border: "none", padding: 0 }}>
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex-1 min-w-0">
                        <div className="jp text-sm font-bold" style={{ color: "var(--ink)" }}>{n.title || "(無題)"}</div>
                        {!isExpanded && <div className="jp text-[11px] truncate" style={{ color: "var(--ink-soft)" }}>{(n.content || "").substring(0, 80)}</div>}
                      </div>
                      <span style={{ color: "var(--ink-mute)", fontSize: "10px" }}>{isExpanded ? "▼" : "▶"}</span>
                    </div>
                    <div className="flex items-center gap-2 mt-1">
                      <span className="pixel text-[9px] px-1" style={{ background: folder ? "var(--gold)" : "var(--rule-soft)", color: folder ? "var(--paper)" : "var(--ink-mute)" }}>📁 {folder ? folder.name : "未分類"}</span>
                      <span className="pixel text-[9px]" style={{ color: "var(--ink-mute)" }}>{(n.updatedAt || n.createdAt || "").substring(0, 10)}</span>
                    </div>
                  </button>
                  {isExpanded && (
                    <div className="mt-2">
                      <div className="jp text-sm whitespace-pre-wrap p-2" style={{ background: "var(--paper)", border: "1px solid var(--rule-soft)", color: "var(--ink)" }}>{n.content}</div>
                      <div className="flex gap-1 mt-1">
                        <button onClick={() => { setEditingId(n.id); setTitle(n.title || ""); setNoteContent(n.content || ""); setFolderSelect(n.folderId || null); window.scrollTo({ top: 0, behavior: "smooth" }); }} className="jp btn-info flex-1 py-1 text-xs">✏ 編集</button>
                        <button onClick={() => { if (confirm("このメモを削除しますか？")) { deleteStudyNote(n.id); setExpandedId(null); } }} className="jp px-3 py-1 text-xs" style={{ background: "var(--brick)", color: "var(--paper)" }}>🗑 削除</button>
                      </div>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </Box>
    </div>
  );
}
// QBankTab：src/parts/qbank.jsx（開いたときに読み込む）
const QBankTab = lazyPart(() => import("./parts/qbank.jsx"), "QBankTab");

function ConfigToggle({ label, sub, value, onChange }) {
  return (
    <button onClick={() => onChange(!value)} className="w-full flex items-center gap-3 p-2 text-left transition" style={{ background: value ? "var(--sky-pale)" : "var(--paper)", border: `1px solid ${value ? "var(--sky-deep)" : "var(--rule-soft)"}` }}>
      <div className="w-6 h-6 flex items-center justify-center flex-shrink-0" style={{ background: value ? "var(--sky-deep)" : "var(--paper)", border: "1px solid var(--rule)", color: "var(--paper)" }}>{value && "✓"}</div>
      <div className="flex-1">
        <div className="jp text-sm" style={{ color: "var(--ink)" }}>{label}</div>
        {sub && <div className="jp text-[10px]" style={{ color: "var(--ink-mute)" }}>{sub}</div>}
      </div>
    </button>
  );
}

// ============ Weakness List Panel (弱点リスト) ============
// ============ 問題の画像（スクショ・写真） ============
// 画像は圧縮してから Firestore の userdata/{uid}/images/{画像ID} に1枚ずつ保存する。
// 問題データには { id, side } だけを記録する（side: "q"=問題側 / "a"=答え側）。
// Firebase Storage（有料プラン必須）を使わず、無料のSparkプランのまま動く。
const QImageContext = createContext(null);
const qImageCache = new Map();         // 画像ID → dataURL（同じ画像を何度も読み込まない）
const IMG_MAX_EDGE = 1400;             // 長辺の最大ピクセル
const IMG_MAX_CHARS = 700 * 1024;      // Firestoreの1ドキュメント1MB制限に余裕を持たせた上限

const qImageCol = (uid) => fbDb.collection("userdata").doc(uid).collection("images");

// 画像ファイルを読み込み、縮小・JPEG圧縮して dataURL にする
async function compressImageFile(file) {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error("画像を読み込めませんでした"));
      el.src = url;
    });
    let edge = IMG_MAX_EDGE;
    let quality = 0.82;
    for (let i = 0; i < 10; i++) {
      const scale = Math.min(1, edge / Math.max(img.naturalWidth, img.naturalHeight));
      const w = Math.max(1, Math.round(img.naturalWidth * scale));
      const h = Math.max(1, Math.round(img.naturalHeight * scale));
      const canvas = document.createElement("canvas");
      canvas.width = w; canvas.height = h;
      const ctx = canvas.getContext("2d");
      ctx.fillStyle = "#ffffff";               // 透過PNG（スクショ）が黒くならないよう白で塗る
      ctx.fillRect(0, 0, w, h);
      ctx.drawImage(img, 0, 0, w, h);
      const data = canvas.toDataURL("image/jpeg", quality);
      if (data.length <= IMG_MAX_CHARS) return { data, w, h };
      if (quality > 0.55) quality -= 0.1; else edge = Math.round(edge * 0.8);
    }
    throw new Error("画像が大きすぎて圧縮できませんでした");
  } finally {
    URL.revokeObjectURL(url);
  }
}

// 1枚の画像を読み込んで表示する
function QImageThumb({ userId, id, height, onOpen }) {
  const [src, setSrc] = useState(qImageCache.get(id) || null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (src) return;
    let alive = true;
    qImageCol(userId).doc(id).get().then((d) => {
      if (!alive) return;
      if (d.exists && d.data().data) { qImageCache.set(id, d.data().data); setSrc(d.data().data); }
      else setFailed(true);
    }).catch(() => { if (alive) setFailed(true); });
    return () => { alive = false; };
  }, [userId, id]);
  const box = { height, minWidth: height, border: "1px solid var(--rule-soft)", background: "var(--paper)" };
  if (failed) return <div className="jp text-[10px] flex items-center justify-center px-2" style={{ ...box, color: "var(--ink-mute)" }}>画像なし</div>;
  if (!src) return <div className="jp text-[10px] flex items-center justify-center px-2" style={{ ...box, color: "var(--ink-mute)" }}>読込中…</div>;
  return (
    <button onClick={() => onOpen(id)} className="flex-shrink-0 p-0" style={{ border: "1px solid var(--rule-soft)", background: "var(--paper)", lineHeight: 0 }} title="タップで拡大">
      <img src={src} alt="" style={{ height, width: "auto", maxWidth: "100%", objectFit: "contain", display: "block" }} />
    </button>
  );
}

// 拡大表示（画面全体）
function QImageViewer({ id, onClose, onDelete }) {
  const [zoom, setZoom] = useState(false);
  const src = qImageCache.get(id);
  return createPortal(
    <div onClick={onClose} style={{ position: "fixed", inset: 0, zIndex: 9999, background: "rgba(20,24,32,0.9)", display: "flex", flexDirection: "column" }}>
      <div className="flex items-center justify-between gap-2 p-2" onClick={(e) => e.stopPropagation()}>
        <button onClick={() => setZoom(!zoom)} className="jp text-xs px-2 py-1" style={{ background: "var(--paper)", border: "1px solid var(--rule)", color: "var(--ink)" }}>{zoom ? "🔍 全体表示" : "🔍 拡大表示"}</button>
        <div className="flex gap-2">
          {onDelete && <button onClick={() => onDelete(id)} className="jp text-xs px-2 py-1 btn-danger">🗑 削除</button>}
          <button onClick={onClose} className="jp text-xs px-3 py-1" style={{ background: "var(--paper)", border: "1px solid var(--rule)", color: "var(--ink)" }}>✕ 閉じる</button>
        </div>
      </div>
      <div style={{ flex: 1, overflow: "auto", display: "flex", alignItems: zoom ? "flex-start" : "center", justifyContent: zoom ? "flex-start" : "center", padding: 8 }}>
        {src && <img src={src} alt="" onClick={(e) => e.stopPropagation()} style={zoom ? { maxWidth: "none", width: "auto" } : { maxWidth: "100%", maxHeight: "100%", objectFit: "contain" }} />}
      </div>
    </div>,
    document.body
  );
}

// 問題に付いた画像の表示＋追加（貼り付け・ファイル選択・ドラッグ＆ドロップ）
// side: "q"=問題側 / "a"=答え側 / "all"=両方（一覧画面用）
function QuestionImages({ bankId, question, side, compact = false }) {
  const ctx = useContext(QImageContext);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const [viewId, setViewId] = useState(null);
  const [addSide, setAddSide] = useState(side === "a" ? "a" : "q");
  const fileRef = useRef(null);
  const addFilesRef = useRef(null);

  const list = ((question && question.images) || []).filter((im) => side === "all" || im.side === side);

  const addFiles = async (files) => {
    if (!ctx || !question) return;
    const imgs = Array.from(files || []).filter((f) => f && f.type && f.type.startsWith("image/"));
    if (imgs.length === 0) { setMsg("画像ファイルが見つかりませんでした"); return; }
    setBusy(true); setMsg("");
    let added = 0;
    for (const f of imgs) {
      try {
        const { data, w, h } = await compressImageFile(f);
        const id = uid();
        const write = qImageCol(ctx.uid).doc(id).set({ data, w, h, createdAt: new Date().toISOString() });
        // オフライン時は送信待ちのまま進める（端末に保存され、接続時に自動送信される）
        await Promise.race([write, new Promise((r) => setTimeout(r, 8000))]);
        qImageCache.set(id, data);
        ctx.updateQuestionImages(bankId, question.id, (arr) => [...arr, { id, side: addSide }]);
        added++;
      } catch (e) {
        console.error("Image add error:", e);
        setMsg("追加に失敗しました: " + e.message);
      }
    }
    setBusy(false);
    if (added > 0) { setMsg(`🖼 ${added}枚追加しました`); setOpen(false); }
  };
  addFilesRef.current = addFiles;

  // パネルを開いている間は Ctrl+V（スクショの貼り付け）を受け付ける
  useEffect(() => {
    if (!open) return;
    const onPaste = (e) => {
      const files = Array.from((e.clipboardData && e.clipboardData.files) || []);
      if (files.length > 0) { e.preventDefault(); addFilesRef.current(files); }
    };
    document.addEventListener("paste", onPaste);
    return () => document.removeEventListener("paste", onPaste);
  }, [open]);

  // クリップボードから読み込むボタン（対応ブラウザのみ）
  const pasteFromClipboard = async () => {
    try {
      if (!navigator.clipboard || !navigator.clipboard.read) throw new Error("unsupported");
      const items = await navigator.clipboard.read();
      const files = [];
      for (const it of items) {
        const type = it.types.find((t) => t.startsWith("image/"));
        if (type) { const blob = await it.getType(type); files.push(new File([blob], "paste", { type })); }
      }
      if (files.length === 0) { setMsg("クリップボードに画像がありません"); return; }
      addFiles(files);
    } catch (e) {
      setMsg("このブラウザではボタンから貼り付けできません。Ctrl+V を押してください");
    }
  };

  const removeImage = (id) => {
    if (!ctx || !confirm("この画像を削除しますか？")) return;
    ctx.updateQuestionImages(bankId, question.id, (arr) => arr.filter((im) => im.id !== id));
    qImageCol(ctx.uid).doc(id).delete().catch((e) => console.warn("Image delete:", e));
    qImageCache.delete(id);
    setViewId(null);
  };

  if (!ctx || !question) return null;
  const thumbH = compact ? 56 : 140;
  const addLabel = side === "q" ? "🖼 問題に画像" : side === "a" ? "🖼 答えに画像" : "🖼 画像";

  return (
    <div className="mt-2" onClick={(e) => e.stopPropagation()}>
      {list.length > 0 && (
        <div className="flex flex-wrap gap-2 mb-1">
          {list.map((im) => <QImageThumb key={im.id} userId={ctx.uid} id={im.id} height={thumbH} onOpen={setViewId} />)}
        </div>
      )}
      {!open ? (
        <div className="flex items-center gap-2">
          <button onClick={() => { setOpen(true); setMsg(""); }} className="jp text-[10px] px-1.5 py-0.5" style={{ border: "1px dashed var(--rule-soft)", background: "transparent", color: "var(--ink-mute)" }}>{addLabel}</button>
          {msg && <span className="jp text-[10px]" style={{ color: "var(--sage)" }}>{msg}</span>}
        </div>
      ) : (
        <div
          className="p-2"
          style={{ border: "2px dashed var(--sky-deep)", background: "var(--sky-pale)" }}
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => { e.preventDefault(); addFiles(e.dataTransfer.files); }}
        >
          <div className="flex items-center justify-between mb-2">
            <div className="jp text-xs" style={{ color: "var(--sky-deep)" }}>🖼 画像を追加</div>
            <button onClick={() => setOpen(false)} className="jp text-[10px] px-1.5 py-0.5" style={{ border: "1px solid var(--rule-soft)", background: "var(--paper)", color: "var(--ink-soft)" }}>✕ 閉じる</button>
          </div>
          {side === "all" && (
            <div className="flex gap-1 mb-2">
              {[["q", "問題側に付ける"], ["a", "答え側に付ける"]].map(([k, label]) => (
                <button key={k} onClick={() => setAddSide(k)} className="jp text-[11px] px-2 py-1 flex-1" style={{ background: addSide === k ? "var(--sky-deep)" : "var(--paper)", color: addSide === k ? "var(--paper)" : "var(--ink)", border: "1px solid var(--rule)" }}>{label}</button>
              ))}
            </div>
          )}
          <div className="grid grid-cols-2 gap-2">
            <button disabled={busy} onClick={() => fileRef.current && fileRef.current.click()} className="jp btn-sky py-2 text-xs">📷 写真・ファイル</button>
            <button disabled={busy} onClick={pasteFromClipboard} className="jp btn-ghost py-2 text-xs">📋 貼り付け</button>
          </div>
          <input ref={fileRef} type="file" accept="image/*" multiple style={{ display: "none" }} onChange={(e) => { addFiles(e.target.files); e.target.value = ""; }} />
          <p className="jp text-[10px] mt-2" style={{ color: "var(--ink-mute)" }}>
            {busy ? "⏳ 圧縮して保存しています…" : "PCではスクショを撮って Ctrl+V、または画像をここへドラッグでも追加できます。"}
          </p>
          {msg && <p className="jp text-[10px] mt-1" style={{ color: "var(--brick)" }}>{msg}</p>}
        </div>
      )}
      {viewId && <QImageViewer id={viewId} onClose={() => setViewId(null)} onDelete={removeImage} />}
    </div>
  );
}

// ============ 条文（e-Gov法令データ） ============
// 条文データは scripts/fetch-laws.mjs で public/laws/ に保存したものを読み込む。
// key は scripts/fetch-laws.mjs の LAW_SOURCES とそろえること。
const LAWS = [
  { key: "fudosan-ho",     name: "不動産登記法",   short: "法",       aliases: ["不動産登記法", "不登法", "法"] },
  { key: "fudosan-rei",    name: "不動産登記令",   short: "令",       aliases: ["不動産登記令", "不登令", "令"] },
  { key: "fudosan-kisoku", name: "不動産登記規則", short: "規則",     aliases: ["不動産登記規則", "不登規則", "規則"] },
  { key: "minpo",          name: "民法",           short: "民法",     aliases: ["民法"] },
  { key: "kubun",          name: "区分所有法",     short: "区分所有法", aliases: ["建物の区分所有等に関する法律", "区分所有法", "区分法"] },
  { key: "chosashi",       name: "土地家屋調査士法", short: "調査士法", aliases: ["土地家屋調査士法", "調査士法"] },
  // 第二級陸上特殊無線技士（二陸特）の法規
  { key: "denpa-ho",       name: "電波法",           short: "電波法",   aliases: ["電波法"] },
  { key: "denpa-rei",      name: "電波法施行令",     short: "施行令",   aliases: ["電波法施行令"] },
  { key: "denpa-kisoku",   name: "電波法施行規則",   short: "施行規則", aliases: ["電波法施行規則"] },
  { key: "musen-jujisha",  name: "無線従事者規則",   short: "従事者規則", aliases: ["無線従事者規則", "従事者規則"] },
  { key: "musen-unyo",     name: "無線局運用規則",   short: "運用規則", aliases: ["無線局運用規則", "運用規則"] },
  { key: "musen-setsubi",  name: "無線設備規則",     short: "設備規則", aliases: ["無線設備規則", "設備規則"] },
  { key: "musen-menkyo",   name: "無線局免許手続規則", short: "免許手続規則", aliases: ["無線局免許手続規則", "免許手続規則"] },
];
const LAW_BY_KEY = Object.fromEntries(LAWS.map((l) => [l.key, l]));
// 資格ごとの法令（2026年10月26日）：王都の世界（調査士）と二陸特の法規を分ける
const RADIO_LAW_KEYS = new Set(["denpa-ho", "denpa-rei", "denpa-kisoku", "musen-jujisha", "musen-unyo", "musen-setsubi", "musen-menkyo"]);
// 修練の塔・学習の分析で選べる法令：星詠みの書で資格を選んでいれば、その資格の法令だけ（「すべての資格」なら全部）
function lawsInScope(state) {
  if (!chosenQual(state)) return LAWS;
  const w = curWorld(state);
  if (w.id === "home") return LAWS.filter((l) => !RADIO_LAW_KEYS.has(l.key));
  if (w.preset && w.preset.id === "radio") return LAWS.filter((l) => RADIO_LAW_KEYS.has(l.key));
  // そのほかの資格の世界：その世界の問題集に出てくる法令
  const sc = studyScope(state);
  const used = new Set();
  lawIndex(state).forEach((list, k) => { if (list.some(({ b }) => sc.inScope(b))) used.add(k.split(":")[0]); });
  return LAWS.filter((l) => used.has(l.key));
}
const LAW_ALIAS_LIST = LAWS.flatMap((l) => l.aliases.map((a) => ({ alias: a, key: l.key }))).sort((a, b) => b.alias.length - a.alias.length);
const SHORT_ALIASES = new Set(["法", "令", "規則"]); // 前に漢字が付くと別の法令（例：命令・手続法）になる略称

const lawDataCache = new Map(); // key → Promise<data | null>
function loadLaw(key) {
  if (!lawDataCache.has(key)) {
    const base = (import.meta.env && import.meta.env.BASE_URL) || "/";
    lawDataCache.set(key, fetch(`${base}laws/${key}.json`).then((r) => (r.ok ? r.json() : null)).catch(() => null));
  }
  return lawDataCache.get(key);
}

// 漢数字 → 数字（条・項・号の番号用）
const KANJI_DIGITS = { "〇": 0, "一": 1, "二": 2, "三": 3, "四": 4, "五": 5, "六": 6, "七": 7, "八": 8, "九": 9 };
function kanjiToNum(s) {
  let total = 0, cur = 0;
  for (const ch of s) {
    if (ch in KANJI_DIGITS) cur = KANJI_DIGITS[ch];
    else if (ch === "十" || ch === "百" || ch === "千") { total += (cur || 1) * (ch === "十" ? 10 : ch === "百" ? 100 : 1000); cur = 0; }
  }
  return total + cur;
}
function normalizeLawText(t) {
  return String(t || "")
    .replace(/[０-９]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xFEE0))
    .replace(/([〇一二三四五六七八九十百千]+)(?=[条項号])/g, (m) => String(kanjiToNum(m)))
    .replace(/(\d+条)の([一二三四五六七八九十]+)/g, (m, a, b) => `${a}の${kanjiToNum(b)}`);
}
const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const LAW_REF_RE = new RegExp(`(${LAW_ALIAS_LIST.map((x) => escapeRe(x.alias)).join("|")})?(?:第?(\\d+)条|(同)条)(?:の(\\d+)(?![つ\\d]))?(?:第?(\\d+)項)?(?:第?(\\d+)号)?`, "g");
const isJaChar = (c) => !!c && /[\u3040-\u30ff\u3400-\u9fff]/.test(c);
const RADIO_LAW_RE = /(\u96fb\u6ce2\u6cd5\u65bd\u884c\u898f\u5247|\u96fb\u6ce2\u6cd5\u65bd\u884c\u4ee4|\u96fb\u6ce2\u6cd5|\u7121\u7dda\u5f93\u4e8b\u8005\u898f\u5247|\u7121\u7dda\u5c40\u904b\u7528\u898f\u5247|\u7121\u7dda\u8a2d\u5099\u898f\u5247|\u7121\u7dda\u5c40\u514d\u8a31\u624b\u7d9a\u898f\u5247)/;

// 文章から「規則35条3号」などの条文の参照を取り出す
function extractLawRefs(texts) {
  const refs = [];
  const seen = new Set();
  let lastLaw = null, lastArt = null;
  // 法令名のない「第1条」は不動産登記法とみなす。ただし電波関係の法令が出てくる文章（二陸特の問題）では、【根拠】に書かれた（なければ最初に出てくる）電波関係の法令とみなす
  const joined = texts.map(normalizeLawText).join(" ");
  const radioM = RADIO_LAW_RE.exec(joined.slice(Math.max(0, joined.indexOf("【根拠】")))) || RADIO_LAW_RE.exec(joined); // 【根拠】に書かれた法令を優先
  const defaultLaw = radioM ? LAW_ALIAS_LIST.find((x) => x.alias === radioM[1]).key : "fudosan-ho";
  for (const raw of texts) {
    const t = normalizeLawText(raw);
    LAW_REF_RE.lastIndex = 0;
    let m;
    while ((m = LAW_REF_RE.exec(t))) {
      const [, alias, artNum, dou, eda, para, item] = m;
      let lawKey = null;
      if (alias) {
        const prev = t[m.index - 1];
        if (SHORT_ALIASES.has(alias) && isJaChar(prev)) continue; // 「命令」「手続法」などは対象外
        lawKey = LAW_ALIAS_LIST.find((x) => x.alias === alias).key;
      } else {
        lawKey = lastLaw || defaultLaw;
      }
      let art;
      if (dou) { if (!lastArt || lawKey !== lastLaw) continue; art = lastArt; }
      else art = artNum + (eda ? `_${eda}` : "");
      lastLaw = lawKey; lastArt = art;
      const id = `${lawKey}:${art}:${para || ""}:${item || ""}`;
      if (seen.has(id)) continue;
      seen.add(id);
      const law = LAW_BY_KEY[lawKey];
      const artLabel = art.includes("_") ? art.replace("_", "条の") : `${art}条`;
      const label = `${law.short}${artLabel}${para ? `${para}項` : ""}${item ? `${item}号` : ""}`;
      refs.push({ law: lawKey, art, para: para || null, item: item || null, label });
    }
  }
  return refs;
}
const sameArticle = (a, b) => a.law === b.law && a.art === b.art;
const tableText = (tb) => (tb || []).flatMap((t) => t.map((r) => r.join(" ")));
const articleFullText = (a) => [a.c, ...(a.p || []).flatMap((p) => [p.s, ...tableText(p.tb), ...(p.i || []).flatMap((it) => [it.t + " " + it.s, ...(it.x || []), ...tableText(it.tb)])])].join(" ");
// 条文の中の表（電波法施行令第3条の操作範囲など。scripts/fetch-laws.mjs が p.tb・item.tb に入れる）
function LawTables({ tb }) {
  if (!tb || !tb.length) return null;
  return tb.map((t, ti) => (
    <div key={ti} className="mt-1" style={{ overflowX: "auto" }}>
      <table className="text-[12px]" style={{ borderCollapse: "collapse", width: "100%" }}>
        <tbody>
          {t.map((r, ri) => (
            <tr key={ri} style={{ background: ri === 0 ? "var(--cream)" : "transparent" }}>
              {r.map((c, ci) => <td key={ci} style={{ border: "1px solid var(--rule-soft)", padding: "3px 5px", verticalAlign: "top", whiteSpace: "pre-line", fontWeight: ri === 0 || (ci === 0 && r.length > 1) ? 700 : 400, minWidth: ci === 0 && r.length > 1 ? 72 : undefined }}>{c}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  ));
}

// 条文の表示（画面全体）
function LawArticleModal({ target, onClose }) {
  const ctx = useContext(QImageContext);
  const [data, setData] = useState(undefined); // undefined=読込中 / null=データなし
  const [cur, setCur] = useState(target);
  const [openQ, setOpenQ] = useState(null);
  const hlRef = useRef(null);
  useEffect(() => { let alive = true; setData(undefined); loadLaw(cur.law).then((d) => { if (alive) setData(d); }); return () => { alive = false; }; }, [cur.law]);
  useEffect(() => { if (hlRef.current && hlRef.current.scrollIntoView) hlRef.current.scrollIntoView({ block: "center" }); }, [data, cur]);
  const law = LAW_BY_KEY[cur.law];
  const arts = (data && data.articles) || [];
  const idx = arts.findIndex((a) => a.n === cur.art);
  const art = idx >= 0 ? arts[idx] : null;
  const go = (d) => { const a = arts[idx + d]; if (a) setCur({ law: cur.law, art: a.n, para: null, item: null }); };
  const hlPara = cur.para || (cur.item ? "1" : null);

  // この条文を引用している問題（一覧は50問まで、解くときは全部から最大30問）
  const allRelated = [];
  if (ctx && ctx.banks) {
    for (const b of ctx.banks) for (const q of b.questions || []) {
      if (extractLawRefs([q.q, q.a]).some((r) => sameArticle(r, cur))) allRelated.push({ bank: b, q });
    }
  }
  const related = allRelated.slice(0, 50);
  const studyList = allRelated.filter((x) => !x.q.excluded);
  const studyThis = () => {
    const items = shuffle(studyList).slice(0, 30).map(({ bank, q }) => ({ bankId: bank.id, bankName: bank.name, year: bank.year || "", qId: q.id }));
    onClose();
    window.dispatchEvent(new CustomEvent("sq-study-items", { detail: items }));
  };

  return createPortal(
    <div onClick={onClose} style={{ position: "fixed", inset: 0, zIndex: 9998, background: "rgba(20,24,32,0.55)", display: "flex", alignItems: "center", justifyContent: "center", padding: 12 }}>
      <div onClick={(e) => e.stopPropagation()} className="rpg-box p-1" style={{ width: "100%", maxWidth: 720, maxHeight: "90vh", display: "flex", flexDirection: "column" }}>
        <div className="rpg-inner-border" style={{ display: "flex", flexDirection: "column", minHeight: 0, flex: 1 }}>
          <div className="flex items-center justify-between gap-2 mb-2">
            <div className="jp text-sm" style={{ color: "var(--ink)" }}>📜 {law ? law.name : ""} {art ? art.t : ""}</div>
            <button onClick={onClose} className="jp text-[10px] px-2 py-1" style={{ border: "1px solid var(--rule)", background: "var(--paper)", color: "var(--ink)" }}>✕ 閉じる</button>
          </div>
          <div style={{ overflowY: "auto", flex: 1, minHeight: 0 }}>
            {data === undefined && <p className="jp text-xs py-4 text-center" style={{ color: "var(--ink-mute)" }}>読み込み中…</p>}
            {data === null && <p className="jp text-xs py-4" style={{ color: "var(--brick)" }}>条文データが見つかりません。PCの作業フォルダで「node scripts/fetch-laws.mjs」を実行してから公開してください。</p>}
            {data && !art && <p className="jp text-xs py-4" style={{ color: "var(--brick)" }}>{law.name}に{cur.art.replace("_", "条の")}{cur.art.includes("_") ? "" : "条"}は見つかりませんでした。</p>}
            {art && (
              <div className="qtext jp text-sm leading-relaxed" style={{ color: "var(--ink)" }}>
                {art.c && <div className="text-xs mb-1" style={{ color: "var(--ink-soft)" }}>{art.c}</div>}
                {art.p.map((p, pi) => {
                  const on = hlPara && String(p.n) === String(hlPara);
                  return (
                    <div key={pi} ref={on && !cur.item ? hlRef : null} className="mb-2 p-1" style={{ background: on && !cur.item ? "var(--hl, #fff3b0)" : "transparent" }}>
                      <span style={{ fontWeight: "bold" }}>{art.p.length > 1 ? `${p.n}　` : ""}</span>{p.s}
                      <LawTables tb={p.tb} />
                      {(p.i || []).map((it, ii) => {
                        const ion = on && cur.item && String(it.n) === String(cur.item);
                        return (
                          <div key={ii} ref={ion ? hlRef : null} className="ml-3 mt-1 p-1" style={{ background: ion ? "var(--hl, #fff3b0)" : "transparent" }}>
                            {it.t}　{it.s}
                            {(it.x || []).map((x, xi) => <div key={xi} className="ml-3">{x}</div>)}
                            <LawTables tb={it.tb} />
                          </div>
                        );
                      })}
                    </div>
                  );
                })}
              </div>
            )}
            {art && (
              <div className="mt-3 pt-2" style={{ borderTop: "1px dashed var(--rule-soft)" }}>
                <div className="flex items-center gap-2 mb-1">
                  <div className="jp text-xs flex-1" style={{ color: "var(--ink-soft)" }}>📚 この条文に関係する問題（{allRelated.length}問）</div>
                  {studyList.length > 0 && <button onClick={studyThis} className="jp btn-primary text-[11px] px-2.5 py-1">この条文の問題を解く（{Math.min(30, studyList.length)}問）</button>}
                </div>
                {related.length === 0 && <p className="jp text-[11px]" style={{ color: "var(--ink-mute)" }}>答えや問題文でこの条文を引用している問題はありません。</p>}
                {related.map(({ bank, q }) => (
                  <button key={bank.id + q.id} onClick={() => setOpenQ(openQ === q.id ? null : q.id)} className="w-full text-left p-1.5 mb-1" style={{ background: "var(--paper)", border: "1px solid var(--rule-soft)" }}>
                    <div className="jp text-[10px]" style={{ color: "var(--ink-mute)" }}>{bank.name}{bank.year ? ` ・ ${bank.year}` : ""}</div>
                    <div className="qtext-list jp text-xs" style={{ color: "var(--ink)" }}>{String(q.q || "").slice(0, openQ === q.id ? 2000 : 70)}{openQ !== q.id && String(q.q || "").length > 70 ? "…" : ""}</div>
                    {openQ === q.id && <div className="qtext-list jp text-xs mt-1 p-1" style={{ background: "var(--sky-pale)", color: "var(--ink)" }}>{q.a}</div>}
                  </button>
                ))}
              </div>
            )}
          </div>
          <div className="flex items-center justify-between gap-2 mt-2">
            <button disabled={idx <= 0} onClick={() => go(-1)} className="jp btn-ghost text-xs px-2 py-1">◀ 前の条</button>
            <span className="jp text-[9px] text-center" style={{ color: "var(--ink-mute)" }}>出典：e-Gov法令検索{data && data.fetchedAt ? `（${data.fetchedAt} 取得）` : ""}</span>
            <button disabled={idx < 0 || idx >= arts.length - 1} onClick={() => go(1)} className="jp btn-ghost text-xs px-2 py-1">次の条 ▶</button>
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
}

// 問題・答えの中の条文を、タップで開けるボタンにして並べる
// 法改正のお知らせ：scripts/fetch-laws.mjs が、条文データを作り直したときに変わった条文を public/laws/changes.json に記録する
let lawChangesPromise = null;
function useLawChanges() {
  const [d, setD] = useState(null);
  useEffect(() => {
    if (!lawChangesPromise) { const base = (import.meta.env && import.meta.env.BASE_URL) || "/"; lawChangesPromise = fetch(`${base}laws/changes.json`).then((r) => (r.ok ? r.json() : null)).catch(() => null); }
    let alive = true; lawChangesPromise.then((x) => { if (alive) setD((x && x.changes) || {}); });
    return () => { alive = false; };
  }, []);
  return d;
}
const lawChangeOf = (changes, q) => { if (!changes || !q) return null; let last = null; refsOfQ(q).forEach((r) => { const d = (changes[r.law] || {})[r.art]; if (d && (!last || d > last.d)) last = { d, r }; }); return last && (!q.lawOk || q.lawOk < last.d) ? last : null; };
// ── 苦手から参考書へ（2026年10月26日）：問題の根拠の条文と、参考書の行の根拠（ref）を突き合わせて、同じ条文を説明している章を探す ──
let sankoIdx = null;
function sankoIndex() {
  if (sankoIdx) return sankoIdx;
  sankoIdx = new Map();
  SANKO_ALL.forEach((S) => (S.chapters || []).forEach((ch) => (ch.rows || []).forEach((row, i) => {
    if (!row.ref) return;
    extractLawRefs([row.ref]).forEach((r) => {
      const k = `${r.law}:${r.art}`;
      if (!sankoIdx.has(k)) sankoIdx.set(k, []);
      const list = sankoIdx.get(k);
      const hit = list.find((x) => x.S.id === S.id && x.ch.id === ch.id);
      if (hit) { if (!hit.rows.includes(i)) hit.rows.push(i); } else list.push({ S, ch, rows: [i] });
    });
  })));
  return sankoIdx;
}
// 問題の条文から、参考書の章（最大 n 個。行の当たりが多い順）
function sankoChaptersFor(refs, n = 2) {
  const idx = sankoIndex();
  const m = new Map();
  refs.forEach((r) => (idx.get(`${r.law}:${r.art}`) || []).forEach((x) => {
    const k = `${x.S.id}:${x.ch.id}`;
    const cur = m.get(k) || { S: x.S, ch: x.ch, rows: [] };
    x.rows.forEach((i) => { if (!cur.rows.includes(i)) cur.rows.push(i); });
    m.set(k, cur);
  }));
  return [...m.values()].sort((a, b) => b.rows.length - a.rows.length).slice(0, n);
}
// 参考書の章をその場で見る小窓（解いている途中でも画面を移らない）。その条文の行に印
function SankoPeek({ hit, onClose }) {
  const { S, ch, rows } = hit;
  return createPortal(
    <div onClick={onClose} style={{ position: "fixed", inset: 0, zIndex: 80, background: "rgba(20,28,50,0.45)", display: "flex", alignItems: "center", justifyContent: "center", padding: 12 }}>
      <div onClick={(e) => e.stopPropagation()} className="jp" style={{ width: "min(720px, 100%)", maxHeight: "85vh", overflowY: "auto", background: "var(--paper)", border: "1.5px solid #b08a3e", borderRadius: 12, padding: 12, boxShadow: "0 12px 30px rgba(20,28,50,0.35)" }}>
        <div className="flex items-start gap-2 mb-1">
          <div className="flex-1">
            <div className="text-[10px]" style={{ color: "var(--ink-mute)" }}>📖 参考書　{S.name}</div>
            <div style={{ fontFamily: "'Shippori Mincho B1', serif", fontWeight: 900, fontSize: 16, color: "var(--ink)" }}>{ch.title}</div>
          </div>
          <button onClick={onClose} className="btn-ghost text-[11px] px-2 py-0.5">とじる</button>
        </div>
        {ch.intro && <p className="text-[11px] mb-2" style={{ color: "var(--ink-soft)", lineHeight: 1.7 }}>{ch.intro}</p>}
        <div style={{ overflowX: "auto" }}>
          <table className="w-full text-[11px]" style={{ borderCollapse: "collapse" }}>
            <thead><tr>{(ch.cols || []).map((c) => <th key={c} className="text-left px-1.5 py-1" style={{ background: "var(--cream)", borderBottom: "1px solid var(--gold)", color: "var(--ink)", whiteSpace: "nowrap" }}>{c}</th>)}</tr></thead>
            <tbody>
              {(ch.rows || []).map((row, i) => (
                <tr key={i} style={{ background: rows.includes(i) ? "rgba(242,193,78,0.22)" : "transparent" }}>
                  {(row.c || []).map((c, k) => <td key={k} className="px-1.5 py-1 align-top" style={{ borderBottom: "1px solid var(--rule-soft)", color: "var(--ink)", fontWeight: rows.includes(i) && k === 0 ? 800 : 400 }}>{c}</td>)}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {ch.tip && <p className="text-[10px] mt-2" style={{ color: "var(--ink-mute)" }}>💡 {ch.tip}</p>}
        <div className="flex gap-2 mt-2">
          <span className="flex-1 text-[10px] self-center" style={{ color: "var(--ink-mute)" }}>黄色の行が、この問題の条文の行です</span>
          <button onClick={() => { onClose(); window.dispatchEvent(new CustomEvent("sq-open-sanko", { detail: { subj: S.id, ch: ch.id } })); }} className="btn-sky text-[11px] px-2 py-1">図書の塔でひらく（隠して覚える・クイズ）</button>
        </div>
      </div>
    </div>,
    document.body
  );
}
function LawRefChips({ q }) {
  const [open, setOpen] = useState(null);
  const [peek, setPeek] = useState(null);
  const changes = useLawChanges();
  if (!q) return null;
  const refs = extractLawRefs([q.q, q.a]);
  if (refs.length === 0) return null;
  const books = sankoChaptersFor(refs);
  const ch = lawChangeOf(changes, q);
  return (
    <div className="flex flex-wrap items-center gap-1 mt-2">
      <span className="jp text-[10px]" style={{ color: "var(--ink-mute)" }}>関連条文</span>
      {refs.map((r) => {
        const changed = changes && (changes[r.law] || {})[r.art];
        return <button key={r.law + r.art + r.para + r.item} onClick={() => setOpen(r)} className="jp text-[11px] px-1.5 py-0.5" style={{ background: "var(--cream)", border: `1px solid ${changed ? "#c9564e" : "var(--gold)"}`, color: "var(--ink)" }}>📜 {r.label}{changed ? " ⚠" : ""}</button>;
      })}
      {ch && (
        <div className="jp w-full text-[11px] mt-1 px-2 py-1" style={{ background: "rgba(201,86,78,0.08)", border: "1px solid #c9564e", borderRadius: 6, color: "var(--ink)" }}>
          ⚠ <b>法改正あり</b>：{ch.r.label.replace(/\d+項.*$/, "")}が {ch.d} に変わっています。問題と答えが今の条文に合っているか、条文を開いて確かめてください。
          <button onClick={() => patchQuestion(q.id, { lawOk: ch.d })} className="ml-1 underline text-[10px]" style={{ background: "none", border: "none", color: "var(--ink-mute)", cursor: "pointer" }}>確かめた</button>
        </div>
      )}
      {books.map((x) => <button key={`${x.S.id}:${x.ch.id}`} onClick={() => setPeek(x)} className="jp text-[11px] px-1.5 py-0.5" style={{ background: "rgba(127,163,216,0.12)", border: "1px solid #7fa3d8", color: "var(--ink)", borderRadius: 4, cursor: "pointer" }}>📖 参考書：{x.ch.title}</button>)}
      {open && <LawArticleModal target={open} onClose={() => setOpen(null)} />}
      {peek && <SankoPeek hit={peek} onClose={() => setPeek(null)} />}
    </div>
  );
}

// 条文・問題の検索パネル（画面上部の「📜 条文」から開く）
function LawSearchPanel({ banks, onClose }) {
  const [lawKey, setLawKey] = useState("all");
  const [query, setQuery] = useState("");
  const [laws, setLaws] = useState({}); // key → data | null
  const [open, setOpen] = useState(null);
  const [openQ, setOpenQ] = useState(null);
  const [view, setView] = useState("law"); // law | q
  const targetKeys = lawKey === "all" ? LAWS.map((l) => l.key) : [lawKey];
  const qn = normalizeLawText(query.trim());

  useEffect(() => {
    if (qn.length === 0) return;
    let alive = true;
    targetKeys.forEach((k) => { if (!(k in laws)) loadLaw(k).then((d) => { if (alive) setLaws((prev) => ({ ...prev, [k]: d })); }); });
    return () => { alive = false; };
  }, [qn, lawKey]);

  // 条文番号での指定（例：規則35条、177条、35条の2、177）
  let direct = null;
  if (qn) {
    const refs = extractLawRefs([/^\d+$/.test(qn) ? `${qn}条` : qn]);
    if (refs.length > 0) {
      const r = refs[0];
      const hasAlias = LAW_ALIAS_LIST.some((x) => qn.startsWith(x.alias));
      direct = hasAlias || lawKey === "all" ? r : { ...r, law: lawKey, label: LAW_BY_KEY[lawKey].short + r.label.replace(/^\D+?(?=\d)/, "") };
    }
  }

  // キーワード検索（2文字以上）
  const lawHits = [];
  const qHits = [];
  if (qn.length >= 2 && !/^\d+$/.test(qn)) {
    for (const k of targetKeys) {
      const d = laws[k];
      if (!d) continue;
      for (const a of d.articles) {
        if (lawHits.length >= 60) break;
        const text = articleFullText(a);
        const i = text.indexOf(qn);
        if (i >= 0) lawHits.push({ law: k, a, snippet: text.slice(Math.max(0, i - 25), i + qn.length + 35), at: Math.min(25, i) });
      }
    }
  }
  if (qn.length >= 2) {
    const ref = direct;
    for (const b of banks || []) for (const q of b.questions || []) {
      if (qHits.length >= 60) break;
      const hitText = (q.q || "").includes(qn) || (q.a || "").includes(qn) || normalizeLawText(q.a).includes(qn);
      const hitRef = ref && extractLawRefs([q.q, q.a]).some((r) => sameArticle(r, ref));
      if (hitText || hitRef) qHits.push({ bank: b, q });
    }
  }
  const loading = qn.length >= 2 && targetKeys.some((k) => !(k in laws));
  const missing = targetKeys.filter((k) => laws[k] === null);

  return (
    <div className="rpg-box mb-4 p-1">
      <div className="rpg-inner-border">
        <div className="flex items-center justify-between mb-2">
          <div className="jp text-sm" style={{ color: "var(--ink)" }}>📜 条文・キーワード検索</div>
          <button onClick={onClose} className="jp text-[10px] px-1.5 py-0.5" style={{ border: "1px solid var(--rule-soft)", background: "var(--paper)", color: "var(--ink-soft)" }}>✕ 閉じる</button>
        </div>
        <div className="flex gap-1 mb-2 flex-wrap">
          {[{ key: "all", short: "すべて" }, ...LAWS].map((l) => (
            <button key={l.key} onClick={() => setLawKey(l.key)} className="jp text-[11px] px-2 py-1" style={{ background: lawKey === l.key ? "var(--sky-deep)" : "var(--paper)", color: lawKey === l.key ? "var(--paper)" : "var(--ink)", border: "1px solid var(--rule)" }}>{l.short}</button>
          ))}
        </div>
        <input className="rpg-input mb-2" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="例：規則35条 ／ 177 ／ 合筆 ／ 表題部所有者" />
        {direct && (
          <button onClick={() => setOpen(direct)} className="jp btn-primary w-full py-2 mb-2 text-sm">📜 {LAW_BY_KEY[direct.law].name} {direct.label.replace(LAW_BY_KEY[direct.law].short, "")} を開く</button>
        )}
        {qn.length >= 2 && (
          <>
            <div className="grid grid-cols-2 gap-1 mb-2">
              <button onClick={() => setView("law")} className="jp text-xs py-1" style={{ background: view === "law" ? "var(--gold)" : "var(--paper)", color: view === "law" ? "var(--paper)" : "var(--ink)", border: "1px solid var(--rule)" }}>条文（{lawHits.length}{lawHits.length >= 60 ? "+" : ""}）</button>
              <button onClick={() => setView("q")} className="jp text-xs py-1" style={{ background: view === "q" ? "var(--gold)" : "var(--paper)", color: view === "q" ? "var(--paper)" : "var(--ink)", border: "1px solid var(--rule)" }}>問題（{qHits.length}{qHits.length >= 60 ? "+" : ""}）</button>
            </div>
            {view === "law" && (
              <div className="space-y-1" style={{ maxHeight: 360, overflowY: "auto" }}>
                {loading && <p className="jp text-[11px]" style={{ color: "var(--ink-mute)" }}>条文を読み込み中…</p>}
                {missing.length > 0 && <p className="jp text-[11px]" style={{ color: "var(--brick)" }}>条文データがありません：{missing.map((k) => LAW_BY_KEY[k].name).join("・")}</p>}
                {lawHits.map(({ law, a, snippet, at }) => (
                  <button key={law + a.n} onClick={() => setOpen({ law, art: a.n, para: null, item: null })} className="w-full text-left p-1.5" style={{ background: "var(--paper)", border: "1px solid var(--rule-soft)" }}>
                    <div className="jp text-[11px]" style={{ color: "var(--sky-deep)" }}>{LAW_BY_KEY[law].name} {a.t}{a.c}</div>
                    <div className="qtext-list jp text-[11px]" style={{ color: "var(--ink-soft)" }}>
                      …{snippet.slice(0, at)}<mark style={{ background: "var(--hl, #fff3b0)" }}>{snippet.slice(at, at + qn.length)}</mark>{snippet.slice(at + qn.length)}…
                    </div>
                  </button>
                ))}
                {!loading && lawHits.length === 0 && missing.length < targetKeys.length && <p className="jp text-[11px]" style={{ color: "var(--ink-mute)" }}>条文に「{qn}」は見つかりませんでした。</p>}
              </div>
            )}
            {view === "q" && (
              <div className="space-y-1" style={{ maxHeight: 360, overflowY: "auto" }}>
                {qHits.length === 0 && <p className="jp text-[11px]" style={{ color: "var(--ink-mute)" }}>該当する問題はありません。</p>}
                {qHits.map(({ bank, q }) => (
                  <button key={bank.id + q.id} onClick={() => setOpenQ(openQ === q.id ? null : q.id)} className="w-full text-left p-1.5" style={{ background: "var(--paper)", border: "1px solid var(--rule-soft)" }}>
                    <div className="jp text-[10px]" style={{ color: "var(--ink-mute)" }}>{bank.name}{bank.year ? ` ・ ${bank.year}` : ""}</div>
                    <div className="qtext-list jp text-xs" style={{ color: "var(--ink)" }}>{openQ === q.id ? q.q : String(q.q || "").slice(0, 70) + (String(q.q || "").length > 70 ? "…" : "")}</div>
                    {openQ === q.id && <div className="qtext-list jp text-xs mt-1 p-1" style={{ background: "var(--sky-pale)", color: "var(--ink)" }}>{q.a}</div>}
                  </button>
                ))}
              </div>
            )}
          </>
        )}
        {qn.length === 1 && !direct && <p className="jp text-[11px]" style={{ color: "var(--ink-mute)" }}>キーワードは2文字以上入力してください</p>}
        <p className="jp text-[10px] mt-2" style={{ color: "var(--ink-mute)" }}>条文番号（例：規則35条、民法177条）で開くか、キーワードで条文と問題をまとめて探せます。出典：e-Gov法令検索</p>
      </div>
      {open && <LawArticleModal target={open} onClose={() => setOpen(null)} />}
    </div>
  );
}

function LapRecordsPanel({ state }) {
  const [expanded, setExpanded] = useState(null);
  const [showAll, setShowAll] = useState(false);
  const fmt = (d) => { const p = String(d || "").split("-"); return p.length === 3 ? `${p[0]}/${Number(p[1])}/${Number(p[2])}` : (d || "-"); };
  const sc = studyScope(state); // 勉強の範囲の世界の問題集だけ
  const rows = state.questionBanks.filter((b) => sc.inScope(b))
    .map((b) => {
      const hist = Array.isArray(b.clearHistory) ? b.clearHistory : [];
      const total = Math.max(b.clears || 0, hist.length);           // 周回数（手動で編集した分も含む）
      return { b, hist, total, before: total - hist.length, last: hist.length ? hist[hist.length - 1] : null };
    })
    .filter((r) => r.total > 0)
    .sort((x, y) => String((y.last && y.last.date) || "").localeCompare(String((x.last && x.last.date) || "")));
  if (rows.length === 0) return null;
  const shown = showAll ? rows : rows.slice(0, 5);
  const accText = (h) => (typeof h.accuracy === "number" ? `${h.accuracy}%` : "-");
  return (
    <Box title="周回の記録" icon={<Award size={18} />}>
      <p className="jp text-[11px] mb-2" style={{ color: "var(--ink-soft)" }}>最近完全制覇した順です。タップすると、各周の日付と正答率を表示します。</p>
      <div className="space-y-1">
        {shown.map(({ b, hist, total, before, last }) => (
          <div key={b.id} style={{ border: "1px solid var(--rule-soft)", background: "var(--paper)" }}>
            <button onClick={() => setExpanded(expanded === b.id ? null : b.id)} className="w-full text-left p-2 flex items-center gap-2" style={{ background: "transparent", border: "none" }}>
              <div className="flex-1 min-w-0">
                <div className="jp text-xs flex items-center gap-1 flex-wrap" style={{ color: "var(--ink)" }}>
                  {b.year && <span className="jp text-[10px] px-1" style={{ background: "var(--gold)", color: "var(--paper)" }}>{b.year}</span>}
                  <span>{b.name}</span>
                </div>
                <div className="jp text-[10px] mt-0.5" style={{ color: "var(--ink-soft)" }}>
                  {last ? `最新：${total}周目 ${fmt(last.date)}` : `${total}周（日付の記録なし）`}
                  {hist.length > 0 && ` ・ 正答率 ${hist.slice(-3).map(accText).join(" → ")}`}
                </div>
              </div>
              <span className="pixel text-[10px] px-1 flex-shrink-0" style={{ background: "var(--brick)", color: "var(--paper)" }}>{total}周</span>
              <span className="jp text-[10px] flex-shrink-0" style={{ color: "var(--ink-mute)" }}>{expanded === b.id ? "▲" : "▼"}</span>
            </button>
            {expanded === b.id && (
              <div className="px-2 pb-2 space-y-1">
                {hist.length === 0 && <p className="jp text-[11px]" style={{ color: "var(--ink-mute)" }}>日付の記録はまだありません（次に完全制覇したときから記録されます）。</p>}
                {hist.map((h, i) => (
                  <div key={i} className="flex items-center justify-between gap-2 jp text-xs px-2 py-1" style={{ background: i % 2 ? "var(--paper)" : "var(--sky-pale)", border: "1px solid var(--rule-soft)" }}>
                    <span style={{ color: "var(--ink)", minWidth: 52 }}>{before + i + 1}周目</span>
                    <span style={{ color: "var(--ink-soft)" }}>{fmt(h.date)}</span>
                    <span style={{ color: "var(--sky-deep)", minWidth: 90, textAlign: "right" }}>正答率 {accText(h)}{h.fast ? <span style={{ color: "var(--ink-mute)", fontSize: 10 }}>　⚡{h.fast}問とばし</span> : null}</span>
                  </div>
                ))}
                {before > 0 && hist.length > 0 && <p className="jp text-[10px]" style={{ color: "var(--ink-mute)" }}>※ 記録を始める前に {before} 周しています</p>}
              </div>
            )}
          </div>
        ))}
      </div>
      {rows.length > 5 && (
        <button onClick={() => setShowAll(!showAll)} className="jp text-[11px] w-full mt-2 py-1" style={{ background: "transparent", border: "1px dashed var(--rule-soft)", color: "var(--ink-soft)" }}>
          {showAll ? "▲ 最近の5件だけ表示" : `▼ すべて表示（${rows.length}件）`}
        </button>
      )}
    </Box>
  );
}

// ============ 冒険（RPG・育成要素） ============
// ゴールド・装備・消費アイテム・ボス戦・実績。データは state.rpg に保存する。
const RARITY = {
  N:   { color: "#8696b0", sell: 30 },
  R:   { color: "#4f8eb3", sell: 150 },
  SR:  { color: "#8a6ca6", sell: 500 },
  SSR: { color: "#b8862c", sell: 1500 },
};
const RPG_ITEMS = [
  // 武器
  { id: "w-staff",     slot: "weapon",    name: "見習いの杖",     icon: "🪄", rarity: "N",   price: 100, fx: { bossDmgPct: 5 } },
  { id: "w-pen",       slot: "weapon",    name: "白銀の羽ペン",   icon: "🖋️", rarity: "N",   price: 150, fx: { critPct: 2 } },
  { id: "w-chain",     slot: "weapon",    name: "測量の鎖剣",     icon: "⛓️", rarity: "R",   price: 600, fx: { bossDmgPct: 15, critPct: 2 } },
  { id: "w-holy",      slot: "weapon",    name: "登記の聖剣",     icon: "🗡️", rarity: "SR",  fx: { bossDmgPct: 30, critPct: 5 } },
  { id: "w-divine",    slot: "weapon",    name: "地籍の神剣",     icon: "⚔️", rarity: "SSR", fx: { bossDmgPct: 50, critPct: 8, xpPct: 10 } },
  // 防具
  { id: "a-robe",      slot: "armor",     name: "布のローブ",     icon: "🥋", rarity: "N",   price: 100, fx: { hpPlus: 10 } },
  { id: "a-vest",      slot: "armor",     name: "調査士の胸当て", icon: "🦺", rarity: "N",   price: 150, fx: { dmgCutPct: 8 } },
  { id: "a-coat",      slot: "armor",     name: "製図士のコート", icon: "🧥", rarity: "R",   price: 600, fx: { hpPlus: 20, dmgCutPct: 10 } },
  { id: "a-border",    slot: "armor",     name: "境界の盾",       icon: "🛡️", rarity: "SR",  fx: { hpPlus: 30, dmgCutPct: 25 } },
  { id: "a-immovable", slot: "armor",     name: "不動の兜",       icon: "🏯", rarity: "SSR", fx: { hpPlus: 50, dmgCutPct: 40 } },
  // アクセサリー
  { id: "x-compass",   slot: "accessory", name: "幸運のコンパス", icon: "🧭", rarity: "N",   price: 200, fx: { critPct: 3 } },
  { id: "x-glasses",   slot: "accessory", name: "学者の砂時計",   icon: "👓", rarity: "R",   price: 700, fx: { xpPct: 10 } },
  { id: "x-level",     slot: "accessory", name: "黄金の天球儀",   icon: "📐", rarity: "SR",  fx: { goldPct: 30, xpPct: 10 } },
  { id: "x-charm",     slot: "accessory", name: "公図の護符",     icon: "🗺️", rarity: "SSR", fx: { xpPct: 20, critPct: 5, goldPct: 20 } },
  // アイテム図鑑の装備（絵は public/art/items/c01〜c12）
  { id: "w-bow",       slot: "weapon",    name: "風翔の弓",       icon: "🏹", rarity: "R",   price: 650, fx: { bossDmgPct: 12, critPct: 4 } },
  { id: "w-tome",      slot: "weapon",    name: "古代の魔導書",   icon: "📖", rarity: "SR",  fx: { bossDmgPct: 20, xpPct: 8 } },
  { id: "w-sky",       slot: "weapon",    name: "蒼天の剣",       icon: "🗡️", rarity: "SR",  fx: { bossDmgPct: 28, critPct: 6 } },
  { id: "w-star",      slot: "weapon",    name: "星詠の杖",       icon: "🪄", rarity: "SSR", fx: { bossDmgPct: 45, xpPct: 12 } },
  { id: "a-uniform",   slot: "armor",     name: "学園の制服",     icon: "👔", rarity: "N",   price: 120, fx: { hpPlus: 8, xpPct: 2 } },
  { id: "a-mantle",    slot: "armor",     name: "精霊のマント",   icon: "🧥", rarity: "R",   price: 650, fx: { hpPlus: 15, dmgCutPct: 12 } },
  { id: "a-dragon",    slot: "armor",     name: "竜鱗の鎧",       icon: "🛡️", rarity: "SR",  fx: { hpPlus: 35, dmgCutPct: 22 } },
  { id: "a-angel",     slot: "armor",     name: "天使のローブ",   icon: "👘", rarity: "SSR", fx: { hpPlus: 45, dmgCutPct: 35, xpPct: 5 } },
  { id: "x-brooch",    slot: "accessory", name: "記憶のブローチ", icon: "⭐", rarity: "N",   price: 180, fx: { xpPct: 5 } },
  { id: "x-bracelet",  slot: "accessory", name: "幸運のブレスレット", icon: "📿", rarity: "R", price: 750, fx: { critPct: 4, goldPct: 10 } },
  { id: "x-pendant",   slot: "accessory", name: "旅人のペンダント", icon: "💠", rarity: "SR", fx: { hpPlus: 15, goldPct: 20 } },
  { id: "x-ring",      slot: "accessory", name: "知の指輪",       icon: "💍", rarity: "SSR", fx: { xpPct: 18, bossDmgPct: 15, critPct: 4 } },
];
const RPG_SLOTS = [
  { id: "weapon", label: "武器" },
  { id: "armor", label: "防具" },
  { id: "accessory", label: "アクセサリー" },
];
const RPG_CONSUMABLES = [
  { id: "potion",     name: "回復薬",         icon: "🧪", price: 50,  desc: "ボス戦でHPを40回復する" },
  { id: "xpBook",     name: "経験値の書",     icon: "📕", price: 300, desc: "30分間、獲得EXPが2倍になる" },
  { id: "restTicket", name: "休息のランタン", icon: "🎫", price: 400, desc: "学習できなかった昨日を、連続学習日数に数える" },
];
const RPG_BOSSES = [
  { id: "slime",  name: "境界のスライム", icon: "🟢", hp: 60,  atk: 12, art: "slimeking" },
  { id: "ghost",  name: "地番の亡霊",     icon: "👻", hp: 90,  atk: 15, art: "ghost" },
  { id: "golem",  name: "分筆ゴーレム",   icon: "🗿", hp: 120, atk: 18, art: "magolem" },
  { id: "dragon", name: "合筆ドラゴン",   icon: "🐉", hp: 160, atk: 22, art: "darkdragon" },
  { id: "shadow", name: "登記官の影",     icon: "🦹", hp: 200, atk: 26, art: "grimoire" },
  { id: "maou",   name: "地籍の魔王",     icon: "👹", hp: 260, atk: 30 },
];
const FX_LABELS = {
  xpPct: (v) => `EXP+${v}%`, critPct: (v) => `会心率+${v}%`, goldPct: (v) => `ゴールド+${v}%`,
  bossDmgPct: (v) => `攻撃+${v}%`, dmgCutPct: (v) => `被ダメージ-${v}%`, hpPlus: (v) => `HP+${v}`,
};
Object.assign(FX_LABELS, {
  dropPct: (v) => `素材ドロップ+${v}%`, comboXp: (v) => `必殺技でEXP+${v}`, forgePct: (v) => `強化成功率+${v}%`, revivePct: (v) => `ふんばり回復+${v}%`,
});
const fxText = (fx) => Object.entries(fx || {}).map(([k, v]) => (FX_LABELS[k] ? FX_LABELS[k](v) : "")).filter(Boolean).join("・");

// ── 素材：魔物を倒すと落とす。欠片は科目ごと、星霊石は手強い魔物、賢者の結晶はコンボの必殺技から ──
const RPG_MATERIALS = [
  { id: "m-chiban", name: "地番の欠片", color: "#7fa3d8", dark: "#34508c", kind: "frag" },
  { id: "m-keiyaku", name: "契約の欠片", color: "#86bd70", dark: "#4f7a3a", kind: "frag" },
  { id: "m-kyoyo", name: "共用の欠片", color: "#a593d8", dark: "#5e4d93", kind: "frag" },
  { id: "m-chokai", name: "懲戒の欠片", color: "#d6b56a", dark: "#8f6f2c", kind: "frag" },
  { id: "m-zahyo", name: "座標の欠片", color: "#6fb8b4", dark: "#2f6f6c", kind: "frag" },
  { id: "m-shoshiki", name: "書式の欠片", color: "#e3908a", dark: "#9a4d47", kind: "frag" },
  { id: "m-meikyu", name: "迷宮の欠片", color: "#a7afc2", dark: "#5b6b8c", kind: "frag" },
  { id: "m-star", name: "星霊石", color: "#c9a6e8", dark: "#6c5a96", kind: "star", desc: "手強い魔物（苦手な問題）を倒すと落とす" },
  { id: "m-sage", name: "賢者の結晶", color: "#f2c14e", dark: "#a8833a", kind: "sage", desc: "10コンボごとの必殺技で手に入る" },
];
const matById = (id) => RPG_MATERIALS.find((m) => m.id === id) || null;
const FRAG_IDS = RPG_MATERIALS.filter((m) => m.kind === "frag").map((m) => m.id);
const fragCount = (mats) => FRAG_IDS.reduce((a, id) => a + Math.max(0, (mats && mats[id]) || 0), 0);
// 欠片を n 個使う（多く持っている種類から順に）。足りなければ null
function takeFrags(mats, n) {
  const m = { ...(mats || {}) };
  if (fragCount(m) < n) return null;
  let left = n;
  while (left > 0) {
    const id = FRAG_IDS.reduce((best, k) => ((m[k] || 0) > (m[best] || 0) ? k : best), FRAG_IDS[0]);
    m[id] = (m[id] || 0) - 1; left--;
  }
  return m;
}
const MAT_PAINTED = { "m-star": "c26", "m-sage": "c17" }; // 星霊石＝スタディストーン、賢者の結晶＝魔鉱石の絵
function MaterialIcon({ id, size = 28 }) {
  const m = matById(id);
  if (!m) return null;
  if (MAT_PAINTED[id]) return <img src={paintedUrl(MAT_PAINTED[id])} alt={m.name} width={size} height={size} style={{ flexShrink: 0, borderRadius: "50%", objectFit: "cover", border: `1.5px solid ${m.dark}`, boxShadow: `0 0 5px ${m.color}` }} />;
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true" style={{ flexShrink: 0, filter: m.kind !== "frag" ? `drop-shadow(0 0 4px ${m.color})` : undefined }}>
      {m.kind === "frag" ? (<>
        <path d="M9 6l11-2 7 10-6 14-13-3-4-10z" fill={m.color} stroke={m.dark} strokeWidth="1.4" strokeLinejoin="round" />
        <path d="M9 6l7 9 11-1M16 15l-8 10M16 15l5 13" fill="none" stroke={m.dark} strokeWidth=".8" opacity=".55" />
        <path d="M11 9l4 5" stroke="#fff" strokeWidth="1.6" strokeLinecap="round" opacity=".75" />
      </>) : m.kind === "star" ? (<>
        <path d="M16 2l3.6 8.4L28 12l-6.4 6 1.8 9L16 22.4 8.6 27l1.8-9L4 12l8.4-1.6z" fill={m.color} stroke={m.dark} strokeWidth="1.4" strokeLinejoin="round" />
        <path d="M16 8l1.8 4.6 4.6.6-3.4 3 1 4.6L16 18.6l-4 2.2 1-4.6-3.4-3 4.6-.6z" fill="#fff" opacity=".45" />
      </>) : (<>
        <path d="M16 2l8 8-3 18H11L8 10z" fill={m.color} stroke={m.dark} strokeWidth="1.4" strokeLinejoin="round" />
        <path d="M8 10h16M16 2v26M12 10l4 18 4-18" fill="none" stroke={m.dark} strokeWidth=".8" opacity=".5" />
        <path d="M11 7l3-3" stroke="#fff" strokeWidth="1.8" strokeLinecap="round" opacity=".85" />
      </>)}
    </svg>
  );
}

// ── スキルツリー：レベルが1上がるごとにスキルポイント1。3つの道に5つずつ、上から順に覚える ──
const SKILL_TREE = [
  { id: "sword", name: "剣の道", sub: "攻撃・会心", color: "#a24a45", nodes: [
    { id: "a1", name: "鋭刃", cost: 1, fx: { critPct: 2 } },
    { id: "a2", name: "魔力の刃", cost: 1, fx: { bossDmgPct: 10 } },
    { id: "a3", name: "連撃の心得", cost: 2, fx: { comboXp: 10 } },
    { id: "a4", name: "会心の極意", cost: 2, fx: { critPct: 3 } },
    { id: "a5", name: "大賢者の審判", cost: 3, fx: { bossDmgPct: 20, critPct: 2 } },
  ] },
  { id: "book", name: "叡智の書", sub: "経験値・素材", color: "#34508c", nodes: [
    { id: "b1", name: "探究心", cost: 1, fx: { xpPct: 3 } },
    { id: "b2", name: "鑑定眼", cost: 1, fx: { dropPct: 25 } },
    { id: "b3", name: "復習の加護", cost: 2, fx: { xpPct: 5 } },
    { id: "b4", name: "錬金術", cost: 2, fx: { forgePct: 10 } },
    { id: "b5", name: "叡智の泉", cost: 3, fx: { xpPct: 10, goldPct: 10 } },
  ] },
  { id: "shield", name: "守護の盾", sub: "HP・守り", color: "#4f8a72", nodes: [
    { id: "c1", name: "鉄の意志", cost: 1, fx: { hpPlus: 15 } },
    { id: "c2", name: "受け流し", cost: 1, fx: { dmgCutPct: 5 } },
    { id: "c3", name: "不屈", cost: 2, fx: { revivePct: 20 } },
    { id: "c4", name: "黄金の守り", cost: 2, fx: { goldPct: 10 } },
    { id: "c5", name: "不動の構え", cost: 3, fx: { hpPlus: 30, dmgCutPct: 10 } },
  ] },
];
const SKILL_RESET_COST = 500;
const skillNodes = SKILL_TREE.flatMap((b) => b.nodes.map((n, i) => ({ ...n, branch: b, idx: i })));
const skillPointsTotal = (state) => Math.max(0, (state.player.level || 1) - 1);
const skillPointsUsed = (r) => (r.skills || []).reduce((a, id) => a + ((skillNodes.find((n) => n.id === id) || {}).cost || 0), 0);

// ── 装備の強化（+1〜+10）：効果は1段階ごとに元の12%ずつ上がる ──
const FORGE_MAX = 10;
const forgedFx = (fx, p) => (p ? Object.fromEntries(Object.entries(fx || {}).map(([k, v]) => [k, Math.round(v * (1 + 0.12 * p) * 10) / 10])) : fx);
// 持ち物1つ（{u, i, p}）を、強化を反映した装備データにする
const rpgInvItem = (v) => { const it = v ? rpgItemById(v.i) : null; if (!it) return null; const p = v.p || 0; return { ...it, plus: p, fx: forgedFx(it.fx, p), label: p ? `${it.name} +${p}` : it.name }; };
function forgeCost(it, p, forgePct = 0) {
  const base = { N: 60, R: 150, SR: 300, SSR: 500 }[it.rarity] || 100;
  return { gold: base * (p + 1), frag: 2 + p * 2, star: p >= 3 ? p - 2 : 0, sage: p >= 7 ? 1 : 0, rate: Math.min(100, Math.max(30, 100 - Math.max(0, p - 2) * 10) + forgePct) };
}

// はじめからやり直す（2026年10月22日）：ゲームの進みだけを消すときに、rpg から消す項目（学習の記録＝記述式・叩き込みのカード・計算の成績・参考書・模試・合格力などは残す）
const GAME_KEYS = ["gold", "goldEarned", "inventory", "consumables", "equipped", "bossWins", "bossLosses", "bossLog", "boosts", "restDays", "crits", "classId", "pet", "materials", "skills", "forgeLog", "daily", "weekly", "dungeon", "regions", "castle", "castleByWorld", "cats", "journey", "sq", "tower", "secBoss", "arcSeen", "conquered", "bonds", "bondSeen", "gacha", "party", "kills", "hl", "hlLog", "hlBest", "hlRec", "endless", "bounty", "errand", "studyGroup", "weekdayDone", "season", "recruit", "classAdv", "runes", "tamed", "tameActive", "brew", "forest", "seasonBoss"];
// parts：{ game：キャラクターと冒険, town：まちづくり, laps：周回の記録 }。学習の記憶（FSRS・回答履歴）には触れない
function resetProgress(s, parts) {
  let rpg = { ...(s.rpg || {}) };
  let out = { ...s };
  if (parts.game) {
    GAME_KEYS.forEach((k) => { delete rpg[k]; });
    rpg.seen = { ...((rpg.seen) || {}), pet: 0 };
    out.player = { ...s.player, level: 1, xp: 0, achievements: [], mainTitleId: null, bestQaStreak: 0 };
  }
  if (parts.town) rpg.town = { stage: 0, xp: 0, v: 2 };
  if (parts.laps) {
    const today = todayStr();
    out.questionBanks = s.questionBanks.map((b) => ({ ...b, clears: 0, clearHistory: [] }));
    out.studyPlans = (s.studyPlans || []).map((p) => (p.finishedAt ? p : { ...p, done: {}, start: today }));
    out.sessionResume = null;
    if (rpg.kjDeck) rpg.kjDeck = { ...rpg.kjDeck, lap: { no: 1, ok: {}, at: [] } };
    if (rpg.calc2) rpg.calc2 = { ...rpg.calc2, past: { ...(rpg.calc2.past || {}), done: {}, lap: 1, lapsAt: [] }, fixed: { ...(rpg.calc2.fixed || {}), done: {}, lap: 1, lapsAt: [] } };
    if (rpg.ronten) rpg.ronten = { lap: 1, done: {}, at: [] };
  }
  out.rpg = rpg;
  return out;
}
function ResetPanel({ uid: userId, onReset }) {
  const [open, setOpen] = useState(false);
  const [parts, setParts] = useState({ game: true, town: true, laps: true });
  const [busy, setBusy] = useState("");
  const items = [["game", "キャラクターと冒険", "レベル・経験値・ゴールド・装備・持ち物・スキル・仲間と絆・ストーリー・試練の塔・ボス・称号"], ["town", "まちづくり", "街を小屋から（街の経験値も0に）"], ["laps", "周回の記録", "問題集の周回数と日付・学習計画の✓（今日から数え直し）・叩き込みと計算の周回"]];
  const go = async () => {
    const names = items.filter(([k]) => parts[k]).map(([, n]) => n).join("・");
    if (!names) return;
    if (!confirm(`「${names}」をリセットして、はじめからやり直します。\n\n先に今の記録の控え（バックアップ）をクラウドに取ります。学習の記憶（復習の予定・回答の履歴）は消えません。\n\nよろしいですか？`)) return;
    if (!confirm("本当にリセットしますか？（控えから戻すことはできます）")) return;
    setBusy("控えを取っています…");
    try { await onReset(parts); setBusy("リセットしました。はじまりの小屋から、新しい冒険を始めましょう！"); }
    catch (e) { setBusy(`控えを取れなかったので、リセットを中止しました：${e.message}`); }
  };
  return (
    <div className="mt-3 pt-3" style={{ borderTop: "1px dashed var(--rule-soft)" }}>
      <button onClick={() => setOpen(!open)} className="jp text-xs w-full text-left" style={{ background: "none", border: "none", cursor: "pointer", color: "var(--brick)", fontWeight: 800 }}>{open ? "▲" : "▼"} 🔄 はじめからやり直す</button>
      {open && (
        <div className="jp space-y-1.5 mt-2">
          <p className="text-[11px]" style={{ color: "var(--ink-soft)", lineHeight: 1.7 }}>選んだものを最初の状態にもどします。先に自動で控え（バックアップ）を取るので、記録の画面の「控え」から戻せます。<b>学習の記憶（復習の予定・正解と不正解の数・回答の履歴）は消えません。</b></p>
          {items.map(([k, n, sub]) => (
            <button key={k} onClick={() => setParts({ ...parts, [k]: !parts[k] })} className="w-full text-left px-2 py-1.5" style={{ borderRadius: 8, border: `1px solid ${parts[k] ? "var(--brick)" : "var(--rule-soft)"}`, background: parts[k] ? "rgba(201,86,78,0.06)" : "var(--paper)", cursor: "pointer", color: "var(--ink)" }}>
              <span className="block text-[12px]" style={{ fontWeight: 800 }}>{parts[k] ? "☑" : "☐"} {n}</span><span className="block text-[10px]" style={{ color: "var(--ink-mute)" }}>{sub}</span>
            </button>
          ))}
          <button onClick={go} disabled={!!busy && busy.startsWith("控えを")} className="w-full py-2 text-xs" style={{ borderRadius: 8, border: "none", background: "var(--brick)", color: "#fff", fontWeight: 800, cursor: "pointer" }}>控えを取ってからリセットする</button>
          {busy && <p className="text-[11px]" style={{ color: "var(--ink)", fontWeight: 700 }}>{busy}</p>}
        </div>
      )}
    </div>
  );
}
const RPG_DEFAULTS = {
  gold: 0, goldEarned: 0, inventory: [], consumables: { potion: 1, xpBook: 0, restTicket: 0 },
  equipped: { weapon: null, armor: null, accessory: null }, bossWins: 0, bossLosses: 0, bossLog: [],
  boosts: { xpUntil: null }, restDays: [], crits: 0,
  classId: null, pet: null, seen: { stars: 0, pet: 0 },
  materials: {}, skills: [], forgeLog: { ok: 0, ng: 0 }, daily: null, storySeen: -1, weekly: null, dungeon: null, regions: {}, castle: { floor: 0 }, cats: {}, journey: { pos: 0, acc: 0, lap: 0, log: [] }, sq: {}, powerLog: [], reportWeek: null, shoshiki: [], login: { count: 0 }, tower: { floor: 0, best: {} }, secBoss: {}, arcSeen: {}, conquered: {}, drill: [], rehearsal: { log: [], cfg: null }, cloze: { log: [], miss: {} }, rival: null, bonds: {}, bondSeen: {}, countdown: null, shinsei: [], pairsOk: {}, season: null, sakuzu: [], jobRank: {},
};
function normRpg(r) {
  const x = { ...RPG_DEFAULTS, ...(r || {}) };
  x.consumables = { ...RPG_DEFAULTS.consumables, ...(x.consumables || {}) };
  x.equipped = { ...RPG_DEFAULTS.equipped, ...(x.equipped || {}) };
  x.boosts = { ...RPG_DEFAULTS.boosts, ...(x.boosts || {}) };
  x.inventory = Array.isArray(x.inventory) ? x.inventory : [];
  x.bossLog = Array.isArray(x.bossLog) ? x.bossLog : [];
  x.restDays = Array.isArray(x.restDays) ? x.restDays : [];
  x.seen = { ...RPG_DEFAULTS.seen, ...(x.seen || {}) };
  x.materials = { ...(x.materials || {}) };
  x.skills = Array.isArray(x.skills) ? x.skills : [];
  x.forgeLog = { ...RPG_DEFAULTS.forgeLog, ...(x.forgeLog || {}) };
  if (typeof x.storySeen !== "number") x.storySeen = -1;
  x.regions = { ...(x.regions || {}) };
  x.castle = { floor: 0, ...(x.castle || {}) };
  x.cats = { ...(x.cats || {}) };
  x.sq = { ...(x.sq || {}) };
  x.tower = { floor: 0, best: {}, ...(x.tower || {}) };
  x.secBoss = { ...(x.secBoss || {}) };
  x.arcSeen = { ...(x.arcSeen || {}) };
  x.conquered = { ...(x.conquered || {}) };
  x.powerLog = Array.isArray(x.powerLog) ? x.powerLog : [];
  x.shoshiki = Array.isArray(x.shoshiki) ? x.shoshiki : [];
  x.drill = Array.isArray(x.drill) ? x.drill : [];
  x.rehearsal = { log: [], cfg: null, ...(x.rehearsal || {}) };
  if (!Array.isArray(x.rehearsal.log)) x.rehearsal.log = [];
  x.cloze = { log: [], miss: {}, ...(x.cloze || {}) };
  x.bonds = { ...(x.bonds || {}) };
  x.shinsei = Array.isArray(x.shinsei) ? x.shinsei : [];
  x.pairsOk = { ...(x.pairsOk || {}) };
  x.sakuzu = Array.isArray(x.sakuzu) ? x.sakuzu : [];
  x.bondSeen = { ...(x.bondSeen || {}) };
  if (!Array.isArray(x.cloze.log)) x.cloze.log = [];
  x.journey = { pos: 0, acc: 0, lap: 0, log: [], ...(x.journey || {}) };
  return x;
}
const rpgItemById = (id) => RPG_ITEMS.find((i) => i.id === id) || null;
const INV_MAX = 300;
function invCap(list, equipped) {
  if (list.length <= INV_MAX) return list;
  const keep = new Set(Object.values(equipped || {}).filter(Boolean));
  let over = list.length - INV_MAX;
  return list.filter((v) => { if (over > 0 && !keep.has(v.u)) { over--; return false; } return true; });
}
// 装備の見た目：武器・防具・アクセサリーの id と、いちばん高いレア度（戦いの顔の光に使う）
const RARITY_RANK = { N: 0, R: 1, SR: 2, SSR: 3 };
function equippedLook(r) {
  const get = (slot) => { const v = r.inventory.find((x) => x.u === r.equipped[slot]); return v ? rpgItemById(v.i) : null; };
  const w = get("weapon"), a = get("armor"), x = get("accessory");
  const best = [w, a, x].filter(Boolean).reduce((m, it) => (RARITY_RANK[it.rarity] > RARITY_RANK[m] ? it.rarity : m), "N");
  return { weapon: w ? w.id : null, armor: a ? a.id : null, accessory: x ? x.id : null, rarity: best === "N" || best === "R" ? null : best };
}
// 戦いの主人公の顔（イラストのまま）：装備のレア度で光り、装備中の武器のしるしを付ける
function GearPortrait({ state, size, img, bgSize, bgPos, ring, anim, children }) {
  const r = normRpg(state.rpg);
  const look = equippedLook(r);
  const wv = r.inventory.find((v) => v.u === r.equipped.weapon);
  const w = wv && rpgItemById(wv.i);
  const glow = look.rarity === "SSR" ? "0 0 0 2px #f2c14e, 0 0 14px 3px rgba(242,193,78,0.75)" : look.rarity === "SR" ? "0 0 0 2px #7fb6ff, 0 0 12px 2px rgba(127,182,255,0.6)" : "0 2px 6px rgba(0,0,0,0.25)";
  return (
    <div style={{ position: "relative", width: size, height: size, flexShrink: 0, borderRadius: "50%", border: `2px solid ${ring}`, boxShadow: glow, backgroundColor: "#e9e4d6", backgroundImage: `url(${img})`, backgroundSize: bgSize, backgroundPosition: bgPos, animation: anim }}>
      {w && <span title={w.name} style={{ position: "absolute", right: -8, bottom: -6, lineHeight: 0 }}><GameIcon ch={w.icon} id={w.id} rarity={w.rarity} size={Math.round(size * 0.46)} /></span>}
      {children}
    </div>
  );
}
// 戦闘力：レベル・HP・攻撃・会心・守り・装備のレア度と強化段階から
const CP_GEAR = { N: 60, R: 150, SR: 320, SSR: 600 };
function combatPower(state) {
  const r = normRpg(state.rpg), b = getRpgBonuses(state);
  const gear = RPG_SLOTS.reduce((t, sl) => { const v = r.inventory.find((x) => x.u === r.equipped[sl.id]); const it = v && rpgItemById(v.i); return it ? t + CP_GEAR[it.rarity] * (1 + (v.p || 0) * 0.2) : t; }, 0);
  return Math.round((state.player.level || 1) * 25 + b.maxHp * 3 + b.bossDmgPct * 12 + b.critPct * 20 + b.dmgCutPct * 15 + b.xpPct * 4 + b.goldPct * 3 + gear);
}
// ── 召喚（ガチャ）：ゴールドで装備を引く。10連は SR 以上が1つ確定、50回 SSR が出なければ次は SSR ──
const GACHA_COST = { 1: 300, 10: 2700 };
const GACHA_RATE = { N: 55, R: 30, SR: 12, SSR: 3 };
const GACHA_PITY = 50;
function gachaRoll(min) {
  const order = ["N", "R", "SR", "SSR"];
  const pool = order.slice(order.indexOf(min || "N"));
  const total = pool.reduce((t, k) => t + GACHA_RATE[k], 0);
  let x = Math.random() * total, rar = pool[0];
  for (const k of pool) { if (x < GACHA_RATE[k]) { rar = k; break; } x -= GACHA_RATE[k]; }
  const items = RPG_ITEMS.filter((i) => i.rarity === rar);
  return items[Math.floor(Math.random() * items.length)].id;
}
const equippedWeaponId = (r) => { const inv = r.inventory.find((v) => v.u === r.equipped.weapon); return inv ? inv.i : null; };
const rpgEquippedItems = (r) => RPG_SLOTS.map((s) => rpgInvItem(r.inventory.find((v) => v.u === r.equipped[s.id]))).filter(Boolean);

// 装備とステータスから、実際の効果を計算する
// 装備のセット効果：同じシリーズの武器・防具・アクセサリーを3つそろえると、ボーナス
const GEAR_SETS = [
  { id: "border", name: "境界の守り手", items: ["w-holy", "a-border", "x-charm"], fx: { bossDmgPct: 15, dmgCutPct: 10 } },
  { id: "sky", name: "天空の賢者", items: ["w-star", "a-angel", "x-ring"], fx: { xpPct: 15, critPct: 5 } },
  { id: "azure", name: "蒼の騎士", items: ["w-sky", "a-dragon", "x-pendant"], fx: { bossDmgPct: 20, hpPlus: 20 } },
  { id: "start", name: "旅立ちの装い", items: ["w-staff", "a-uniform", "x-brooch"], fx: { xpPct: 5, goldPct: 10 } },
  { id: "survey", name: "測量士の道具", items: ["w-chain", "a-coat", "x-compass"], fx: { critPct: 4, goldPct: 15 } },
];
const setStatus = (r) => { const ids = new Set(rpgEquippedItems(r).map((it) => it.id)); return GEAR_SETS.map((st) => ({ ...st, have: st.items.filter((i) => ids.has(i)).length })); };
function getRpgBonuses(state) {
  const r = normRpg(state.rpg);
  const eq = rpgEquippedItems(r);
  const setFx = setStatus(r).filter((st) => st.have === 3).map((st) => st.fx);
  const gfx = [...setFx, ...getGrowthFx(state), ...r.skills.map((id) => (skillNodes.find((n) => n.id === id) || {}).fx || {}), ...Object.keys(r.regions || {}).filter((k) => r.regions[k].cleared).map((k) => regionInfo(k).emblem.fx), ...activeEvents(state).map((e) => e.fx), ...alliesJoined(r).map((a) => bondFx(a, r)), ...townFx(r)]; // クラス・相棒・覚醒・スキル・地域の紋章・季節のイベント・仲間
  const sum = (k) => eq.reduce((a, it) => a + ((it.fx && it.fx[k]) || 0), 0) + gfx.reduce((a, f) => a + (f[k] || 0), 0);
  const st = calculateStatus(state);
  const boostActive = !!(r.boosts.xpUntil && Date.now() < r.boosts.xpUntil);
  return {
    critPct: Math.min(35, 3 + Math.floor(st.luk / 25) + sum("critPct")),              // LUK・装備で会心率アップ
    xpPct: sum("xpPct") + (boostActive ? 100 : 0),
    goldPct: sum("goldPct"),
    bossDmgPct: sum("bossDmgPct") + Math.min(50, Math.floor(st.int / 40)),            // INTで攻撃力アップ
    dmgCutPct: Math.min(60, sum("dmgCutPct") + Math.min(20, Math.floor(st.def / 20))), // DEFで被ダメージ軽減
    maxHp: Math.min(200, 60 + st.currentStreak * 5 + Math.floor(state.player.level * 2)) + Math.round(sum("hpPlus")), // 連続学習・レベルでHPアップ
    dropPct: sum("dropPct"),       // 素材が落ちる確率（スキル）
    comboXp: sum("comboXp"),       // 必殺技のときのEXP（スキル）
    forgePct: sum("forgePct"),     // 強化の成功率（スキル）
    revivePct: sum("revivePct"),   // ふんばりで回復するHP（スキル）
    boostActive,
  };
}

// レア度を抽選してアイテムを1つ選ぶ（luck が大きいほどレアが出やすい）
function rollRpgItem(luck = 0) {
  const w = { N: Math.max(20, 60 - luck * 8), R: 28 + luck * 3, SR: 10 + luck * 3, SSR: 2 + luck * 1.5 };
  const total = w.N + w.R + w.SR + w.SSR;
  let x = Math.random() * total;
  let rarity = "N";
  for (const k of ["N", "R", "SR", "SSR"]) { if (x < w[k]) { rarity = k; break; } x -= w[k]; }
  const pool = RPG_ITEMS.filter((i) => i.rarity === rarity);
  return pool[Math.floor(Math.random() * pool.length)].id;
}

const RPG_ACHIEVEMENTS = [
  { id: "rpg-lap1",      title: "初めての完全制覇", icon: "🎌", color: "#b8862c", desc: "問題集を初めて最後まで解き切った。",     hint: "問題集を1回完全制覇",     test: ({ st }) => st.totalClears >= 1 },
  { id: "rpg-lap30",     title: "周回の鬼",         icon: "🌀", color: "#a04848", desc: "完全制覇を30回重ねた。",                 hint: "完全制覇を合計30回",       test: ({ st }) => st.totalClears >= 30 },
  { id: "rpg-qa1000",    title: "千問の踏破者",     icon: "🥾", color: "#5d7894", desc: "1000問に挑んだ。",                       hint: "解答数1000問",             test: ({ state }) => (state.player.totalQaAnswered || 0) >= 1000 },
  { id: "rpg-qa10000",   title: "万問の賢者",       icon: "🦉", color: "#8a6ca6", desc: "10000問に挑んだ。",                      hint: "解答数10000問",            test: ({ state }) => (state.player.totalQaAnswered || 0) >= 10000 },
  { id: "rpg-streak7",   title: "継続は力なり",     icon: "🔥", color: "#a04848", desc: "7日連続で学習した。",                    hint: "7日連続で学習",            test: ({ st }) => st.currentStreak >= 7 },
  { id: "rpg-streak30",  title: "不屈の三十日",     icon: "🌋", color: "#a04848", desc: "30日連続で学習した。",                   hint: "30日連続で学習",           test: ({ st }) => st.currentStreak >= 30 },
  { id: "rpg-boss1",     title: "初陣の勝利",       icon: "⚔️", color: "#6d8454", desc: "初めてボスを倒した。",                   hint: "ボスを1体倒す",            test: ({ r }) => r.bossWins >= 1 },
  { id: "rpg-boss10",    title: "ボスハンター",     icon: "🏹", color: "#6d8454", desc: "ボスを10体倒した。",                     hint: "ボスを10体倒す",           test: ({ r }) => r.bossWins >= 10 },
  { id: "rpg-maou",      title: "魔王討伐者",       icon: "👑", color: "#b8862c", desc: "地籍の魔王を打ち倒した。",               hint: "6体目のボスを倒す",        test: ({ r }) => r.bossWins >= 6 },
  { id: "rpg-collector", title: "収集家",           icon: "🎒", color: "#4f8eb3", desc: "8種類の装備を集めた。",                  hint: "装備を8種類集める",        test: ({ r }) => new Set(r.inventory.map((v) => v.i)).size >= 8 },
  { id: "rpg-legend",    title: "伝説の担い手",     icon: "🌟", color: "#b8862c", desc: "SSRの装備を手に入れた。",                hint: "SSRの装備を手に入れる",    test: ({ r }) => r.inventory.some((v) => (rpgItemById(v.i) || {}).rarity === "SSR") },
  { id: "rpg-rich",      title: "黄金の調査士",     icon: "💰", color: "#b8862c", desc: "累計10000ゴールドを稼いだ。",            hint: "累計10000ゴールド",        test: ({ r }) => r.goldEarned >= 10000 },
  { id: "rpg-crit100",   title: "会心の使い手",     icon: "💥", color: "#a04848", desc: "会心の一撃を100回出した。",              hint: "会心の一撃を100回",        test: ({ r }) => r.crits >= 100 },
];

// ── 次に取れそうな称号：まだ持っていない称号の「いまの値 / 必要な値」を集め、近い順に並べる ──
const ACH_PROGRESS = {
  "rpg-lap1": ({ st }) => [st.totalClears, 1, "回"], "rpg-lap30": ({ st }) => [st.totalClears, 30, "回"],
  "rpg-qa1000": ({ state }) => [state.player.totalQaAnswered || 0, 1000, "問"], "rpg-qa10000": ({ state }) => [state.player.totalQaAnswered || 0, 10000, "問"],
  "rpg-streak7": ({ st }) => [st.currentStreak, 7, "日"], "rpg-streak30": ({ st }) => [st.currentStreak, 30, "日"],
  "rpg-boss1": ({ r }) => [r.bossWins, 1, "体"], "rpg-boss10": ({ r }) => [r.bossWins, 10, "体"], "rpg-maou": ({ r }) => [r.bossWins, 6, "体"],
  "rpg-collector": ({ r }) => [new Set(r.inventory.map((v) => v.i)).size, 8, "種類"],
  "rpg-rich": ({ r }) => [r.goldEarned, 10000, "G"], "rpg-crit100": ({ r }) => [r.crits, 100, "回"],
};
function nextTitles(state, n = 3) {
  const r = normRpg(state.rpg);
  const st = calculateStatus(state);
  const have = new Set(state.player.achievements.map((a) => a.id));
  const out = [];
  RPG_ACHIEVEMENTS.forEach((a) => {
    if (have.has(a.id) || !ACH_PROGRESS[a.id]) return;
    const [cur, goal, unit] = ACH_PROGRESS[a.id]({ state, r, st });
    if (cur >= goal) return;
    out.push({ id: a.id, icon: a.icon, title: a.title, how: a.hint, cur, goal, unit, ratio: cur / goal });
  });
  // レベルの称号
  const lv = state.player.level || 1;
  const nl = LEVEL_TITLES.find((e) => e.lv > lv);
  if (nl) { const prev = [...LEVEL_TITLES].reverse().find((e) => e.lv <= lv) || { lv: 1 }; out.push({ id: "lv", icon: "🧙", title: nl.title, how: `レベル${nl.lv}になる`, cur: lv, goal: nl.lv, unit: "Lv", ratio: (lv - prev.lv) / Math.max(1, nl.lv - prev.lv), lvMode: true }); }
  // 科目ごとのジョブ
  subjectJobs(state).forEach((j) => {
    const nx = JOB_RANKS.find(([l]) => l > j.lv);
    if (!nx) return;
    const goal = jobXpFor(nx[0]), base = jobXpFor(j.rankLv);
    out.push({ id: `job-${j.region}`, icon: "🎓", title: `${j.subj}の${nx[1]}`, how: `${j.subj}の正解を重ね、問題を定着させる（定着は1問で5）`, cur: j.xp, goal, unit: "経験値", ratio: (j.xp - base) / Math.max(1, goal - base) });
  });
  return out.sort((a, b) => b.ratio - a.ratio).slice(0, n);
}
const titleLeft = (t) => (t.lvMode ? `あと${t.goal - t.cur}レベル` : `あと${(t.goal - t.cur).toLocaleString()}${t.unit}`);
const dexStatus = (q) => (q.excluded || (q.fs && q.fs.s >= MASTERED_STABILITY) ? 3 : (q.correct || 0) > 0 ? 2 : ((q.wrong || 0) > 0 || !!q.sr_nextReview) ? 1 : 0); // 0未発見 1発見 2討伐 3制覇
// 種族ごとの討伐数のメダル（rpg.kills[種族] が 10・50・100 に届くと、そのときに報酬）
const KILL_TIERS = [{ n: 10, name: "銅", color: "#b07a4a", gold: 50 }, { n: 50, name: "銀", color: "#8a96b0", gold: 150 }, { n: 100, name: "金", color: "#d6b56a", gold: 300 }];

// ============ 世界と物語：合格力・最終ボス・世界地図・物語・デイリークエスト ============
// 合格力＝資格の問題すべてについて「いま思い出せる確率」（FSRSの想起率）の平均。まだ解いていない問題は0、習得済み（除外）は0.95として数える。
const PASS_LINE = 0.85; // 合格ライン（土地家屋調査士：択一17問／20問の目安）
const BASE_LINE = 0.75; // 基準点（択一15問／20問の目安）
const passCache = new Map();
function passPower(state, qualId) {
  const day = todayStr();
  const key = qualId || "_all_";
  const c = passCache.get(key);
  if (c && c.banks === state.questionBanks && c.folders === state.folders && c.quals === state.qualifications && c.day === day && c.sr === state.srSettings) return c.res;
  const sch = getFsrsScheduler(state.srSettings);
  const now = new Date();
  const regions = {};
  let total = 0, seen = 0, sumR = 0, weak = 0;
  state.questionBanks.filter((b) => !qualId || b.qualId === qualId).forEach((b) => {
    const th = themeOf(b.name);
    const g = regions[th.region] || (regions[th.region] = { th, name: th.region, banks: [], total: 0, seen: 0, sumR: 0, weak: 0 });
    g.banks.push(b);
    (b.questions || []).forEach((q) => {
      let r = 0;
      if (q.excluded) { r = 0.95; seen++; g.seen++; }
      else if (q.fs || q.sr_nextReview) {
        try { r = sch.get_retrievability(toFsrsCard(q, now), now, false); } catch (e) { r = 0; }
        if (!(r >= 0 && r <= 1)) r = 0;
        seen++; g.seen++;
      }
      if (!q.excluded && isQuestionWeak(q)) { weak++; g.weak++; }
      total++; g.total++; sumR += r; g.sumR += r;
    });
  });
  const res = { total, seen, sumR, weak, power: total ? sumR / total : 0, regions: Object.values(regions).map((g) => ({ ...g, power: g.total ? g.sumR / g.total : 0 })) };
  passCache.set(key, { banks: state.questionBanks, folders: state.folders, quals: state.qualifications, day, sr: state.srSettings, res });
  return res;
}
// 無線の資格（二陸特・アマチュア無線など）か：見出しの絵を切り替えるのに使う
function isRadioQual(q) { return !!q && /無線|陸特|海特|航特/.test(q.name || ""); }
// 冒険の世界（src/data/worlds.js）：資格の world が "own" ならその資格だけの世界、"home" か未設定なら王都の世界（WORLD_PRESETS に名前が合う資格は未設定でも own）
const worldCache = new Map();
function worldOfQual(q) {
  if (!q) return HOME_WORLD;
  const preset = WORLD_PRESETS.find((x) => x.match.test(q.name || "")) || null;
  if ((q.world || (preset ? "own" : "home")) !== "own") return HOME_WORLD;
  const key = `${q.id}|${q.name}`;
  if (!worldCache.has(key)) worldCache.set(key, preset
    ? { ...preset, id: q.id, preset, qual: q }
    : { id: q.id, preset: null, qual: q, name: `${q.name}の世界`, sub: "まだ名前のない世界", castle: `${q.name}の魔王城`, boss: "試験の魔王", icon: "🌐", mapHue: 40 + (hashStr(q.id) % 280), map: null, regions: [], chapters: genericChapters(q.name) });
  return worldCache.get(key);
}
const curWorld = (state) => worldOfQual(mainQual(state));
// 資格ごとに分けるか：星詠みの書で「すべての資格」を選んだときだけまぜる（未選択のときは、自動で決まる目標の資格＝調査士の側で分ける）
const chosenQual = (state) => (state.displaySettings || {}).activeQual !== "all" && !!mainQual(state);
// 王都の世界（土地家屋調査士）の側の表示を出すか：資格を選んでいなければ出す、選んでいればその資格が王都の世界のときだけ
const homeSide = (state) => !chosenQual(state) || curWorld(state).id === "home";
// ── 勉強の範囲（2026年10月20日）：displaySettings.studyScope が "world" なら、いまの世界（星詠みの書の資格の世界）の問題集だけを
//    今日の復習・問題タブ・学習計画に出す。"all"（未設定）は全部。全部をまぜるときの世界の配分は displaySettings.studyMix = { 世界id: 重み }（null は期限の古い順）
const bankWorldId = (state, b) => worldOfQual((state.qualifications || []).find((q) => q.id === b.qualId)).id;
function studyScope(state) {
  const world = curWorld(state);
  const sv = (state.displaySettings || {}).studyScope;
  const on = sv === "world" || (sv !== "all" && chosenQual(state));
  return { on, world, inScope: (b) => !on || !b || bankWorldId(state, b) === world.id };
}
// 無線の問題集らしいか（2026年11月4日）：名前・フォルダ名に無線の言葉、または問題の3割以上（2問以上）に無線の言葉
const RADIO_NAME_RE = /無線|陸特|海特|航特|電波|二陸|一陸|三陸/;
const RADIO_TEXT_RE = /電波法|無線局|無線設備|無線従事者|無線通信|無線工学|空中線|変調|復調|受信機|送信機|ヘテロダイン|アンテナ|周波数|デシベル|\d\s*dB/;
const radioLikeCache = new WeakMap();
function looksRadioBank(b, folderName) {
  if (!b) return false;
  if (RADIO_NAME_RE.test(`${folderName || ""} ${b.name || ""}`)) return true;
  if (radioLikeCache.has(b)) return radioLikeCache.get(b);
  const qs = b.questions || [];
  const hit = qs.filter((q) => RADIO_TEXT_RE.test(`${q.q || ""} ${q.a || ""}`)).length;
  const r = hit >= 2 && hit >= qs.length * 0.3;
  radioLikeCache.set(b, r);
  return r;
}
// 無線の問題集の行き先の資格（まだ取っていない無線の資格を先に）
function radioQualTarget(state) {
  const rq = (state.qualifications || []).filter(isRadioQual);
  return rq.find((q) => !q.acquired) || rq[0] || null;
}
// 調査士の側（王都の世界）に入っている、無線らしい問題集。displaySettings.radioOk は「調査士のままでよい」と選んだ問題集
function radioMisplaced(state) {
  const fm = new Map((state.folders || []).map((f) => [f.id, f.name]));
  const ok = new Set((state.displaySettings || {}).radioOk || []);
  const banks = state.questionBanks.filter((b) => (b.questions || []).length && !ok.has(b.id) && bankWorldId(state, b) === "home" && looksRadioBank(b, fm.get(b.folderId)));
  if (!banks.length) return null;
  const target = radioQualTarget(state);
  return { banks, target, qualHome: !!target && worldOfQual(target).id === "home" };
}
function RadioMisplacedWarn({ state }) {
  const [open, setOpen] = useState(false);
  const m = radioMisplaced(state);
  if (!m) return null;
  const qn = m.banks.reduce((t, b) => t + (b.questions || []).length, 0);
  const move = () => {
    const names = m.banks.map((b) => `・${b.name}`);
    if (!confirm(`次の問題集 ${m.banks.length}冊（${qn}問）を「${m.target.name}」へ移しますか？\n\n${names.slice(0, 10).join("\n")}${names.length > 10 ? `\n…ほか${names.length - 10}冊` : ""}\n\n解いた回数・復習の予定などの記録はそのまま残ります。\n（あとから問題タブの 📁 で、1冊ずつ付け替えることもできます）`)) return;
    window.dispatchEvent(new CustomEvent("sq-banks-qual", { detail: { ids: m.banks.map((b) => b.id), qualId: m.target.id, own: m.qualHome } }));
  };
  const keep = (b) => setDisplay({ radioOk: [...((state.displaySettings || {}).radioOk || []), b.id] });
  return (
    <div className="jp px-2.5 py-2" style={{ background: "rgba(201,86,78,0.08)", border: "1.5px solid #c9564e", borderRadius: 10 }}>
      <div className="text-[12px]" style={{ fontWeight: 800, color: "#a24a45" }}>⚠ 無線の問題集が、土地家屋調査士の側に {m.banks.length}冊（{qn}問）入っています</div>
      <div className="text-[11px] mt-0.5" style={{ color: "var(--ink-soft)", lineHeight: 1.6 }}>
        {m.target ? <>「{m.target.name}」へ移すと、調査士の復習・周回・計画にまざらなくなります。</> : <>手帳の「資格」で無線の資格（例：第二級陸上特殊無線技士）を登録すると、そこへ移せます。</>}
      </div>
      <div className="flex gap-1.5 mt-1.5 flex-wrap">
        {m.target && <button onClick={move} className="btn-primary text-[12px] px-3 py-1">📡 {m.target.name}へ移す（{m.banks.length}冊）</button>}
        <button onClick={() => setOpen(!open)} className="btn-ghost text-[11px] px-2 py-1">{open ? "一覧をとじる" : "どの問題集か見る"}</button>
      </div>
      {open && (
        <div className="mt-1.5 space-y-1">
          {m.banks.map((b) => (
            <div key={b.id} className="flex items-center gap-2 text-[11px]" style={{ color: "var(--ink)" }}>
              <span className="flex-1 min-w-0 truncate">・{b.name}（{(b.questions || []).length}問）</span>
              <button onClick={() => keep(b)} className="btn-ghost text-[10px] px-1.5 py-0.5" title="この問題集は調査士の問題集として扱い、案内に出さない">調査士のまま</button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
// 問題集のある世界（王都の世界を先に）
function worldsInUse(state) {
  const qm = new Map((state.qualifications || []).map((q) => [q.id, q]));
  const out = new Map();
  state.questionBanks.forEach((b) => { if (!(b.questions || []).length) return; const w = worldOfQual(qm.get(b.qualId)); const e = out.get(w.id) || { world: w, banks: 0 }; e.banks++; out.set(w.id, e); });
  return [...out.values()].sort((a, b) => (a.world.id === "home" ? -1 : b.world.id === "home" ? 1 : 0));
}
// その世界に入るときの星詠みの書（資格）：資格の世界はその資格、王都の世界はいまの資格か、王都の世界の資格で試験日がいちばん近いもの
function qualForWorld(state, w) {
  if (w.id !== "home") return w.qual ? w.qual.id : "all";
  const cur = mainQual(state);
  if (cur && worldOfQual(cur).id === "home") return cur.id;
  const qs = (state.qualifications || []).filter((q) => !q.acquired && worldOfQual(q).id === "home").sort((a, b) => ((a.examDate || "9") < (b.examDate || "9") ? -1 : 1));
  return qs[0] ? qs[0].id : "all";
}
// 進行中の学習計画（勉強の範囲の世界のものだけ。計画の世界は最初の問題集の世界）
function scopedPlans(state) {
  const sc = studyScope(state);
  return (state.studyPlans || []).filter((p) => !p.finishedAt && sc.inScope(state.questionBanks.find((b) => p.bankIds.includes(b.id))));
}
// 表示の設定を変える合図（StudyRPG が受け取る）
const setDisplay = (patch) => window.dispatchEvent(new CustomEvent("sq-display-set", { detail: patch }));
// 勉強の範囲の帯（今日・問題・周回の部屋の上）。問題集のある世界が2つ以上のときだけ出す
function StudyScopeBar({ state, note }) {
  const ws = worldsInUse(state);
  const warn = <RadioMisplacedWarn state={state} />;
  if (ws.length < 2) return warn;
  const sc = studyScope(state);
  const chip = (on) => ({ borderRadius: 999, border: `1px solid ${on ? "var(--gold)" : "var(--rule-soft)"}`, background: on ? "var(--cream)" : "var(--paper)", color: "var(--ink)", fontWeight: on ? 800 : 500, cursor: "pointer" });
  return (<>
    {warn}
    <div className="jp px-2.5 py-2" style={{ background: "var(--paper)", border: "1px solid var(--rule-soft)", borderRadius: 10 }}>
      <div className="flex items-center gap-1.5 flex-wrap">
        <span className="text-[10px]" style={{ color: "var(--ink-mute)", fontWeight: 700 }}>📚 勉強の範囲</span>
        <button onClick={() => setDisplay({ studyScope: "all" })} className="text-[11px] px-2.5 py-0.5" style={chip(!sc.on)}>すべての世界</button>
        {ws.map(({ world, banks }) => (
          <button key={world.id} onClick={() => setDisplay({ studyScope: "world", activeQual: qualForWorld(state, world) })} className="text-[11px] px-2.5 py-0.5" style={chip(sc.on && sc.world.id === world.id)}>
            {world.icon} {world.name}<span style={{ color: "var(--ink-mute)", fontWeight: 500 }}>（{banks}冊）</span>
          </button>
        ))}
      </div>
      {note && <div className="text-[10px] mt-1" style={{ color: "var(--ink-mute)" }}>{note}</div>}
    </div>
  </>);
}
const worldChapters = (w) => (w.id === "home" ? STORY_CHAPTERS : w.chapters);
// 世界ごとの記録：王都の世界は今までの場所、資格の世界は ...ByWorld[世界id]
const storySeenOf = (r, wid) => (wid === "home" ? r.storySeen : ((r.storySeenByWorld || {})[wid] ?? -1));
const castleFloorOf = (r, wid) => (wid === "home" ? (r.castle && r.castle.floor) : ((r.castleByWorld || {})[wid] || {}).floor) || 0;
const dungeonBestOf = (r, wid) => (wid === "home" ? (r.dungeon && r.dungeon.best) : ((r.dungeon && r.dungeon.bestW) || {})[wid]) || {};
// いちばん近い試験日の資格（取得済みは除く）。問題集が1つも紐づいていなければ全問題で計算する
// 目標の資格：星詠みの書（タイトル画面）で選んだ資格。「すべての資格」か未選択なら、試験日がいちばん近い資格
// （王都の世界＝土地家屋調査士の側の資格を優先。二陸特など自分の世界を持つ資格は、星詠みの書で選んだときだけ目標になる）
function autoMainQual(state) {
  const all = (state.qualifications || []).filter((q) => !q.acquired);
  const home = all.filter((q) => worldOfQual(q).id === "home");
  const qs = home.length ? home : all;
  return qs.filter((q) => q.examDate).sort((a, b) => (a.examDate < b.examDate ? -1 : 1))[0] || qs[0] || null;
}
function mainQual(state) {
  const id = (state.displaySettings || {}).activeQual;
  if (id && id !== "all") { const q = (state.qualifications || []).find((x) => x.id === id && !x.acquired); if (q) return q; }
  return autoMainQual(state);
}
// 合格力の推移は資格ごと（記録の q）。いまの目標の資格の分だけ
function powerLogOf(state) {
  const qid = (mainQual(state) || {}).id || "";
  return (normRpg(state.rpg).powerLog || []).filter((e) => (e.q || "") === qid);
}
const BOOK_NO = ["Ⅰ", "Ⅱ", "Ⅲ", "Ⅳ", "Ⅴ", "Ⅵ", "Ⅶ", "Ⅷ", "Ⅸ", "Ⅹ", "Ⅺ", "Ⅻ"];
// 星詠みの書の一覧（資格ごと）：試験までの日数・合格力・問題集の数
function starBooks(state) {
  const active = (state.displaySettings || {}).activeQual || "all";
  const qs = [...(state.qualifications || [])].sort((a, b) => (a.acquired === b.acquired ? 0 : a.acquired ? 1 : -1));
  return qs.map((q, i) => {
    const banks = state.questionBanks.filter((b) => b.qualId === q.id);
    const pp = banks.length ? passPower(state, q.id) : null;
    return { id: q.id, no: BOOK_NO[i] || String(i + 1), name: q.name, color: q.color, acquired: !!q.acquired, days: q.examDate ? daysUntil(q.examDate) : null, power: pp && pp.total ? pp.power : null, banks: banks.length, active: active === q.id };
  });
}
const pctTxt = (v) => `${(Math.round(v * 1000) / 10).toFixed(1)}%`;

// ── 物語：合格力に応じて章が開く（主人公が語る） ──
const STORY_CHAPTERS = [
  { at: 0, title: "序章　境界の消えた国", text: "この国では、魔物たちが土地の境界をかき消してしまいました。筆界も地番も、誰にもわからなくなってしまったのです。\nあなたと私で、知識の力で境界を取り戻しましょう。試験の日、城に棲む魔王を倒せば、この国に秩序が戻るはずです。" },
  { at: 0.10, title: "第一章　最初の灯り", text: "見てください、王都に灯りがともりました。あなたが覚えた条文の一つひとつが、道しるべになっているんです。\nこの調子で、少しずつ地図を取り戻していきましょうね。" },
  { at: 0.25, title: "第二章　森のささやき", text: "古の森の木々が、契約の言葉をささやいています。民法の知識は、すべての登記の土台です。\n迷ったときは、基本に立ち返りましょう。" },
  { at: 0.40, title: "第三章　砦の門", text: "ついに砦の門が開きました。ここまで来られたのは、毎日の積み重ねのおかげです。\n魔王の城が、遠くにかすかに見えてきましたよ。" },
  { at: 0.55, title: "第四章　星見台の約束", text: "星見台から、国じゅうの境界線が見渡せます。半分以上の地図が戻りました。\n手強い魔物も、何度でも挑めば必ず倒せます。" },
  { at: BASE_LINE, title: "第五章　迷宮の出口", text: "書式の迷宮を抜けた先に、魔王の城が見えています。基準点には手が届きました。\n合格ラインまで、あと少し。最後まで一緒に走り抜けましょう。" },
  { at: PASS_LINE, title: "終章　境界の回復", text: "やりました……！ 魔王を打ち倒せる力が、あなたに宿りました。この国の境界は、すべて元どおりです。\nあとは試験の日、その力をそのまま出し切るだけですよ。" },
];
const storyIndex = (power) => STORY_CHAPTERS.reduce((a, c, i) => (power >= c.at ? i : a), 0);
const chapterIndex = (chs, power) => chs.reduce((a, c, i) => (power >= c.at ? i : a), 0);

// ── デイリークエスト：毎日3つ（「今日の復習を全部」＋日替わり2つ）。全部達成で宝箱 ──
const DAILY_QUESTS = [
  { id: "due", title: "今日の復習を全部終える", target: 1, key: null },
  { id: "defeat", title: "魔物を20体倒す", target: 20, key: "defeated" },
  { id: "elite", title: "手強い魔物を3体倒す", target: 3, key: "elite" },
  { id: "fresh", title: "初見の魔物を5体倒す", target: 5, key: "fresh" },
  { id: "combo", title: "10コンボを達成する", target: 10, key: "maxCombo" },
  { id: "crit", title: "会心の一撃を10回出す", target: 10, key: "crits" },
];
const QUEST_REWARD = { gold: 60, frag: 2 };
const CHEST_REWARD = { gold: 200, star: 1, itemChance: 0.3 };
const dailyOf = (r) => (r.daily && r.daily.date === todayStr() ? r.daily : { date: todayStr(), k: {}, claimed: [], chest: false });
function questsToday() {
  const rest = DAILY_QUESTS.slice(1);
  const h = hashStr(todayStr());
  const i = h % rest.length;
  let j = (h >>> 5) % (rest.length - 1);
  if (j >= i) j++; // 同じクエストが2つ並ばないように
  return [DAILY_QUESTS[0], rest[i], rest[j]];
}
const questProgress = (qst, daily, todayCount) => (qst.id === "due" ? ((todayCount === 0 && (daily.k.defeated || 0) > 0) ? 1 : 0) : Math.min(qst.target, daily.k[qst.key] || 0));

function DailyQuests({ state, actions, todayCount, compact = false }) {
  const r = normRpg(state.rpg);
  const daily = dailyOf(r);
  const qs = questsToday();
  const done = qs.map((q) => questProgress(q, daily, todayCount) >= q.target);
  const claimedAll = qs.every((q) => daily.claimed.includes(q.id));
  const [msg, setMsg] = useState("");
  const say = (m) => { if (!m) return; setMsg(m); setTimeout(() => setMsg(""), 2600); };
  return (
    <Box title="今日のクエスト" icon={<ScrollIcon size={18} />}>
      <div className="space-y-1.5">
        {qs.map((q, i) => {
          const v = questProgress(q, daily, todayCount);
          const claimed = daily.claimed.includes(q.id);
          return (
            <div key={q.id} className="jp flex items-center gap-2 px-2 py-1.5" style={{ background: claimed ? "var(--cream)" : "var(--paper)", border: `1px solid ${done[i] ? "var(--gold)" : "var(--rule-soft)"}` }}>
              <span style={{ width: 18, height: 18, flexShrink: 0, borderRadius: "50%", border: `1.5px solid ${done[i] ? "var(--gold)" : "var(--rule-soft)"}`, background: done[i] ? "var(--gold)" : "transparent", color: "var(--paper)", fontSize: 11, display: "inline-flex", alignItems: "center", justifyContent: "center" }}>{done[i] ? "✓" : ""}</span>
              <div className="flex-1 min-w-0">
                <div className="text-xs" style={{ color: "var(--ink)", fontWeight: 700, textDecoration: claimed ? "line-through" : "none" }}>{q.title}</div>
                <div style={{ height: 4, borderRadius: 2, background: "var(--beige)", marginTop: 3, overflow: "hidden" }}><div style={{ width: `${(v / q.target) * 100}%`, height: "100%", background: "linear-gradient(90deg, #d6b56a, #b08a3e)" }} /></div>
              </div>
              <span className="text-[10px]" style={{ color: "var(--ink-mute)", minWidth: 34, textAlign: "right" }}>{v}/{q.target}</span>
              {claimed ? <span className="text-[10px]" style={{ color: "var(--sage)" }}>受取済</span>
                : <button disabled={!done[i]} onClick={() => { say(actions.claimQuest(q.id)); SFX.play("drop"); }} className="btn-primary text-[10px] px-2 py-1">受け取る</button>}
            </div>
          );
        })}
      </div>
      <div className="jp flex items-center gap-2 mt-2 px-2 py-1.5" style={{ border: `1px dashed ${claimedAll && !daily.chest ? "var(--gold)" : "var(--rule-soft)"}`, background: "var(--paper)" }}>
        <img src={paintedUrl("a08")} alt="宝箱" width="40" height="40" style={{ flexShrink: 0, objectFit: "contain", filter: claimedAll && !daily.chest ? "drop-shadow(0 0 6px #f2c14e)" : daily.chest ? "grayscale(0.6) opacity(0.6)" : undefined, animation: claimedAll && !daily.chest ? "sqbIdle 1.4s ease-in-out infinite" : undefined }} />
        <div className="flex-1 text-[11px]" style={{ color: "var(--ink-soft)" }}>{daily.chest ? "今日の宝箱は開けました。また明日！" : `3つ全部受け取ると宝箱：${CHEST_REWARD.gold}G・星霊石・まれに装備`}</div>
        {!daily.chest && <button disabled={!claimedAll} onClick={() => { say(actions.claimChest()); SFX.play("forgeOk"); }} className="btn-primary text-[11px] px-2 py-1 jp">開ける</button>}
      </div>
      {msg && <div className="jp text-xs text-center mt-2" style={{ color: "var(--gold)", fontWeight: 700, animation: "sqFadeIn .3s ease-out" }}>{msg}</div>}
      {!compact && <p className="jp text-[10px] mt-2" style={{ color: "var(--ink-mute)" }}>クエストは毎日0時に入れ替わります。進み具合は、問題を解くときのバトルで記録されます。</p>}
    </Box>
  );
}

// ── 影の受験生：試験日にちょうど合格ライン（85%）に届く速さで進むライバル。rpg.rival = { exam, t0, p0, last, lastEvent } ──
const SHADOW_FILTER = "brightness(0.35) sepia(1) hue-rotate(215deg) saturate(2.2) contrast(1.2)";
const RIVAL_TALK = {
  appear: [["shadow", "……我は影の受験生。試験日にちょうど合格する速さで、お前と同じ道を歩く者だ。"], ["shadow", "我より先を行けば、お前は合格する。遅れれば……わかるな？"], ["hero", "負けません！ 毎日少しずつ、影の先を歩いていきましょう。"]],
  overtake: [["shadow", "……追い抜かれたか。だが、試験日まで気を抜くなよ。"], ["hero", "影の受験生を追い抜きました！ このまま進めば、合格ラインに届きます。"]],
  overtaken: [["shadow", "ふっ……。合格する速さは、今はこちらが上のようだな。"], ["hero", "影に先を越されました。今日の復習と新しい問題で、取り返しましょう！"]],
};
function rivalPowerAt(rv, date) {
  if (!rv) return null;
  const goal = Math.max(PASS_LINE, rv.p0);
  const t0 = parseLocalDate(rv.t0).getTime(), t1 = parseLocalDate(rv.exam).getTime(), t = parseLocalDate(date).getTime();
  const f = t1 > t0 ? Math.min(1, Math.max(0, (t - t0) / (t1 - t0))) : 1;
  return rv.p0 + (goal - rv.p0) * f;
}
function rivalStatus(state, pp, qual) {
  const rv = normRpg(state.rpg).rival;
  if (!rv || !qual || !qual.examDate || rv.exam !== qual.examDate || pp.total === 0) return null;
  const rp = rivalPowerAt(rv, todayStr());
  const diff = pp.power - rp;
  const days = daysUntil(qual.examDate);
  const perDay = days > 0 ? (Math.max(PASS_LINE, rv.p0) - rp) / days : 0;
  return { rp, diff, diffQ: Math.round(Math.abs(diff) * pp.total), status: diff >= 0.002 ? "ahead" : diff <= -0.002 ? "behind" : "tie", perDay, perDayQ: Math.max(1, Math.round(perDay * pp.total)), days };
}
function RivalTrack({ state, me, rp, avatar, face }) {
  const pos = (v) => `${Math.min(100, Math.max(0, (v / PASS_LINE) * 100))}%`;
  const dot = (v, filter, label, top) => (
    <div style={{ position: "absolute", left: pos(v), top, transform: "translateX(-50%)", textAlign: "center", transition: "left .6s ease" }}>
      <div style={{ width: 30, height: 30, margin: "0 auto", borderRadius: "50%", border: `2px solid ${filter ? "#6c5a96" : "#b08a3e"}`, backgroundColor: filter ? "#2a2440" : "#e9e4d6", backgroundImage: `url(${avatar})`, backgroundSize: "300% auto", backgroundPosition: `${face[0]}% ${face[1]}%`, filter }} />
      <div className="jp text-[9px] whitespace-nowrap" style={{ color: filter ? "#6c5a96" : "var(--gold)", fontWeight: 800 }}>{label}</div>
    </div>
  );
  return (
    <div style={{ position: "relative", height: 92, margin: "0 18px" }}>
      <div style={{ position: "absolute", left: 0, right: 0, top: 44, height: 6, borderRadius: 3, background: "var(--beige)" }} />
      <div style={{ position: "absolute", left: 0, width: pos(me), top: 44, height: 6, borderRadius: 3, background: "linear-gradient(90deg, #6fb8b4, #d6b56a)" }} />
      <div style={{ position: "absolute", right: -14, top: 30, fontSize: 18 }} aria-hidden="true">🏁</div>
      <div className="jp text-[9px]" style={{ position: "absolute", right: -16, top: 54, color: "var(--gold)", fontWeight: 800 }}>合格{Math.round(PASS_LINE * 100)}%</div>
      {dot(rp, SHADOW_FILTER, `影 ${pctTxt(rp)}`, 50)}
      {dot(me, null, `あなた ${pctTxt(me)}`, 0)}
    </div>
  );
}
function RivalCard({ state, pp, qual, compact = false }) {
  const st = rivalStatus(state, pp, qual);
  const hc = homeCharOf(state);
  if (!st) {
    if (compact) return null;
    return (
      <Box title="影の受験生" icon={<Skull size={18} />}>
        <p className="jp text-xs" style={{ color: "var(--ink-soft)" }}>目標の資格に試験日を入れると、「試験日にちょうど合格する速さ」で進むライバル、影の受験生が現れます。影より先を歩けていれば、合格ペースです。</p>
      </Box>
    );
  }
  const msg = st.status === "ahead" ? `影より ${(st.diff * 100).toFixed(1)}% リード（約${st.diffQ}問分）` : st.status === "behind" ? `影に ${(Math.abs(st.diff) * 100).toFixed(1)}% 先を越されています（あと約${st.diffQ}問分）` : "影と横並びの接戦です";
  const color = st.status === "ahead" ? "var(--gold)" : st.status === "behind" ? "#6c5a96" : "var(--ink)";
  const body = (
    <>
      <RivalTrack state={state} me={pp.power} rp={st.rp} avatar={hc.avatar} face={hc.face} />
      <div className="jp text-center text-sm" style={{ color, fontWeight: 800 }}>{msg}</div>
      {!compact && <p className="jp text-[11px] mt-1 text-center" style={{ color: "var(--ink-soft)" }}>影は毎日、合格力を約{(st.perDay * 100).toFixed(2)}%（{st.perDayQ}問分）ずつ上げていきます。試験日まであと{st.days}日。</p>}
    </>
  );
  if (compact) return <div className="mt-2 pt-2" style={{ borderTop: "1px dashed var(--rule-soft)" }}><div className="jp text-[10px] mb-1" style={{ color: "var(--ink-mute)" }}>影の受験生との競争</div>{body}</div>;
  return <Box title="影の受験生" icon={<Skull size={18} />}>{body}</Box>;
}

// ── 合格力の推移：毎日の合格力を rpg.powerLog に記録し（{d:日付, p:合格力, g:{地域:合格力}}）、折れ線グラフで見せる ──
const addDays = (str, n) => { const d = parseLocalDate(str); d.setDate(d.getDate() + n); return localDateStr(d); };
// 週報：先週（月〜日）の合格力の変化・伸びた科目・弱い科目・学習時間から、主人公の会話を作る
function weeklyReport(state, weekStart) {
  const r = normRpg(state.rpg);
  const log = powerLogOf(state);
  const prevStart = addDays(weekStart, -7);
  const endE = [...log].reverse().find((e) => e.d < weekStart);
  if (!endE || endE.d < prevStart) return null;
  const startE = [...log].reverse().find((e) => e.d < prevStart) || log.find((e) => e.d >= prevStart);
  if (!startE) return null;
  const delta = endE.p - startE.p;
  const mins = state.studyLog.filter((l) => l.date >= prevStart && l.date < weekStart).reduce((a, b) => a + b.minutes, 0);
  const gains = Object.keys(endE.g || {}).map((k) => ({ k, d: (endE.g[k] || 0) - ((startE.g || {})[k] || 0), p: endE.g[k] || 0 }));
  const best = [...gains].sort((a, b) => b.d - a.d)[0];
  const weak = [...gains].sort((a, b) => a.p - b.p)[0];
  const sign = (v) => `${v >= 0 ? "+" : ""}${(v * 100).toFixed(1)}%`;
  const lines = [
    ["hero", `先週（${Number(prevStart.slice(5, 7))}/${Number(prevStart.slice(8, 10))}〜）のふり返りです。`],
    ["hero", `合格力は ${pctTxt(startE.p)} → ${pctTxt(endE.p)}（${sign(delta)}）でした。学習時間は合計${fmtMin(mins)}です。`],
  ];
  if (best && best.d > 0.001) lines.push(["hero", `いちばん伸びたのは「${best.k}」（${sign(best.d)}）。積み重ねが、ちゃんと力になっていますね。`]);
  if (weak) lines.push(["hero", `いま合格力がいちばん低いのは「${weak.k}」（${pctTxt(weak.p)}）。今週はここを重点的に攻めましょう。週替わりボスも、ここに現れていますよ。`]);
  lines.push(["pet", "（相棒が、地図の上でその地域をつついている）"]);
  alliesJoined(r).forEach((a) => lines.push([a.id, a.cheer]));
  lines.push(["hero", delta >= 0 ? "この調子です。今週も一緒に進みましょうね。" : "少し下がってしまいましたが、大丈夫です。今日の復習から、ゆっくり立て直しましょう。"]);
  return { title: "週報　先週のふり返り", lines };
}

// ── 冒険の月報（2026年10月26日）：月のはじめに、先月の勉強をまとめて主人公が話す ──
const prevMonthOf = (ym) => { const [y, m] = ym.split("-").map(Number); return m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, "0")}`; };
function monthlyReport(state, ym) {
  const r = normRpg(state.rpg);
  const m = Number(ym.slice(5, 7));
  const code = ym.slice(2, 4) + ym.slice(5, 7); // 回答日 ah の「YYMM」
  const logs = state.studyLog.filter((l) => (l.date || "").startsWith(ym));
  const mins = logs.reduce((a, l) => a + (Number(l.minutes) || 0), 0);
  const days = new Set(logs.map((l) => l.date)).size;
  let ans = 0, ok = 0, laps = 0;
  state.questionBanks.forEach((b) => {
    (b.questions || []).forEach((q) => (q.ah || []).forEach((h) => { const t = String(h); if (!t.startsWith(code)) return; ans++; if (/[su]$/.test(t)) ok++; }));
    laps += (b.clearHistory || []).filter((c) => (c.date || "").startsWith(ym)).length;
  });
  if (!mins && !ans) return null;
  const pl = powerLogOf(state).filter((e) => (e.d || "").startsWith(ym));
  const byDay = {};
  logs.forEach((l) => { byDay[l.date] = (byDay[l.date] || 0) + (Number(l.minutes) || 0); });
  const bestDay = Object.entries(byDay).sort((a, b) => b[1] - a[1])[0];
  const newAllies = ALLIES.filter((a) => (((r.recruit || {}).seen || {})[a.id] || "").startsWith(ym) && (ALLY_JOIN[a.id] || {}).k !== "start");
  const lines = [
    ["hero", `${m}月の月報です。ひと月、おつかれさまでした！`],
    ["hero", `勉強した日は${days}日、時間は合計${fmtMin(mins)}。問題には${ans.toLocaleString()}回答えて、正解は${ok.toLocaleString()}回（${ans ? Math.round((ok / ans) * 100) : 0}%）でした。`],
  ];
  if (bestDay) lines.push(["hero", `いちばんがんばった日は${Number(bestDay[0].slice(5, 7))}月${Number(bestDay[0].slice(8, 10))}日（${fmtMin(bestDay[1])}）です。`]);
  if (laps) lines.push(["hero", `問題集を${laps}周しました。周回スタンプが、ちゃんと増えていますよ。`]);
  if (pl.length >= 2) lines.push(["hero", `合格力は ${pctTxt(pl[0].p)} → ${pctTxt(pl[pl.length - 1].p)} になりました。`]);
  if (newAllies.length) lines.push(["hero", `${newAllies.map((a) => a.name).join("・")}が仲間に加わってくれました。`]);
  lines.push(["hero", `街はいま「はじまりの${TOWN_STAGES[townShownStage(state)].name}」です。`]);
  lines.push(["pet", "（相棒が、カレンダーを1枚めくって胸を張っている）"]);
  lines.push(["hero", "今月も、一歩ずつ進みましょうね。"]);
  return { title: `${m}月の月報`, lines };
}
// ── 最終ボス（本番の試験）：合格力が合格ラインに届けば撃破できる ──
// ── 科目ごとのジョブレベル：科目（地域）ごとの経験値＝正解の回数＋記憶が定着した問題×5。称号はレベルで上がる ──
const JOB_SUBJECT = [[/不動産登記/, "登記"], [/民法/, "民法"], [/区分所有/, "区分所有"], [/調査士法/, "調査士法"], [/測量/, "測量"], [/書式/, "書式"]];
const JOB_RANKS = [[1, "見習い"], [5, "修行者"], [10, "術士"], [20, "魔導士"], [35, "大魔導士"], [50, "賢者"]];
const jobLevelOf = (xp) => Math.min(99, Math.floor((Math.sqrt(1 + (8 * xp) / 20) - 1) / 2) + 1); // Lv2＝20、Lv3＝60、Lv5＝200、Lv10＝900…
const jobXpFor = (lv) => (20 * (lv - 1) * lv) / 2;
const jobRankOf = (lv) => [...JOB_RANKS].reverse().find(([l]) => lv >= l) || JOB_RANKS[0];
function subjectJobs(state) {
  const qual = mainQual(state);
  const linked = qual && state.questionBanks.some((b) => b.qualId === qual.id);
  const pp = passPower(state, linked ? qual.id : null);
  return pp.regions.filter((g) => g.total > 0).map((g) => {
    let xp = 0;
    g.banks.forEach((b) => (b.questions || []).forEach((q) => { xp += (q.correct || 0) + (q.fs && q.fs.s >= MASTERED_STABILITY ? 5 : 0); }));
    const lv = jobLevelOf(xp);
    const subj = (JOB_SUBJECT.find(([re]) => re.test(g.name)) || [null, g.name.replace(/の.*$/, "")])[1];
    const rk = jobRankOf(lv);
    return { region: g.name, th: g.th, subj, xp, lv, rank: rk[1], rankLv: rk[0], title: `${subj}の${rk[1]}`, lo: jobXpFor(lv), hi: jobXpFor(lv + 1), power: g.power };
  });
}

// ── 忘れかけの3問：解いたことがある問題のうち、いま思い出せる確率がいちばん低い問題 ──
function forgettingItems(state, n = 3) {
  const sch = getFsrsScheduler(state.srSettings);
  const now = new Date();
  const out = [];
  state.questionBanks.forEach((b) => (b.questions || []).forEach((q) => {
    if (q.excluded || !(q.fs || q.sr_nextReview)) return;
    let r = 1; try { r = sch.get_retrievability(toFsrsCard(q, now), now, false); } catch (e) { r = 1; }
    if (r >= 0 && r <= 1) out.push({ bankId: b.id, bankName: b.name, year: b.year || "", qId: q.id, r });
  }));
  return out.sort((a, b) => a.r - b.r).slice(0, n);
}

// ── 「いま試験なら」合格確率：択一20問で何問取れそうかを確率で出す（目安） ──
// ・1問の正答率 ＝ 思い出せる確率^1.5（本番の1問には、いくつかの知識が必要なことを考えた目安）＋ わからないときの勘（5択で20%）
// ・科目の重みは本番の出題数（不動産登記法16・民法3・調査士法1）。地域が見つからなければ全体の平均
const EXAM_MIX = [[/不動産登記|登記法/, 16], [/民法/, 3], [/調査士法/, 1]];
function binomTail(n, p, k) { let t = 0; for (let i = k; i <= n; i++) { let c = 1; for (let j = 0; j < i; j++) c = (c * (n - j)) / (j + 1); t += c * p ** i * (1 - p) ** (n - i); } return Math.min(1, t); }
function examMean(pp) {
  let w = 0, sum = 0;
  EXAM_MIX.forEach(([re, n]) => { const g = pp.regions.find((x) => re.test(x.name) && x.total > 0); if (g) { w += n; sum += n * g.power; } });
  return w ? sum / w : pp.power;
}
function passChance(state, pp, boost = 0) {
  if (!pp.total) return null;
  const cfg = rehearsalCfg(state);
  const m = Math.min(1, examMean(pp) + boost);
  const p = m ** 1.5 + (1 - m ** 1.5) * 0.2;
  const baseQ = Math.ceil(cfg.mcBase / 2.5), passQ = Math.ceil(PASS_LINE * 20);
  const dist = Array.from({ length: 21 }, (_, k) => binomTail(20, p, k) - (k < 20 ? binomTail(20, p, k + 1) : 0));
  return { m, p, exp: p * 20, baseQ, passQ, pBase: binomTail(20, p, baseQ), pPass: binomTail(20, p, passQ), dist };
}

// ── 世界地図：科目ごとの地域。合格力に応じて輪が満ちていく ──
const REGION_ORDER = ["不動産登記法の王都", "民法の古の森", "区分所有の双子塔", "調査士法の砦", "測量の星見台", "書式の迷宮", "未踏の地"];
// 地域の並び：王都の世界は REGION_ORDER、資格の世界は設定の順、そのほかは名前の順
const regionRank = (name) => { const i = REGION_ORDER.indexOf(name); if (i >= 0) return i; const k = [...PRESET_REGIONS.keys()].indexOf(name); return k >= 0 ? 20 + k : 50; };
const byRegionOrder = (a, b) => regionRank(a.name) - regionRank(b.name) || String(a.name).localeCompare(String(b.name), "ja");

// ── 週替わりボス：その週いちばん合格力の低い地域（科目）から現れる。勝てるのは週に1回 ──
const weekKey = () => { const d = new Date(); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); return localDateStr(d); };
const WEEKLY_REWARD = { gold: 250, xp: 150, star: 2, sage: 1, luck: 2.5 };
// ── 季節の限定ボス（2026年10月26日）：月ごとに1体。その月にはじめて倒すと限定の称号・300G・EXP150・装備（2回目からは50G）。rpg.seasonBoss = { "YYYY-MM": 日付 } ──
const SEASON_BOSSES = [
  { name: "氷晶の狼王", icon: "🐺", art: "lunawolf", title: "氷晶を越えし者", line: "凍てつく夜でも、学びの灯は消させない……かかってこい！" },
  { name: "雪解けのスライム王", icon: "🫧", art: "slimeking", title: "雪解けの勇者", line: "ぷるぷる……春はまだ渡さないぞ！" },
  { name: "桜吹雪の精霊", icon: "🌸", art: "wisp", title: "桜花の守り手", line: "花びらの数だけ、問いを散らしてあげる。" },
  { name: "芽吹きの大樹", icon: "🌳", art: "elderweed", title: "芽吹きの学徒", line: "新しい季節に、根を張れるかどうか見せてもらおう。" },
  { name: "新緑の魔導書", icon: "📗", art: "grimoire", title: "新緑の賢者", line: "このページの答え、言えるかな？" },
  { name: "長雨の亡霊", icon: "☔", art: "ghost", title: "雨音の求道者", line: "しとしと……忘れた記憶を、雨に流してあげよう。" },
  { name: "星祭りの魔導兵", icon: "🎋", art: "magolem", title: "星に願う者", line: "願いをかなえたいなら、まずは力を示せ。" },
  { name: "灼熱の黒竜", icon: "🔥", art: "darkdragon", title: "炎天の覇者", line: "この暑さの中で、まだ学ぶというのか……面白い！" },
  { name: "月見の甲冑騎士", icon: "🌕", art: "armor", title: "中秋の騎士", line: "月の光の下で、正々堂々と勝負だ。" },
  { name: "落ち葉の魔女", icon: "🍁", art: "wisp", title: "紅葉の探求者", line: "落ち葉のように、覚えたことも散らしてあげる……ふふ。" },
  { name: "霜夜の巨像", icon: "❄", art: "magolem", title: "霜夜の守護者", line: "冷えた頭で、正しく答えられるか。" },
  { name: "年の瀬の黒竜王", icon: "🐉", art: "darkdragon", title: "一年を駆け抜けた者", line: "この一年の学び、すべてぶつけてこい！" },
];
const SEASON_BOSS_REWARD = { gold: 300, xp: 150, luck: 3, again: 50 };
function seasonBossNow() {
  const ym = todayStr().slice(0, 7), m = Number(ym.slice(5, 7));
  const b = SEASON_BOSSES[m - 1];
  return { ...b, id: b.art, seasonal: true, ym, month: m, idx: 3, loop: 0, label: `${b.name}（${m}月の限定ボス）`, hp: 240, atk: 24 };
}
const shuffleArr = (a) => { const x = [...a]; for (let i = x.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [x[i], x[j]] = [x[j], x[i]]; } return x; };
// 指定した問題集から出題：苦手を優先し、足りなければ間違いの多い問題・定着の浅い問題で補う
function buildPoolFromBanks(banks, n) {
  const all = banks.flatMap((b) => (b.questions || []).filter((q) => !q.excluded).map((q) => ({ bankId: b.id, bankName: b.name, q })));
  let pool = shuffleArr(all.filter((x) => isQuestionWeak(x.q))).slice(0, n);
  if (pool.length < n) {
    const rest = all.filter((x) => !isQuestionWeak(x.q)).sort((a, b) => (b.q.wrong || 0) - (a.q.wrong || 0) || (((a.q.fs && a.q.fs.s) || 0) - ((b.q.fs && b.q.fs.s) || 0)));
    pool = [...pool, ...rest.slice(0, n - pool.length)];
  }
  return shuffleArr(pool).map((x) => ({ bankId: x.bankId, bankName: x.bankName, qId: x.q.id }));
}

// ── ダンジョン（模試の塔）：本番のように時間を計って一気に解く。1問正解ごとに1階層もぐる ──
// ── 本番リハーサル：土地家屋調査士の午後の部と同じ形（択一20問＋記述2問・2時間30分）で解き、基準点と合格点で判定する ──
// 判定の線は年によって変わる。初期値は令和6年度の目安（択一の基準点37.5・記述の基準点31.5・合格点78.0）。設定で変えられる
const REHEARSAL_DEFAULT = { mcBase: 37.5, descBase: 31.5, pass: 78 };
const rehearsalCfg = (state) => ({ ...REHEARSAL_DEFAULT, ...((normRpg(state.rpg).rehearsal || {}).cfg || {}) });
function RehearsalRun({ state, run, actions, recordAnswer, startTimer, stopTimer, onExit }) {
  const { pool, full, minutes } = run;
  const [phase, setPhase] = useState("mc"); // mc（択一）| desc（記述の自己採点）| done
  const [idx, setIdx] = useState(0);
  const [showAnswer, setShowAnswer] = useState(false);
  const [res, setRes] = useState([]); // {bankId, qId, correct}
  const [land, setLand] = useState("");
  const [bldg, setBldg] = useState("");
  const [out, setOut] = useState(null);
  const [startMs] = useState(() => Date.now());
  const [mcMs, setMcMs] = useState(0);
  const [now, setNow] = useState(Date.now());
  const timerStartedByMe = useRef(false);
  const limitMs = minutes * 60000;
  const kj = usePastData("kijutsu");
  const [kjPick, setKjPick] = useState(null); // {land: "L-R6", bldg: "B-R6"}
  const [kjOpen, setKjOpen] = useState(null); // {part: "land"|"bldg", t0}
  const [kjTime, setKjTime] = useState({ land: 0, bldg: 0 });
  useEffect(() => { if (kj && !kjPick) { const pick = (k) => { const l = kj.filter((y) => y.kind === k); return l.length ? l[Math.floor(Math.random() * l.length)].id : null; }; setKjPick({ land: pick("land"), bldg: pick("bldg") }); } }, [kj]);
  useEffect(() => {
    if (!state.timer.startMs) { startTimer(null, "qa"); timerStartedByMe.current = true; }
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => { clearInterval(t); if (timerStartedByMe.current) { stopTimer(); timerStartedByMe.current = false; } };
  }, []);
  const left = Math.max(0, limitMs - (now - startMs));
  const mmss = (ms) => { const m = Math.floor(ms / 60000); return `${m >= 60 ? `${Math.floor(m / 60)}:${String(m % 60).padStart(2, "0")}` : m}:${String(Math.floor((ms % 60000) / 1000)).padStart(2, "0")}`; };
  const endMc = (list) => { setMcMs(Date.now() - startMs); setShowAnswer(false); if (full) setPhase("desc"); else finish(list, "", ""); };
  const finish = (list, l, b) => {
    if (timerStartedByMe.current) { stopTimer(); timerStartedByMe.current = false; }
    const mcOk = list.filter((x) => x.correct).length;
    const split = full ? { mc: Math.round(mcMs / 60000), land: Math.round(kjTime.land / 60000), bldg: Math.round(kjTime.bldg / 60000) } : null;
    const o = actions.rehearsalFinish({ full, mcOk, mcN: pool.length, land: Math.min(25, Number(l) || 0), bldg: Math.min(25, Number(b) || 0), min: (Date.now() - startMs) / 60000, split, years: full && kjPick ? kjPick : null });
    SFX.play(o.pass ? "levelup" : "result");
    setOut({ ...o, mcOk, used: Date.now() - startMs });
    setPhase("done");
  };
  // 択一の途中で時間切れ → 残りは不正解として記述へ
  useEffect(() => { if (left <= 0 && phase === "mc") endMc(res); }, [left]);
  const head = (label) => (
    <div className="flex items-center justify-between jp text-xs">
      <button onClick={() => { if (confirm("リハーサルをやめますか？（記録は残りません）")) onExit(); }} className="flex items-center gap-1" style={{ color: "var(--ink-soft)" }}><XIcon size={14} /> やめる</button>
      <span style={{ color: "var(--ink-soft)" }}>{label}</span>
      <span style={{ fontWeight: 800, color: left < 10 * 60000 ? "var(--brick)" : "var(--sky-deep)", fontVariantNumeric: "tabular-nums" }}>残り {mmss(left)}</span>
    </div>
  );

  if (phase === "done" && out) {
    const row = (label, v, line, okv) => (
      <div className="flex items-center gap-2 px-3 py-2" style={{ background: okv ? "var(--cream)" : "var(--paper)", border: `1px solid ${okv ? "var(--gold)" : "var(--rule-soft)"}`, borderRadius: 8 }}>
        <span className="text-xs flex-1" style={{ fontWeight: 700 }}>{label}</span>
        <span className="text-sm" style={{ fontWeight: 800 }}>{v}点</span>
        <span className="text-[10px] w-20 text-right" style={{ color: "var(--ink-mute)" }}>{line}</span>
        <span className="text-base w-5 text-center" style={{ color: okv ? "var(--gold)" : "var(--brick)", fontWeight: 800 }}>{okv ? "○" : "×"}</span>
      </div>
    );
    const wrongs = res.filter((x) => !x.correct).map((x) => { const b = state.questionBanks.find((bb) => bb.id === x.bankId); return b && (b.questions || []).find((qq) => qq.id === x.qId); }).filter(Boolean);
    return (
      <Box title="本番リハーサル：結果" icon={<Award size={18} />}>
        <div className="jp text-center py-2">
          <div className="text-[11px]" style={{ color: "var(--ink-mute)" }}>{full ? "本番と同じ形" : "択一だけ"} ・ {mmss(out.used)}（択一 {mmss(mcMs)}{full && (kjTime.land || kjTime.bldg) ? `・土地 ${mmss(kjTime.land)}・建物 ${mmss(kjTime.bldg)}` : ""}）</div>
          <div style={{ fontSize: 40, fontWeight: 800, color: out.pass ? "var(--gold)" : "var(--ink)", fontFamily: "'Cinzel', 'Shippori Mincho B1', serif" }}>{full ? out.total : out.mc}<span className="text-base">点</span></div>
          <div className="text-sm" style={{ fontWeight: 800, color: out.pass ? "var(--gold)" : "var(--brick)" }}>{out.pass ? (full ? "合格ラインを突破しました！" : "択一の基準点クリア！") : full ? "合格ラインまで、あと一歩" : "択一の基準点まで、あと一歩"}</div>
        </div>
        <div className="jp space-y-1.5 mb-3">
          {row(`択一（${out.mcOk}/${pool.length}問）`, out.mc, `基準点 ${out.cfg.mcBase}`, out.mcOkLine)}
          {full && row("記述（土地・建物）", out.desc, `基準点 ${out.cfg.descBase}`, out.descOkLine)}
          {full && row("合計", out.total, `合格点 ${out.cfg.pass}`, out.total >= out.cfg.pass)}
        </div>
        {!out.pass && <p className="jp text-[11px] mb-2 text-center" style={{ color: "var(--ink-soft)" }}>{!out.mcOkLine ? `択一はあと${Math.max(1, Math.ceil((out.cfg.mcBase - out.mc) / 2.5))}問の正解で基準点です。` : full && !out.descOkLine ? `記述はあと${Math.round((out.cfg.descBase - out.desc) * 10) / 10}点で基準点です。` : full ? `合計はあと${Math.round((out.cfg.pass - out.total) * 10) / 10}点で合格点です。` : ""}</p>}
        <div className="jp text-xs text-center mb-3" style={{ color: "var(--gold)", fontWeight: 700 }}>{out.reward}</div>
        {wrongs.length > 0 && (
          <details className="jp text-xs mb-3">
            <summary style={{ cursor: "pointer", color: "var(--ink-soft)" }}>まちがえた問題（{wrongs.length}問）を見る</summary>
            <div className="space-y-1 mt-1">
              {wrongs.map((w) => <div key={w.id} className="p-2" style={{ background: "var(--paper)", border: "1px solid var(--rule-soft)" }}><div>{renderQText(w.q, w.q_formats, w.a)}</div><div className="mt-1" style={{ color: "var(--sky-deep)" }}>→ {renderFormattedText(w.a, w.a_formats)}</div></div>)}
            </div>
          </details>
        )}
        <button onClick={onExit} className="jp btn-primary w-full py-2">鍛錬にもどる</button>
      </Box>
    );
  }

  if (phase === "desc" && kjOpen && kj) {
    const y = kj.find((x) => x.id === kjPick[kjOpen.part]);
    const close = () => { setKjTime((t) => ({ ...t, [kjOpen.part]: t[kjOpen.part] + (Date.now() - kjOpen.t0) })); setKjOpen(null); };
    if (y) return (
      <div className="space-y-3">
        {head(kjOpen.part === "land" ? "記述・土地（第21問）" : "記述・建物（第22問）")}
        <KijutsuRun key={y.id} y={y} state={state} actions={actions} onExit={close} startTimer={startTimer} stopTimer={stopTimer} timerOn={true} exitLabel="リハーサルの記述へもどる" onScored={(sc) => { const v = String(Math.round((sc / 100) * 25 * 2) / 2); if (kjOpen.part === "land") setLand(v); else setBldg(v); }} />
      </div>
    );
  }
  if (phase === "desc") {
    const inp = (v, set, l) => (
      <label className="text-xs flex items-center gap-2" style={{ color: "var(--ink)" }}><span className="w-24" style={{ fontWeight: 700 }}>{l}</span><input type="number" inputMode="decimal" step="0.5" className="rpg-input" value={v} onChange={(e) => set(e.target.value)} placeholder="例：16" /><span className="whitespace-nowrap">/ 25点</span></label>
    );
    return (
      <div className="space-y-3">
        {head("記述式（書式）")}
        <Box title="記述式（書式）の時間です" icon={<Pencil size={18} />}>
          <div className="jp space-y-2">
            <p className="text-xs" style={{ color: "var(--ink-soft)" }}>択一 {res.filter((x) => x.correct).length}/{pool.length}問 正解（{mmss(mcMs)}）。残りの時間で、手元の書式の問題（土地・建物の2問）を紙で解いてください。解き終えたら、模範解答で自己採点して点数を入れます。</p>
            {kj && kjPick && (
              <div className="p-2 space-y-1.5" style={{ background: "var(--cream)", border: "1px solid var(--rule-soft)", borderRadius: 8 }}>
                <div className="text-[11px]" style={{ fontWeight: 800 }}>記述式の道場の本試験で解く（自己採点の点を25点満点に直して入れます）</div>
                {[["land", "土地"], ["bldg", "建物"]].map(([part, l]) => (
                  <div key={part} className="flex items-center gap-1.5">
                    <span className="text-[11px] w-10" style={{ fontWeight: 700 }}>{l}</span>
                    <select value={kjPick[part] || ""} onChange={(e) => setKjPick({ ...kjPick, [part]: e.target.value })} className="rpg-input flex-1" style={{ fontSize: 12 }}>
                      {kj.filter((y) => y.kind === part).sort((a, b) => a.year - b.year).map((y) => <option key={y.id} value={y.id}>{y.label} {y.title}</option>)}
                    </select>
                    <button onClick={() => setKjOpen({ part, t0: Date.now() })} className="btn-sky px-2 py-1 text-[11px]">答案を書く</button>
                  </div>
                ))}
                {(kjTime.land > 0 || kjTime.bldg > 0) && <div className="text-[10px]" style={{ color: "var(--ink-soft)" }}>かかった時間：土地 {mmss(kjTime.land)}・建物 {mmss(kjTime.bldg)}</div>}
              </div>
            )}
            {inp(land, setLand, "土地（第21問）")}
            {inp(bldg, setBldg, "建物（第22問）")}
            <button onClick={() => finish(res, land, bldg)} className="btn-primary w-full py-2">採点を終えて結果を見る</button>
            {left <= 0 && <p className="text-[11px] text-center" style={{ color: "var(--brick)", fontWeight: 700 }}>時間になりました。解けたところまでで採点しましょう。</p>}
          </div>
        </Box>
      </div>
    );
  }

  const item = pool[idx];
  const bank = item ? state.questionBanks.find((b) => b.id === item.bankId) : null;
  const q = bank ? (bank.questions || []).find((x) => x.id === item.qId) : null;
  const answer = (correct, meta) => {
    if (!q) return;
    recordAnswer(item.bankId, q.id, correct, meta);
    const list = [...res, { bankId: item.bankId, qId: q.id, correct }];
    setRes(list);
    setShowAnswer(false);
    if (idx + 1 >= pool.length) endMc(list);
    else setIdx(idx + 1);
  };
  if (!q) { if (idx + 1 < pool.length) setTimeout(() => setIdx(idx + 1), 0); else setTimeout(() => endMc(res), 0); return null; }
  return (
    <div className="space-y-3">
      {head(`択一 ${idx + 1}/${pool.length}問`)}
      <div className="flex gap-0.5">{pool.map((_, i) => <span key={i} className="flex-1" style={{ height: 5, borderRadius: 2, background: i < res.length ? (res[i].correct ? "#d6b56a" : "#c9564e") : i === idx ? "var(--sky-deep)" : "var(--beige)" }} />)}</div>
      <div className="rpg-box p-1">
        <div className="rpg-inner-border min-h-[180px] flex flex-col">
          <div className="jp text-[10px] mb-2" style={{ color: "var(--ink-mute)" }}>第{idx + 1}問　{bank.name}</div>
          <div className="qtext jp text-base md:text-lg flex-1 break-words" style={{ color: "var(--ink)" }}>{renderQText(q.q, q.q_formats, q.a, true)}</div>
          <QuestionImages bankId={bank.id} question={q} side="q" />
          {showAnswer ? (
            <>
              <div className="jp text-[10px] mt-3 mb-1" style={{ color: "var(--gold)" }}>答え</div>
              <div className="qtext jp text-base md:text-lg break-words p-2" style={{ background: "var(--sky-pale)", border: "1px solid var(--gold)", color: "var(--ink)" }}>{renderFormattedText(q.a, q.a_formats)}</div>
              <QuestionImages bankId={bank.id} question={q} side="a" />
              <AnswerPanel onAnswer={answer} question={q} srSettings={effectiveSr(state)} />
            </>
          ) : (
            <RevealButton q={q} onReveal={() => setShowAnswer(true)} />
          )}
        </div>
      </div>
    </div>
  );
}
const REGION_INFO = {
  "不動産登記法の王都": { guardian: "登記の番人", icon: "🗿", boss: "golem", emblem: { name: "王都の紋章", fx: { xpPct: 5 } } },
  "民法の古の森": { guardian: "契約の大樹", icon: "👻", boss: "ghost", emblem: { name: "森の紋章", fx: { critPct: 2 } } },
  "区分所有の双子塔": { guardian: "共用部の双璧", icon: "🗿", boss: "golem", emblem: { name: "双子塔の紋章", fx: { dmgCutPct: 5 } } },
  "調査士法の砦": { guardian: "砦の審判者", icon: "🦹", boss: "shadow", emblem: { name: "砦の紋章", fx: { goldPct: 10 } } },
  "測量の星見台": { guardian: "星読みの天秤", icon: "🐉", boss: "dragon", emblem: { name: "星見台の紋章", fx: { dropPct: 15 } } },
  "書式の迷宮": { guardian: "迷宮の写本師", icon: "👹", boss: "maou", emblem: { name: "迷宮の紋章", fx: { bossDmgPct: 10 } } },
  "未踏の地": { guardian: "霧の番犬", icon: "🟢", boss: "slime", emblem: { name: "開拓の紋章", fx: { hpPlus: 10 } } },
};
// 資格の世界の地域（WORLD_PRESETS の regions）と、設定のない地域の守護者・紋章
const PRESET_REGIONS = new Map(WORLD_PRESETS.flatMap((w) => w.regions.map((x) => [x.name, x])));
const genericRegionInfo = (name) => ({ guardian: `${name}の番人`, icon: "🟢", boss: "slime", emblem: { name: `${String(name).replace(/の地$/, "")}の紋章`, fx: { hpPlus: 5 } } });
const regionInfo = (name) => REGION_INFO[name] || PRESET_REGIONS.get(name) || genericRegionInfo(name);
// 地域の物語（はじまり・節・制覇）：資格の世界の設定に arc があればそれ、なければ src/data/story.js の regionArc
const worldArc = (name) => (PRESET_REGIONS.get(name) || {}).arc || regionArc(name);
const regionCleared = (r, name) => !!(r.regions && r.regions[name] && r.regions[name].cleared);
// ── 仲間：地域を解放するたびに1人ずつ加わる（1つ目→リーネ、2つ目→カイ、3つ目→ミラ）。会話に登場し、小さなボーナスをくれる ──
const ALLIES = [
  { id: "rine", name: "リーネ", role: "登記官見習い", img: "ally-registrar.jpg", face: [50, 8], need: 1, fx: { xpPct: 3 }, likes: ["不動産登記法の王都", "区分所有の双子塔"], likeText: "不動産登記法・区分所有法・条文の穴埋め（登記）",
    intro: ["はじめまして！ 登記官見習いのリーネです。王都の登記所で働いています。", "申請の期限や、誰が申請するのか……そういう細かいところなら任せてください！"],
    cheer: "「誰が・いつまでに・何を」を押さえれば、登記の問題はぐっと楽になりますよ！" },
  { id: "kai", name: "カイ", role: "測量士", img: "ally-surveyor.jpg", face: [50, 7], need: 2, fx: { critPct: 2 }, likes: ["測量の星見台"], likeText: "測量・計算ドリル",
    intro: ["……測量士のカイだ。星見台で、境界の座標を記録している。", "計算と図面のことなら、手を貸そう。"],
    cheer: "計算は、手を動かした回数がものを言う。同じ問題でも、もう一度解いてみるといい。" },
  { id: "mira", name: "ミラ", role: "記録探索者", img: "ally-explorer.jpg", face: [11, 11], need: 3, fx: { dropPct: 10 }, likes: ["民法の古の森", "調査士法の砦", "書式の迷宮"], likeText: "民法・調査士法・書式",
    intro: ["やっほー！ 記録探索者のミラだよ。古い記録や判例を探して、国じゅうを旅してるの。", "民法や書式で迷ったら、具体的な場面を思い浮かべるのがコツ！ 一緒に行こう！"],
    cheer: "覚えにくいところは、物語みたいに場面を思い浮かべてみて！ ぐっと覚えやすくなるよ。" },
];
// 魔法学院の三人：試練の塔を登ると出会う（towerNeed 階を突破したとき）
ALLIES.push(
  { id: "kaito", group: "academy", name: "カイト", role: "魔法学科の学生", img: "ally-kaito.jpg", face: [52, 4], towerNeed: 5, fx: { bossDmgPct: 5 }, likes: ["不動産登記法の王都", "調査士法の砦"], likeText: "不動産登記法・調査士法",
    intro: ["僕はカイト。魔法学科の学生だ。まとめ役……ということになっている。", "一人で登るより、仲間と登るほうがずっと遠くまで行ける。"], cheer: "知識と仲間と。それがあれば、僕たちはもっと強くなれる。" },
  { id: "serena", group: "academy", name: "セレナ", role: "魔法学科の学生", img: "ally-serena.jpg", face: [26, 17], towerNeed: 15, fx: { dmgCutPct: 8 }, likes: ["民法の古の森", "区分所有の双子塔"], likeText: "民法・区分所有法",
    intro: ["セレナです。魔法学科の学生で、魔法と本が大好きです。", "たくさんの世界を見て、たくさんのことを知りたいの。"], cheer: "毎日少しずつ水をあげれば、いつか花が咲きます。今日もいっしょに、がんばりましょうね。" },
  { id: "raven", group: "academy", name: "レイヴン", role: "魔法学科の学生", img: "ally-raven.jpg", face: [70, 6], towerNeed: 30, fx: { xpPct: 3, critPct: 1 }, likes: ["測量の星見台", "書式の迷宮"], likeText: "測量・書式・計算ドリル・作図",
    intro: ["……レイヴンだ。魔法学科の学生。", "興味があるんだ。君たちがどこまでやれるのか。"], cheer: "才能より、続けたかどうかだよ。……今日も、置いていかれないようにね。" },
);
// 冒険の仲間（2026年10月21日）：ストーリークエストをクリアした話の数（storyNeed）で出会う。絵は利用者のイラストフォルダの設定画とミニキャラ
ALLIES.push(
  { id: "lilia", group: "story", name: "リリア", role: "癒しの神官", img: "chibi/lilia.webp", face: [57, 20], storyNeed: 5, fx: { dmgCutPct: 5 }, likes: ["民法の古の森", "調査士法の砦"], likeText: "民法・調査士法",
    intro: ["はじめまして、リリアです！ みんなの傷を癒やすのがお仕事です。", "まちがえても大丈夫。何度でも、わたしが支えますから！"], cheer: "まちがえた問題は、伸びしろです。いっしょに、もう一回だけ見直しましょう！" },
  { id: "ezra", group: "story", name: "エズラ", role: "調査士", img: "ally-ezra.jpg", face: [22, 15], storyNeed: 15, fx: { critPct: 2 }, likes: ["不動産登記法の王都", "測量の星見台"], likeText: "不動産登記法・測量",
    intro: ["エズラ・スカイマップ、調査士です！ 地図に描かれていない景色を探して旅をしています。", "境界も、知識も、まだ見ぬ場所がたくさん。みんなで一緒に見つけにいこう！"], cheer: "知らない問題は、まだ地図にない景色。きっと見つけにいこう！" },
  { id: "fin", group: "story", name: "フィン", role: "狩人", img: "ally-fin.jpg", face: [23, 6], storyNeed: 30, fx: { dropPct: 5 }, likes: ["民法の古の森", "区分所有の双子塔"], likeText: "民法・区分所有法",
    intro: ["フィン・グリーンウッド。狩人だ。相棒の鷹と、森や空を見て回っている。", "見つけ、知り、守る。広い世界には、まだ知らない美しいものがあふれている。"], cheer: "遠くの真実を見抜くには、まず目の前の一問をよく見ることだ。" },
  { id: "mirei", group: "story", name: "ミレイ", role: "錬金術師", img: "ally-mirei.jpg", face: [35, 7], storyNeed: 50, fx: { xpPct: 3 }, likes: ["書式の迷宮", "区分所有の双子塔"], likeText: "書式・区分所有法",
    intro: ["ミレイ・アルケミア、錬金術師だよ！ ひらめきを、かたちにするのが大好き！", "知らないこと、まだまだたくさん！ 世界は不思議でいっぱいだよ！"], cheer: "うまくいかなくても、調合をちょっと変えればいいの！ 覚え方も同じだよ。" },
  { id: "claude", group: "story", name: "クロード", role: "機工師", img: "ally-claude.jpg", face: [46, 1], storyNeed: 75, fx: { bossDmgPct: 5 }, likes: ["測量の星見台", "調査士法の砦"], likeText: "測量・調査士法・計算",
    intro: ["……クロード・ギアハート。機工師だ。仕組みで、世界を動かす。", "まだ見ぬ仕組みが、この世界をもっと面白くする。"], cheer: "知識を、動かす力に。仕組みが分かれば、問題はただの部品の組み合わせだ。" },
);
const allyById = (id) => ALLIES.find((a) => a.id === id) || null;
// ストーリークエストでクリアした話の数（★1以上）
const storyClears = (r) => Object.values(r.sq || {}).filter((x) => x && (x.stars || 0) >= 1).length;
const clearedCount = (r) => Object.values(r.regions || {}).filter((x) => x && x.cleared).length;
// 仲間の加入（2026年10月26日に作り直し）：はじめはリーネだけ。ほかの仲間は、このしくみを入れた時点（rpg.recruit.base）から
//   ストーリーを何話・試練の塔を何階・地域の守護者を何体進めたかで、順に加わる。加入した仲間は rpg.recruit.seen に記録して出会いの会話を出す
const ALLY_JOIN = {
  rine: { k: "start" }, kai: { k: "story", n: 2 }, lilia: { k: "tower", n: 3 }, kaito: { k: "tower", n: 6 }, mira: { k: "story", n: 8 },
  serena: { k: "tower", n: 12 }, ezra: { k: "story", n: 15 }, raven: { k: "tower", n: 20 }, fin: { k: "region", n: 1 }, mirei: { k: "story", n: 30 }, claude: { k: "tower", n: 35 },
};
const recruitNow = (r) => ({ sq: storyClears(r), fl: (r.tower && r.tower.floor) || 0, cl: clearedCount(r) });
const recruitBase = (r) => (r.recruit && r.recruit.base) || recruitNow(r); // 記録がないあいだは「いま」が出発点（はじめの仲間だけ）
function joinProg(a, r) {
  const j = ALLY_JOIN[a.id] || { k: "start" };
  if (j.k === "start") return { j, have: 0, need: 0, base: 0 };
  const key = j.k === "story" ? "sq" : j.k === "tower" ? "fl" : "cl";
  const base = recruitBase(r)[key] || 0;
  const need = j.k === "tower" ? Math.min(j.n, Math.max(0, TOWER_MAX - base)) : j.n; // 塔の上に着いていたら、そこまで
  return { j, have: Math.max(0, recruitNow(r)[key] - base), need, base };
}
const allyCondMet = (a, r) => { const p = joinProg(a, r); return p.have >= p.need; };
// 加入している仲間：はじめの仲間・試練に合格した仲間（trial）・これまでに加入した仲間（seen）
const alliesJoined = (r) => ALLIES.filter((a) => { const k = (ALLY_JOIN[a.id] || { k: "start" }).k; const rc = r.recruit || {}; return k === "start" || (rc.seen || {})[a.id] || (rc.trial || {})[a.id]; });
// 試練を待っている仲間（条件に届いたが、まだ試練に合格していない）
const alliesReady = (r) => { const j = new Set(alliesJoined(r).map((a) => a.id)); return ALLIES.filter((a) => ALLY_SKILLS[a.id] && !j.has(a.id) && allyCondMet(a, r)); };
const ALLY_TRIAL_N = 5, ALLY_TRIAL_PASS = 0.6; // 仲間の試練：5問中3問
const startAllyTrial = (allyId) => window.dispatchEvent(new CustomEvent("sq-ally-trial", { detail: { allyId } }));
// 仲間との絆：得意分野の問題に正解するたびに1つ深まる（rpg.bonds）。Lv2〜5で物語が開き、仲間の効果が強くなる
const BOND_LV = [0, 30, 100, 250, 500];
const bondLevel = (pts) => BOND_LV.filter((t) => (pts || 0) >= t).length;
const bondFx = (a, r) => { const lv = bondLevel((r.bonds || {})[a.id]); const k = 1 + (lv - 1) * 0.5; return Object.fromEntries(Object.entries(a.fx).map(([key, v]) => [key, Math.round(v * k * 10) / 10])); };
const addBond = (x, id, n) => (n > 0 && alliesJoined(x).some((a) => a.id === id) ? { ...x, bonds: { ...(x.bonds || {}), [id]: ((x.bonds || {})[id] || 0) + n } } : x);
// ホームの予告：試練を待つ仲間か、あと1つで試練の仲間（2026年10月26日）
function AllyOmen({ state, onTrial }) {
  const r = normRpg(state.rpg);
  const ready = alliesReady(r);
  if (ready.length) {
    const a = ready[0];
    return (
      <button onClick={() => onTrial(a.id)} className="jp w-full mb-3 flex items-center gap-3 px-4 py-2.5 text-left" style={{ borderRadius: 12, background: "linear-gradient(90deg, #f6ead0, #fdfbf5)", border: "1.5px solid var(--gold)", cursor: "pointer" }}>
        {CHIBI[a.id] ? <PartyFace id={a.id} size={40} /> : <span style={{ fontSize: 26 }}>⚔</span>}
        <span className="flex-1 min-w-0">
          <span className="block text-[14px]" style={{ fontWeight: 800, color: "var(--ink)" }}>{a.name}が試練を待っています{ready.length > 1 ? `（ほか${ready.length - 1}人）` : ""}</span>
          <span className="block text-[11px]" style={{ color: "var(--ink-soft)" }}>{a.role}「あなたの力を見せてください」　{ALLY_TRIAL_N}問中{Math.round(ALLY_TRIAL_N * ALLY_TRIAL_PASS)}問で仲間に</span>
        </span>
        <span style={{ color: "var(--sky-deep)", fontWeight: 900 }}>▶</span>
      </button>
    );
  }
  const joined = new Set(alliesJoined(r).map((a) => a.id));
  const near = ALLIES.filter((a) => ALLY_SKILLS[a.id] && !joined.has(a.id)).map((a) => ({ a, p: joinProg(a, r) })).filter((x) => x.p.need - x.p.have === 1)[0];
  if (!near) return null;
  const k = near.p.j.k;
  return (
    <div className="jp mb-3 flex items-center gap-3 px-4 py-2.5" style={{ borderRadius: 12, background: "var(--paper)", border: "1px dashed var(--rule)" }}>
      <span style={{ filter: "grayscale(1) brightness(0.35)", display: "inline-flex" }}>{CHIBI[near.a.id] ? <PartyFace id={near.a.id} size={40} /> : <span style={{ fontSize: 26 }}>👤</span>}</span>
      <span className="flex-1 min-w-0">
        <span className="block text-[13px]" style={{ fontWeight: 800, color: "var(--ink)" }}>🌫 だれかの気配がする……</span>
        <span className="block text-[11px]" style={{ color: "var(--ink-soft)" }}>{k === "story" ? "ストーリークエストをあと1話" : k === "tower" ? "試練の塔をあと1階" : "地域の守護者をあと1体"}で、新しい仲間が試練を出してくれそうです。</span>
      </span>
    </div>
  );
}

// 仲間の立ち絵のふちを、上下左右ともやわらかくぼかす（2つのぼかしの重なったところだけ見せる）
const ALLY_MASK = "linear-gradient(to bottom, transparent 0%, #000 12%, #000 72%, transparent 100%), linear-gradient(to right, transparent 0%, #000 18%, #000 82%, transparent 100%)";
// 会話の画面（下からせり上がる会話窓。タップで次へ）
function StoryTalk({ state, talk, onClose }) {
  const th = BATTLE_THEME[(state.displaySettings && state.displaySettings.theme) || "white"] || BATTLE_THEME.white;
  const pet = getPetInfo(state);
  const joined = new Set(alliesJoined(normRpg(state.rpg)).map((a) => a.id));
  // 相棒がいないときは相棒のせりふを、まだ仲間になっていない仲間のせりふを飛ばす
  const lines = talk.lines.filter(([who]) => (who === "pet" ? !!pet : allyById(who) ? joined.has(who) : true));
  const [i, setI] = useState(0);
  const line = lines[Math.min(i, lines.length - 1)];
  if (!line) return null;
  const who = line[0];
  const ally = allyById(who);
  const isPet = who === "pet";
  const isShadow = who === "shadow";
  const next = () => { if (i + 1 >= lines.length) onClose(); else setI(i + 1); };
  const face = (url, f, filter, size) => <div key={size ? url : undefined} style={{ width: 64, height: 64, borderRadius: "50%", flexShrink: 0, border: `2px solid ${filter ? "#6c5a96" : "#b08a3e"}`, backgroundColor: filter ? "#2a2440" : "#e9e4d6", backgroundImage: `url(${url})`, backgroundSize: size || "300% auto", backgroundPosition: `${f[0]}% ${f[1]}%`, filter, animation: size ? "sqFadeIn .25s ease-out" : undefined }} />;
  const heroExpr = ((state.displaySettings && state.displaySettings.theme) || "white") === "white";
  return (
    <div className="fixed inset-0 flex items-end justify-center jp" style={{ zIndex: 65, animation: "sqFadeIn .3s ease-out" }} onClick={next}>
      {/* 背景：描きおろしの景色をうっすらと */}
      <div className="absolute inset-0" style={{ background: `rgba(10,14,30,0.35) url(${ART_URL}scene.jpg) center/cover no-repeat` }} />
      <div className="absolute inset-0" style={{ background: "linear-gradient(180deg, rgba(10,14,30,0.15) 0%, rgba(10,14,30,0.55) 100%)" }} />
      {/* 話している人の大きな姿（仲間のときだけ） */}
      {ally && <img key={who} src={`${ART_URL}${ally.img}`} alt="" className="absolute bottom-0 right-0 md:right-[8%] h-[70vh] pointer-events-none" style={{ objectFit: "contain", animation: "sqFadeIn .35s ease-out", WebkitMaskImage: ALLY_MASK, maskImage: ALLY_MASK, WebkitMaskComposite: "source-in", maskComposite: "intersect", opacity: 0.97 }} />}
      <div className="w-full max-w-2xl m-3 p-4 relative" style={{ background: "rgba(253,251,245,0.97)", border: "1px solid #b08a3e", borderRadius: 10, boxShadow: "inset 0 0 0 3px #fdfbf5, inset 0 0 0 4px rgba(176,138,62,.45), 0 10px 30px rgba(0,0,0,0.3)", color: "#22335c", cursor: "pointer" }}>
        <div className="text-[11px] mb-2" style={{ color: "#b08a3e", fontWeight: 800, letterSpacing: "0.15em", fontFamily: "'Shippori Mincho B1', serif" }}>{talk.title}</div>
        <div className="flex items-start gap-3">
          {isPet
            ? <div style={{ width: 64, height: 64, borderRadius: "50%", flexShrink: 0, border: "2px solid #b08a3e", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 34, background: "#f6ead0", overflow: "hidden" }}>{pet.type.art && pet.type.art[pet.stage] ? <PetIcon pet={pet} size={64} style={{ border: "none", boxShadow: "none" }} /> : pet.icon}</div>
            : ally ? face(`${ART_URL}${ally.img}`, ally.face) : isShadow ? face(th.avatar, th.face, SHADOW_FILTER) : heroExpr ? face(HERO_FACES[exprOfLine(line[1])], [50, 22], undefined, "cover") : face(th.avatar, th.face)}
          <div className="flex-1 min-w-0">
            <div className="text-xs mb-1" style={{ fontWeight: 800, color: "#5b6b8c" }}>{isPet ? pet.name : ally ? `${ally.name}（${ally.role}）` : isShadow ? "影の受験生" : heroStage(state.player.level).name}</div>
            <div key={i} className="text-[15px] md:text-[17px] leading-relaxed" style={{ fontFamily: "'Shippori Mincho B1', serif", fontWeight: 700, animation: "sqFadeIn .25s ease-out" }}>{line[1]}</div>
          </div>
        </div>
        <div className="flex justify-between items-center mt-2 text-[10px]" style={{ color: "#8a96b0" }}>
          <button onClick={(e) => { e.stopPropagation(); onClose(); }} style={{ background: "none", border: "none", color: "#8a96b0", textDecoration: "underline", cursor: "pointer" }}>スキップ</button>
          <span>{i + 1} / {lines.length}　タップで次へ ◆</span>
        </div>
      </div>
    </div>
  );
}

// ── 魔王城の5階層：模試の塔の成績と地域の解放で、1階ずつ攻略していく ──
const CASTLE_FLOORS = [
  { name: "城門", need: "模試の塔（20階層）で基準点75%", test: (c) => (c.best[20] || 0) >= BASE_LINE, reward: { gold: 150, star: 1 } },
  { name: "回廊", need: "模試の塔（40階層）で基準点75%", test: (c) => (c.best[40] || 0) >= BASE_LINE, reward: { gold: 250, star: 2 } },
  { name: "鏡の間", need: "模試の塔（40階層）で合格ライン85%", test: (c) => (c.best[40] || 0) >= PASS_LINE, reward: { gold: 350, star: 2, sage: 1 } },
  { name: "玉座の前", need: "すべての地域を解放する", test: (c) => c.allCleared, reward: { gold: 500, star: 3, sage: 1 } },
  { name: "玉座の間", need: "模試の塔（60階層）で合格ライン85%、かつ合格力85%", test: (c) => (c.best[60] || 0) >= PASS_LINE && c.power >= PASS_LINE, reward: { gold: 1000, star: 5, sage: 3 } },
];
const castleCtx = (state, pp) => { const r = normRpg(state.rpg); const regs = pp.regions.filter((g) => g.total > 0); return { best: dungeonBestOf(r, curWorld(state).id), allCleared: regs.length > 0 && regs.every((g) => regionCleared(r, g.name)), power: pp.power }; };
const rewardText = (rw) => [rw.gold && `${rw.gold}G`, rw.frag && `欠片×${rw.frag}`, rw.star && `星霊石×${rw.star}`, rw.sage && `賢者の結晶×${rw.sage}`].filter(Boolean).join("・");

// ── 旅路（すごろく）：魔物を10体倒すごとに1マス進む。マスには宝箱・旅人・祠・町 ──
const JOURNEY_LEN = 300;
const JOURNEY_PER = 10;
const TOWNS = ["はじまりの村", "風見の宿場", "書庫の町", "境界石の里", "測量士の港", "星降る峠"];
function journeyEvent(i) {
  if (i > 0 && i % 50 === 0) return { kind: "town", icon: "🏠", name: TOWNS[(i / 50) % TOWNS.length], reward: { gold: 100, frag: 3 } };
  if (i % 13 === 0 && i > 0) return { kind: "shrine", icon: "⛩", name: "古い祠", reward: { star: 1 } };
  if (i % 10 === 0 && i > 0) return { kind: "chest", icon: "🎁", name: "道ばたの宝箱", reward: { gold: 40, frag: 1 } };
  if (i % 7 === 0 && i > 0) return { kind: "traveler", icon: "🧳", name: "旅人", reward: { gold: 20 }, quote: STUDY_QUOTES[i % STUDY_QUOTES.length] };
  return null;
}

// ── カテゴリの長期クエスト：フォルダ（科目）の中の問題集を1つずつ、★1〜★5まで地道に育てる ──
const CAT_TIERS = [
  { label: "全部の問題に出会う", test: (c) => c.s1 >= c.n, prog: (c) => [c.s1, c.n], reward: { gold: 50, frag: 2 } },
  { label: "半分を討伐する", test: (c) => c.s2 >= Math.ceil(c.n / 2), prog: (c) => [c.s2, Math.ceil(c.n / 2)], reward: { gold: 100, frag: 4 } },
  { label: "全部を討伐する", test: (c) => c.s2 >= c.n, prog: (c) => [c.s2, c.n], reward: { gold: 200, star: 1 } },
  { label: "半分を制覇する", test: (c) => c.s3 >= Math.ceil(c.n / 2), prog: (c) => [c.s3, Math.ceil(c.n / 2)], reward: { gold: 300, star: 2 } },
  { label: "全部を制覇する", test: (c) => c.s3 >= c.n, prog: (c) => [c.s3, c.n], reward: { gold: 500, sage: 1 } },
];
const catCounts = (b) => { const qs = b.questions || []; const st = qs.map(dexStatus); return { n: qs.length, s1: st.filter((s) => s >= 1).length, s2: st.filter((s) => s >= 2).length, s3: st.filter((s) => s >= 3).length }; };

// ============ ストーリークエスト：論点ごとの10〜20問を1話として、順に進めて地図を描いていく ============
// 章＝地域（科目のフォルダ）、節＝問題集（カテゴリ）、話＝問題集を出題順に10〜20問ずつ区切ったもの。
// 1話をクリアするたびに次の話が開き、地図に六角形の土地が1枚描かれる。進み具合は rpg.sq[`${問題集id}:${話の番号}`]
const SQ_TARGET = 15;
const SQ_CLEAR = 0.7; // クリア（★1）の正答率
const sqStarsOf = (acc) => (acc >= 0.999 ? 3 : acc >= PASS_LINE ? 2 : acc >= SQ_CLEAR ? 1 : 0);
// 1話の問題数：最初は10問から始めて、少しずつ長くする（第1・2話10問、第3・4話12問、第5話から15問）
const SQ_SIZES = [10, 10, 12, 12];
function chunkBank(b) {
  const qs = b.questions || [];
  const n = qs.length;
  if (!n) return [];
  const out = [];
  for (let i = 0, k = 0; i < n; k++) {
    const size = SQ_SIZES[k] || SQ_TARGET;
    out.push(qs.slice(i, i + size));
    i += size;
  }
  // 最後の話が短すぎる（5問未満）ときは、1つ前の話にまとめる
  if (out.length > 1 && out[out.length - 1].length < 5) { const last = out.pop(); out[out.length - 1] = out[out.length - 1].concat(last); }
  return out;
}
const sqCache = new WeakMap();
function regionQuests(g) {
  const out = [];
  g.banks.forEach((b) => {
    let ch = sqCache.get(b.questions || b);
    if (!ch) { ch = chunkBank(b); sqCache.set(b.questions || b, ch); }
    ch.forEach((qs, idx) => out.push({ key: `${b.id}:${idx}`, bank: b, idx, count: ch.length, qs }));
  });
  return out;
}
const sqStars = (r, key) => ((r.sq && r.sq[key] && r.sq[key].stars) || 0);
const sqOpen = (r, q) => q.idx === 0 || sqStars(r, `${q.bank.id}:${q.idx - 1}`) >= 1;
const SQ_MARKS = ["🏠", "🌲", "⛰", "🌉", "🗼", "⛲", "🏯", "⛪", "🌾", "🗿", "🏛", "🌋"];
const SMAP_ORDER = [0, 1, 5, 6, 8, 10, 11, 13, 14, 7, 9, 12, 15, 16, 18, 20, 21, 23, 24, 17, 19, 22, 2, 3, 4];
const SMAP_PER = SMAP_ORDER.length;

// ── ログインボーナス：その日はじめて開くとスタンプが1つ。7つで一巡（連続でなくてよい）。rpg.login = {last, count} ──
const LOGIN_REWARDS = [{ gold: 50 }, { frag: 2 }, { potion: 1 }, { gold: 100 }, { frag: 3 }, { star: 1 }, { gold: 200, sage: 1 }];
const loginRewardText = (rw) => [rw.gold && `${rw.gold}G`, rw.frag && `欠片×${rw.frag}`, rw.potion && `回復薬×${rw.potion}`, rw.star && `星霊石×${rw.star}`, rw.sage && `賢者の結晶×${rw.sage}`].filter(Boolean).join("・");
function LoginBonus({ state, onClaim }) {
  const lg = normRpg(state.rpg).login || { count: 0 };
  const slot = (lg.count || 0) % 7;
  const th = BATTLE_THEME[(state.displaySettings && state.displaySettings.theme) || "white"] || BATTLE_THEME.white;
  return (
    <div className="fixed inset-0 flex items-center justify-center jp" style={{ zIndex: 66, background: "rgba(10,14,30,0.5)", animation: "sqFadeIn .3s ease-out" }}>
      <div className="m-4 p-5 w-full max-w-md text-center" style={{ background: "#fdfbf5", border: "1px solid #b08a3e", borderRadius: 12, boxShadow: "inset 0 0 0 3px #fdfbf5, inset 0 0 0 4px rgba(176,138,62,.45), 0 12px 32px rgba(0,0,0,0.3)", color: "#22335c" }}>
        <div className="-mx-5 -mt-5 mb-1 relative" style={{ height: 110, borderRadius: "12px 12px 0 0", overflow: "hidden", background: `url(${ART_URL}scene.jpg) center 35%/cover no-repeat` }}>
          <div className="absolute inset-0" style={{ background: "linear-gradient(180deg, rgba(253,251,245,0) 40%, #fdfbf5 100%)" }} />
        </div>
        <div style={{ width: 64, height: 64, margin: "-44px auto 0", position: "relative", borderRadius: "50%", border: "2px solid #b08a3e", backgroundColor: "#e9e4d6", backgroundImage: `url(${th.avatar})`, backgroundSize: "300% auto", backgroundPosition: `${th.face[0]}% ${th.face[1]}%` }} />
        <div className="mt-2" style={{ fontFamily: "'Shippori Mincho B1', serif", fontWeight: 800, fontSize: 20, letterSpacing: "0.1em" }}>おかえりなさい</div>
        <div className="text-xs" style={{ color: "#5b6b8c" }}>今日も来てくれてうれしいです。ログインのしるしをどうぞ。（通算{(lg.count || 0) + 1}日目）</div>
        <div className="grid grid-cols-7 gap-1.5 mt-4">
          {LOGIN_REWARDS.map((rw, i) => {
            const got = i < slot, now = i === slot;
            return (
              <div key={i} className="flex flex-col items-center gap-1">
                <div style={{ width: "100%", aspectRatio: "1", borderRadius: "50%", display: "flex", alignItems: "center", justifyContent: "center", fontSize: i === 6 ? 13 : 11, fontWeight: 800,
                  background: got ? "radial-gradient(circle at 35% 30%, #fff3c4, #d6b56a)" : now ? "#f6ead0" : "#f3efe4", border: `2px solid ${got || now ? "#b08a3e" : "#d8c9a3"}`, color: got ? "#5f3f1f" : "#8f6f2c",
                  animation: now ? "sqfPulse 1.4s ease-in-out infinite" : undefined }}>{got ? "✓" : i + 1}</div>
                <div className="text-[9px] leading-tight" style={{ color: now ? "#22335c" : "#8a96b0", fontWeight: now ? 800 : 400, minHeight: 22 }}>{loginRewardText(rw)}</div>
              </div>
            );
          })}
        </div>
        <div className="text-sm mt-3" style={{ fontWeight: 800, color: "#b08a3e" }}>今日のしるし：{loginRewardText(LOGIN_REWARDS[slot])}</div>
        <button onClick={onClaim} className="btn-primary w-full py-2.5 mt-3 text-base">受け取る</button>
      </div>
      <style>{BATTLE_CSS}</style>
    </div>
  );
}

// ── 季節のイベント：期間中は自動で開催し、ボーナスが付く ──
const SEASON_EVENTS = [
  { id: "snow", name: "雪明かりの祭り", fx: { xpPct: 20 }, test: (md) => md >= "12-25" || md <= "01-07", until: (y, md) => (md >= "12-25" ? `${y + 1}-01-07` : `${y}-01-07`) },
  { id: "sakura", name: "桜の旅立ち", fx: { goldPct: 30 }, test: (md) => md >= "03-20" && md <= "04-07", until: (y) => `${y}-04-07` },
  { id: "summer", name: "真夏の特訓", fx: { dropPct: 30 }, test: (md) => md >= "08-01" && md <= "08-31", until: (y) => `${y}-08-31` },
];
function activeEvents(state) {
  const t = todayStr(), y = Number(t.slice(0, 4)), md = t.slice(5);
  const out = SEASON_EVENTS.filter((e) => e.test(md)).map((e) => ({ ...e, untilDate: e.until(y, md) }));
  const q = mainQual(state);
  const days = q && q.examDate ? daysUntil(q.examDate) : null;
  if (days !== null && days >= 0 && days <= 30) out.push({ id: "eve", name: "決戦前夜", fx: { xpPct: 30, critPct: 5 }, untilDate: q.examDate });
  return out;
}

// ── 試験日からの逆算プラン：合格力85%に届くには、1日に何問の新しい問題を覚えればよいか ──
// 覚えた問題は、復習を続ければ想起率およそ90%（目標記憶率）で保たれる、として計算する
function newTodayCount(state) {
  const d = new Date();
  const code = `${String(d.getFullYear()).slice(2)}${String(d.getMonth() + 1).padStart(2, "0")}${String(d.getDate()).padStart(2, "0")}`;
  let n = 0;
  state.questionBanks.forEach((b) => (b.questions || []).forEach((q) => { if (Array.isArray(q.ah) && q.ah.length > 0 && q.ah.length < AH_MAX && q.ah[0].startsWith(code)) n++; }));
  return n;
}
function examPlan(state, pp, qual) {
  const days = qual && qual.examDate ? daysUntil(qual.examDate) : null;
  if (!days || days <= 0 || pp.total === 0) return null;
  const unseen = pp.total - pp.seen;
  const need = Math.max(0, PASS_LINE * pp.total - pp.sumR);
  const learn = Math.min(unseen, Math.ceil(need / 0.9));
  const perDay = learn > 0 ? Math.max(1, Math.ceil(learn / days)) : 0;
  return { days, need, unseen, learn, perDay, done: newTodayCount(state), reached: need <= 0 };
}

// ── 仲間の勉強会：週に1回、加入している仲間が順番に主催。その仲間の得意分野（likes の地域）から10問。7割でクリア ──
const STUDY_GROUP_PASS = 0.7;

// ── 月ごとのランク戦：その月の回答・正解・学習時間で点数を出し、ランクが上がる。毎月1日にリセット ──
// 点数：1問答えるごとに1点、正解ならさらに1点、学習10分ごとに3点（回答は問題ごとの回答日の記録 ah から数える）
const SEASON_RANKS = [
  { id: "bronze", name: "ブロンズ", min: 0, color: "#b07a4a", reward: {} },
  { id: "silver", name: "シルバー", min: 300, color: "#8a96b0", reward: { gold: 100, frag: 2 } },
  { id: "gold", name: "ゴールド", min: 900, color: "#b08a3e", reward: { gold: 300, star: 1 } },
  { id: "platinum", name: "プラチナ", min: 1800, color: "#4f8eb3", reward: { gold: 600, star: 1, item: true } },
  { id: "legend", name: "レジェンド", min: 3000, color: "#8c79c8", reward: { gold: 1000, sage: 1, item: true } },
];
const seasonRank = (pts) => [...SEASON_RANKS].reverse().find((k) => pts >= k.min) || SEASON_RANKS[0];
const seasonRewardText = (rw) => [rw.gold && `${rw.gold}G`, rw.frag && `欠片×${rw.frag}`, rw.star && `星霊石×${rw.star}`, rw.sage && `賢者の結晶×${rw.sage}`, rw.item && "装備"].filter(Boolean).join("・");
const seasonCache = new Map();
function seasonPoints(state, ym) {
  const ck = `${ym}|${todayStr()}`;
  const c = seasonCache.get(ck);
  if (c && c.banks === state.questionBanks && c.log === state.studyLog) return c.res;
  const code = ym.slice(2, 4) + ym.slice(5, 7);
  let ans = 0, ok = 0;
  state.questionBanks.forEach((b) => (b.questions || []).forEach((q) => (q.ah || []).forEach((h) => { if (h.startsWith(code)) { ans++; if (!h.endsWith("w")) ok++; } })));
  const min = state.studyLog.filter((l) => String(l.date || "").startsWith(ym)).reduce((t, l) => t + (l.minutes || 0), 0);
  const res = { ans, ok, min, pts: ans + ok + Math.floor(min / 10) * 3 };
  seasonCache.set(ck, { banks: state.questionBanks, log: state.studyLog, res });
  return res;
}

// ── 条文の穴埋め：条文の大事な言葉を空欄にして、4つから選ぶ（問題づくりは src/game/cloze.js） ──
// 問題集の問題（問・答え）に出てくる条文を数える。よく出る条文ほど出やすくする
const lawRefCache = new WeakMap();
function lawRefCounts(state) {
  const c = lawRefCache.get(state.questionBanks);
  if (c) return c;
  const out = {};
  state.questionBanks.forEach((b) => (b.questions || []).forEach((q) => extractLawRefs([q.q, q.a]).forEach((r) => { const m = out[r.law] || (out[r.law] = {}); m[r.art] = (m[r.art] || 0) + 1; })));
  lawRefCache.set(state.questionBanks, out);
  return out;
}

// ストーリーの次の話（ホームの「今日の道しるべ」で使う）
function storyNextInfo(state) {
  const r = normRpg(state.rpg);
  const qual = mainQual(state);
  const linked = qual && state.questionBanks.some((b) => b.qualId === qual.id);
  const regs = passPower(state, linked ? qual.id : null).regions.filter((g) => g.total > 0).sort(byRegionOrder);
  let next = null, reg = null, done = 0, all = 0;
  regs.forEach((g) => { const qs = regionQuests(g); all += qs.length; done += qs.filter((q) => sqStars(r, q.key) >= 1).length; if (!next) { const n = qs.find((q) => sqStars(r, q.key) < 1 && sqOpen(r, q)); if (n) { next = n; reg = g; } } });
  return { next, reg, done, all };
}

// ── ホームの「今日の道しるべ」：今日やること（復習 → ストーリー → 最終決戦）と今日の記録を1枚にまとめる ──
function HomeDashboard({ state, actions, todayCount, liveSeconds, onGo, onQuick, planActions, part }) {
  const status = calculateStatus(state);
  const today = todayStr();
  const todayMin = state.studyLog.filter((l) => l.date === today).reduce((a, b) => a + b.minutes, 0) + (state.timer.startMs ? liveSeconds / 60 : 0);
  const qual = mainQual(state);
  const linked = qual && state.questionBanks.some((b) => b.qualId === qual.id);
  const pp = passPower(state, linked ? qual.id : null);
  const days = qual && qual.examDate ? daysUntil(qual.examDate) : null;
  const sn = storyNextInfo(state);
  const plan = examPlan(state, pp, qual);
  const Row = ({ no, icon, label, title, sub, action, onClick, gauge, mark = true }) => (
    <button onClick={onClick} className="w-full text-left jp flex items-center gap-3 px-3 py-2.5" style={{ background: "var(--paper)", border: "1px solid var(--rule-soft)", borderRadius: 8, cursor: "pointer" }}>
      <span style={{ width: 38, height: 38, flexShrink: 0, borderRadius: "50%", display: "inline-flex", alignItems: "center", justifyContent: "center", background: "var(--cream)", border: "1px solid var(--gold)", color: "var(--gold)" }}>{icon}</span>
      <span className="flex-1 min-w-0">
        <span className="block text-[10px]" style={{ color: "var(--ink-mute)", letterSpacing: "0.05em" }}>{no}　{label}</span>
        <span className="block text-[15px] truncate" style={{ color: "var(--ink)", fontWeight: 800 }}>{title}</span>
        {sub && <span className="block text-[11px] truncate" style={{ color: "var(--ink-soft)" }}>{sub}</span>}
        {gauge != null && (
          <span className="block relative mt-1" style={{ height: 5, borderRadius: 3, background: "var(--beige)" }}>
            <span className="block" style={{ width: `${Math.min(100, gauge * 100)}%`, height: "100%", borderRadius: 3, background: "linear-gradient(90deg, #6fb8b4, #d6b56a)" }} />
            {mark && <span style={{ position: "absolute", left: `${PASS_LINE * 100}%`, top: -2, bottom: -2, width: 2, background: "var(--gold)" }} />}
          </span>
        )}
      </span>
      <span className="text-xs flex-shrink-0" style={{ color: "var(--gold)", fontWeight: 800 }}>{action} ▶</span>
    </button>
  );
  const chip = (k, v) => (
    <div className="jp text-center" style={{ background: "var(--paper)", border: "1px solid var(--rule-soft)", borderRadius: 8, padding: "6px 2px" }}>
      <div className="text-[10px]" style={{ color: "var(--ink-mute)" }}>{k}</div>
      <div className="text-sm" style={{ color: "var(--ink)", fontWeight: 800 }}>{v}</div>
    </div>
  );
  const evs = activeEvents(state);
  const L = homeLayoutOf(state);
  // 今日の道しるべの行（設定 displaySettings.homeLayout で順番と表示を変えられる）
  const rowEls = {
    task: (() => { const tp = scopedPlans(state).map((p) => ({ p, t: planToday(p) })).filter((x) => x.t.started); if (!tp.length) return null; const left = tp.reduce((a, x) => a + x.t.pending.length, 0); const first = tp.flatMap((x) => x.t.pending.map((k) => planBankName(state, x.p, k)))[0]; return <Row no="◆" icon={<Check size={18} />} label="今日のタスク（学習計画）" title={left ? `あと ${left}項目` : "今日のタスクは完了です"} sub={left ? `次は「${first}」` : "おつかれさまでした！ 明日の分も先に進められます"} gauge={tp.reduce((a, x) => a + x.t.doneToday.length, 0) / Math.max(1, tp.reduce((a, x) => a + x.t.doneToday.length + x.t.pending.length, 0))} mark={false} action={left ? "解く" : "ひらく"} onClick={() => onGo("laps")} />; })(),
    review: <Row no="一" icon={<Calendar size={18} />} label="今日の復習" title={todayCount > 0 ? `あと ${todayCount}問` : "今日の復習は完了です"} sub={todayCount > 0 ? "期限が来た問題と、まだ解いていない問題" : "おつかれさまでした。余力があればストーリーへ"} action={todayCount > 0 ? "はじめる" : "ひらく"} onClick={() => onGo("today")} />,
    story: sn.all > 0 && <Row no="二" icon={<BookOpen size={18} />} label={`ストーリーのつづき（描いた土地 ${sn.done}/${sn.all}）`} title={sn.next ? `${sn.reg.name}` : "すべての地図が完成"} sub={sn.next ? `${sn.next.bank.name}　第${sn.next.idx + 1}話` : "★を集め直すこともできます"} action="進む" onClick={() => onGo("adventure")} />,
    goal: plan && plan.perDay > 0 && <Row no="三" icon={<TrendingUp size={18} />} label="今日の目標（試験日から逆算）" title={`新しい問題 ${plan.perDay}問`} sub={plan.done >= plan.perDay ? `今日 ${plan.done}問 ― 達成しました！` : `今日 ${plan.done}問 ・ あと${plan.perDay - plan.done}問（未学習 ${plan.unseen}問を試験日までに）`} gauge={Math.min(1, plan.done / plan.perDay)} mark={false} action="解く" onClick={() => onGo("today")} />,
    final: pp.total > 0 && <Row no={plan && plan.perDay > 0 ? "四" : "三"} icon={<Skull size={18} />} label="最終決戦" title={days !== null && days >= 0 ? `決戦まで あと${days}日` : "試験の魔王"} sub={curWorld(state).exam ? `合格力 ${pctTxt(pp.power)}・いま試験なら合格 ${Math.round(((worldPassChance(pp, curWorld(state)) || {}).pPass || 0) * 100)}%` : `合格力 ${pctTxt(pp.power)}・いま試験なら基準点突破 ${Math.round(((passChance(state, pp) || {}).pBase || 0) * 100)}%`} gauge={pp.power} action="見る" onClick={() => onGo("adventure")} />,
    reflect: (<button onClick={() => actions.openTalk(reflectionTalk(state))} className="jp w-full mt-2 flex items-center gap-2 px-3 py-2" style={{ background: "var(--paper)", border: "1px solid var(--rule-soft)", borderRadius: 8, cursor: "pointer", textAlign: "left" }}>
          <span style={{ fontSize: 18 }} aria-hidden="true">🌙</span>
          <span className="flex-1"><span className="block text-sm" style={{ fontWeight: 800, color: "var(--ink)" }}>今日のふりかえり</span><span className="block text-[11px]" style={{ color: "var(--ink-soft)" }}>今日の成果と、明日のタスクを聞く（夜20時からは自動で）</span></span>
          <span className="text-xs" style={{ color: "var(--gold)", fontWeight: 800 }}>聞く ▶</span>
        </button>),
    quick: onQuick && <button onClick={onQuick} className="jp w-full mt-2 flex items-center gap-2 px-3 py-2" style={{ background: "linear-gradient(90deg, rgba(214,181,106,0.18), rgba(214,181,106,0.04))", border: "1px dashed #b08a3e", borderRadius: 8, cursor: "pointer", textAlign: "left" }}>
          <span style={{ fontSize: 18 }} aria-hidden="true">⏱</span>
          <span className="flex-1"><span className="block text-sm" style={{ fontWeight: 800, color: "var(--ink)" }}>1分だけ：忘れかけの3問</span><span className="block text-[11px]" style={{ color: "var(--ink-soft)" }}>いちばん忘れそうな3問で、記憶をつなぎとめる</span></span>
          <span className="text-xs" style={{ color: "var(--gold)", fontWeight: 800 }}>解く ▶</span>
        </button>,
    rival: <RivalCard state={state} pp={pp} qual={qual} compact />,
    tataki: curWorld(state).id === "home" && (() => { const t = tatakiToday(state); if (!t.due && !t.newLeft) return null; return <Row no="◆" icon={<ScrollIcon size={18} />} label="申請書の叩き込み" title={`復習 ${t.due}枚・新しい ${t.newLeft}枚`} sub={`第${t.lap}周。目的・原因・添付書類を毎日まわす`} action="叩き込む" onClick={() => window.dispatchEvent(new CustomEvent("sq-open-past", { detail: { to: "laps", tataki: true } }))} />; })(),
    kijutsu: homeSide(state) && (() => { const due = kjDue((normRpg(state.rpg).kijutsu || {}).res, today); if (!due.length) return null; return <Row no="◆" icon={<ScrollIcon size={18} />} label="記述式の復習（道場）" title={`${kjLabel(due[0].id)}${due.length > 1 ? ` ほか${due.length - 1}年` : ""}`} sub={`前回 ${due[0].r.last}点。もう一度答案を書く日です`} action="解く" onClick={() => window.dispatchEvent(new CustomEvent("sq-open-past", { detail: { to: "laps", key: due[0].id } }))} />; })(),
    hayami: homeSide(state) && (() => { const d = daysToExam(state); if (d === null || d < 0 || d > 14) return null; return <Row no="◆" icon={<Bookmark size={18} />} label="当日の確認カード" title={d === 0 ? "今日が試験日です" : `試験まで あと${d}日`} sub="式・キー・登記の目的・原因・添付書類の早見表と、当日の手順" action="見る" onClick={() => window.dispatchEvent(new CustomEvent("sq-open-past", { detail: { to: "laps", key: "hayami" } }))} />; })(),
    next: (() => { const t = nextTitles(state, 1)[0]; if (!t) return null; return <Row no="◆" icon={<Crown size={18} />} label="次に取れそうな称号" title={`「${t.title}」まで ${titleLeft(t)}`} sub={t.how} gauge={Math.min(1, t.ratio)} mark={false} action="見る" onClick={() => onGo("status")} />; })(),
    stats: (<div className="grid grid-cols-3 gap-2 mt-1">
          {chip("今日の学習", fmtMin(todayMin))}
          {chip("連続学習", `${status.currentStreak}日`)}
          {chip("達成クエスト", `${state.player.totalCompleted}`)}
        </div>),
  };
  const KANJI_NO = ["一", "二", "三", "四", "五", "六", "七", "八", "九"];
  let rowNo = 0;
  const guideRows = L.rows.filter((id) => !L.hidden.has(`row:${id}`) && rowEls[id]).map((id) => {
    const el = rowEls[id];
    return <Fragment key={id}>{el && el.type === Row ? cloneElement(el, { no: KANJI_NO[rowNo++] || "◆" }) : el}</Fragment>;
  });
  const guide = <Box title="今日の道しるべ" icon={<Calendar size={18} />}><div className="space-y-2">{guideRows.length ? guideRows : <p className="jp text-xs" style={{ color: "var(--ink-mute)" }}>表示する行がありません（設定の「ホームの表示」で選べます）。</p>}</div></Box>;
  const eventsEl = evs.length ? <>{evs.map((e) => (
      <div key={e.id} className="jp mb-3 px-4 py-2 flex items-center gap-2" style={{ borderRadius: 999, background: "linear-gradient(90deg, rgba(214,181,106,0.25), rgba(214,181,106,0.05))", border: "1px solid #b08a3e" }}>
        <span style={{ color: "#b08a3e", fontWeight: 800, fontFamily: "'Shippori Mincho B1', serif" }}>開催中</span>
        <span className="flex-1 text-sm" style={{ fontWeight: 800, color: "var(--ink)" }}>{e.name}<span className="text-xs ml-2" style={{ color: "var(--ink-soft)", fontWeight: 600 }}>{fxText(e.fx)}</span></span>
        <span className="text-[11px]" style={{ color: "var(--ink-mute)" }}>{Number(e.untilDate.slice(5, 7))}/{Number(e.untilDate.slice(8, 10))}まで</span>
      </div>
    ))}</> : null;
  const questEl = <DailyQuests state={state} actions={actions} todayCount={todayCount} compact />;
  if (part === "events") return eventsEl;
  if (part === "guide") return <div className="mb-4">{guide}</div>;
  if (part === "quest") return <div className="mb-4">{questEl}</div>;
  if (part === "guide+quest") return <div className="grid gap-3 md:grid-cols-2 items-start mb-4">{guide}{questEl}</div>;
  return (
    <>
    {eventsEl}
    <div className="grid gap-3 md:grid-cols-2 items-start mb-4">{guide}{questEl}</div>
    </>
  );
}

// ── 地域の制覇：全話クリア＋すべての節の守護者＋地域の守護者 ──
const bankEpisodesDone = (r, g, bankId) => { const qs = regionQuests(g).filter((q) => q.bank.id === bankId); return qs.length > 0 && qs.every((q) => sqStars(r, q.key) >= 1); };
function regionConquest(g, r) {
  const qs = regionQuests(g);
  const banks = g.banks.filter((b) => (b.questions || []).length > 0);
  const epi = qs.filter((q) => sqStars(r, q.key) >= 1).length;
  const secWon = banks.filter((b) => r.secBoss[b.id] && r.secBoss[b.id].won).length;
  const guard = regionCleared(r, g.name);
  return { epi, epiAll: qs.length, secWon, secAll: banks.length, guard, done: qs.length > 0 && epi === qs.length && secWon === banks.length && guard };
}
const SEC_PASS = 0.8;

// ============ 試練の塔（100階層）：1階10問、80%で次の階へ。過去の階の問題も混ざり、10階ごとの「試練の間」で総復習 ============
const TOWER_MAX = 100;
const TOWER_PASS = 0.8;
const TOWER_LAYERS = ["礎の層", "書庫の層", "風の回廊", "水鏡の層", "星読みの層", "黄金の層", "霧の層", "雷鳴の層", "聖域の層", "天頂"];
const towerLayer = (f) => TOWER_LAYERS[Math.min(TOWER_LAYERS.length - 1, Math.floor((f - 1) / 10))];
const isCheckpoint = (f) => f % 10 === 0;
// AdventureTab：src/parts/adventure.jsx（開いたときに読み込む）
const AdventureTab = lazyPart(() => import("./parts/adventure.jsx"), "AdventureTab");
// ── ボス戦の舞台：背景の景色・漂う光・大きなボスの絵・主人公の顔と HP・技の演出 ──
// 冒険のステージ（イラストフォルダの戦いの背景7枚）
const STAGE_URL = (n) => `${ART_URL}stage/${n}.webp`;
const REGION_STAGE = { "不動産登記法の王都": "skycity", "民法の古の森": "meadow", "区分所有の双子塔": "snow", "調査士法の砦": "sunset", "測量の星見台": "ruins", "書式の迷宮": "crystal", "未踏の地": "ruins" };
const regionStageUrl = (region) => STAGE_URL(REGION_STAGE[region] || (PRESET_REGIONS.get(region) || {}).stage || "meadow");

// ============ キャラクターの育成（クラス・相棒・背景・覚醒） ============
const TIER_ORDER = ["tier1", "tier2", "tier3", "tier4", "tier5", "tier6"];
const tierIndex = (level) => TIER_ORDER.indexOf(getCharacterTier(level)); // 0〜5

// ── クラス（Lv10から転職できる） ──
const RPG_CLASSES = [
  { id: "sage",   name: "賢者", icon: "🔮", color: "#9b7fc8", ranks: ["見習い魔導士", "魔導士", "賢者", "大賢者", "星詠みの賢者"], style: "正解数が多い", bonusText: (k) => `EXP+${5 + 2 * k}%`,                        fx: (k) => ({ xpPct: 5 + 2 * k }) },
  { id: "knight", name: "騎士", icon: "🛡️", color: "#5a9ccc", ranks: ["見習い騎士", "騎士", "聖騎士", "守護騎士長", "不動の守護神"],       style: "学習時間が長い", bonusText: (k) => `被ダメージ-${8 + 2 * k}%・HP+${10 + 5 * k}`, fx: (k) => ({ dmgCutPct: 8 + 2 * k, hpPlus: 10 + 5 * k }) },
  { id: "ranger", name: "狩人", icon: "🏹", color: "#7fae66", ranks: ["見習い狩人", "狩人", "疾風の狩人", "千里眼の射手", "天翔ける狩神"], style: "連続正解・会心が多い", bonusText: (k) => `会心率+${3 + k}%`,                   fx: (k) => ({ critPct: 3 + k }) },
  { id: "hero",   name: "勇者", icon: "⚔️", color: "#c99a3a", ranks: ["見習い勇者", "勇者", "歴戦の勇者", "覇者", "伝説の勇者"],           style: "ボス討伐・完全制覇が多い", bonusText: (k) => `ボスへの攻撃+${10 + 4 * k}%`, fx: (k) => ({ bossDmgPct: 10 + 4 * k }) },
];
const CLASS_CHANGE_COST = 300;
// ── 上級職（2026年10月26日）：Lv30・ボス討伐5回・500Gで昇格。クラスの効果が1.5倍になり、ボス戦で専用の技（コマンド）が使える。rpg.classAdv = {クラスid: 日付} ──
const ADV_NEED = { level: 30, bossWins: 5, gold: 500 };
const ADV_CLASSES = {
  sage: { name: "天文の大魔導", skill: { id: "meteor", name: "メテオフォール", icon: "☄", text: "ダメージ4倍" } },
  knight: { name: "聖盾の守護者", skill: { id: "aegis", name: "聖盾の祈り", icon: "🛡", text: "HP40%回復・3回守る" } },
  ranger: { name: "風弓の射手", skill: { id: "arrows", name: "千本の矢", icon: "🏹", text: "ダメージ2.5倍・障壁を貫く" } },
  hero: { name: "光輝の英雄", skill: { id: "brave", name: "ブレイブスラッシュ", icon: "✨", text: "ダメージ3倍・障壁を砕く" } },
};
const classAdvOf = (r, id) => !!(id && (r.classAdv || {})[id]);
// ── ルーン：欠片から作って装備の3つの枠にはめる。その科目（欠片の地域）の問題で、1つにつきダメージ+15%（ボス戦は会心率+5%も）。rpg.runes = [欠片id|null ×3] ──
const RUNE_SLOTS = 3, RUNE_FRAG = 5, RUNE_GOLD = 100, RUNE_DMG = 0.15, RUNE_CRIT = 5;
const runeHits = (r, mat) => (mat ? (r.runes || []).filter((x) => x === mat).length : 0);
const runeName = (mat) => `${((matById(mat) || {}).name || "").replace(/の欠片$/, "")}のルーン`;
const runeRegions = (mat) => [...new Set([...MON_THEMES.filter((t) => t.mat === mat).map((t) => t.region), ...(mat === MON_THEME_DEFAULT.mat ? [MON_THEME_DEFAULT.region] : []), ...[...PRESET_REGIONS.values()].filter((x) => x.mat === mat).map((x) => x.name)])];
// ── 魔物の仲間：同じ種族を TAME_AT 体倒すと仲間になる。1体を連れていくと、ボス戦で4連撃ごとに加勢（rpg.tamed = {種族: 日付}, rpg.tameActive） ──
const TAME_AT = 10, TAME_EVERY = 4, TAME_DMG = 0.25;
const monSpecies = (img) => [...MON_PAINTED, ...MON_BOSS].find((z) => z.img === img) || null;
// ── 調合：欠片（多いものから使う）と星霊石から、ボス戦の道具をつくる。rpg.brew = {scroll, weaken}（回復薬は consumables.potion） ──
const BREW_RECIPES = [
  { id: "potion", name: "回復薬", icon: "🧪", frag: 3, star: 0, gold: 0, text: "ボス戦でHPを40回復" },
  { id: "scroll", name: "攻撃の巻物", icon: "📜", frag: 5, star: 0, gold: 30, text: "ボス戦でダメージ2.5倍の一撃" },
  { id: "weaken", name: "弱体の薬", icon: "⚗", frag: 3, star: 1, gold: 0, text: "ボス戦でボスの攻撃を30%弱める" },
];
const classById = (id) => RPG_CLASSES.find((c) => c.id === id) || null;
const classRankIndex = (level) => Math.max(0, Math.min(4, tierIndex(level) - 1));
function getClassInfo(state) {
  const r = normRpg(state.rpg);
  const c = classById(r.classId);
  if (!c) return null;
  const k = classRankIndex(state.player.level);
  const adv = classAdvOf(r, c.id) ? ADV_CLASSES[c.id] : null;
  return { ...c, rank: k, rankName: adv ? adv.name : c.ranks[k], adv };
}

// ── 相棒 ──
const PET_TYPES = {
  dragon: { label: "ドラゴン", stages: [["🥚", "竜のタマゴ"], ["🦎", "おさな竜"], ["🐲", "わか竜"], ["🐉", "竜"], ["🐉", "古竜"]], bonusText: (s) => `ボスへの攻撃+${s * 5}%`, fx: (s) => ({ bossDmgPct: s * 5 }) },
  bird:   { label: "鳥",       stages: [["🥚", "鳥のタマゴ"], ["🐣", "ひな"], ["🐥", "こどり"], ["🐦", "わかどり"], ["🦅", "大鷲"]],    bonusText: (s) => `ゴールド+${s * 5}%`,     fx: (s) => ({ goldPct: s * 5 }) },
  // 星獣ルミ：描きおろしの白いもふもふ。孵化後は絵で表示（art）。今日学習したら笑顔の絵（happy）
  lumi:   { label: "星獣ルミ", stages: [["🥚", "星のタマゴ"], ["✨", "ちびルミ"], ["🌟", "ルミ"], ["🕊", "光翼のルミ"], ["👑", "天空の守り神"]], bonusText: (s) => `EXP+${s * 2}%・素材ドロップ+${s * 3}%`, fx: (s) => ({ xpPct: s * 2, dropPct: s * 3 }),
    art: [null, "pet-lumi-small.jpg", "pet-lumi.jpg", "pet-lumi.jpg", "pet-lumi.jpg"], happy: "pet-lumi-happy.jpg" },
};
// 相棒の姿：絵があれば絵（段階が上がるほど光る）、なければ絵文字
function PetIcon({ pet, size = 40, style }) {
  const art = pet.type.art && pet.type.art[pet.stage];
  if (!art) return <span style={{ fontSize: size * 0.8, lineHeight: 1, ...style }}>{pet.icon}</span>;
  const src = `${ART_URL}${pet.studiedToday && pet.stage >= 2 && pet.type.happy ? pet.type.happy : art}`;
  const glow = pet.stage >= 4 ? "0 0 0 2px #fdfbf5, 0 0 0 4px #d6b56a, 0 0 14px 4px rgba(214,181,106,0.8)" : pet.stage >= 3 ? "0 0 0 2px #fdfbf5, 0 0 12px 3px rgba(127,163,216,0.8)" : "0 1px 4px rgba(0,0,0,0.2)";
  return <img src={src} alt={pet.stageName} style={{ width: size, height: size, borderRadius: "50%", objectFit: "cover", border: "2px solid #fdfbf5", boxShadow: glow, display: "inline-block", verticalAlign: "middle", ...style }} />;
}
const PET_THRESHOLDS = [0, 30, 150, 500, 1500]; // 育成ポイント
function getPetInfo(state) {
  const r = normRpg(state.rpg);
  const p = r.pet;
  if (!p || !PET_TYPES[p.type]) return null;
  const type = PET_TYPES[p.type];
  const days = new Set(state.studyLog.filter((l) => l.date >= (p.since || "")).map((l) => l.date)).size;
  const correctSince = Math.max(0, calculateStatus(state).totalCorrect - (p.baseCorrect || 0));
  const points = days * 10 + Math.floor(correctSince / 5); // 学習した日1日＝10、正解5問＝1
  let stage = 0;
  PET_THRESHOLDS.forEach((t, i) => { if (points >= t) stage = i; });
  const next = PET_THRESHOLDS[stage + 1] ?? null;
  const studiedToday = state.studyLog.some((l) => l.date === todayStr());
  return { ...p, type, points, stage, next, icon: type.stages[stage][0], stageName: type.stages[stage][1], days, studiedToday, maxed: stage === PET_THRESHOLDS.length - 1 };
}

// ── 覚醒★（記憶が定着した問題の数） ──
const AWAKEN_THRESHOLDS = [100, 300, 700, 1500, 3000];
const MASTERED_STABILITY = 21; // FSRSの安定度（日）
function getAwakening(state) {
  let mastered = 0;
  for (const b of state.questionBanks) for (const q of b.questions || []) if (q.fs && q.fs.s >= MASTERED_STABILITY) mastered++;
  let stars = 0;
  AWAKEN_THRESHOLDS.forEach((t, i) => { if (mastered >= t) stars = i + 1; });
  return { mastered, stars, next: AWAKEN_THRESHOLDS[stars] ?? null };
}

// クラス・相棒・覚醒による効果（getRpgBonuses から使う）
function getGrowthFx(state) {
  const fx = [];
  const c = getClassInfo(state);
  if (c) fx.push(c.adv ? Object.fromEntries(Object.entries(c.fx(c.rank)).map(([k, v]) => [k, Math.round(v * 1.5 * 10) / 10])) : c.fx(c.rank)); // 上級職は1.5倍
  const p = getPetInfo(state);
  if (p && p.stage > 0) fx.push(p.type.fx(p.stage));
  const aw = getAwakening(state);
  if (aw.stars > 0) fx.push({ xpPct: aw.stars * 3, critPct: aw.stars });
  return fx;
}

// ── 背景 ──
const RPG_SCENES = {
  tier1: { name: "はじまりの村", bg: "linear-gradient(#cfe6f5 0%, #e8f3d8 62%, #9cc27a 62%, #7fa85e 100%)", deco: ["🏠", "🌳"] },
  tier2: { name: "風の草原",     bg: "linear-gradient(#a9d4ef 0%, #d9eefa 58%, #a6cf7a 58%, #86b45a 100%)", deco: ["⛰️", "🌾"] },
  tier3: { name: "古の砦",       bg: "linear-gradient(#8fb6d8 0%, #c9dcec 58%, #9aa48a 58%, #7d876d 100%)", deco: ["🏯", "🌲"] },
  tier4: { name: "王都の城",     bg: "linear-gradient(#f6d79a 0%, #fbe9c6 56%, #b9a77f 56%, #9b8a63 100%)", deco: ["🏰", "🚩"] },
  tier5: { name: "灼熱の火山",   bg: "linear-gradient(#5b2a3a 0%, #a0485a 55%, #6a3a2a 55%, #432318 100%)", deco: ["🌋", "🔥"] },
  tier6: { name: "天空の聖域",   bg: "linear-gradient(#2a3a7a 0%, #7a6ab8 50%, #e9defa 50%, #cdbff0 100%)", deco: ["☁️", "🌟"] },
};

// ── 主人公の進化段階（姿）：レベル10・20・30・40・50で進化。額縁・紋章・翼・光が豪華になる ──
const HERO_STAGES = [
  { name: "白銀の見習い", color: "#a9b1c2", frame: "linear-gradient(180deg, #e6e9f0, #a9b1c2)", glow: "0 6px 18px rgba(40,50,80,0.14)" },
  { name: "蒼の魔導士", color: "#7fa3d8", frame: "linear-gradient(180deg, #e9cf8e, #b08a3e)", glow: "0 0 18px rgba(127,163,216,0.6)" },
  { name: "翠の導師", color: "#6fb8b4", frame: "linear-gradient(180deg, #f1dfae, #b08a3e 60%, #6fb8b4)", glow: "0 0 22px rgba(111,184,180,0.65)", corners: true },
  { name: "金の賢者", color: "#d6b56a", frame: "linear-gradient(180deg, #fff1c4, #d6b56a 50%, #a8833a)", glow: "0 0 26px rgba(214,181,106,0.8)", corners: true, crest: true },
  { name: "紫焔の大賢者", color: "#a593d8", frame: "linear-gradient(180deg, #f1dfae, #a593d8 55%, #6c5a96)", glow: "0 0 30px rgba(165,147,216,0.85)", corners: true, crest: true, wings: true },
  { name: "星詠みの大賢者", color: "#f2c14e", frame: "linear-gradient(135deg, #fff3c4, #e9cf8e 25%, #d98fa6 50%, #8c79c8 75%, #e9cf8e)", glow: "0 0 36px rgba(242,193,78,0.9)", corners: true, crest: true, wings: true, stars: true },
];
const HERO_STAGE_LV = [1, 10, 20, 30, 40, 50];
// ── 冒険のキャラ絵（イラストフォルダの「キャラクター進化譚」と、ルナの攻撃モーション） ──
// 主人公の名前はルナ（白銀の魔法剣士）。進化の絵は public/art/evo/{luna,kaito,serena,raven}-1〜6.jpg（Lv1・20・40・60・80・100 の姿）
const HERO_NAME = "ルナ";
const EVO_URL = (who, n) => `${ART_URL}evo/${who}-${n}.jpg`;
const heroEvoArt = (idx) => EVO_URL("luna", Math.min(6, Math.max(0, idx) + 1));
// 仲間の進化：絆レベル1〜5で1〜5段階目、絆5で主人公が最後の姿になると6段階目
const ALLY_EVO = { kaito: "kaito", serena: "serena", raven: "raven" };
const allyEvoStage = (r, a, heroIdx) => { const lv = bondLevel(((r.bonds || {})[a.id]) || 0); return Math.min(6, Math.max(1, lv) + (lv >= 5 && heroIdx >= 5 ? 1 : 0)); };
// 仲間の加勢（ボス戦）：追撃（3連撃ごと）・魔法（会心か2割）・回復（攻撃を受けたとき4割）
const ALLY_SKILLS = {
  kaito: { kind: "chase", name: "ブレードラッシュ" }, serena: { kind: "heal", name: "ヒールライト" }, raven: { kind: "magic", name: "ダークバレット" },
  rine: { kind: "heal", name: "条文の加護" }, kai: { kind: "chase", name: "測量の一閃" }, mira: { kind: "magic", name: "書式の魔法陣" },
  lilia: { kind: "heal", name: "セイクリッドヒール" }, ezra: { kind: "chase", name: "測点の一撃" }, fin: { kind: "chase", name: "鷹の連撃" },
  mirei: { kind: "magic", name: "錬金爆薬" }, claude: { kind: "magic", name: "ギア・バースト" },
};
// ミニキャラの絵（public/art/chibi/。紺の背景を透明にしたもの）。動く絵のない仲間は、戦いの後ろの列でこの絵が動く
const CHIBI = Object.fromEntries(["luna", "kaito", "raven", "lilia", "ezra", "fin", "mirei", "claude"].map((id) => [id, `${ART_URL}chibi/${id}.webp`]));
// パーティ（2026年10月20日〜）：編成 rpg.party = { members:[仲間id…], byRegion:{地域:[仲間id…]} }。地域の編成 → ふだんの編成 → 加入順の3人
function battleParty(state, region) {
  const r = normRpg(state.rpg), hi = heroStage(state.player.level).idx;
  const order = ["kaito", "serena", "raven", "rine", "kai", "mira", "lilia", "ezra", "fin", "mirei", "claude"];
  const joined = alliesJoined(r).filter((a) => ALLY_SKILLS[a.id]);
  const pt = r.party || {};
  const pick = (region && ((pt.byRegion || {})[region] || []).length ? pt.byRegion[region] : null) || ((pt.members || []).length ? pt.members : null);
  const list = pick ? pick.map((id) => joined.find((a) => a.id === id)).filter(Boolean) : joined.sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id));
  return list.slice(0, 3)
    .map((a) => ({ a, skill: ALLY_SKILLS[a.id], art: ALLY_EVO[a.id] ? EVO_URL(ALLY_EVO[a.id], allyEvoStage(r, a, hi)) : `${ART_URL}${a.img}`, evo: !!ALLY_EVO[a.id], sprite: SPRITES[a.id] ? a.id : null, chibi: !SPRITES[a.id] && CHIBI[a.id] ? CHIBI[a.id] : null }));
}
// 仲間の丸い顔（進化の絵があればそれ、なければ立ち絵の顔）
function AllyMedal({ p, size = 40, glow }) {
  return <span title={`${p.a.name}（${p.skill.name}）`} style={{ display: "inline-block", width: size, height: size, borderRadius: "50%", border: `2px solid ${glow ? "#f2c14e" : "#b08a3e"}`, boxShadow: glow ? "0 0 12px 3px rgba(242,193,78,0.9)" : "0 2px 5px rgba(0,0,0,0.35)", backgroundColor: "#e9e4d6", backgroundImage: `url(${p.art})`, backgroundSize: p.evo ? "cover" : "300% auto", backgroundPosition: p.evo ? "center 18%" : `${p.a.face[0]}% ${p.a.face[1]}%`, transition: "box-shadow .2s" }} />;
}
// ルナの動き：attack は攻撃モーション（10コマ）、ほかは1コマ目に動きを付ける
const LUNA_SPRITE = `${ART_URL}sprite/luna-attack.webp`, LUNA_FRAMES = 16; // 通常攻撃（luna_normal_attack_assets の16コマ、0.9秒）
// 攻撃モーションの帯（public/art/sprite/）：コマ数と、1回の長さ（秒）。セレナ・レイヴンは24コマから、本人が画面の外に出る3コマを除いた21コマ
const SPRITES = {
  luna: { url: LUNA_SPRITE, frames: LUNA_FRAMES, dur: 0.9 },
  serena: { url: `${ART_URL}sprite/serena-attack.webp`, frames: 21, dur: 0.75 },
  raven: { url: `${ART_URL}sprite/raven-attack.webp`, frames: 21, dur: 0.75 },
  lunaNova: { url: `${ART_URL}sprite/luna-nova.webp`, frames: 24, dur: 1.2 },
  // 必殺技の長尺版（luna_starlight_nova_long：溜め→斬撃→最大発光→余韻。元は6秒、学習のテンポのため半分の3秒）
  lunaNovaLong: { url: `${ART_URL}sprite/luna-nova.webp`, frames: 24, dur: 3.0, kf: "sqlNovaLong" },
};
const NOVA_LONG_MS = [...Array(6).fill(150), ...Array(8).fill(75), ...Array(4).fill(150), ...Array(6).fill(150)];
const NOVA_LONG_KF = (() => { const total = NOVA_LONG_MS.reduce((a, b) => a + b, 0); let acc = 0; return `@keyframes sqlNovaLong{${NOVA_LONG_MS.map((ms, i) => { const at = (acc / total) * 100; acc += ms; return `${at.toFixed(3)}%{background-position:${((i / 23) * 100).toFixed(3)}% 0}`; }).join("")}100%{background-position:100% 0}}`; })();
function bringIntoView(el) {
  if (!el) return;
  const r = el.getBoundingClientRect();
  if (r.top < 56 || r.top > window.innerHeight * 0.45) window.scrollTo({ top: Math.max(0, window.scrollY + r.top - 64), behavior: "smooth" });
}
const LUNA_CSS = `
@keyframes sqlAtk{from{background-position:0% 0}to{background-position:100% 0}}
@keyframes sqlBob{0%,100%{transform:translateY(0)}50%{transform:translateY(-3px)}}
@keyframes sqlDash{0%{transform:none}22%{transform:translateX(var(--dash)) translateY(-4px)}70%{transform:translateX(var(--dash))}100%{transform:none}}
@keyframes sqlJump{0%,100%{transform:translateY(0)}30%{transform:translateY(-18px)}50%{transform:translateY(0)}68%{transform:translateY(-8px)}}
@keyframes sqlDown{0%{transform:none;opacity:1}100%{transform:translateY(16px) rotate(-70deg);opacity:.7}}
@keyframes sqlAura{0%,100%{opacity:.5;transform:scaleX(1)}50%{opacity:.9;transform:scaleX(1.12)}}
` + NOVA_LONG_KF;
// pose="skill" は必殺技のモーション（スターライトノヴァ。魔法陣から光の斬撃）
function LunaSprite(props) { return props.pose === "ult" ? <CharSprite {...props} who="lunaNovaLong" pose="attack" /> : props.pose === "skill" ? <CharSprite {...props} who="lunaNova" pose="attack" /> : <CharSprite {...props} who="luna" />; }
function CharSprite(props) {
  const { who = "luna", size = 120, pose = "idle", delay = 0, k = 0 } = props;
  if (pose !== "attack") return <CharSpriteLayer {...props} />;
  // 攻撃のときは、少し遅れてついてくる残像を2つ重ねる
  return (
    <div style={{ position: "relative", width: size, height: size }}>
      {[0.1, 0.05].map((d, i) => (
        <div key={`g${k}-${i}`} style={{ position: "absolute", inset: 0, opacity: i ? 0.35 : 0.2, filter: "brightness(1.7) saturate(0.4) hue-rotate(185deg) blur(0.5px)", mixBlendMode: "screen", pointerEvents: "none" }}>
          <CharSpriteLayer who={who} size={size} pose="attack" delay={delay + d} k={k} />
        </div>
      ))}
      <div style={{ position: "absolute", inset: 0 }}><CharSpriteLayer {...props} /></div>
    </div>
  );
}
function CharSpriteLayer({ who = "luna", size = 120, pose = "idle", delay = 0, k = 0, aura = null }) {
  const sp = SPRITES[who] || SPRITES.luna;
  const wrap = pose === "hurt" ? `sqbHurt .45s ease-out ${delay}s` : pose === "win" ? "sqlJump 1s ease-out" : pose === "down" ? `sqlDown .7s ease-in ${delay}s forwards` : pose === "attack" ? `sqlDash ${sp.dur + 0.25}s ease-out ${delay}s` : "sqlBob 2.2s ease-in-out infinite";
  return (
    <div key={k} style={{ position: "relative", width: size, height: size, animation: wrap, "--dash": `${Math.round(size * (who === "luna" ? 0.5 : 0.18))}px`, zIndex: pose === "attack" ? 3 : undefined }}>
      {aura && <div style={{ position: "absolute", left: "12%", right: "40%", bottom: "6%", height: "16%", borderRadius: "50%", background: `radial-gradient(ellipse, ${aura} 0%, transparent 70%)`, animation: "sqlAura 2s ease-in-out infinite" }} />}
      <div role="img" aria-label={who === "luna" ? HERO_NAME : who} style={{ position: "absolute", inset: 0, backgroundImage: `url(${sp.url})`, backgroundSize: `${sp.frames * 100}% 100%`, backgroundPosition: "0% 0", backgroundRepeat: "no-repeat", filter: "drop-shadow(0 3px 3px rgba(0,0,0,0.3))", animation: pose === "attack" ? (sp.kf ? `${sp.kf} ${sp.dur}s step-end ${delay}s 1 normal none` : `sqlAtk ${sp.dur}s steps(${sp.frames}, jump-none) ${delay}s 1 normal none`) : undefined }} />
    </div>
  );
}
// 味方の後衛の立ち位置：動く絵は左から順に（奥ほど上）、顔の丸はその後ろに浮かべる
// 後ろの列の仲間（stageH＝戦いの画面の高さ。体の真ん中が上下の真ん中より少しだけ上＝奥に見えるように）
function backRow(party, size, stageH = 232) {
  let k = 0;
  const mid = Math.round(((stageH / 2 - size / 2) / stageH) * 100) + 4;
  return party.map((p) => {
    const i = k++;
    return p.sprite || p.chibi ? { p, l: 6 + i * 16, b: mid + (i % 2) * 4, size } : { p, l: 8 + i * 16, b: 48, size: 34 };
  });
}
function BackRowAllies({ slots, actingId, actN, win }) {
  return slots.map(({ p, l, b, size }) => p.chibi ? (
    <div key={p.a.id} style={{ position: "absolute", left: `${l}%`, bottom: `${b}%`, width: size, height: size, zIndex: 1 }}>
      <img key={actingId === p.a.id ? `a${actN}` : "i"} src={p.chibi} alt={p.a.name} draggable={false} style={{ width: "100%", height: "100%", objectFit: "contain", "--dash": `${Math.round(size * 0.18)}px`, filter: actingId === p.a.id ? "drop-shadow(0 0 8px rgba(242,193,78,0.95))" : "drop-shadow(0 3px 3px rgba(0,0,0,0.3)) brightness(0.95)", animation: win ? "sqlJump 1s ease-out" : actingId === p.a.id ? "sqlDash .8s ease-out" : "sqlBob 2.2s ease-in-out infinite" }} />
    </div>
  ) : p.sprite ? (
    <div key={p.a.id} style={{ position: "absolute", left: `${l}%`, bottom: `${b}%`, width: size, height: size, zIndex: 1, filter: "brightness(0.95)" }}>
      <CharSprite who={p.sprite} size={size} pose={win ? "win" : actingId === p.a.id ? "attack" : "idle"} k={actingId === p.a.id ? actN : 0} />
    </div>
  ) : (
    <div key={p.a.id} style={{ position: "absolute", left: `${l}%`, bottom: `${b}%`, zIndex: 1 }}><AllyMedal p={p} size={34} glow={actingId === p.a.id} /></div>
  ));
}
// パーティ編成の顔：ミニキャラの絵があれば全身、なければ丸い顔
const PartyFace = ({ id, p, size = 48 }) => (CHIBI[id] ? <img src={CHIBI[id]} alt="" draggable={false} style={{ width: size, height: size, objectFit: "contain", filter: "drop-shadow(0 2px 2px rgba(0,0,0,0.25))" }} /> : p ? <AllyMedal p={p} size={Math.round(size * 0.8)} /> : null);

// 装備のレア度の光（ルナの足もと）
const auraOf = (state) => { const look = equippedLook(normRpg(state.rpg)); return look.rarity === "SSR" ? "rgba(242,193,78,0.85)" : look.rarity === "SR" ? "rgba(127,182,255,0.75)" : "rgba(255,255,255,0.35)"; };
const heroStage = (level) => { const i = Math.max(0, tierIndex(level)); return { ...HERO_STAGES[i], idx: i }; };
// 姿ごとの立ち絵：public/white-hero-s1.jpg 〜 white-hero-s5.jpg（Lv10・20・30・40・50の姿）を置くと自動で切り替わる。
// その姿の絵が無ければ、前の姿の絵 → 基本の絵（white-hero.jpg）の順に使う
const heroStageUrl = (i) => (i > 0 ? `${(import.meta.env && import.meta.env.BASE_URL) || "/"}white-hero-s${i}.jpg` : WHITE_HERO_URL);
function StageHeroImg({ idx, style, onAllFail }) {
  const [i, setI] = useState(idx);
  useEffect(() => { setI(idx); }, [idx]);
  return <img src={heroStageUrl(i)} alt="主人公の立ち絵" style={style} onError={() => { if (i > 0) setI(i - 1); else if (onAllFail) onAllFail(); }} />;
}

// 額縁の飾り（紋章・翼・四隅の金細工・星のきらめき）。親要素は position: relative にする
function HeroDecor({ stage, w }) {
  const cw = stage.wings ? w * 0.62 : w * 0.2;
  return (
    <>
      {stage.crest && (
        <svg viewBox={stage.wings ? "0 0 124 40" : "0 0 40 40"} width={cw} height={cw * (stage.wings ? 40 / 124 : 1)} aria-hidden="true"
          style={{ position: "absolute", left: "50%", top: -(cw * (stage.wings ? 40 / 124 : 1)) * 0.42, transform: "translateX(-50%)", zIndex: 2, overflow: "visible", filter: `drop-shadow(0 0 6px ${stage.color})` }}>
          {stage.wings && [1, -1].map((s) => (
            <g key={s} transform={s === -1 ? "translate(124 0) scale(-1 1)" : undefined}>
              <g style={{ transformBox: "view-box", transformOrigin: "48px 22px", animation: "sqhFlap 3s ease-in-out infinite" }}>
                <path d="M48 22C40 8 22 2 4 6c8 3 12 6 14 9-6 0-10 1-12 4 7 0 12 1 15 3-5 1-8 3-9 6 9-1 18 0 26 2 4 1 8-1 10-8z" fill="#fdfbf5" stroke={stage.color} strokeWidth="1.4" strokeLinejoin="round" />
                <path d="M44 20c-8-4-18-6-28-5M42 24c-7-2-15-2-22-1" fill="none" stroke={stage.color} strokeWidth=".8" opacity=".7" />
              </g>
            </g>
          ))}
          <g transform={stage.wings ? "translate(42 0)" : undefined}>
            <path d="M20 2l6 8-6 26-6-26z" fill="#fdfbf5" stroke="#b08a3e" strokeWidth="1.2" />
            <circle cx="20" cy="18" r="8" fill={stage.color} stroke="#b08a3e" strokeWidth="2" />
            <circle cx="17.5" cy="15.5" r="2.4" fill="#fff" opacity=".8" />
          </g>
        </svg>
      )}
      {stage.corners && [0, 1].map((s) => (
        <svg key={s} viewBox="0 0 30 30" width={w * 0.16} height={w * 0.16} aria-hidden="true" style={{ position: "absolute", bottom: -4, [s ? "right" : "left"]: -4, zIndex: 2, transform: s ? "scaleX(-1)" : undefined }}>
          <path d="M3 27V12c0-5 4-9 9-9M3 27h15c5 0 9-4 9-9" fill="none" stroke="#b08a3e" strokeWidth="2.4" strokeLinecap="round" />
          <circle cx="7" cy="23" r="3" fill={stage.color} stroke="#b08a3e" strokeWidth="1.2" />
        </svg>
      ))}
      {stage.stars && [[8, 18], [88, 12], [94, 46], [4, 52], [50, 4], [76, 80], [18, 84]].map(([x, y], i) => (
        <span key={i} aria-hidden="true" style={{ position: "absolute", left: `${x}%`, top: `${y}%`, zIndex: 2, fontSize: 10 + (i % 3) * 3, color: "#fff3c4", textShadow: "0 0 6px #f2c14e", animation: `sqTwinkleT 2.6s ease-in-out ${i * 0.37}s infinite`, pointerEvents: "none" }}>✦</span>
      ))}
      <style>{"@keyframes sqhFlap{0%,100%{transform:rotate(0)}50%{transform:rotate(-6deg)}}"}</style>
    </>
  );
}

// キャラクター・背景・オーラ・光の粒・相棒・★をまとめて描く
// 白金テーマの主人公：少女の立ち絵（アーチ形の額縁）。覚醒の★・相棒・クラスはドット絵版と同じ情報を出す
function WhiteHeroPortrait({ state, size = 160 }) {
  const [imgOk, setImgOk] = useState(true);
  const bc = baseCharOf(state); // 拠点で選んだキャラ（なければ主人公）
  const cls = getClassInfo(state);
  const pet = getPetInfo(state);
  const aw = getAwakening(state);
  const scene = RPG_SCENES[getCharacterTier(state.player.level)] || RPG_SCENES.tier1;
  if (!imgOk) return <HeroPortrait state={state} size={size} pixel />;
  const h = Math.round(size * 1.3);
  const stg = heroStage(state.player.level);
  return (
    <div style={{ width: size, display: "inline-block", marginTop: stg.crest ? size * 0.12 : 0 }}>
      <div style={{ width: size, height: h, position: "relative", padding: 3, borderRadius: `${size / 2}px ${size / 2}px 4px 4px`, background: stg.frame, boxShadow: stg.glow }}>
        <HeroDecor stage={stg} w={size} />
        <div style={{ width: "100%", height: "100%", overflow: "hidden", position: "relative", borderRadius: `${size / 2 - 3}px ${size / 2 - 3}px 2px 2px`, background: "#e9e4d6" }}>
          {bc ? <img src={bc.url} alt={bc.name} style={{ width: "100%", height: "100%", objectFit: bc.chibi ? "contain" : "cover", objectPosition: bc.pos, display: "block" }} />
            : <StageHeroImg idx={stg.idx} onAllFail={() => setImgOk(false)} style={{ width: "100%", height: "100%", objectFit: "cover", objectPosition: "center 16%", display: "block" }} />}
          {aw.stars > 0 && (
            <div style={{ position: "absolute", top: size * 0.1, left: 0, right: 0, textAlign: "center", fontSize: Math.max(10, size * 0.08), color: "#ffe7a3", letterSpacing: 2, textShadow: "0 0 6px rgba(176,138,62,0.95), 0 1px 1px rgba(0,0,0,0.3)" }}>{"★".repeat(aw.stars)}</div>
          )}
          {pet && (
            <div title={`${pet.name}（${pet.stageName}）`} style={{ position: "absolute", right: "6%", bottom: "4%", width: size * 0.26, height: size * 0.26, borderRadius: "50%", background: "rgba(253,251,245,0.92)", border: "1px solid #b08a3e", display: "flex", alignItems: "center", justifyContent: "center", fontSize: size * 0.15, animation: "sqBob 1.8s ease-in-out infinite", overflow: "hidden" }}>{pet.type.art && pet.type.art[pet.stage] ? <PetIcon pet={pet} size={size * 0.26} style={{ border: "none", boxShadow: "none" }} /> : pet.icon}</div>
          )}
        </div>
      </div>
      <div className="jp text-center mt-1.5 px-1 py-0.5" style={{ background: "#fdfbf5", border: "1px solid #b08a3e", borderRadius: 4, color: "#22335c", fontWeight: 700, fontSize: Math.max(10, size * 0.07) }}>
        {cls ? `${cls.icon} ${cls.rankName}` : "クラス未選択"}
      </div>
      <div className="jp text-center mt-0.5" style={{ fontSize: Math.max(9, size * 0.065), color: stg.idx > 0 ? "#8f6f2c" : "#5b6b8c", fontWeight: 700 }}>{stg.name}</div>
      <div className="jp text-center" style={{ fontSize: Math.max(9, size * 0.055), color: "#5b6b8c" }}>{scene.name}</div>
      <style>{`@keyframes sqBob{0%,100%{transform:translateY(0)}50%{transform:translateY(-4px)}}`}</style>
    </div>
  );
}

function HeroPortrait({ state, size = 160, pixel = false }) {
  // 白金テーマでは少女の立ち絵を出す（pixel を付けたときはドット絵のまま）
  if (!pixel && ((state.displaySettings && state.displaySettings.theme) || "white") === "white") return <WhiteHeroPortrait state={state} size={size} />;
  const level = state.player.level;
  const tier = getCharacterTier(level);
  const ti = tierIndex(level);
  const scene = RPG_SCENES[tier] || RPG_SCENES.tier1;
  const cls = getClassInfo(state);
  const pet = getPetInfo(state);
  const aw = getAwakening(state);
  const auraColor = cls ? cls.color : "#7eb6d6";
  const sparkleCount = aw.stars * 2 + Math.max(0, ti - 2) * 2;
  const sparkles = Array.from({ length: sparkleCount }, (_, i) => ({ left: (i * 37 + 11) % 90 + 3, top: (i * 53 + 7) % 60 + 4, delay: (i * 0.37) % 2.4, size: 8 + (i % 3) * 3 }));
  return (
    <div style={{ width: size, display: "inline-block" }}>
      <style>{`@keyframes sqTwinkle{0%,100%{opacity:0;transform:scale(.4)}50%{opacity:1;transform:scale(1)}}@keyframes sqBob{0%,100%{transform:translateY(0)}50%{transform:translateY(-4px)}}@keyframes sqPulse{0%,100%{opacity:.55}50%{opacity:.95}}`}</style>
      <div style={{ width: size, height: size, position: "relative", overflow: "hidden", background: scene.bg, border: `3px solid ${aw.stars > 0 ? "#d6a84e" : "var(--rule)"}`, boxShadow: aw.stars >= 3 ? "0 0 10px rgba(214,168,78,0.8)" : "none" }}>
        {/* 背景の飾り */}
        <span style={{ position: "absolute", left: "4%", bottom: "30%", fontSize: size * 0.16, opacity: 0.85 }}>{scene.deco[0]}</span>
        <span style={{ position: "absolute", right: "4%", bottom: "34%", fontSize: size * 0.13, opacity: 0.85 }}>{scene.deco[1]}</span>
        {/* クラスのオーラ */}
        {(cls || aw.stars > 0) && (
          <div style={{ position: "absolute", left: "50%", top: "52%", width: size * 0.9, height: size * 0.9, transform: "translate(-50%,-50%)", borderRadius: "50%", background: `radial-gradient(circle, ${auraColor}aa 0%, ${auraColor}33 45%, transparent 70%)`, animation: "sqPulse 2.6s ease-in-out infinite", pointerEvents: "none" }} />
        )}
        {/* 光の粒 */}
        {sparkles.map((sp, i) => (
          <span key={i} style={{ position: "absolute", left: `${sp.left}%`, top: `${sp.top}%`, fontSize: sp.size, color: aw.stars > 0 ? "#ffe9a0" : "#ffffff", animation: `sqTwinkle 2.4s ease-in-out ${sp.delay}s infinite`, pointerEvents: "none", textShadow: "0 0 4px rgba(255,230,150,0.9)" }}>✦</span>
        ))}
        {/* キャラクター */}
        <div style={{ position: "absolute", left: "50%", bottom: "2%", transform: "translateX(-50%)" }}>
          <CharacterDisplay level={level} job="" icon="" size={Math.round(size * 0.74)} showAura={false} />
        </div>
        {/* 相棒 */}
        {pet && (
          <div style={{ position: "absolute", right: "5%", bottom: "4%", fontSize: size * (0.12 + pet.stage * 0.02), animation: "sqBob 1.8s ease-in-out infinite", filter: pet.maxed ? "drop-shadow(0 0 6px gold)" : "none" }} title={`${pet.name}（${pet.stageName}）`}>
            {pet.type.art && pet.type.art[pet.stage] ? <PetIcon pet={pet} size={size * (0.16 + pet.stage * 0.025)} /> : pet.icon}{!pet.studiedToday && pet.stage > 0 && <span style={{ fontSize: size * 0.07, position: "absolute", top: -size * 0.04, right: -size * 0.03 }}>💤</span>}
          </div>
        )}
        {/* 覚醒の★ */}
        {aw.stars > 0 && (
          <div className="pixel" style={{ position: "absolute", top: 3, left: 0, right: 0, textAlign: "center", fontSize: Math.max(10, size * 0.08), color: "#ffd75e", textShadow: "1px 1px 0 #7a5a10, 0 0 6px rgba(255,215,94,0.9)" }}>{"★".repeat(aw.stars)}</div>
        )}
      </div>
      <div className="jp text-center px-1 py-0.5" style={{ background: cls ? cls.color : "var(--slate)", color: "var(--paper)", fontSize: Math.max(10, size * 0.07) }}>
        {cls ? `${cls.icon} ${cls.rankName}` : "クラス未選択"}
      </div>
      <div className="jp text-center" style={{ fontSize: Math.max(9, size * 0.06), color: "var(--ink-mute)" }}>📍{scene.name}</div>
    </div>
  );
}

// ============ 回答パネル（確信度・間違いの種類） ============
// 答えを見た後に表示する。正解は「確実/自信なし」の2択、
// 不正解は原因（知識不足・混同・読み違い・ケアレス）を1タップで選ぶ。
// ============ バトル演出（問題を解く画面） ============
// 問題1問＝魔物1体。答えのボタン（AnswerPanel）を押すと battleBus に結果が届き、BattleStage が攻撃・反撃を演出する。
// 出題の順番や記録の保存にはかかわらない（見た目と効果音だけ）。設定でオフにもできる（displaySettings.battle）。

// ── 回答の結果を BattleStage に伝える仕組み ──
const battleBus = typeof EventTarget !== "undefined" ? new EventTarget() : null;
const emitBattle = (detail) => { try { if (battleBus) battleBus.dispatchEvent(new CustomEvent("answer", { detail })); } catch (e) { /* 演出だけなので失敗しても無視 */ } };
// 戦利品（素材・必殺技のEXP）を StudyRPG に渡して記録してもらう
const emitReward = (detail) => { try { if (battleBus) battleBus.dispatchEvent(new CustomEvent("reward", { detail })); } catch (e) { /* 失敗しても学習は続ける */ } };

// ── 1回の学習（出撃）の記録：HP・コンボ・討伐数。リザルト画面で使う ──
const BATTLE = { key: null, hp: 100, maxHp: 100, combo: 0, maxCombo: 0, defeated: 0, crits: 0, escaped: 0, faints: 0, mats: {}, start: null, pack: null, packWait: 0, packN: 0, packs: 0 };
// 群れ（2026年10月20日）：Lv10から控えの魔物1体、Lv25から2体（1体はリーダー）。前の魔物は問題ごとに入れかわり、控えは倒すまで残る
const packSizeOf = (level) => (level >= 25 ? 2 : level >= 10 ? 1 : 0);
function makePack(state, mon) {
  const n = packSizeOf(state.player.level);
  if (!n || !mon) return null;
  BATTLE.packN++;
  const list = Array.from({ length: n }, (_, i) => {
    const leader = n >= 2 && i === n - 1;
    const pm = MON_PAINTED[hashStr(`${mon.key}#${BATTLE.packN}#${i}`) % MON_PAINTED.length];
    const sp = { ...MONSTER_SPECIES[(hashStr(pm.img) + i) % MONSTER_SPECIES.length], name: pm.name, img: pm.img };
    const max = leader ? 3 : 2;
    return { id: `p${BATTLE.packN}-${i}`, leader, hp: max, max, m: { key: `pk${BATTLE.packN}-${i}`, sp, th: mon.th, rank: leader ? "elite" : "normal", name: `${leader ? "群れのリーダー・" : ""}${mon.th.prefix}${sp.name}` } };
  });
  return { list, target: list[list.length - 1].id };
}
const xpTotalOf = (p) => { let t = p.xp || 0; for (let l = 1; l < (p.level || 1); l++) t += getXpForNextLevel(l); return t; };
// クエスト失敗（2026年11月4日）：冒険の戦いと問題集の周回は、HPが0になったらクエスト失敗（ふんばり無し）。
//   useBattleDown を使う画面が開いているあいだは NO_REVIVE.n > 0。BattleStage が HP0 を合図 sq-battle-down で知らせる
const NO_REVIVE = { n: 0 };
function useBattleDown() {
  const [down, setDown] = useState(false);
  useEffect(() => {
    NO_REVIVE.n++;
    const f = () => setDown(true);
    window.addEventListener("sq-battle-down", f);
    return () => { NO_REVIVE.n = Math.max(0, NO_REVIVE.n - 1); window.removeEventListener("sq-battle-down", f); };
  }, []);
  return down;
}
function QuestFailBox({ onExit, exitLabel = "問題選択にもどる", title }) {
  return (
    <Box title="クエスト失敗……" icon={<Skull size={18} />}>
      <div className="jp text-center py-3 space-y-1.5">
        {title && <div className="text-[11px]" style={{ color: "var(--ink-mute)" }}>{title}</div>}
        <div style={{ fontFamily: "'Shippori Mincho B1', serif", fontWeight: 900, fontSize: 22, color: "var(--brick)" }}>{HERO_NAME}は力尽きた……</div>
        <div className="text-[12px]" style={{ color: "var(--ink-soft)", lineHeight: 1.7 }}>HPが0になったので、このクエストは失敗です。<br />ここまでに答えた問題は、復習の記録に残っています。</div>
      </div>
      <button onClick={onExit} className="jp btn-primary w-full py-2">{exitLabel}</button>
    </Box>
  );
}
// 問題集の周回などを包む：HPが0になったら、中の画面を閉じて（時間の記録も止まる）失敗の画面に
function QuestFailGate({ children, onExit, onFail, exitLabel }) {
  const down = useBattleDown();
  useEffect(() => { if (down && onFail) onFail(); }, [down]);
  if (down) return <QuestFailBox onExit={onExit} exitLabel={exitLabel} />;
  return children;
}
function resetBattle(state) {
  const b = getRpgBonuses(state);
  Object.assign(BATTLE, { status: null, gauge: 0, ultArmed: false, chest: null, dmgMul: 1, noRevive: false, down: false, pack: null, packWait: 0, packs: 0, hp: b.maxHp, maxHp: b.maxHp, combo: 0, maxCombo: 0, defeated: 0, crits: 0, escaped: 0, faints: 0, mats: {}, start: { xp: xpTotalOf(state.player), level: state.player.level, gold: normRpg(state.rpg).gold } });
}
// コンボの節目で出る必殺技（カットイン）
// ルナの技（イラストフォルダの「ルナの魔法剣士キャラクター図鑑」のスキルモーション例から）。必殺技のモーションの絵ができたら差し替える
const LUNA_SKILLS = [
  { name: "ルミナススラッシュ", sub: "光の力を纏った斬撃", img: "luna-1" },
  { name: "アイスエッジ", sub: "氷の刃で連続斬り", img: "luna-2" },
  { name: "セイクリッドブレード", sub: "巨大な魔法陣から放つ光の剣", img: "luna-3" },
  { name: "スターライトノヴァ", sub: "星の力を込めた、広範囲の光斬撃", img: "luna-4", ult: true },
];
const COMBO_CUTS = [5, 10, 20, 30].map((n, i) => ({ n, ...LUNA_SKILLS[i] }));
// 技のカットイン：斜めの帯に技の場面の絵が流れ込み、技の名前が出る（約1.5秒）
function SkillCutIn({ skill, combo }) {
  return (
    <div style={{ position: "absolute", left: "-8%", right: "-8%", top: "50%", height: skill.ult ? 136 : 112, marginTop: skill.ult ? -68 : -56, zIndex: 6, pointerEvents: "none", overflow: "hidden", animation: "sqxCutBg 1.1s cubic-bezier(.2,.8,.2,1) both", borderTop: "2px solid #d6b56a", borderBottom: "2px solid #d6b56a", boxShadow: "0 0 26px rgba(127,182,255,0.7)" }}>
      <div style={{ position: "absolute", inset: 0, backgroundImage: `url(${ART_URL}skill/${skill.img}.jpg)`, backgroundSize: "cover", backgroundPosition: "center 35%", animation: "sqxCutImg 1.1s ease-out both" }} />
      <div style={{ position: "absolute", inset: 0, background: "linear-gradient(90deg, rgba(8,14,38,0.94) 0%, rgba(8,14,38,0.7) 34%, rgba(8,14,38,0) 68%)" }} />
      <div className="jp" style={{ position: "absolute", left: "12%", top: "50%", transform: "translateY(-50%) skewX(12deg)" }}>
        <div style={{ fontFamily: "'Cinzel', serif", fontWeight: 900, fontSize: 11, letterSpacing: 3, color: "#d6b56a" }}>{combo ? `${combo} COMBO ・ ` : ""}{skill.ult ? "必殺技" : "スキル"}</div>
        <div style={{ fontFamily: "'Shippori Mincho B1', serif", fontWeight: 800, fontSize: skill.ult ? 26 : 22, letterSpacing: "0.06em", color: "#fdfbf5", textShadow: "0 0 12px rgba(127,182,255,0.9), 0 2px 0 #0a1028", whiteSpace: "nowrap" }}>{skill.name}</div>
        <div style={{ fontSize: 10, color: "#c9d8f0" }}>{HERO_NAME}：{skill.sub}</div>
      </div>
    </div>
  );
}
// 大技の数字：何回かに分けて当たる（合計はダメージと同じ）
const splitHits = (dmg, n) => { const out = []; let left = dmg; for (let i = 0; i < n; i++) { const v = i === n - 1 ? left : Math.max(1, Math.round((dmg / n) * (0.8 + Math.random() * 0.4))); out.push(v); left -= v; } return out.filter((v) => v > 0); };
function HitNumbers({ fx, left, top }) {
  const hits = fx.hits || [fx.dmg];
  return hits.map((v, i) => (
    <div key={`hn${fx.n}-${i}`} style={{ position: "absolute", left: `calc(${left} + ${(i - (hits.length - 1) / 2) * 26}px)`, top: `calc(${top} + ${i * 12}px)`, zIndex: 5, animation: `sqxNum .95s ease-out ${(fx.t || 0) + i * 0.16}s both`, fontFamily: "'Cinzel', serif", fontWeight: 900, fontSize: fx.crit ? 30 - i * 2 : 24, color: fx.crit ? "#f2c14e" : "#ffffff", textShadow: "0 2px 0 #22335c, 0 0 6px rgba(34,51,92,0.7)", whiteSpace: "nowrap", pointerEvents: "none" }}>
      {fx.crit && i === 0 && <div className="jp" style={{ fontSize: 11, letterSpacing: 2, textAlign: "center" }}>CRITICAL!</div>}{v}
    </div>
  ));
}
const comboCut = (n) => COMBO_CUTS.find((c) => c.n === n) || (n > 30 && n % 10 === 0 ? COMBO_CUTS[COMBO_CUTS.length - 1] : null);

// ── 魔物：問題ごとに種族（形）は固定、色と名前は科目（問題集の名前）で決まる ──
const hashStr = (s) => { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return h >>> 0; };
const MON_THEMES = [
  { re: /区分所有/, prefix: "共用", mat: "m-kyoyo", region: "区分所有の双子塔", body: "#a593d8", dark: "#5e4d93", light: "#e4dcf6" },
  { re: /調査士法/, prefix: "懲戒", mat: "m-chokai", region: "調査士法の砦", body: "#d6b56a", dark: "#8f6f2c", light: "#f6ead0" },
  { re: /登記|不登/, prefix: "地番", mat: "m-chiban", region: "不動産登記法の王都", body: "#7fa3d8", dark: "#34508c", light: "#dfe8f6" },
  { re: /民法/, prefix: "契約", mat: "m-keiyaku", region: "民法の古の森", body: "#86bd70", dark: "#4f7a3a", light: "#e2f0da" },
  { re: /測量|計算|座標/, prefix: "座標", mat: "m-zahyo", region: "測量の星見台", body: "#6fb8b4", dark: "#2f6f6c", light: "#d8efee" },
  { re: /書式|作図|記述/, prefix: "書式", mat: "m-shoshiki", region: "書式の迷宮", body: "#e3908a", dark: "#9a4d47", light: "#f8e0dd" },
];
const MON_THEME_DEFAULT = { prefix: "迷宮の", mat: "m-meikyu", region: "未踏の地", body: "#a7afc2", dark: "#5b6b8c", light: "#e6e9f0" };
// 科目（地域）の判定：問題集が入っているフォルダの名前＋問題集の名前で決める（フォルダ＝科目、問題集＝カテゴリ）
const BANK_FOLDER = new Map(); // 問題集の名前 → フォルダの名前（StudyRPG が描画のたびに更新）
const BANK_QUAL = new Map(); // 問題集の名前 → 資格（どの世界の地域かを決める）
function syncFolderIndex(state) {
  BANK_FOLDER.clear(); BANK_QUAL.clear();
  const fm = new Map((state.folders || []).map((f) => [f.id, f.name]));
  const qm = new Map((state.qualifications || []).map((q) => [q.id, q]));
  (state.questionBanks || []).forEach((b) => {
    if (b.folderId && fm.has(b.folderId)) BANK_FOLDER.set(b.name, fm.get(b.folderId));
    if (b.qualId && qm.has(b.qualId)) BANK_QUAL.set(b.name, qm.get(b.qualId));
  });
}
const themeOf = (bankName) => {
  const folder = BANK_FOLDER.get(bankName) || "";
  const t = `${folder} ${bankName || ""}`;
  const w = worldOfQual(BANK_QUAL.get(bankName));
  if (w.id !== "home") return worldTheme(w, folder, t);
  return MON_THEMES.find((x) => x.re.test(t)) || MON_THEME_DEFAULT;
};
// 資格の世界の地域：世界の設定 regions に合えばそれ、なければ「フォルダ名の地」（フォルダがなければ「資格名の地」）
const WORLD_THEME_PAL = MON_THEMES.map((x) => [x.body, x.dark, x.light]);
const worldThemeCache = new Map();
function worldTheme(w, folder, t) {
  const key = `${w.id}|${folder}|${t}`;
  if (!worldThemeCache.has(key)) {
    const reg = (w.regions || []).find((x) => x.re.test(t));
    if (reg) worldThemeCache.set(key, { ...reg, region: reg.name });
    else {
      const name = `${folder || (w.qual && w.qual.name) || "新しい世界"}の地`;
      const [body, dark, light] = WORLD_THEME_PAL[hashStr(name) % WORLD_THEME_PAL.length];
      worldThemeCache.set(key, { prefix: "未知の", mat: "m-meikyu", region: name, body, dark, light });
    }
  }
  return worldThemeCache.get(key);
}
const MON_UNKNOWN = { body: "#3d4258", dark: "#1f2233", light: "#5d6380", eye: "#f2c14e" };
const EYE = "#22335c";
const monEyes = (c, y = 58, gap = 10, r = 4) => (<>
  <ellipse cx={50 - gap} cy={y} rx={r} ry={r * 1.35} fill={c.eye || EYE} /><ellipse cx={50 + gap} cy={y} rx={r} ry={r * 1.35} fill={c.eye || EYE} />
  {!c.eye && <><circle cx={50 - gap + 1.3} cy={y - 2} r="1.3" fill="#fff" /><circle cx={50 + gap + 1.3} cy={y - 2} r="1.3" fill="#fff" /></>}
</>);
const MONSTER_SPECIES = [
  { id: "slime", name: "スライム", draw: (c) => (<>
    <path d="M16 80c0-26 16-52 34-60 18 8 34 34 34 60 0 6-6 8-12 8H28c-6 0-12-2-12-8z" fill={c.body} stroke={c.dark} strokeWidth="2.5" strokeLinejoin="round" />
    <path d="M28 58c2-12 8-22 15-28" fill="none" stroke={c.light} strokeWidth="4" strokeLinecap="round" opacity=".8" />
    {monEyes(c, 60, 11)}<path d="M44 72c4 3 8 3 12 0" fill="none" stroke={c.eye || EYE} strokeWidth="2.2" strokeLinecap="round" />
  </>) },
  { id: "bat", name: "バット", draw: (c) => (<>
    <path d="M38 50C28 36 12 34 4 44c8 2 10 8 8 15 6-4 12-2 16 4 2-6 6-8 10-6zM62 50c10-14 26-16 34-6-8 2-10 8-8 15-6-4-12-2-16 4-2-6-6-8-10-6z" fill={c.dark} stroke={c.dark} strokeWidth="2" strokeLinejoin="round" />
    <path d="M38 38l-2-12 9 8M62 38l2-12-9 8" fill={c.body} stroke={c.dark} strokeWidth="2" strokeLinejoin="round" />
    <circle cx="50" cy="54" r="16" fill={c.body} stroke={c.dark} strokeWidth="2.5" />
    {monEyes(c, 52, 7, 3.2)}<path d="M45 61l2 4 2-4M51 61l2 4 2-4" fill="#fff" stroke={c.dark} strokeWidth=".8" />
  </>) },
  { id: "mush", name: "マタンゴ", draw: (c) => (<>
    <rect x="33" y="50" width="34" height="36" rx="12" fill="#f6ecd8" stroke={c.dark} strokeWidth="2.5" />
    <path d="M12 54c0-22 17-36 38-36s38 14 38 36z" fill={c.body} stroke={c.dark} strokeWidth="2.5" strokeLinejoin="round" />
    <circle cx="32" cy="38" r="5" fill={c.light} /><circle cx="56" cy="30" r="6" fill={c.light} /><circle cx="72" cy="44" r="4" fill={c.light} />
    <path d="M39 61l7 3M61 61l-7 3" stroke={c.eye || EYE} strokeWidth="2.2" strokeLinecap="round" />{monEyes(c, 69, 7, 3)}
  </>) },
  { id: "wisp", name: "ウィスプ", draw: (c) => (<>
    <path d="M50 10c10 18 28 26 26 48a26 26 0 0 1-52 0c-2-18 12-24 18-36 2 6 6 8 8 8 0-8-2-14 0-20z" fill={c.body} stroke={c.dark} strokeWidth="2.5" strokeLinejoin="round" opacity=".95" />
    <path d="M50 40c6 8 14 12 13 22a13 13 0 0 1-26 0c0-8 6-10 8-16 1 3 3 4 5 4z" fill={c.light} opacity=".85" />
    {monEyes(c, 62, 8, 3.4)}
  </>) },
  { id: "ghost", name: "ゴースト", draw: (c) => (<>
    <path d="M24 88V46a26 26 0 0 1 52 0v42l-8.6-7-8.8 7-8.6-7-8.6 7-8.8-7z" fill={c.light} stroke={c.dark} strokeWidth="2.5" strokeLinejoin="round" />
    <path d="M24 60c-6 0-10-4-12-8M76 60c6 0 10-4 12-8" fill="none" stroke={c.dark} strokeWidth="2.2" strokeLinecap="round" />
    {monEyes(c, 48, 9, 3.8)}<ellipse cx="50" cy="64" rx="5" ry="6" fill={c.eye || EYE} />
  </>) },
  { id: "golem", name: "ゴーレム", draw: (c) => (<>
    <path d="M26 22h48l8 14v36l-10 14H28L18 72V36z" fill="#a39d8f" stroke="#5f5a50" strokeWidth="2.5" strokeLinejoin="round" />
    <path d="M26 22h48l4 7H22z" fill={c.body} opacity=".9" /><path d="M34 22l4 10-4 6M70 64l-6 6 2 10" fill="none" stroke="#5f5a50" strokeWidth="1.6" />
    <rect x="32" y="46" width="12" height="5" rx="1.5" fill={c.eye || "#f2c14e"} /><rect x="56" y="46" width="12" height="5" rx="1.5" fill={c.eye || "#f2c14e"} />
    <path d="M38 68h24" stroke="#5f5a50" strokeWidth="3" strokeLinecap="round" />
  </>) },
  { id: "imp", name: "インプ", draw: (c) => (<>
    <path d="M70 70c12 0 18-6 20-14l-4 2" fill="none" stroke={c.dark} strokeWidth="2.5" strokeLinecap="round" />
    <path d="M30 44l-14-8 4 14M70 44l14-8-4 14" fill={c.dark} stroke={c.dark} strokeWidth="2" strokeLinejoin="round" />
    <path d="M34 30l-6-16 14 10M66 30l6-16-14 10" fill="#f6ecd8" stroke={c.dark} strokeWidth="2" strokeLinejoin="round" />
    <circle cx="50" cy="54" r="24" fill={c.body} stroke={c.dark} strokeWidth="2.5" />
    <path d="M39 47l7 3M61 47l-7 3" stroke={c.eye || EYE} strokeWidth="2.4" strokeLinecap="round" />{monEyes(c, 55, 9, 3.4)}
    <path d="M40 67c6 5 14 5 20 0" fill="none" stroke={c.eye || EYE} strokeWidth="2.2" strokeLinecap="round" /><path d="M44 67l2 4 2-3M52 68l2 3 2-4" fill="#fff" />
  </>) },
  { id: "mimic", name: "ミミック", draw: (c) => (<>
    <path d="M16 50h68v32a4 4 0 0 1-4 4H20a4 4 0 0 1-4-4z" fill="#a8743f" stroke="#5f3f1f" strokeWidth="2.5" />
    <path d="M18 46c0-14 14-24 32-24s32 10 32 24l-4 8H22z" fill="#b98552" stroke="#5f3f1f" strokeWidth="2.5" strokeLinejoin="round" transform="rotate(-8 18 50)" />
    <path d="M22 54h56l-4 10-6-6-6 8-6-8-6 8-6-8-6 8-6-6z" fill="#fff" stroke="#5f3f1f" strokeWidth="1.5" strokeLinejoin="round" />
    <path d="M40 64c4 6 16 6 20 0" fill="#c94a4a" />
    <path d="M16 70h68M50 50v36" stroke={c.body} strokeWidth="4" /><circle cx="50" cy="74" r="4" fill={c.light} stroke={c.dark} strokeWidth="1.5" />
    {monEyes({ ...c, eye: c.eye || "#f2c14e" }, 38, 12, 3)}
  </>) },
];
// 描きおろしの魔物（public/art/mon/）。ふだんの魔物と、強い魔物（論点の主・ボス）
const MON_PAINTED = [
  ["slime", "スライム"], ["wolf", "ウルフ"], ["magician", "マジシャン"], ["stonegolem", "ストーンゴーレム"], ["harpy", "ハーピー"],
  ["mandrake", "マンドレイク"], ["lizard", "リザードマン"], ["mimic", "ミミック"], ["sprite", "マジック・スプライト"], ["lunawolf", "ルナウルフ"],
  ["wisp", "ウィスプ"], ["kelpie", "グリーンケルピー"], ["goblin", "ゴブリン"], ["skeleton", "スケルトンウォリアー"], ["spider", "スパイダー"],
  ["armor", "リビングアーマー"], ["mandragora", "マンドラゴラ"], ["rockgolem", "ロックゴーレム"], ["ghost", "ゴースト"], ["flamebird", "フレイムバード"],
].map(([img, name]) => ({ img, name }));
// 背景が透明な全身の立ち絵（public/art/mon2/。イラストフォルダの studyquest_monster_standing、左向き）。あれば丸い絵のかわりに使う
const MON_STAND = new Set(["slime", "wolf", "magician", "stonegolem", "harpy", "mandrake", "lizard", "mimic", "sprite", "lunawolf", "wisp", "kelpie", "goblin", "skeleton", "spider", "armor", "mandragora", "rockgolem", "ghost", "flamebird", "slimeking", "magolem", "darkdragon", "elderweed", "grimoire"]);
const monStandUrl = (img) => `${ART_URL}mon2/${img}.webp`;
const MON_BOSS = [["slimeking", "スライムキング"], ["magolem", "古代の魔導ゴーレム"], ["darkdragon", "ダークドラゴン"], ["elderweed", "エルダーウィード"], ["grimoire", "魔導書の番人"]].map(([img, name]) => ({ img, name }));
const MON_MASK = "radial-gradient(circle at 50% 50%, #000 55%, rgba(0,0,0,0.55) 63%, transparent 70.5%)";
// 魔物の絵：dim 0＝ふつう、1＝うすく（発見だけ）、2＝影（まだ出会っていない）
function MonPic({ m, size, dim = 0 }) {
  if (m.sp.img && MON_STAND.has(m.sp.img)) return <img src={monStandUrl(m.sp.img)} alt={dim === 2 ? "まだ見ぬ魔物" : m.sp.name} width={size} height={size} draggable={false} style={{ display: "block", width: size, height: size, objectFit: "contain", filter: dim === 2 ? "brightness(0) opacity(0.55)" : "drop-shadow(0 4px 4px rgba(0,0,0,0.3))", opacity: dim === 1 ? 0.6 : 1 }} />;
  if (!m.sp.img) return <svg viewBox="0 0 100 100" width={size} height={size} style={{ display: "block", overflow: "visible", opacity: dim === 1 ? 0.6 : 1 }}>{m.sp.draw(dim === 2 ? MON_UNKNOWN : m.th)}</svg>;
  return <div role="img" aria-label={dim === 2 ? "まだ見ぬ魔物" : m.sp.name} style={{ width: size, height: size, borderRadius: "50%", backgroundImage: `url(${MON_ART_URL}${m.sp.img}.jpg)`, backgroundSize: "cover", backgroundPosition: "center", WebkitMaskImage: MON_MASK, maskImage: MON_MASK, filter: dim === 2 ? "brightness(0.18) saturate(0) contrast(1.2)" : undefined, opacity: dim === 1 ? 0.6 : 1 }} />;
}
function monsterFor(q, bankName) {
  const th = themeOf(bankName);
  const h = hashStr(String(q.id));
  const pm = MON_PAINTED[h % MON_PAINTED.length];
  const sp = { ...MONSTER_SPECIES[h % MONSTER_SPECIES.length], name: pm.name, img: pm.img };
  const seen = (q.correct || 0) + (q.wrong || 0) > 0 || !!q.sr_nextReview;
  const rank = !seen ? "unknown" : isQuestionWeak(q) ? "elite" : "normal";
  return { key: String(q.id), sp, th, rank, name: `${rank === "elite" ? "手強い" : ""}${th.prefix}${sp.name}` };
}

// テーマごとの戦闘画面の配色と主人公の顔（MentorBubble と同じ切り抜き）
const BATTLE_THEME = {
  white: { bg: "linear-gradient(180deg, #dce7f2 0%, #eef1ef 46%, #efe4c8 100%)", ground: "linear-gradient(180deg, rgba(176,138,62,0), rgba(176,138,62,0.22))", border: "1px solid #b08a3e", text: "#22335c", sub: "#5b6b8c", chip: "rgba(253,251,245,0.92)", gold: "#b08a3e", avatar: WHITE_HERO_URL, face: [69, 12], ring: "#b08a3e", hill: "rgba(127,163,216,0.28)", hill2: "rgba(34,51,92,0.13)" },
  classic: { bg: "linear-gradient(180deg, #16244a 0%, #22386a 55%, #2d4474 100%)", ground: "linear-gradient(180deg, rgba(160,185,215,0), rgba(160,185,215,0.18))", border: "1px solid rgba(190,205,230,0.6)", text: "#eef1f6", sub: "#c9d4e2", chip: "rgba(20,30,60,0.75)", gold: "#dcbc6e", avatar: HERO_URL, face: [52, 13], ring: "#c9d3e6", hill: "rgba(160,185,215,0.18)", hill2: "rgba(10,18,38,0.45)" },
  dot: { bg: "linear-gradient(180deg, #cfe6f5 0%, #e3edf5 55%, #d9e8c8 100%)", ground: "linear-gradient(180deg, rgba(109,132,84,0), rgba(109,132,84,0.25))", border: "2px solid var(--rule)", text: "var(--ink)", sub: "var(--ink-soft)", chip: "var(--paper)", gold: "var(--gold)", avatar: HERO_URL, face: [52, 13], ring: "var(--rule)", hill: "rgba(109,132,84,0.25)", hill2: "rgba(53,65,86,0.15)" },
};
const BATTLE_CSS = `
@keyframes sqcFall{0%{transform:translate(0,-10px) rotate(0)}100%{transform:translate(var(--dx),360px) rotate(320deg)}}
@keyframes sqcFinish{0%{opacity:0;transform:translate(-50%,-50%) scale(2.6)}18%{opacity:1;transform:translate(-50%,-50%) scale(1)}78%{opacity:1}100%{opacity:0;transform:translate(-50%,-50%) scale(1.08)}}
@keyframes sqcSlow{0%{opacity:0}15%{opacity:1}80%{opacity:1}100%{opacity:0}}
@keyframes sqcTaunt{0%{opacity:0;transform:translateY(6px)}8%{opacity:1;transform:none}85%{opacity:1}100%{opacity:0}}
@keyframes sqcShield{0%,100%{opacity:.75;transform:scale(1)}50%{opacity:1;transform:scale(1.03)}}
@keyframes sqcLow{0%,100%{box-shadow:inset 0 0 26px rgba(201,40,40,0.35)}50%{box-shadow:inset 0 0 56px rgba(201,40,40,0.7)}}
@keyframes sqcWarn{0%{opacity:0;transform:translateY(-6px) scale(.9)}20%{opacity:1;transform:none}100%{opacity:1}}
@keyframes sqcPhase{0%{opacity:0;transform:scale(1.6)}18%{opacity:1;transform:scale(1)}80%{opacity:1}100%{opacity:0}}
@keyframes sqcMorph{0%{filter:brightness(1)}30%{filter:brightness(3) saturate(0)}100%{filter:brightness(1)}}
@keyframes sqbEnter{0%{opacity:0;transform:translateX(34px) scale(.8)}100%{opacity:1;transform:none}}
@keyframes sqbDefeat{0%{opacity:1;filter:brightness(1)}12%{filter:brightness(3.2)}30%{transform:translateX(7px)}100%{opacity:0;transform:scale(.55) translateY(12px);filter:brightness(2) blur(3px)}}
@keyframes sqbEscape{0%{transform:none}28%{transform:translateX(-46px) scale(1.12)}48%{transform:translateX(-6px)}100%{opacity:0;transform:translateX(70px)}}
@keyframes sqbIdle{0%,100%{transform:translateY(0)}50%{transform:translateY(-4px)}}
@keyframes sqbDmg{0%{opacity:0;transform:translate(-50%,0) scale(.5)}15%{opacity:1;transform:translate(-50%,-16px) scale(1.3)}70%{opacity:1;transform:translate(-50%,-28px) scale(1)}100%{opacity:0;transform:translate(-50%,-38px)}}
@keyframes sqbSlash{0%{opacity:0;stroke-dashoffset:150}15%{opacity:1}55%{stroke-dashoffset:0;opacity:1}100%{opacity:0;stroke-dashoffset:0}}
@keyframes sqbBurst{0%{opacity:1;transform:translate(0,0) scale(1)}100%{opacity:0;transform:translate(var(--dx),var(--dy)) scale(.2)}}
@keyframes sqbShake{0%,100%{transform:translateX(0)}20%{transform:translateX(-8px)}40%{transform:translateX(7px)}60%{transform:translateX(-4px)}80%{transform:translateX(3px)}}
@keyframes sqbRed{0%{opacity:0}20%{opacity:1}100%{opacity:0}}
@keyframes sqbLunge{0%,100%{transform:none}35%{transform:translateX(22px) scale(1.12)}}
@keyframes sqbHurt{0%,100%{transform:none;filter:none}30%{transform:translateX(-7px) rotate(-8deg);filter:sepia(1) saturate(4) hue-rotate(-40deg)}}
@keyframes sqbPop{0%{transform:translateX(-50%) scale(1.8);opacity:0}100%{transform:translateX(-50%) scale(1);opacity:1}}
@keyframes sqbHp{from{width:100%}to{width:0}}
@keyframes sqbCut{0%{transform:translateX(-105%)}14%{transform:translateX(0)}82%{transform:translateX(0);opacity:1}100%{transform:translateX(18%);opacity:0}}
@keyframes sqbBig{0%{opacity:0;transform:translate(-50%,-50%) scale(2.2)}18%{opacity:1;transform:translate(-50%,-50%) scale(1)}80%{opacity:1}100%{opacity:0;transform:translate(-50%,-50%) scale(1.05)}}
@keyframes sqbAura{0%,100%{opacity:.55;transform:scale(1)}50%{opacity:.95;transform:scale(1.08)}}
@keyframes sqbFlash{0%{opacity:.9}100%{opacity:0}}
@keyframes sqbDrop{0%{opacity:0;transform:translate(-50%,10px) scale(.6)}25%{opacity:1;transform:translate(-50%,-6px) scale(1.15)}75%{opacity:1;transform:translate(-50%,-14px)}100%{opacity:0;transform:translate(-50%,-22px)}}
@keyframes sqfHammer{0%{transform:rotate(-55deg)}45%{transform:rotate(12deg)}55%{transform:rotate(8deg)}100%{transform:rotate(-55deg)}}
@keyframes sqfSpark{0%{opacity:1;transform:translate(0,0) scale(1)}100%{opacity:0;transform:translate(var(--dx),var(--dy)) scale(.2)}}
@keyframes sqfGlow{0%{opacity:0;transform:scale(.6)}30%{opacity:1;transform:scale(1.15)}100%{opacity:0;transform:scale(1.6)}}
@keyframes sqfSmoke{0%{opacity:0;transform:translateY(6px) scale(.8)}30%{opacity:.85}100%{opacity:0;transform:translateY(-26px) scale(1.4)}}
@keyframes sqfLearn{0%{box-shadow:0 0 0 0 rgba(214,181,106,0.9)}100%{box-shadow:0 0 0 22px rgba(214,181,106,0)}}
@keyframes sqfPulse{0%,100%{box-shadow:0 0 0 0 rgba(214,181,106,0.55)}50%{box-shadow:0 0 0 6px rgba(214,181,106,0)}}
`;

function MonsterView({ m, anim, delay = 0, size = 92, hitAt = 0, lunge = false, labelW = 0 }) {
  const c = m.rank === "unknown" ? MON_UNKNOWN : m.th;
  const a = anim === "defeat" ? `sqxKnock .26s ease-out ${hitAt}s, sqbDefeat .6s ease-in ${hitAt + 0.2}s forwards`
    : anim === "escape" ? `${lunge ? "sqxLungeL .32s ease-in-out, " : ""}sqbEscape .75s ease-in-out ${lunge ? hitAt + 0.15 : hitAt + 0.1}s forwards`
    : `sqbEnter .35s ease-out ${delay}s both`;
  return (
    <div style={{ position: "absolute", inset: 0, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "flex-end", animation: a }}>
      <div className="jp" style={{ fontSize: labelW ? 9 : 11, fontWeight: 700, color: m.rank === "elite" ? "#ffc2bc" : "#fdfbf5", background: "rgba(20,28,50,0.62)", padding: labelW ? "0 5px" : "0 8px", borderRadius: 999, whiteSpace: "nowrap", marginBottom: 3, ...(labelW ? { maxWidth: labelW, overflow: "hidden", textOverflow: "ellipsis" } : {}) }}>{m.rank === "unknown" ? "？？？" : m.name}</div>
      <div style={{ width: 74, height: 5, borderRadius: 3, background: "rgba(0,0,0,0.15)", overflow: "hidden", marginBottom: 2 }}>
        <div style={{ height: "100%", width: "100%", background: m.rank === "elite" ? "linear-gradient(90deg,#a24a45,#e0948a)" : "linear-gradient(90deg,#c9564e,#e6a35c)", animation: anim === "defeat" ? "sqbHp .3s ease-out forwards" : undefined }} />
      </div>
      <div style={{ position: "relative", width: size, height: size, animation: anim === "enter" ? "sqbIdle 2.4s ease-in-out infinite" : undefined }}>
        {m.rank === "elite" && <div style={{ position: "absolute", inset: -8, borderRadius: "50%", background: "radial-gradient(circle, rgba(201,74,74,0.45) 0%, rgba(201,74,74,0.12) 55%, transparent 72%)", animation: "sqbAura 1.6s ease-in-out infinite" }} />}
        <div style={{ position: "relative" }}>{m.sp.img ? <MonPic m={m} size={size} dim={m.rank === "unknown" ? 2 : 0} /> : <svg viewBox="0 0 100 100" width={size} height={size} style={{ display: "block", overflow: "visible" }}>{m.sp.draw(c)}</svg>}</div>
        {m.rank === "unknown" && <div className="jp" style={{ position: "absolute", left: "50%", top: "8%", transform: "translateX(-50%)", fontSize: size * 0.3, fontWeight: 800, color: "#f2c14e", textShadow: "0 0 8px rgba(242,193,78,0.8)" }}>？</div>}
      </div>
      <div style={{ width: size * 0.7, height: 7, borderRadius: "50%", background: "rgba(34,51,92,0.18)", marginTop: -3 }} />
    </div>
  );
}

// ── 戦いの強化（2026年10月21日）──
// 状態異常：まちがいの原因（errType）で、混乱（混同）・毒（ケアレス）・暗闇（読み違い）。◎の正解で治る
const STATUS = {
  confuse: { name: "混乱", icon: "💫", turns: 2, tip: "攻撃の威力が半分に" },
  poison: { name: "毒", icon: "☠", turns: 3, tip: "答えるたびにHPが4減る" },
  blind: { name: "暗闇", icon: "🌑", turns: 2, tip: "魔物の予告が見えない" },
};
const STATUS_OF_ERR = { confusion: "confuse", careless: "poison", misread: "blind" };
const QUICK_SEC = 10; // この秒数以内に思い出した◎は「先制」の一撃
const GAUGE_MAX = 100; // 必殺ゲージ
// 魔物の弱点の属性（初見の魔物は「？」）
const monWeak = (m) => (m && m.rank !== "unknown" ? ELEMENTS[hashStr(`${m.key}#weak`) % ELEMENTS.length] : null);
// 現実の時間と季節：朝・昼・夕・夜の色合いと、季節の粒（冬の雪・春の桜・6月の雨・秋の落ち葉）
function skyNow(d = new Date()) {
  const h = d.getHours(), mo = d.getMonth() + 1;
  const tod = h >= 5 && h < 9 ? "dawn" : h >= 9 && h < 16 ? "day" : h >= 16 && h < 19 ? "dusk" : "night";
  const season = mo === 12 || mo <= 2 ? "snow" : mo === 3 || mo === 4 ? "sakura" : mo === 6 ? "rain" : mo === 10 || mo === 11 ? "leaf" : null;
  return { tod, season };
}
const SKY_TINT = {
  dawn: "linear-gradient(180deg, rgba(255,190,170,0.3), rgba(255,230,200,0.08) 60%, transparent)",
  day: null,
  dusk: "linear-gradient(180deg, rgba(255,140,60,0.34), rgba(160,60,90,0.18) 70%, rgba(60,30,80,0.15))",
  night: "linear-gradient(180deg, rgba(10,18,60,0.5), rgba(20,30,80,0.32) 60%, rgba(10,14,40,0.28))",
};
const SKY_FALL = {
  snow: { c: "#ffffff", n: 18, s: [3, 6], dur: [5, 9], r: "50%" },
  sakura: { c: "#ffc8da", n: 14, s: [5, 8], dur: [5, 8], r: "60% 0" },
  rain: { c: "rgba(200,220,255,0.75)", n: 26, s: [1, 2], dur: [0.6, 1.1], r: "1px", tall: true },
  leaf: { c: "#e0954a", n: 10, s: [6, 9], dur: [6, 9], r: "60% 0" },
};
function SkyLayer({ seed = 1 }) {
  const { tod, season } = skyNow();
  const rnd = (i) => { const x = Math.sin(seed * 97 + i * 13.7) * 10000; return x - Math.floor(x); };
  const P = SKY_FALL[season];
  return (
    <div aria-hidden="true" style={{ position: "absolute", inset: 0, pointerEvents: "none", zIndex: 1, overflow: "hidden" }}>
      {SKY_TINT[tod] && <div style={{ position: "absolute", inset: 0, background: SKY_TINT[tod] }} />}
      {tod === "night" && Array.from({ length: 14 }, (_, i) => <span key={`st${i}`} style={{ position: "absolute", left: `${rnd(i) * 100}%`, top: `${rnd(i + 50) * 38}%`, width: 2, height: 2, borderRadius: "50%", background: "#fff", animation: `sqxPulse ${2 + rnd(i + 9) * 2}s ease-in-out ${rnd(i + 3) * 2}s infinite` }} />)}
      {P && Array.from({ length: P.n }, (_, i) => {
        const w = P.s[0] + rnd(i + 20) * (P.s[1] - P.s[0]);
        return <span key={`p${i}`} style={{ position: "absolute", left: `${rnd(i + 30) * 100}%`, top: -14, width: w, height: P.tall ? w * 9 : w, borderRadius: P.r, background: P.c, opacity: 0.85, animation: `sqcFall ${P.dur[0] + rnd(i + 40) * (P.dur[1] - P.dur[0])}s linear ${-rnd(i + 60) * 8}s infinite`, "--dx": `${P.tall ? -8 : Math.round((rnd(i + 70) - 0.5) * 60)}px` }} />;
      })}
    </div>
  );
}
// 宝箱：群れの全滅・ボスの撃破で出る。レア度で光の色が変わる（luck を上げると良い箱が出やすい）
const CHEST_TIERS = [
  { id: "rainbow", name: "虹の宝箱", p: 0.01, gold: 300, mats: { "m-sage": 1, "m-star": 2 }, color: "#c78bff", glow: "conic-gradient(from 0deg, #ff8a8a, #ffd36b, #8fe39a, #8fd3ff, #c78bff, #ff8a8a)" },
  { id: "gold", name: "金の宝箱", p: 0.09, gold: 120, mats: { "m-star": 1 }, color: "#f2c14e", glow: "radial-gradient(circle, rgba(255,226,120,0.95), transparent 70%)" },
  { id: "silver", name: "銀の宝箱", p: 0.3, gold: 50, mats: {}, color: "#c9d3e6", glow: "radial-gradient(circle, rgba(225,235,255,0.9), transparent 70%)" },
  { id: "bronze", name: "銅の宝箱", p: 0.6, gold: 20, mats: {}, color: "#c08a52", glow: "radial-gradient(circle, rgba(240,190,140,0.85), transparent 70%)" },
];
function rollChest(luck = 0) {
  let r = Math.random() * (1 - Math.min(0.9, luck)), acc = 0;
  for (const t of CHEST_TIERS) { acc += t.p; if (r < acc) return t; }
  return CHEST_TIERS[CHEST_TIERS.length - 1];
}
function TreasureChest({ tier, size = 64, onOpen, dark = false }) {
  const [open, setOpen] = useState(false);
  const click = () => { if (open) return; setOpen(true); SFX.play(tier.id === "rainbow" || tier.id === "gold" ? "victory" : "drop"); emitReward({ gold: tier.gold, mats: tier.mats }); onOpen && onOpen(tier); };
  const mats = Object.entries(tier.mats || {}).map(([k, v]) => `${(matById(k) || {}).name || k}×${v}`).join("・");
  return (
    <button onClick={click} className="jp" style={{ background: "none", border: "none", cursor: open ? "default" : "pointer", display: "inline-flex", flexDirection: "column", alignItems: "center", gap: 2, padding: 0 }}>
      <span style={{ position: "relative", width: size, height: size * 0.8, display: "block" }}>
        {open && <span aria-hidden="true" style={{ position: "absolute", left: "50%", top: "40%", width: size * 2, height: size * 2, marginLeft: -size, marginTop: -size, borderRadius: "50%", background: tier.glow, opacity: 0.85, animation: "sqfGlow 1.2s ease-out both", WebkitMaskImage: "radial-gradient(circle, #000 30%, transparent 70%)", maskImage: "radial-gradient(circle, #000 30%, transparent 70%)" }} />}
        <svg viewBox="0 0 64 52" width={size} height={size * 0.8} style={{ position: "relative", overflow: "visible", animation: open ? undefined : "sqbIdle 1.6s ease-in-out infinite" }}>
          <rect x="6" y="22" width="52" height="28" rx="3" fill="#8a5a2b" stroke="#4a2f14" strokeWidth="2" />
          <rect x="6" y="30" width="52" height="5" fill={tier.color} />
          <rect x="28" y="26" width="8" height="12" rx="2" fill={tier.color} stroke="#4a2f14" strokeWidth="1.2" />
          <g style={{ transformOrigin: "6px 22px", transform: open ? "rotate(-38deg)" : "none", transition: "transform .35s ease-out" }}>
            <path d="M6 22c0-12 10-18 26-18s26 6 26 18z" fill="#a46c35" stroke="#4a2f14" strokeWidth="2" />
            <path d="M6 18h52" stroke={tier.color} strokeWidth="5" />
          </g>
        </svg>
      </span>
      <span className="text-[10px]" style={{ fontWeight: 800, color: dark ? "#fdfbf5" : "var(--ink)", textShadow: dark ? "0 1px 3px rgba(0,0,0,0.85)" : "none", whiteSpace: "nowrap" }}>{open ? `${tier.name}：${tier.gold}G${mats ? `・${mats}` : ""}` : "宝箱！ タップで開ける"}</span>
    </button>
  );
}
// 仲間の掛け合い（加勢のとき）。絆レベル3以上で親しい言葉に
const ALLY_BARKS = {
  low: ["援護します！", "続けて、{hero}さん！", "いい流れです！", "ここは任せてください！"],
  high: ["さすが{hero}、次も決めよう！", "背中は任せて！", "この調子なら魔王城も近いね！", "息ぴったりだね、{hero}！"],
};
const allyBark = (p, r, n = 0) => {
  const lv = bondLevel(((r.bonds || {})[p.a.id]) || 0);
  const list = lv >= 3 ? ALLY_BARKS.high : ALLY_BARKS.low;
  return list[n % list.length].replace("{hero}", HERO_NAME);
};
// 今日のハイライト：rpg.hl = {d, combo, dmg, kills, packs, ults, quick, weak, kinds:[初めて倒した種族]}。日が変わると rpg.hlLog に。
// 自己ベスト rpg.hlBest、10連撃以上の最高連撃の更新は rpg.hlRec（成長の年表に出す）
function hlMerge(x, hl) {
  const today = todayStr();
  const prev = x.hl;
  const log = prev && prev.d !== today ? [...(x.hlLog || []), prev].slice(-60) : x.hlLog || [];
  const cur = prev && prev.d === today ? { ...prev, kinds: [...(prev.kinds || [])] } : { d: today, combo: 0, dmg: 0, kills: 0, packs: 0, ults: 0, quick: 0, weak: 0, kinds: [] };
  if (hl.combo) cur.combo = Math.max(cur.combo, hl.combo);
  if (hl.dmg) cur.dmg = Math.max(cur.dmg, hl.dmg);
  if (hl.kind) { cur.kills++; if (!((x.kills || {})[hl.kind]) && !cur.kinds.includes(hl.kind)) cur.kinds.push(hl.kind); }
  cur.packs += hl.pack || 0; cur.ults += hl.ult || 0; cur.quick += hl.quick || 0; cur.weak += hl.weak || 0;
  const best = { ...(x.hlBest || {}) };
  let rec = x.hlRec || [];
  if (hl.combo && hl.combo > (best.combo || 0)) { best.combo = hl.combo; if (hl.combo >= 10) rec = [...rec.filter((e) => !(e.k === "combo" && e.d === today)), { d: today, k: "combo", v: hl.combo }].slice(-40); }
  if (hl.dmg && hl.dmg > (best.dmg || 0)) best.dmg = hl.dmg;
  return { ...x, hl: cur, hlLog: log, hlBest: best, hlRec: rec };
}
// 戦いの画面の横幅（2026年11月22日）：iPhone など幅が狭いと、ルナと敵が真ん中で重なるため、
//   幅を測って、狭いときはキャラを小さくし、ルナを左・敵を右へ離す。戻り値 [幅, ref に渡す関数]
function useWidthRef(ref) {
  const [w, setW] = useState(0);
  const ro = useRef(null);
  const setRef = useRef(null);
  if (!setRef.current) setRef.current = (el) => {
    ref.current = el;
    if (ro.current) { ro.current.disconnect(); ro.current = null; }
    if (!el) return;
    setW(el.clientWidth || 0);
    if (typeof ResizeObserver !== "undefined") { ro.current = new ResizeObserver(() => setW(el.clientWidth || 0)); ro.current.observe(el); }
  };
  useEffect(() => () => { if (ro.current) ro.current.disconnect(); }, []);
  return [w, setRef.current];
}
// 狭い画面の並べ方：base＝この幅より狭いと縮める、min＝いちばん小さい倍率、hx・mx＝ルナと敵の体の真ん中（幅の割合）
function narrowLayout(w, base, min, hx, mx) {
  if (!w || w >= base) return null;
  return { s: Math.max(min, w / base), hx: Math.round(w * hx), mx: Math.round(w * mx), w };
}
// battleKey：1回の学習（セット）ごとに変わる値。変わったときだけ HP・コンボを最初からにする
function BattleStage({ state, q, bankName, battleKey, boss = false, scene: sceneProp = null }) {
  if (BATTLE.key !== battleKey) { resetBattle(state); BATTLE.key = battleKey; }
  const stageRef = useRef(null);
  const [stageW, setStageRef] = useWidthRef(stageRef);
  const nl = narrowLayout(stageW, 600, 0.68, 0.27, 0.76); // 狭いとき：ルナは幅の27%、魔物は76%の位置に
  const sc = nl ? nl.s : 1;
  const ds = state.displaySettings || {};
  const theme = ds.theme || "white";
  const P = BATTLE_THEME[theme] || BATTLE_THEME.white;
  const mon0 = q ? monsterFor(q, bankName) : null;
  // ストーリークエストの最後の1問は「論点の主」（手強い魔物の見た目）
  const bossSp = mon0 && boss ? MON_BOSS[hashStr(mon0.key) % MON_BOSS.length] : null;
  const mon = mon0 && boss ? { ...mon0, rank: "elite", sp: { ...mon0.sp, ...bossSp }, name: `論点の主・${mon0.th.prefix}${bossSp.name}` } : mon0;
  // 背景：試練の塔などは渡された景色、ふだんは科目（地域）のステージ
  const scene = sceneProp || (mon && mon.th ? regionStageUrl(mon.th.region) : null);
  const monRef = useRef(mon); monRef.current = mon;
  const qRef = useRef(q); qRef.current = q;
  const stRef = useRef(state); stRef.current = state;
  const [fx, setFx] = useState(null);   // 直前の回答の演出 { n, ok, crit, dmg, taken, faint, cut, mon }
  const [doneQ, setDoneQ] = useState(null); // 回答済みの問題（次の問題に切り替わるまで魔物を出さない。同じ問題の再出題は別物として出す）
  const [, setTick] = useState(0); // 群れの狙いを変えたときに描き直す
  const fxN = useRef(0);
  useEffect(() => {
    if (!battleBus) return undefined;
    const on = (e) => {
      const { correct, conf, errType, sec } = e.detail || {};
      const m = monRef.current;
      if (!m) return;
      const b = getRpgBonuses(stRef.current);
      const n = ++fxN.current;
      let hold = 900;
      // 状態異常：◎の正解で治る。それ以外は1回ごとに残りが減り、毒はHPを削る
      const st0 = BATTLE.status;
      let cured = null, poisonDmg = 0;
      if (st0) {
        if (correct && conf === "sure") { cured = st0.k; BATTLE.status = null; }
        else {
          if (st0.k === "poison") { poisonDmg = Math.min(4, Math.max(0, BATTLE.hp - 1)); BATTLE.hp -= poisonDmg; }
          BATTLE.status = st0.n > 1 ? { ...st0, n: st0.n - 1 } : null;
        }
      }
      if (correct) {
        const crit = conf === "sure";
        const quick = crit && sec > 0 && sec <= QUICK_SEC; // 速く思い出した◎は先制の一撃
        const ult = !!BATTLE.ultArmed; // 必殺ゲージで構えた必殺技
        const confused = st0 && st0.k === "confuse" && !cured;
        BATTLE.combo++; BATTLE.maxCombo = Math.max(BATTLE.maxCombo, BATTLE.combo); BATTLE.defeated++; if (crit) BATTLE.crits++;
        const cut = ult ? { ...LUNA_SKILLS[3], n: 0 } : comboCut(BATTLE.combo);
        if (cut) hold = 1100;
        // 技：装備中の武器・科目の属性・コンボ・魔物の弱点で変わる（斬撃・魔法・弓）
        const weak = monWeak(m);
        const atk = heroAttackFor({ weapon: equippedWeaponId(normRpg(stRef.current.rpg)), region: m.th && m.th.region, crit, combo: BATTLE.combo, weak });
        const weakHit = !!weak && atk.id === weak;
        const base = Math.round((30 + stRef.current.player.level * 2) * (1 + b.bossDmgPct / 100) * (crit ? 2 : 1) * (0.9 + Math.random() * 0.2) * (confused ? 0.5 : 1) * (weakHit ? 1.5 : 1) * (ult ? 3 : 1) * (1 + RUNE_DMG * runeHits(normRpg(stRef.current.rpg), m.th && m.th.mat)));
        const quickHit = quick ? Math.max(1, Math.round(base * 0.3)) : 0;
        const dmg = base + quickHit;
        // 必殺ゲージ：◎で20・△で10・先制で+5。必殺技を放つと0に
        BATTLE.gauge = ult ? 0 : Math.min(GAUGE_MAX, (BATTLE.gauge || 0) + (crit ? 20 : 10) + (quick ? 5 : 0));
        if (ult) BATTLE.ultArmed = false;
        // 素材のドロップ：欠片は科目ごと、手強い魔物は星霊石も、10コンボごとの必殺技で賢者の結晶
        const dropMul = 1 + (b.dropPct || 0) / 100;
        const mats = {};
        if (Math.random() < (m.rank === "elite" ? 1 : m.rank === "unknown" ? 0.5 : 0.35) * dropMul) mats[m.th.mat || "m-meikyu"] = m.rank === "elite" ? 2 : 1;
        if (Math.random() < (m.rank === "elite" ? 0.3 : crit ? 0.03 : 0) * dropMul) mats["m-star"] = 1;
        if ((cut && cut.n >= 10) || ult) mats["m-sage"] = 1;
        const xpBonus = cut && b.comboXp ? b.comboXp : 0;
        Object.entries(mats).forEach(([k, v]) => { BATTLE.mats[k] = (BATTLE.mats[k] || 0) + v; });
        const t = impactOf(atk) + (cut ? (cut.ult ? 1.6 : 1.3) : 0); // カットイン → ルナの必殺技 → 命中
        hold += Math.round(t * 1000);
        const party = battleParty(stRef.current, m.th && m.th.region);
        const cameo = party.length && BATTLE.combo >= 3 && BATTLE.combo % 3 === 0 ? party[(BATTLE.combo / 3 - 1) % party.length] : null;
        const big = crit || !!cut || BATTLE.combo >= 3;
        if (big) hold += cut ? (cut.ult ? 1500 : 300) : 450;
        // 群れ：狙った控えに1撃（会心・3連撃以上・必殺技は全体に）。リーダーを倒すと残りは逃げる。全滅でボーナスと宝箱
        let packHit = null;
        const pk = BATTLE.pack;
        if (pk && pk.list.some((x) => x.hp > 0)) {
          const hitIds = big ? pk.list.filter((x) => x.hp > 0).map((x) => x.id) : [((pk.list.find((x) => x.id === pk.target && x.hp > 0)) || pk.list.find((x) => x.hp > 0)).id];
          pk.list.forEach((x) => { if (hitIds.includes(x.id)) x.hp = Math.max(0, x.hp - (ult ? x.hp : 1)); });
          const leaderDown = pk.list.some((x) => x.leader && x.hp === 0 && hitIds.includes(x.id));
          if (leaderDown) pk.list.forEach((x) => { if (x.hp > 0) { x.hp = 0; x.fled = true; } });
          const wiped = pk.list.every((x) => x.hp === 0);
          packHit = { ids: hitIds, leaderDown, wiped };
          if (wiped) {
            BATTLE.packs++; BATTLE.packWait = 2;
            const bx = pk.list.length * 8 + (leaderDown ? 10 : 0);
            emitReward({ mats: {}, xp: bx, hl: { pack: 1 } }); packHit.bonus = bx;
            BATTLE.chest = { ...rollChest(leaderDown ? 0.2 : 0), id: n };
          }
          const alive = pk.list.find((x) => x.hp > 0);
          if (alive && !pk.list.some((x) => x.id === pk.target && x.hp > 0)) pk.target = alive.id;
        }
        // 戦利品と、デイリークエスト・今日のハイライト用の記録
        emitReward({ mats, xp: xpBonus, stat: { elite: m.rank === "elite", fresh: m.rank === "unknown", crit, combo: BATTLE.combo, region: m.th && m.th.region, kind: m.sp && m.sp.img }, hl: { combo: BATTLE.combo, dmg, kind: m.sp && m.sp.img, quick: quick ? 1 : 0, weak: weakHit ? 1 : 0, ult: ult ? 1 : 0 } });
        const finish = ult ? "必殺！" : packHit && packHit.wiped ? "殲滅！" : m.rank === "elite" ? "撃破！" : null;
        const hits = big ? splitHits(base, cut ? 4 : 3) : [base];
        setFx({ n, ok: true, crit, dmg, cut, mon: m, drops: Object.keys(mats), side: "hero", atk, t, cameo, bark: cameo ? allyBark(cameo, normRpg(stRef.current.rpg), n) : null, big, packHit, guarded: m.rank === "elite", quick, weakHit, weak, cured, poisonDmg, finish, hits: quickHit ? [...hits, quickHit] : hits });
        if (atk.kind !== "slash") SFX.play(atk.sfx);
        setTimeout(() => SFX.play(crit ? "crit" : atk.kind === "slash" ? "hit" : "magicHit"), t * 1000);
        if (Object.keys(mats).length) setTimeout(() => SFX.play("drop"), 320 + t * 1000);
        setTimeout(() => SFX.play(cut ? "combo" : "defeat"), 170 + t * 1000);
        if (finish) setTimeout(() => SFX.play("victory"), 380 + t * 1000);
      } else {
        BATTLE.combo = 0; BATTLE.escaped++;
        const packAlive = BATTLE.pack ? BATTLE.pack.list.filter((x) => x.hp > 0).length : 0;
        const warned = m.rank === "elite"; // 予告していた大技が当たる
        const taken = Math.max(1, Math.round((10 + Math.random() * 8 + (m.rank === "elite" ? 6 : 0) + packAlive * 3) * (warned ? 1.5 : 1) * (BATTLE.dmgMul || 1) * (1 - b.dmgCutPct / 100)));
        BATTLE.hp -= taken;
        // まちがいの原因で状態異常（混同→混乱・ケアレス→毒・読み違い→暗闇）
        const sk = STATUS_OF_ERR[errType];
        const statusNew = sk ? sk : null;
        if (sk) BATTLE.status = { k: sk, n: STATUS[sk].turns };
        let faint = false;
        // ストーリークエスト・無限回廊はふんばり無し：HPが0で力尽きる（クエスト失敗）
        if (BATTLE.hp <= 0 && (BATTLE.noRevive || NO_REVIVE.n > 0)) { BATTLE.hp = 0; BATTLE.down = true; }
        else if (BATTLE.hp <= 0) { BATTLE.faints++; BATTLE.hp = Math.ceil(BATTLE.maxHp * (0.3 + (b.revivePct || 0) / 100)); faint = true; }
        // 魔物の反撃：種族ごとの技（ひっかき・かみつき・炎の息・魔弾など）
        const atk = monAttackFor(m.sp && m.sp.img);
        const t = impactOf(atk);
        hold += Math.round(t * 1000);
        setFx({ n, ok: false, taken, faint, down: BATTLE.down, mon: m, side: "mon", atk, t, packAtk: packAlive, warned, statusNew, poisonDmg });
        if (BATTLE.down && NO_REVIVE.n > 0) setTimeout(() => window.dispatchEvent(new CustomEvent("sq-battle-down")), Math.round(t * 1000) + 1500); // 力尽きる演出のあとでクエスト失敗
        SFX.play(["claw", "bite", "gust"].includes(atk.kind) ? "claw" : atk.kind === "tackle" || atk.kind === "rock" ? "roar" : "fire");
        setTimeout(() => SFX.play("miss"), t * 1000);
      }
      setDoneQ(qRef.current);
      bringIntoView(stageRef.current);
      setTimeout(() => setFx((f) => (f && f.n === n ? null : f)), hold);
    };
    battleBus.addEventListener("answer", on);
    return () => battleBus.removeEventListener("answer", on);
  }, []);

  if (ds.battle === false || !mon) return null;
  const showCur = q !== doneQ;
  // 群れ：次の問題が出たとき、控えがいなければ（全滅のあとは2問おいて）新しい群れを呼ぶ
  if (showCur && (!BATTLE.pack || BATTLE.pack.list.every((x) => x.hp === 0)) && BATTLE.packKey !== mon.key) {
    BATTLE.packKey = mon.key;
    if (BATTLE.packWait > 0) BATTLE.packWait--;
    else BATTLE.pack = makePack(state, mon);
  }
  const pack = BATTLE.pack;
  // 狭い画面で群れがいるとき：前の魔物を右へ寄せ（82%）、控えはルナと前の魔物のあいだに上下2段で並べる
  const packN = !!(nl && pack && pack.list.length);
  const monX = nl ? (packN ? Math.round(nl.w * 0.82) : nl.mx) : 0;
  const pkS = sc * 0.85; // 狭い画面の控えの魔物の大きさ
  const hpPct = Math.max(0, Math.min(100, (BATTLE.hp / BATTLE.maxHp) * 100));
  const kind = mon.rank === "unknown" ? ["初見の魔物", "#5b6b8c"] : mon.rank === "elite" ? ["手強い魔物", "#a24a45"] : ["復習の魔物", "#4f8a72"];
  return (
    <div ref={setStageRef} className="relative overflow-hidden select-none" style={{ height: 232, borderRadius: 8, background: scene ? `${theme === "classic" ? "linear-gradient(0deg, rgba(10,18,38,0.7) 0%, rgba(10,18,38,0.15) 40%, rgba(10,18,38,0.05) 100%)" : "linear-gradient(0deg, rgba(253,251,245,0.55) 0%, rgba(253,251,245,0.08) 30%, rgba(253,251,245,0) 60%)"}, url(${scene}) center 68%/cover no-repeat` : P.bg, border: P.border, color: P.text, boxShadow: "0 6px 18px rgba(40,50,80,0.12)", animation: fx ? (!fx.ok ? `sqbShake .38s ease-in-out ${fx.t || 0}s` : fx.crit ? `sqxPunch .3s ease-out ${fx.t || 0}s` : undefined) : undefined }}>
      <style>{BATTLE_CSS + BATTLE_FX_CSS + LUNA_CSS}</style>
      <div style={{ position: "absolute", inset: 0, background: "inherit", transformOrigin: "72% 66%", animation: fx && fx.ok && fx.big ? `sqxCam ${fx.cut ? 1.5 : 1}s ease-out ${fx.t || 0}s` : fx && !fx.ok ? `sqbShake ${fx.warned ? 0.6 : 0.45}s ease-out ${fx.t || 0}s` : undefined }}>
      {/* 体力が3割を切ると、画面のふちが赤く脈打つ */}
      {hpPct < 30 && <div aria-hidden="true" style={{ position: "absolute", inset: 0, pointerEvents: "none", zIndex: 5, animation: "sqcLow 1.1s ease-in-out infinite" }} />}
      {/* 手強い魔物の行動予告 */}
      {showCur && !fx && mon.rank === "elite" && !(BATTLE.status && BATTLE.status.k === "blind") && <div key={`warn${mon.key}`} className="jp" style={{ position: "absolute", right: 8, top: 30, zIndex: 4, fontSize: 11, fontWeight: 900, color: "#fff", background: "linear-gradient(90deg, rgba(160,40,40,0.92), rgba(110,20,60,0.92))", border: "1px solid #ffb4a8", borderRadius: 6, padding: "2px 9px", animation: "sqcWarn .5s ease-out both", pointerEvents: "none" }}>⚠ {monAttackFor(mon.sp && mon.sp.img).name}の構え！ 正解で防げ</div>}
      {fx && fx.ok && fx.guarded && <div key={`gd${fx.n}`} className="jp" style={{ position: "absolute", left: "calc(40% - 30px)", top: 30, zIndex: 4, fontSize: 12, fontWeight: 900, color: "#e8f4ff", textShadow: "0 1px 3px rgba(0,0,40,0.8)", animation: "sqxBanner 1.2s ease-out both", pointerEvents: "none" }}>🛡 防いだ！</div>}
      {fx && !fx.ok && fx.warned && <div key={`wh${fx.n}`} className="jp" style={{ position: "absolute", left: "calc(40% - 40px)", top: 30, zIndex: 4, fontSize: 12, fontWeight: 900, color: "#ffd0c8", textShadow: "0 1px 3px rgba(40,0,0,0.9)", animation: `sqxBanner 1.2s ease-out ${fx.t || 0}s both`, pointerEvents: "none" }}>予告の大技が直撃！</div>}
      {fx && fx.ok && fx.big && <div key={`dim${fx.n}`} style={{ position: "absolute", inset: 0, background: "rgba(6,10,28,0.5)", animation: `sqxDim ${fx.cut ? 1.6 : 1.05}s ease-out both`, pointerEvents: "none" }} />}
      <Ambient region={mon.th && mon.th.region} n={10} seed={hashStr(String(mon.th && mon.th.region))} />
      <SkyLayer seed={hashStr(String(mon.th && mon.th.region))} />
      <div aria-hidden="true" style={{ position: "absolute", inset: 0, pointerEvents: "none", background: "radial-gradient(ellipse at 50% 55%, transparent 55%, rgba(20,28,50,0.16) 100%)" }} />
      {/* 遠景（山並みと城）。景色の絵があるときは出さない */}
      {!scene && <svg viewBox="0 0 400 100" preserveAspectRatio="none" aria-hidden="true" style={{ position: "absolute", left: 0, right: 0, bottom: "30%", width: "100%", height: 70 }}>
        <path d="M0 100V62l38-22 30 16 44-34 40 26 30-14 52 30 34-18 46 22 40-28 46 30v30z" fill={P.hill} />
        <path d="M250 100V58h6v-8l4-6 4 6v8h8V46l5-9 5 9v12h8v-6l4-5 4 5v48zM0 100V80l60-10 70 14 90-12 80 10 100-8v26z" fill={P.hill2} />
      </svg>}
      {!scene && <div style={{ position: "absolute", left: 0, right: 0, bottom: 0, height: "40%", background: P.ground }} />}
      {/* 魔物の種類 */}
      <div className="jp" style={{ position: "absolute", left: 10, top: 8, fontSize: 10, fontWeight: 700, padding: "2px 8px", borderRadius: 999, background: P.chip, border: `1px solid ${kind[1]}`, color: kind[1] }}>{kind[0]}{showCur ? <span style={{ marginLeft: 6, color: P.sub }}>弱点 {monWeak(mon) ? `${EL_ICON[monWeak(mon)]}${EL_NAME[monWeak(mon)]}` : "？"}</span> : null}</div>
      {/* コンボ */}
      {BATTLE.combo >= 2 && (
        <div key={`combo${BATTLE.combo}`} style={{ position: "absolute", left: "50%", top: 8, transform: "translateX(-50%)", animation: "sqbPop .28s ease-out both", fontFamily: "'Cinzel', 'Shippori Mincho B1', serif", fontWeight: 900, fontSize: 18, color: P.gold, textShadow: "0 1px 0 rgba(255,255,255,0.6), 0 0 10px rgba(214,181,106,0.6)", whiteSpace: "nowrap" }}>
          {BATTLE.combo}<span style={{ fontSize: 11, marginLeft: 3, letterSpacing: 1 }}>COMBO</span>
        </div>
      )}
      {/* 味方：後衛（仲間）と前衛（ルナ） */}
      <BackRowAllies slots={backRow(battleParty(state, mon.th && mon.th.region), Math.round(104 * sc))} actingId={fx && fx.cameo && !fx.cut ? fx.cameo.a.id : null} actN={fx ? fx.n : 0} />
      <div style={nl ? { position: "absolute", left: nl.hx - Math.round(90 * sc), bottom: Math.round(116 - 90 * sc), width: Math.round(180 * sc), height: Math.round(180 * sc), zIndex: 2 } : { position: "absolute", left: "calc(40% - 74px)", bottom: 26, width: 180, height: 180, zIndex: 2 }}>
        <LunaSprite size={Math.round(180 * sc)} pose={BATTLE.down ? "down" : fx ? (fx.ok ? (fx.cut ? (fx.cut.ult ? "ult" : "skill") : "attack") : "hurt") : "idle"} delay={fx && !fx.ok ? fx.t || 0 : fx && fx.cut ? 0.6 : 0} k={fx ? fx.n : 0} aura={auraOf(state)} />
      </div>
      {/* ルナの HP（左下） */}
      <div style={{ position: "absolute", left: 6, bottom: 6, width: 108, zIndex: 3, padding: "2px 6px 4px", borderRadius: 6, background: "rgba(20,28,50,0.55)" }}>
        <div className="jp" style={{ fontSize: 10, color: "#fdfbf5", fontWeight: 800 }}>{HERO_NAME}　HP {BATTLE.hp}/{BATTLE.maxHp}</div>
        <div style={{ height: 6, borderRadius: 3, background: "rgba(255,255,255,0.2)", overflow: "hidden" }}>
          <div style={{ height: "100%", width: `${hpPct}%`, background: hpPct < 30 ? "linear-gradient(90deg,#a24a45,#e0948a)" : "linear-gradient(90deg,#4f8a72,#8cc4a8)", transition: "width .4s" }} />
        </div>
        {/* 必殺ゲージ */}
        <div title="必殺ゲージ" style={{ height: 4, marginTop: 2, borderRadius: 2, background: "rgba(255,255,255,0.15)", overflow: "hidden" }}>
          <div style={{ height: "100%", width: `${Math.min(100, BATTLE.gauge || 0)}%`, background: BATTLE.ultArmed ? "linear-gradient(90deg,#c78bff,#ffd36b)" : "linear-gradient(90deg,#b08a3e,#f2c14e)", transition: "width .4s" }} />
        </div>
        {/* 状態異常 */}
        {BATTLE.status && <div key={`stt${BATTLE.status.k}`} className="jp" title={STATUS[BATTLE.status.k].tip} style={{ position: "absolute", left: 0, top: -18, fontSize: 10, fontWeight: 800, color: "#fff", background: "rgba(90,40,110,0.9)", padding: "0 6px", borderRadius: 999, whiteSpace: "nowrap" }}>{STATUS[BATTLE.status.k].icon} {STATUS[BATTLE.status.k].name}（あと{BATTLE.status.n}）</div>}
        {fx && !fx.ok && <div key={`t${fx.n}`} className="jp" style={{ position: "absolute", left: "60%", top: -22, animation: `sqxNum .9s ease-out ${fx.t || 0}s both`, color: "#ff8a80", fontWeight: 900, fontSize: 18, textShadow: "0 1px 0 #3a1010, 0 0 4px rgba(0,0,0,0.6)" }}>-{fx.taken}</div>}
        {fx && fx.faint && <div className="jp" style={{ position: "absolute", left: 0, top: -38, fontSize: 11, fontWeight: 800, color: "#ffc2bc", whiteSpace: "nowrap", textShadow: "0 1px 3px rgba(0,0,0,0.8)" }}>ふんばった！</div>}
        {fx && fx.down && <div className="jp" style={{ position: "absolute", left: 0, top: -40, fontSize: 13, fontWeight: 900, color: "#ff8a80", whiteSpace: "nowrap", textShadow: "0 1px 3px rgba(0,0,0,0.9)" }}>力尽きた……</div>}
      </div>
      {/* 必殺ゲージが満タン：押すと次の正解で必殺技 */}
      {(BATTLE.gauge || 0) >= GAUGE_MAX && !fx && (
        <button onClick={() => { BATTLE.ultArmed = !BATTLE.ultArmed; SFX.play(BATTLE.ultArmed ? "combo" : "miss"); setTick((v) => v + 1); }} className="jp" style={{ position: "absolute", left: 6, bottom: 60, zIndex: 6, fontSize: 11, fontWeight: 900, color: "#2a1040", background: BATTLE.ultArmed ? "linear-gradient(90deg,#e6d6ff,#ffe9a8)" : "linear-gradient(90deg,#ffe9a8,#f2c14e)", border: "1px solid #fff3c4", borderRadius: 999, padding: "3px 10px", cursor: "pointer", boxShadow: "0 0 12px rgba(242,193,78,0.85)", animation: "sqfPulse 1.2s ease-in-out infinite" }}>{BATTLE.ultArmed ? "✨ 構え中：次の正解で必殺技（取り消す）" : "✨ 必殺技を構える"}</button>
      )}
      {/* 先制・弱点・状態異常のお知らせ */}
      {fx && (fx.quick || fx.weakHit || fx.cured || fx.statusNew || fx.poisonDmg > 0) && (
        <div key={`nt${fx.n}`} className="jp" style={{ position: "absolute", left: "calc(40% - 50px)", top: 52, zIndex: 4, display: "flex", flexDirection: "column", gap: 2, pointerEvents: "none", animation: `sqxBanner 1.8s ease-out ${fx.t || 0}s both` }}>
          {fx.quick && <span style={{ fontSize: 12, fontWeight: 900, color: "#fff3c4", textShadow: "0 1px 3px rgba(0,0,0,0.85)" }}>⚡ 先制！ 追加の一撃</span>}
          {fx.weakHit && <span style={{ fontSize: 12, fontWeight: 900, color: "#ffd36b", textShadow: "0 1px 3px rgba(0,0,0,0.85)" }}>{EL_ICON[fx.weak]} 弱点を突いた！ ×1.5</span>}
          {fx.cured && <span style={{ fontSize: 11, fontWeight: 800, color: "#c8ffd8", textShadow: "0 1px 3px rgba(0,0,0,0.85)" }}>✨ {STATUS[fx.cured].name}が治った</span>}
          {fx.statusNew && <span style={{ fontSize: 11, fontWeight: 800, color: "#f3d9ff", textShadow: "0 1px 3px rgba(0,0,0,0.85)" }}>{STATUS[fx.statusNew].icon} {STATUS[fx.statusNew].name}になった（{STATUS[fx.statusNew].tip}）</span>}
          {fx.poisonDmg > 0 && <span style={{ fontSize: 11, fontWeight: 800, color: "#c8f0a0", textShadow: "0 1px 3px rgba(0,0,0,0.85)" }}>☠ 毒で -{fx.poisonDmg}</span>}
        </div>
      )}
      {/* 撃破のフィニッシュ演出（手強い魔物・群れの全滅・必殺技） */}
      {fx && fx.ok && fx.finish && <div key={`fs${fx.n}`} aria-hidden="true" style={{ position: "absolute", inset: 0, zIndex: 5, pointerEvents: "none", background: "radial-gradient(ellipse at 72% 60%, rgba(255,255,255,0.35), rgba(20,28,50,0.35) 70%)", animation: `sqcSlow 1.1s ease-out ${(fx.t || 0) + 0.1}s both` }} />}
      {fx && fx.ok && fx.finish && <div key={`fz${fx.n}`} className="jp" style={{ position: "absolute", left: "70%", top: "45%", zIndex: 6, pointerEvents: "none", fontFamily: "'Shippori Mincho B1', serif", fontWeight: 900, fontSize: 30, letterSpacing: "0.12em", color: "#fff", textShadow: "0 0 14px rgba(242,193,78,0.95), 0 3px 0 #22335c", whiteSpace: "nowrap", animation: `sqcFinish 1.2s ease-out ${(fx.t || 0) + 0.15}s both` }}>{fx.finish}</div>}
      {/* 宝箱（群れを全滅させたとき） */}
      {BATTLE.chest && (!fx || fx.n !== BATTLE.chest.id) && (
        <div key={`ch${BATTLE.chest.id}`} style={{ position: "absolute", left: "calc(40% + 70px)", bottom: 14, zIndex: 6, animation: "sqbEnter .35s ease-out both" }}>
          <TreasureChest tier={BATTLE.chest} size={52} dark onOpen={() => setTimeout(() => { BATTLE.chest = null; setTick((v) => v + 1); }, 1800)} />
        </div>
      )}
      {/* 群れの控え（前の魔物の後ろ）。タップで狙う */}
      {pack && pack.list.map((x, i) => {
        const hit = fx && fx.packHit && fx.packHit.ids.includes(x.id);
        const down = x.hp === 0;
        if (down && !hit && !(fx && fx.packHit && fx.packHit.leaderDown)) return null;
        const on = pack.target === x.id && !down;
        const pkW = Math.round((x.leader ? 120 : 104) * (nl ? pkS : 1));
        const pos = nl ? { left: Math.round((nl.hx + monX) / 2) - Math.round(pkW / 2), bottom: pack.list.length === 1 ? 56 : i === 0 ? 18 : 95 }
          : pack.list.length === 1 ? { right: "30%", bottom: 50 } : i === 0 ? { right: "31%", bottom: 56 } : { right: "-1%", bottom: 62 };
        return (
          <div key={x.id} onClick={() => { if (!down) { pack.target = x.id; setTick((v) => v + 1); } }} title="タップで狙う" style={{ position: "absolute", ...pos, width: pkW, height: Math.round((x.leader ? 140 : 120) * (nl ? pkS : 1)), zIndex: 0, cursor: down ? "default" : "pointer", filter: on ? "drop-shadow(0 0 6px rgba(242,193,78,0.9))" : "brightness(0.85)" }}>
            {down ? <MonsterView key={`pkd${x.id}${fx ? fx.n : 0}`} m={x.m} anim={x.fled ? "escape" : "defeat"} hitAt={fx ? fx.t || 0 : 0} size={Math.round((x.leader ? 112 : 96) * (nl ? pkS : 1))} labelW={nl ? 64 : 0} />
              : <div style={{ animation: hit ? `sqbHurt .45s ease-out ${(fx.t || 0) + 0.1}s` : undefined }}><MonsterView key={`pk${x.id}`} m={x.m} anim="enter" size={Math.round((x.leader ? 112 : 96) * (nl ? pkS : 1))} labelW={nl ? 64 : 0} /></div>}
            {!down && (
              <div style={{ position: "absolute", left: "50%", top: -18, transform: "translateX(-50%)", display: "flex", gap: 2, alignItems: "center", zIndex: 2 }}>
                {x.leader && <span style={{ fontSize: 11 }}>👑</span>}
                {Array.from({ length: x.max }, (_, k) => <span key={k} style={{ width: 8, height: 5, borderRadius: 2, background: k < x.hp ? "#e0948a" : "rgba(255,255,255,0.35)", border: "1px solid rgba(60,20,20,0.4)" }} />)}
                {on && <span className="jp" style={{ fontSize: 9, fontWeight: 800, color: "#fdfbf5", background: "rgba(176,138,62,0.9)", padding: "0 4px", borderRadius: 3, marginLeft: 2 }}>狙い</span>}
              </div>
            )}
            {hit && <div key={`ph${fx.n}`} className="jp" style={{ position: "absolute", left: "50%", top: "30%", transform: "translateX(-50%)", animation: `sqxNum .9s ease-out ${(fx.t || 0) + 0.15}s both`, color: "#fff3c4", fontWeight: 900, fontSize: 15, textShadow: "0 1px 0 #3a2a10, 0 0 4px rgba(0,0,0,.6)", pointerEvents: "none" }}>HIT</div>}
          </div>
        );
      })}
      {fx && fx.packHit && (fx.packHit.wiped || fx.packHit.leaderDown) && (
        <div key={`pw${fx.n}`} className="jp" style={{ position: "absolute", right: 10, top: 34, zIndex: 4, fontSize: 12, fontWeight: 900, color: "#fff3c4", background: "rgba(34,51,92,0.88)", border: "1px solid #d6b56a", borderRadius: 6, padding: "2px 10px", animation: `sqxBanner 1.6s ease-out ${(fx.t || 0) + 0.3}s both`, pointerEvents: "none" }}>
          {fx.packHit.leaderDown ? "リーダーを倒した！ 群れは逃げ出した" : "群れを全滅させた！"}{fx.packHit.bonus ? `　EXP+${fx.packHit.bonus}` : ""}
        </div>
      )}
      {pack && pack.list.some((x) => x.hp > 0) && !fx && <div className="jp" style={{ position: "absolute", right: 8, top: 8, fontSize: 9, color: "#fdfbf5", background: "rgba(20,28,50,0.5)", padding: "1px 6px", borderRadius: 999, zIndex: 3 }}>群れ {pack.list.filter((x) => x.hp > 0).length}体　タップで狙う</div>}
      {fx && !fx.ok && fx.packAtk > 0 && <div key={`pa${fx.n}`} className="jp" style={{ position: "absolute", right: "28%", top: 40, fontSize: 11, fontWeight: 800, color: "#ffc2bc", textShadow: "0 1px 3px rgba(0,0,0,0.8)", animation: `sqbRed .9s ease-out ${(fx.t || 0) + 0.2}s both`, pointerEvents: "none", zIndex: 4 }}>群れの追い打ち！</div>}
      {/* 魔物 */}
      <div style={nl ? { position: "absolute", right: nl.w - monX - Math.round(85 * sc), bottom: Math.round(20 + 76 * (1 - sc)), width: Math.round(170 * sc), height: Math.round(214 * sc), zIndex: 1 } : { position: "absolute", right: "10%", bottom: 20, width: 170, height: 214, zIndex: 1 }}>
        {fx && <MonsterView key={`leave${fx.n}`} m={fx.mon} anim={fx.ok ? "defeat" : "escape"} hitAt={fx.t || 0} lunge={!fx.ok && fx.atk && ["tackle", "bite", "claw"].includes(fx.atk.kind)} size={Math.round(152 * sc)} labelW={nl ? (packN ? 120 : 150) : 0} />}
        {showCur && <MonsterView key={`m${mon.key}`} m={mon} anim="enter" delay={fx ? 0.45 + (fx.t || 0) : 0} size={Math.round(152 * sc)} labelW={nl ? (packN ? 120 : 150) : 0} />}
        {fx && fx.ok && (
          <>
            <HitNumbers fx={fx} left="50%" top="24%" />
          </>
        )}
        {fx && !fx.ok && <div key={`e${fx.n}`} className="jp" style={{ position: "absolute", left: "50%", top: "18%", transform: "translateX(-50%)", fontSize: 11, fontWeight: 800, color: P.sub, whiteSpace: "nowrap", animation: `sqbRed .9s ease-out ${(fx.t || 0) + 0.3}s both` }}>逃げられた…</div>}
        {fx && fx.drops && fx.drops.length > 0 && (
          <div key={`drop${fx.n}`} style={{ position: "absolute", left: "50%", bottom: 6, display: "flex", gap: 2, alignItems: "center", animation: "sqbDrop 1s ease-out .25s both", pointerEvents: "none" }}>
            {fx.drops.map((id) => <MaterialIcon key={id} id={id} size={22} />)}
            <span className="jp" style={{ fontSize: 11, fontWeight: 800, color: P.gold, textShadow: "0 0 3px #fff" }}>GET</span>
          </div>
        )}
      </div>
      {/* 仲間の加勢（3連撃ごと） */}
      {fx && fx.cameo && !fx.cut && (
        <div key={`cm${fx.n}`} className="jp" style={{ position: "absolute", left: 8, top: 34, zIndex: 3, display: "flex", alignItems: "center", gap: 6, animation: "sqxBanner 1.2s ease-out both", pointerEvents: "none" }}>
          <AllyMedal p={fx.cameo} size={34} glow />
          <span style={{ display: "flex", flexDirection: "column", gap: 2 }}>
            <span style={{ fontSize: 11, fontWeight: 800, color: "#fdfbf5", background: "rgba(34,51,92,0.85)", padding: "1px 8px", borderRadius: 4, border: "1px solid #d6b56a" }}>{fx.cameo.a.name}：{fx.cameo.skill.name}！</span>
            {fx.bark && <span style={{ fontSize: 10, fontWeight: 700, color: "#22335c", background: "rgba(253,251,245,0.94)", padding: "1px 8px", borderRadius: 8 }}>「{fx.bark}」</span>}
          </span>
        </div>
      )}
      {/* 技の演出と名前 */}
      {fx && <AttackFx key={`fx${fx.n}`} fx={fx} H={nl ? [`${nl.hx}px`, "calc(100% - 116px)"] : ["40%", "calc(100% - 80px)"]} M={nl ? [`${monX}px`, "calc(100% - 110px)"] : ["calc(90% - 85px)", "calc(100% - 100px)"]} />}
      {fx && <SkillBanner fx={fx} />}
      {/* 被ダメージの赤いふち */}
      {fx && !fx.ok && <div key={`r${fx.n}`} style={{ position: "absolute", inset: 0, pointerEvents: "none", boxShadow: "inset 0 0 40px rgba(201,74,74,0.55)", animation: `sqbRed .5s ease-out ${fx.t || 0}s both` }} />}
      {fx && fx.crit && <div key={`w${fx.n}`} style={{ position: "absolute", inset: 0, pointerEvents: "none", background: "rgba(255,248,220,0.7)", animation: `sqbFlash .25s ease-out ${fx.t || 0}s both` }} />}
      </div>
      {/* コンボの必殺技（カットイン） */}
      {fx && fx.cut && <SkillCutIn key={`cut${fx.n}`} skill={fx.cut} combo={BATTLE.combo} />}
    </div>
  );
}

// ── リザルト画面：このセットの討伐数・最大コンボ・獲得EXPとゴールド ──
function BattleResult({ state, battleKey }) {
  const ds = state.displaySettings || {};
  const P = BATTLE_THEME[ds.theme || "white"] || BATTLE_THEME.white;
  const mine = !!BATTLE.start && BATTLE.key === battleKey; // このセットで実際に戦ったときだけ出す
  useEffect(() => { if (mine && ds.battle !== false) SFX.play("result"); }, []);
  if (ds.battle === false || !mine) return null;
  const xp = Math.max(0, xpTotalOf(state.player) - BATTLE.start.xp);
  const gold = Math.max(0, normRpg(state.rpg).gold - BATTLE.start.gold);
  const lvUp = state.player.level - BATTLE.start.level;
  const rows = [["討伐", `${BATTLE.defeated}体`], ["最大コンボ", `${BATTLE.maxCombo}`], ["会心", `${BATTLE.crits}回`], ["逃げられた", `${BATTLE.escaped}体`]];
  return (
    <div className="relative overflow-hidden mb-3" style={{ borderRadius: 8, background: P.bg, border: P.border, color: P.text, padding: "12px 14px", animation: "sqFadeIn .35s ease-out" }}>
      <style>{BATTLE_CSS}</style>
      <div className="flex items-center gap-3">
        <div style={{ width: 64, height: 64, borderRadius: "50%", flexShrink: 0, backgroundColor: "#e9e4d6", backgroundImage: `url(${P.avatar})`, backgroundSize: "300% auto", backgroundPosition: `${P.face[0]}% ${P.face[1]}%`, border: `2px solid ${P.ring}`, boxShadow: "0 0 12px rgba(214,181,106,0.5)" }} />
        <div className="flex-1 min-w-0">
          <div style={{ fontFamily: "'Cinzel', 'Shippori Mincho B1', serif", fontWeight: 900, fontSize: 20, letterSpacing: 2, color: P.gold }}>VICTORY</div>
          <div className="jp text-xs" style={{ color: P.sub }}>{BATTLE.faints > 0 ? "ふんばりながらも、最後まで戦い抜きました。" : BATTLE.escaped === 0 ? "一体も逃さず、見事な戦いでした！" : "おつかれさまでした。逃げた魔物は、また現れます。"}</div>
        </div>
      </div>
      <div className="grid grid-cols-4 gap-1.5 mt-3">
        {rows.map(([k, v]) => (
          <div key={k} className="text-center" style={{ background: P.chip, borderRadius: 6, padding: "6px 2px", border: `1px solid ${P.ring}55` }}>
            <div className="jp" style={{ fontSize: 10, color: P.sub }}>{k}</div>
            <div className="jp" style={{ fontSize: 16, fontWeight: 800 }}>{v}</div>
          </div>
        ))}
      </div>
      <div className="flex items-center justify-center gap-4 mt-3 jp" style={{ fontWeight: 800 }}>
        <span style={{ color: P.gold, fontSize: 15 }}>+{xp} EXP</span>
        <span style={{ color: P.gold, fontSize: 15 }}>+{gold} G</span>
        {lvUp > 0 && <span style={{ color: "#c94a4a", fontSize: 15, animation: "sqbAura 1.2s ease-in-out infinite" }}>LEVEL UP ×{lvUp}</span>}
      </div>
      {Object.keys(BATTLE.mats).length > 0 && (
        <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1 mt-2 jp">
          <span style={{ fontSize: 11, color: P.sub }}>戦利品</span>
          {Object.entries(BATTLE.mats).map(([id, n]) => (
            <span key={id} className="flex items-center gap-1" style={{ fontSize: 12, fontWeight: 700 }}><MaterialIcon id={id} size={20} />{(matById(id) || {}).name}×{n}</span>
          ))}
        </div>
      )}
      {lvUp > 0 && <div className="jp text-center mt-1" style={{ fontSize: 11, color: P.sub }}>スキルポイントを {lvUp} 獲得しました（冒険 → スキル）</div>}
    </div>
  );
}

// ── 周回スタンプの演出：完全制覇のたびに、大きな印が「ドン」と押される。5周ごとに金の印 ──
const STAMP_CSS = `
@keyframes sqsDrop{0%{opacity:0;transform:translate(-50%,-50%) scale(3.2) rotate(-28deg)}55%{opacity:1;transform:translate(-50%,-50%) scale(.92) rotate(-12deg)}70%{transform:translate(-50%,-50%) scale(1.06) rotate(-12deg)}100%{opacity:1;transform:translate(-50%,-50%) scale(1) rotate(-12deg)}}
@keyframes sqsShake{0%,100%{transform:translate(0,0)}25%{transform:translate(-5px,3px)}50%{transform:translate(4px,-3px)}75%{transform:translate(-2px,2px)}}
@keyframes sqsInk{0%{opacity:0;transform:translate(0,0) scale(.4)}30%{opacity:.85}100%{opacity:0;transform:translate(var(--dx),var(--dy)) scale(1)}}
@keyframes sqsIn{0%{opacity:0;transform:translateY(10px)}100%{opacity:1;transform:none}}
@keyframes sqsFade{from{opacity:0}to{opacity:1}}
@keyframes sqsGlow{0%,100%{box-shadow:0 0 0 0 rgba(214,181,106,0.7)}50%{box-shadow:0 0 0 8px rgba(214,181,106,0)}}
`;
function Hanko({ laps, size = 120, gold = false, style }) {
  const c = gold ? "#b08a3e" : "#b3302b";
  return (
    <div style={{ width: size, height: size, borderRadius: "50%", border: `${Math.max(3, size * 0.04)}px solid ${c}`, boxShadow: `inset 0 0 0 ${Math.max(2, size * 0.025)}px rgba(255,255,255,0.6), inset 0 0 0 ${Math.max(3, size * 0.045)}px ${c}`, color: c, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", fontFamily: "'Shippori Mincho B1', serif", fontWeight: 800, lineHeight: 1.05,
      background: gold ? "radial-gradient(circle at 35% 30%, rgba(255,243,196,0.9), rgba(241,223,174,0.5))" : "radial-gradient(circle at 40% 35%, rgba(255,250,245,0.55), rgba(255,235,230,0.25))", ...style }}>
      <span style={{ fontSize: size * 0.16 }}>第{laps}周</span>
      <span style={{ fontSize: size * 0.3, letterSpacing: "0.05em" }}>制覇</span>
    </div>
  );
}
function LapStampScene({ ev, onClose }) {
  useEffect(() => { SFX.play("stamp"); const t = setTimeout(onClose, 5200); return () => clearTimeout(t); }, []);
  const gold = ev.laps % 5 === 0;
  const shown = Math.min(ev.laps, 10);
  const ink = Array.from({ length: 12 }, (_, i) => { const a = (i / 12) * Math.PI * 2; const d = 80 + (i % 3) * 22; return { dx: `${Math.round(Math.cos(a) * d)}px`, dy: `${Math.round(Math.sin(a) * d)}px`, s: 6 + (i % 4) * 3 }; });
  return (
    <div onClick={onClose} role="dialog" aria-label={`${ev.bankName} 第${ev.laps}周 制覇`} className="fixed inset-0 flex items-center justify-center jp" style={{ zIndex: 68, background: "rgba(10,14,30,0.5)", animation: "sqsFade .25s ease-out", cursor: "pointer" }}>
      <style>{STAMP_CSS}</style>
      <div className="relative m-4 w-full max-w-md text-center px-5 pt-5 pb-6" style={{ background: "#fdfbf5", border: "1px solid #b08a3e", borderRadius: 12, boxShadow: "inset 0 0 0 3px #fdfbf5, inset 0 0 0 4px rgba(176,138,62,.45), 0 12px 32px rgba(0,0,0,0.35)", color: "#22335c", animation: "sqsShake .3s ease-out .55s" }}>
        <div className="text-[11px]" style={{ color: "#b08a3e", fontWeight: 800, letterSpacing: "0.2em" }}>完全制覇</div>
        <div className="text-base mt-1" style={{ fontFamily: "'Shippori Mincho B1', serif", fontWeight: 800 }}>{ev.bankName}</div>
        {/* 押される印 */}
        <div style={{ position: "relative", height: 170 }}>
          {ink.map((p, i) => <span key={i} style={{ position: "absolute", left: "50%", top: "50%", width: p.s, height: p.s, marginLeft: -p.s / 2, marginTop: -p.s / 2, borderRadius: "50%", background: gold ? "#d6b56a" : "#b3302b", "--dx": p.dx, "--dy": p.dy, animation: "sqsInk .6s ease-out .5s both" }} />)}
          <div style={{ position: "absolute", left: "50%", top: "50%", animation: "sqsDrop .65s cubic-bezier(.3,1.4,.5,1) both" }}><Hanko laps={ev.laps} size={130} gold={gold} /></div>
        </div>
        <div className="text-sm" style={{ fontWeight: 800, color: gold ? "#b08a3e" : "#b3302b", animation: "sqsIn .4s ease-out .8s both" }}>{gold ? `節目の${ev.laps}周目！ 金の印を押しました` : "周回スタンプを押しました！"}</div>
        {/* これまでの周回 */}
        <div className="flex flex-wrap justify-center gap-1.5 mt-3" style={{ animation: "sqsIn .4s ease-out 1s both" }}>
          {Array.from({ length: shown }, (_, i) => { const n = ev.laps - shown + i + 1; return <div key={n} style={{ borderRadius: "50%", animation: n === ev.laps ? "sqsGlow 1.4s ease-in-out infinite" : undefined }}><Hanko laps={n} size={34} gold={n % 5 === 0} style={{ transform: "rotate(-12deg)" }} /></div>; })}
        </div>
        {ev.laps > shown && <div className="text-[10px] mt-1" style={{ color: "#8a96b0" }}>（これまで {ev.laps}周）</div>}
        <div className="text-[10px] mt-3" style={{ color: "#8a96b0", animation: "sqsIn .4s ease-out 1.3s both" }}>タップで閉じる</div>
      </div>
    </div>
  );
}

// ── 進化の演出（全画面）：暗転 → 光の柱と粒 → 影が脈打つ → 閃光 → 新しい姿 ──
// ev: { id, big（"進化"など）, from, to, sub, avatar, face, stage, icon, prevIcon }
const EVO_CSS = `
@keyframes sqeBg{from{opacity:0}to{opacity:1}}
@keyframes sqePillar{0%{opacity:0;transform:translateX(-50%) scaleY(0)}35%{opacity:.95;transform:translateX(-50%) scaleY(1)}100%{opacity:.55;transform:translateX(-50%) scaleY(1)}}
@keyframes sqeRise{0%{opacity:0;transform:translateY(0)}15%{opacity:1}100%{opacity:0;transform:translateY(-75vh)}}
@keyframes sqeSil{0%{filter:brightness(0) drop-shadow(0 0 2px #fff)}100%{filter:brightness(0) drop-shadow(0 0 28px #fff)}}
@keyframes sqePulse{0%,100%{transform:scale(1)}50%{transform:scale(1.08)}}
@keyframes sqeHide{to{opacity:0;visibility:hidden}}
@keyframes sqeFlash{0%{opacity:0}35%{opacity:1}100%{opacity:0}}
@keyframes sqeRays{from{transform:translate(-50%,-50%) rotate(0deg)}to{transform:translate(-50%,-50%) rotate(360deg)}}
@keyframes sqeIn{0%{opacity:0;transform:translateY(12px) scale(.92)}100%{opacity:1;transform:none}}
@keyframes sqeMsg{0%{opacity:0}15%{opacity:1}85%{opacity:1}100%{opacity:0}}
@keyframes sqeTitle{0%{opacity:0;transform:scale(1.9);letter-spacing:.7em}100%{opacity:1;transform:scale(1);letter-spacing:.25em}}
`;
function EvolutionScene({ ev, onClose }) {
  useEffect(() => { SFX.play("evolve"); const t = setTimeout(onClose, 7000); return () => clearTimeout(t); }, []);
  const S = 180;
  const ring = (ev.stage && ev.stage.frame) || "linear-gradient(135deg, #fff3c4, #d6b56a 50%, #a8833a)";
  const subject = (icon, avatar, art) => art
    ? <div style={{ width: S, height: S, borderRadius: 18, backgroundImage: `url(${art})`, backgroundSize: "cover", backgroundPosition: "center 20%" }} />
    : avatar
    ? <div style={{ width: S, height: S, borderRadius: "50%", backgroundColor: "#e9e4d6", backgroundImage: `url(${avatar})`, backgroundSize: "300% auto", backgroundPosition: `${ev.face[0]}% ${ev.face[1]}%` }} />
    : <div style={{ width: S, height: S, borderRadius: "50%", background: "rgba(253,251,245,0.12)", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 108, lineHeight: 1 }}>{icon}</div>;
  const parts = Array.from({ length: 30 }, (_, i) => ({ left: (i * 37 + 7) % 100, size: 3 + (i % 4) * 2, delay: (i * 0.13) % 2.2, dur: 1.8 + (i % 5) * 0.35 }));
  return (
    <div onClick={onClose} role="dialog" aria-label={`${ev.big}：${ev.to}`} className="fixed inset-0 flex flex-col items-center justify-center jp select-none"
      style={{ zIndex: 70, background: "radial-gradient(circle at 50% 42%, rgba(46,60,110,0.94), rgba(8,12,28,0.97))", animation: "sqeBg .5s ease-out both", cursor: "pointer", overflow: "hidden" }}>
      <style>{EVO_CSS}</style>
      <div style={{ position: "absolute", left: "50%", top: 0, bottom: 0, width: 190, transformOrigin: "top", background: "linear-gradient(90deg, transparent, rgba(255,243,196,0.5), rgba(255,255,255,0.75), rgba(255,243,196,0.5), transparent)", animation: "sqePillar 1.5s ease-out .3s both" }} />
      {parts.map((p, i) => <span key={i} style={{ position: "absolute", bottom: -10, left: `${p.left}%`, width: p.size, height: p.size, borderRadius: "50%", background: i % 3 ? "#fff3c4" : "#f2c14e", boxShadow: "0 0 8px #f2c14e", animation: `sqeRise ${p.dur}s ease-out ${p.delay}s infinite` }} />)}
      <div style={{ position: "absolute", left: "50%", top: "42%", width: 0, height: 0, animation: "sqeBg .6s ease-out 2s both" }}>
        <div style={{ position: "absolute", left: 0, top: 0, width: 620, height: 620, borderRadius: "50%", background: "repeating-conic-gradient(from 0deg, rgba(255,243,196,0.22) 0deg 8deg, rgba(255,243,196,0) 8deg 24deg)", animation: "sqeRays 14s linear infinite", maskImage: "radial-gradient(circle, #000 30%, transparent 70%)", WebkitMaskImage: "radial-gradient(circle, #000 30%, transparent 70%)" }} />
      </div>
      <div style={{ position: "relative", height: 26, marginBottom: 14 }}>
        <div style={{ position: "absolute", left: "50%", transform: "translateX(-50%)", whiteSpace: "nowrap", color: "#fdfbf5", fontSize: 15, letterSpacing: "0.15em", animation: "sqeMsg 1.8s ease-out .2s both" }}>まばゆい光に包まれていく……</div>
      </div>
      <div style={{ position: "relative", width: S + 12, height: S + 12 }}>
        {/* 進化前：影になって脈打つ */}
        <div style={{ position: "absolute", inset: 6, animation: "sqeSil 1.6s ease-in .2s both, sqePulse .45s ease-in-out .3s 4, sqeHide .01s linear 1.95s both" }}>{subject(ev.prevIcon || ev.icon, ev.avatar, ev.prevArt)}</div>
        {/* 進化後：新しい額縁で現れる */}
        <div style={{ position: "absolute", inset: 0, padding: 6, borderRadius: ev.art ? 22 : "50%", background: ring, boxShadow: `0 0 40px ${(ev.stage && ev.stage.color) || "#f2c14e"}`, animation: "sqeIn .5s ease-out 1.95s both" }}>{subject(ev.icon, ev.avatar, ev.art)}</div>
      </div>
      <div style={{ marginTop: 22, textAlign: "center", color: "#fdfbf5", padding: "0 16px" }}>
        <div style={{ fontFamily: "'Shippori Mincho B1', serif", fontWeight: 800, fontSize: 34, color: "#f2c14e", textShadow: "0 0 18px rgba(242,193,78,0.8)", animation: "sqeTitle .7s cubic-bezier(.2,.8,.2,1) 2.1s both" }}>{ev.big}！</div>
        <div style={{ fontSize: 16, marginTop: 6, animation: "sqeIn .5s ease-out 2.5s both" }}>{ev.from ? <>{ev.from}<span style={{ color: "#f2c14e", margin: "0 10px" }}>→</span></> : null}<span style={{ fontWeight: 800, fontSize: 20 }}>{ev.to}</span></div>
        {ev.sub && <div style={{ fontSize: 12, marginTop: 6, color: "#c9d4e2", animation: "sqeIn .5s ease-out 2.8s both" }}>{ev.sub}</div>}
        <div style={{ fontSize: 11, marginTop: 18, color: "#8f9cb8", animation: "sqeIn .5s ease-out 3.4s both" }}>タップで閉じる</div>
      </div>
      <div style={{ position: "absolute", inset: 0, background: "#fffdf4", pointerEvents: "none", animation: "sqeFlash .8s ease-out 1.6s both" }} />
    </div>
  );
}

const AUTO_NEXT_MS = 1200; // 正解したとき、自動で次へ進むまで（既定。設定 STUDY_PREFS.autoNext の秒数で変えられる）
const AUTO_NEXT_OPTS = [0, 1.2, 2, 3, 5]; // 設定画面の選択肢（0＝自動で進まない）
function autoNextMs() { const v = STUDY_PREFS.autoNext; return typeof v === "number" ? Math.max(0, v * 1000) : AUTO_NEXT_MS; }
function AnswerPanel({ onAnswer: onAnswerRaw, wrongLabel = "不正解", correctLabel = "正解", sureClass = "btn-success", question, srSettings }) {
  // 選択問題・○×の問題をボタンで答えたとき（2026年11月24日）：アプリが判定。まちがいは正解を見せて「次へ」、正解は少し見せて自動で次へ
  const ch = question ? choiceOf(question.q, question.a) : null;
  const tf = question && !ch ? tfOf(question) : null;
  const rawPick = question ? THINK.pick[question.id] : null;
  const pick = ch && typeof rawPick === "number" ? rawPick : tf && (rawPick === "o" || rawPick === "x") ? rawPick : null;
  const pickOk = pick ? pick === (ch ? ch.correct : tf) : null;
  const showOpts = !!ch && (pick != null || THINK.choiceQ === (question && question.id)); // 問題文から外した選択肢を、答えの欄に並べる
  const autoMs = autoNextMs(); // 0 のときは自動で進まず、△／◎ を選ぶ画面（hold）から
  const [stage, setStage] = useState(pickOk === false ? "wrong" : pickOk === true ? (autoMs > 0 ? "auto" : "hold") : "choose"); // choose | wrong | auto（正解・自動で次へ） | hold（止めた）
  const [confident, setConfident] = useState(false);
  const [rule, setRule] = useState("");
  const [ruleEdit, setRuleEdit] = useState(false);
  const qid = question && question.id;
  const sec = qid ? THINK.sec[qid] || 0 : 0;
  const note = qid ? THINK.note[qid] : null;
  const slow = sec >= (STUDY_PREFS.slowSec || 25);
  // 回答をバトル演出（BattleStage）にも伝えてから、いつもの記録処理へ。かかった秒数も記録する
  const onAnswer = (correct, meta) => { const m = { ...(meta || {}), sec: sec || undefined }; if (qid) delete THINK.pick[qid]; emitBattle({ correct, conf: m.conf, errType: m.errType, sec: m.sec }); onAnswerRaw(correct, m); };
  const pv = question ? previewIntervals(question, srSettings) : null; // 次回までの日数
  const submitWrong = (errType) => onAnswer(false, { errType: errType || null, confident, rule: rule.trim() || undefined });
  // 正解：覚えている（◎）として記録。時間がかかったときは「あやふや」（△）
  const doneRef = useRef(false);
  const submitOk = (conf) => { if (doneRef.current) return; doneRef.current = true; onAnswer(true, conf === "unsure" ? { conf: "unsure" } : slow ? { conf: "unsure", slow: true } : { conf: "sure" }); };
  const okRef = useRef(submitOk); okRef.current = submitOk;
  useEffect(() => {
    if (stage !== "auto") return;
    const t = setTimeout(() => okRef.current(), autoMs);
    return () => clearTimeout(t);
  }, [stage]);
  // キーボード：1＝✕（そのまま次へ）／2＝△／3＝◎。まちがえたあとは 1・0・Enter で次へ。正解のあとは Enter・スペース・3 ですぐ次へ
  useAnswerKeys((k) => {
    if (stage === "auto" || stage === "hold") {
      if (k === "Enter" || k === " " || k === "3") { submitOk(); return true; }
      if (k === "2") { submitOk("unsure"); return true; }
      if (stage === "auto" && (k === "Escape" || k === "0")) { setStage("hold"); return true; }
      return false;
    }
    if (stage === "choose") {
      if (k === "1") { submitWrong(null); return true; }
      if (k === "2") { onAnswer(true, { conf: "unsure" }); return true; }
      if (k === "3") { onAnswer(true, slow ? { conf: "unsure", slow: true } : { conf: "sure" }); return true; }
      return false;
    }
    if (k === "1" || k === "0" || k === "Enter") { submitWrong(null); return true; }
    return false;
  }, [stage, qid, confident, rule, slow]);
  // 答えを開く前に書いたひとこと・かかった時間・自分ルール（答えの下、ボタンの上に出す）
  const info = (
    <>
      {pick != null && (
        <div className="jp text-[14px] mt-2 px-2.5 py-1.5 flex items-center gap-2 flex-wrap" style={{ background: pickOk ? "rgba(109,132,84,0.14)" : "rgba(201,86,78,0.1)", border: `1.5px solid ${pickOk ? "#6d8454" : "#c9564e"}`, borderRadius: 8, color: "var(--ink)" }}>
          <b style={{ color: pickOk ? "#4f7a3a" : "#c9564e", fontSize: 16 }}>{pickOk ? "✓ 正解！" : "✕ 不正解"}</b>
          {tf && <span className="text-[12px]" style={{ color: "var(--ink-soft)" }}>あなたの答え <b style={{ fontSize: 16, color: pickOk ? "#4f7a3a" : "#c9564e" }}>{TF_MARK[pick]}</b>{!pickOk && <>　→ 正解は <b style={{ fontSize: 16, color: "#4f7a3a" }}>{TF_MARK[tf]}</b></>}</span>}
          {ch && !pickOk && <span className="text-[12px]" style={{ color: "var(--ink-soft)" }}>正解は <b style={{ color: "#4f7a3a" }}>{ch.correct}</b></span>}
        </div>
      )}
      {showOpts && (
        <div className="mt-2 flex flex-col gap-1">
          {ch.opts.map((o, i) => {
            const n = i + 1, isC = n === ch.correct, isP = n === pick;
            return (
              <div key={i} className="jp flex items-start gap-2 px-2.5 py-1.5 text-[13px]" style={{ borderRadius: 8, border: `1.5px solid ${isC ? "#6d8454" : isP ? "#c9564e" : "var(--rule-soft)"}`, background: isC ? "rgba(109,132,84,0.14)" : isP ? "rgba(201,86,78,0.1)" : "var(--paper)", color: "var(--ink)", lineHeight: 1.6 }}>
                <span style={{ flexShrink: 0, fontWeight: 800, minWidth: 30, color: isC ? "#4f7a3a" : isP ? "#c9564e" : "var(--ink-mute)" }}>{isC ? "◎" : isP ? "✕" : "・"}{n}</span>
                <span className="flex-1 min-w-0 break-words">{o}</span>
              </div>
            );
          })}
        </div>
      )}
      {(note || sec > 0) && (
        <div className="jp text-[11px] mt-2 px-2 py-1 flex flex-wrap items-center gap-x-3 gap-y-1" style={{ background: "var(--cream)", border: "1px solid var(--rule-soft)", borderRadius: 6, color: "var(--ink-soft)" }}>
          {sec > 0 && <span style={{ color: slow ? "var(--brick)" : "var(--ink-soft)", fontWeight: slow ? 800 : 500 }}>⏱ 思い出すまで {sec}秒{slow ? "（時間がかかった）" : ""}</span>}
          {note && <span className="flex-1 min-w-0">💭 あなたの説明：<b style={{ color: "var(--ink)" }}>{note}</b>
            <button onClick={() => { patchQuestion(qid, (q) => ({ memo: `${q.memo ? `${q.memo}\n` : ""}説明：${note}` })); delete THINK.note[qid]; }} className="ml-1 text-[10px] underline" style={{ background: "none", border: "none", color: "var(--sky-deep)", cursor: "pointer" }}>メモに残す</button></span>}
        </div>
      )}
      {question && question.rule && (
        <div className="jp text-[12px] mt-2 px-2 py-1.5" style={{ background: "rgba(214,181,106,0.12)", border: "1px solid var(--gold)", borderRadius: 6, color: "var(--ink)" }}>
          {ruleEdit ? (
            <div className="flex gap-1"><input defaultValue={question.rule} id={`rule-${qid}`} className="flex-1 px-1.5 py-0.5 text-sm" style={{ background: "var(--paper)", border: "1px solid var(--rule-soft)", color: "var(--ink)" }} />
              <button onClick={() => { const v = (document.getElementById(`rule-${qid}`) || {}).value || ""; patchQuestion(qid, { rule: v.trim() || null }); setRuleEdit(false); }} className="btn-sky text-[10px] px-2">保存</button></div>
          ) : (<>📏 <b>自分ルール：</b>{question.rule}<button onClick={() => setRuleEdit(true)} className="ml-1 text-[10px] underline" style={{ background: "none", border: "none", color: "var(--ink-mute)", cursor: "pointer" }}>書き直す</button></>)}
        </div>
      )}
    </>
  );

  if (stage === "auto" || stage === "hold") {
    // 正解したとき（○×・選択問題）：少し見せて自動で次へ。止めると解説を読んでから進める
    return (
      <>
      {info}
      {stage === "auto" ? (
        <div className="mt-3 flex items-center gap-2">
          <div className="jp flex-1 text-[12px]" style={{ color: "var(--ink-soft)" }}>◎ 覚えているとして次へ進みます…{slow ? "（時間がかかったので「あやふや」で記録）" : ""}
            <div style={{ height: 4, marginTop: 4, borderRadius: 2, background: "var(--beige)", overflow: "hidden" }}><div style={{ height: "100%", background: "#6d8454", animation: `sqAutoNext ${autoMs}ms linear forwards` }} /></div>
            <style>{`@keyframes sqAutoNext{from{width:0}to{width:100%}}`}</style>
          </div>
          <button onClick={() => setStage("hold")} className="jp btn-ghost text-[11px] px-2.5 py-1.5" style={{ flexShrink: 0 }}>⏸ 止めて解説を読む</button>
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-2 mt-3">
          <button onClick={() => submitOk("unsure")} className="jp btn-info py-2">△ 自信なし{pv && <span className="text-[10px]">・{fmtDays(pv.hard)}後</span>}</button>
          <button onClick={() => submitOk()} className={`jp ${sureClass} py-2`}>◎ 次へ{pv && <span className="text-[10px]">・{fmtDays(slow ? pv.hard : pv.good)}後</span>}</button>
        </div>
      )}
      <KeyHint>{stage === "auto" ? "Enter ですぐ次へ・Esc で止める" : "2 △・3 か Enter で ◎ 次へ"}</KeyHint>
      </>
    );
  }
  if (stage === "wrong") {
    // まちがえた番号・○×を選んだとき：正解を見せて「次へ」だけ（原因を選ぶ画面は2026年10月26日にやめた）
    return (
      <>
      {info}
      <button onClick={() => submitWrong(null)} className="jp btn-danger w-full py-2 mt-3 flex items-center justify-center gap-1"><XIcon size={14} /> 次へ</button>
      <KeyHint>1 か Enter で次へ</KeyHint>
      </>
    );
  }

  return (
    <>
    {info}
    <div className="grid grid-cols-3 gap-2 mt-3">
      <button onClick={() => submitWrong(null)} className="jp btn-danger py-2 flex flex-col items-center justify-center leading-tight">
        <span className="flex items-center gap-1"><XIcon size={14} /> {pickOk ? "まぐれ" : wrongLabel}</span>
        {pv && <span className="text-[10px]" style={{ opacity: 0.9 }}>{fmtDays(pv.again)}後</span>}
      </button>
      <button onClick={() => onAnswer(true, { conf: "unsure" })} className="jp btn-info py-2 flex flex-col items-center justify-center leading-tight">
        <span>△ {correctLabel}</span>
        <span className="text-[10px]" style={{ opacity: 0.9 }}>自信なし{pv && `・${fmtDays(pv.hard)}後`}</span>
      </button>
      <button onClick={() => onAnswer(true, slow ? { conf: "unsure", slow: true } : { conf: "sure" })} className={`jp ${sureClass} py-2 flex flex-col items-center justify-center leading-tight`}>
        <span>◎ {correctLabel}</span>
        <span className="text-[10px]" style={{ opacity: 0.9 }}>{slow ? `確実・時間かかり→${pv ? fmtDays(pv.hard) : "短め"}後` : <>確実{pv && `・${fmtDays(pv.good)}後`}</>}</span>
      </button>
    </div>
    <KeyHint>1 ✕・2 △・3 ◎</KeyHint>
    </>
  );
}

// ============ 今日の復習（間隔反復） ============
// 復習期限が来た問題を優先し、足りない分を未学習の問題から出題する。
// 1セットの問題数を選べるので、未学習が大量にあっても無理なく進められる。
// ── 今日のふりかえり：夜（20時以降）に1日1回、主人公が今日の成果と明日のタスクを話す。ホームのボタンからいつでも聞ける ──
const REFLECT_HOUR = 20;
function reflectionTalk(state) {
  const today = todayStr();
  const code = today.slice(2).replace(/-/g, "");
  let ans = 0, ok = 0;
  state.questionBanks.forEach((b) => (b.questions || []).forEach((q) => (q.ah || []).forEach((h) => { if (String(h).startsWith(code)) { ans++; if (!String(h).endsWith("w")) ok++; } })));
  const min = state.studyLog.filter((l) => l.date === today).reduce((t, l) => t + (l.minutes || 0), 0);
  const streak = calculateStatus(state).currentStreak;
  const plans = (state.studyPlans || []).filter((p) => !p.finishedAt);
  const doneToday = plans.reduce((a, p) => a + Object.values(p.done || {}).filter((d) => d === today).length, 0);
  const left = plans.reduce((a, p) => a + planToday(p).pending.length, 0);
  const tomorrow = addDays(today, 1);
  const tmr = plans.flatMap((p) => planToday(p, tomorrow).pending.slice(0, 3).map((k) => planBankName(state, p, k)));
  const qual = mainQual(state);
  const linked = qual && state.questionBanks.some((b) => b.qualId === qual.id);
  const pp = passPower(state, linked ? qual.id : null);
  const rv = rivalStatus(state, pp, qual);
  const lines = [];
  if (ans === 0 && min < 1) {
    lines.push(["hero", "今日はゆっくり休めましたか？ 休むことも、続けるための大切な力です。"]);
  } else {
    lines.push(["hero", `今日のふりかえりです。${ans}問を解いて、正解は${ok}問（${ans ? Math.round((ok / ans) * 100) : 0}%）でした。学習時間は${fmtMin(min)}です。`]);
    if (streak >= 2) lines.push(["hero", `これで${streak}日連続です！ 毎日の積み重ねが、ちゃんと力になっていますね。`]);
  }
  if (plans.length) lines.push(["hero", left === 0 ? `今日のタスクは全部できました${doneToday ? `（${doneToday}項目）` : ""}。すばらしいです！` : `今日のタスクは、あと${left}項目残っています。無理せず、できるところまで進めましょうね。`]);
  if (rv) lines.push(["shadow", rv.status === "ahead" ? `……今日のところは、お前が${(rv.diff * 100).toFixed(1)}%先を行っている。明日も同じとは限らんぞ。` : rv.status === "behind" ? `ふっ、今日も我のほうが${(Math.abs(rv.diff) * 100).toFixed(1)}%先だ。明日は追いつけるかな？` : "……今日は横並びだな。明日、差がつく。"]);
  if (tmr.length) lines.push(["hero", `明日のタスクは「${tmr.slice(0, 2).join("」「")}」${tmr.length > 2 ? "ほか" : ""}です。`]);
  // 今日まちがえた問題に自分ルールがあれば、仲間がそのルールを読み上げる
  const ruled = [];
  state.questionBanks.forEach((b) => (b.questions || []).forEach((q) => { if (q.rule && (q.ah || []).some((h) => String(h).startsWith(code) && String(h).endsWith("w"))) ruled.push(q); }));
  if (ruled.length) {
    const al = alliesJoined(normRpg(state.rpg))[0];
    lines.push([al ? al.id : "hero", `今日まちがえた問題に、あなたの自分ルールがありましたね。「${ruled[0].rule}」${ruled.length > 1 ? `（ほか${ruled.length - 1}つ）` : ""}。寝る前にもう一度、声に出して読んでみましょう。`]);
  }
  const pet = getPetInfo(state);
  if (pet && pet.stage > 0) lines.push(["pet", pet.studiedToday ? "（うれしそうに、しっぽをふっている）" : "（あしたはいっしょに勉強しようね、と見上げている）"]);
  lines.push(["hero", ans > 0 ? "今日もおつかれさまでした。ゆっくり休んで、また明日。" : "また明日、一緒にがんばりましょうね。おやすみなさい。"]);
  return { title: `今日のふりかえり　${Number(today.slice(5, 7))}月${Number(today.slice(8, 10))}日`, lines };
}

// ── 学習計画（今日のタスク）：期日までに、選んだ問題集（項目）を決めた回数だけ順番に解く ──
// state.studyPlans = [{ id, name, folderId, bankIds:[順番], laps, start, end, perDay, done:{[通し番号]: 済みにした日}, createdAt, finishedAt }]
// ・通し番号 k の項目は bankIds[k % 項目数]、k / 項目数 + 1 周目
// ・1日の数（perDay）は最初に決めて固定。今日までに済ませる数＝perDay ×（始めた日からの日数）。できなかった分は翌日に繰り越される
const planTotal = (p) => p.bankIds.length * (p.laps || 1);
const daysBetween = (a, b) => Math.round((parseLocalDate(b) - parseLocalDate(a)) / 86400000);
function planToday(p, today = todayStr()) {
  const total = planTotal(p);
  const idx = daysBetween(p.start, today);
  const done = p.done || {};
  if (idx < 0) return { started: false, pending: [], doneToday: [], carried: 0, total, doneN: Object.keys(done).length, daysLeft: daysBetween(today, p.end) + 1 };
  const dueBy = Math.min(total, p.perDay * (idx + 1));
  const pending = [];
  for (let k = 0; k < dueBy; k++) if (!done[k]) pending.push(k);
  const carried = pending.filter((k) => k < p.perDay * idx).length;
  const doneToday = Object.keys(done).filter((k) => done[k] === today).map(Number).sort((a, b) => a - b);
  const next = [];
  for (let k = dueBy; k < total && next.length < p.perDay; k++) if (!done[k]) next.push(k);
  return { started: true, pending, doneToday, carried, next, total, dueBy, doneN: Object.keys(done).length, daysLeft: daysBetween(today, p.end) + 1, overdue: today > p.end };
}
const planBankOf = (state, p, k) => state.questionBanks.find((b) => b.id === p.bankIds[k % p.bankIds.length]) || null;
const planBankName = (state, p, k) => { const b = planBankOf(state, p, k); return b ? b.name : "（消えた問題集）"; };
// LapRoom：src/parts/laproom.jsx（開いたときに読み込む）
const LapRoom = lazyPart(() => import("./parts/laproom.jsx"), "LapRoom");
// TrainingRoom：src/parts/training.jsx（開いたときに読み込む）
const TrainingRoom = lazyPart(() => import("./parts/training.jsx"), "TrainingRoom");
// 周回の伸び：周回ごとの正解率（問題集の clearHistory）から、伸びている問題集と伸び悩んでいる問題集を分ける
// ── すきま時間セット（2026年10月21日。ホーム）：3分・10分・30分で終わる量を、苦手（2回以上まちがえた）3割＋忘れかけ（記憶率の低い順）で組む ──
const GAP_SETS = [[3, 8], [10, 25], [30, 70]];
function gapItems(state, n) {
  const sc = studyScope(state);
  const inScope = new Map(state.questionBanks.map((b) => [b.id, sc.inScope(b)]));
  const weak = [];
  state.questionBanks.forEach((b) => { if (!inScope.get(b.id)) return; (b.questions || []).forEach((q) => { if (!q.excluded && (q.wrong || 0) >= 2 && correctDayStreak(q) < WEAK_GRAD) weak.push({ bankId: b.id, bankName: b.name, year: b.year || "", qId: q.id }); }); });
  const out = [], seen = new Set();
  const add = (it) => { if (out.length < n && !seen.has(it.qId)) { seen.add(it.qId); out.push(it); } };
  shuffle(weak).slice(0, Math.ceil(n * 0.3)).forEach(add);
  forgettingItems(state, n * 3).filter((it) => inScope.get(it.bankId)).forEach(({ r, ...it }) => add(it));
  return shuffle(out);
}
function GapTime({ state }) {
  const [msg, setMsg] = useState("");
  const go = (min, n) => {
    const items = gapItems(state, n);
    if (!items.length) { setMsg("まだ解いたことのある問題がありません。まずは問題集を1周してみましょう。"); return; }
    window.dispatchEvent(new CustomEvent("sq-study-items", { detail: { items, kind: "gap", title: `⏱ すきま時間 ${min}分（${items.length}問）` } }));
  };
  return (
    <div className="jp mb-3 px-3 py-2" style={{ borderRadius: 12, background: "var(--paper)", border: "1px solid var(--rule-soft)" }}>
      <div className="flex items-center gap-2 flex-wrap">
        <span className="text-[12px]" style={{ fontWeight: 800, color: "var(--ink)" }}>⏱ すきま時間</span>
        {GAP_SETS.map(([min, n]) => <button key={min} onClick={() => go(min, n)} className="btn-sky text-[12px] px-3 py-1" style={{ borderRadius: 999 }}>{min}分<span className="text-[10px]" style={{ opacity: 0.85 }}>（{n}問）</span></button>)}
      </div>
      <div className="text-[10px] mt-0.5" style={{ color: "var(--ink-mute)" }}>苦手3割＋忘れかけの問題から、その時間で終わる量だけ。</div>
      {msg && <div className="text-[11px] mt-1" style={{ color: "var(--ink-soft)" }}>{msg}</div>}
    </div>
  );
}
const hourBump = (p, correct) => { const h = new Date().getHours(); const hs = p.hourStats || {}; const v = hs[h] || {}; return { ...p, totalQaAnswered: (p.totalQaAnswered || 0) + 1, hourStats: { ...hs, [h]: { n: (v.n || 0) + 1, ok: (v.ok || 0) + (correct ? 1 : 0) } } }; };
// TodayTab：src/parts/today.jsx（開いたときに読み込む）
const TodayTab = lazyPart(() => import("./parts/today.jsx"), "TodayTab");

// ── 討伐依頼書：2回以上まちがえた苦手を「賞金首」に。ちがう日に3回続けて正解すると討伐成功 ──
const BOUNTY_DAYS = 3, BOUNTY_REWARD = { gold: 120, xp: 40, star: 1 };
// 最後から数えて、ちがう日の正解がいくつ続いているか（まちがいがあればそこで止まる）
const correctDayStreak = (q) => { const days = new Set(); const ah = q.ah || []; for (let i = ah.length - 1; i >= 0; i--) { const h = String(ah[i]); if (h.endsWith("w")) break; days.add(h.slice(0, 6)); } return days.size; };
const lastWrongDay = (q) => { const ah = q.ah || []; for (let i = ah.length - 1; i >= 0; i--) { const h = String(ah[i]); if (h.endsWith("w")) return h.slice(0, 6); } return ""; };
function bounties(state) {
  const done = (normRpg(state.rpg).bounty || {}).done || {};
  const out = [];
  state.questionBanks.forEach((b) => (b.questions || []).forEach((q) => {
    if (q.excluded || (q.wrong || 0) < 2) return;
    const d = done[q.id];
    if (d && !(lastWrongDay(q) > d)) return; // 討伐済み（その後まちがえていなければ）
    const st = correctDayStreak(q);
    out.push({ b, q, st, ready: st >= BOUNTY_DAYS, prize: 80 + Math.min(10, q.wrong || 0) * 10 });
  }));
  return out.sort((a, b) => (b.ready - a.ready) || ((b.q.wrong || 0) - (a.q.wrong || 0)));
}
function BountyBoard({ state, actions, onStart }) {
  const list = bounties(state);
  const [all, setAll] = useState(false);
  if (!list.length) return null;
  const shown = all ? list.slice(0, 30) : list.slice(0, 5);
  const today = ymdCode(todayStr());
  const todo = list.filter((x) => !x.ready && !(x.q.ah || []).some((h) => String(h).startsWith(today) && !String(h).endsWith("w"))).slice(0, 10);
  return (
    <Box title={`討伐依頼書（賞金首 ${list.length}）`} icon={<Skull size={18} />}>
      <div className="jp space-y-1.5">
        <p className="text-[11px]" style={{ color: "var(--ink-soft)" }}>2回以上まちがえた問題が「賞金首」として貼り出されます。<b>ちがう日に{BOUNTY_DAYS}回続けて正解</b>すると討伐成功です（途中でまちがえると、やり直し）。</p>
        {shown.map(({ b, q, st, ready, prize }) => (
          <div key={q.id} className="flex items-center gap-2 px-2 py-1.5" style={{ background: ready ? "rgba(214,181,106,0.15)" : "var(--paper)", border: `1px solid ${ready ? "var(--gold)" : "#c9a6a2"}`, borderRadius: 6 }}>
            <span className="text-[10px] px-1" style={{ background: "#7a2b2b", color: "#fdfbf5", borderRadius: 3, fontWeight: 800, whiteSpace: "nowrap" }}>✕{q.wrong}</span>
            <div className="flex-1 min-w-0">
              <div className="text-[11px] truncate" style={{ color: "var(--ink)" }}>{q.q}</div>
              <div className="flex items-center gap-1 text-[9px]" style={{ color: "var(--ink-mute)" }}>{b.name}　{Array.from({ length: BOUNTY_DAYS }, (_, i) => <span key={i} style={{ color: i < st ? "#b08a3e" : "var(--rule-soft)", fontSize: 11 }}>★</span>)}<span>賞金 {prize}G</span></div>
            </div>
            {ready ? <button onClick={() => actions.claimBounty(q.id, prize)} className="btn-primary text-[10px] px-2 py-1" style={{ whiteSpace: "nowrap" }}>討伐！</button> : null}
          </div>
        ))}
        {list.length > 5 && <button onClick={() => setAll(!all)} className="text-[10px] underline" style={{ background: "none", border: "none", color: "var(--ink-mute)", cursor: "pointer" }}>{all ? "閉じる" : `ほか${list.length - 5}件も見る`}</button>}
        {todo.length > 0 && <button onClick={() => onStart(todo.map(({ b, q }) => ({ bankId: b.id, bankName: b.name, year: b.year || "", qId: q.id })), { kind: "bounty", title: "賞金首の討伐" })} className="btn-danger w-full py-2 text-sm">今日の賞金首に挑む（{todo.length}問）</button>}
        {!todo.length && <p className="text-[10px] text-center" style={{ color: "var(--ink-mute)" }}>今日の分は挑み済みです。また明日、正解を重ねましょう。</p>}
      </div>
    </Box>
  );
}
// 資格の世界の「いま試験なら」：科目ごとに「n問中 pass 問以上」の確率を、科目の合格力（記憶率の平均）から出す
function worldPassChance(pp, w, boost = 0) {
  const ex = w && w.exam;
  if (!ex || !pp.total) return null;
  const parts = ex.parts.map((pt) => {
    const g = pp.regions.find((x) => x.name === pt.region && x.total > 0);
    const m = Math.min(1, (g ? g.power : pp.power) + boost);
    const p = m ** 1.5 + (1 - m ** 1.5) * (ex.guess || 0.25);
    return { ...pt, m, p, exp: p * pt.n, pPass: binomTail(pt.n, p, pt.pass) };
  });
  return { parts, pPass: parts.reduce((t, x) => t * x.pPass, 1) };
}

// ── 計算強化（下のタブ「計算」）：関数電卓 キヤノン F-570X で解く計算問題を、種類を選んで周回する ──
// 出し方は2つ（☑で選ぶ）：毎回数字が変わる問題／決まった問題集（種類ごとに5問、全部解くと1周）
const KEYCAP = { background: "linear-gradient(180deg, #fdfbf5, #e6dfcb)", border: "1px solid #b8a77c", borderRadius: 5, padding: "1px 6px", fontSize: 11, fontWeight: 800, color: "#22335c", boxShadow: "0 1px 0 #b8a77c", whiteSpace: "nowrap", display: "inline-block", lineHeight: 1.6 };
function KeySeq({ seq }) {
  return (
    <span className="inline-flex flex-wrap items-center gap-1">
      {seq.map((t, i) => t.startsWith("[") ? <span key={i} style={{ ...KEYCAP, ...(t === "[Shift]" ? { background: "linear-gradient(180deg, #f6e2a8, #d6b56a)" } : {}) }}>{t.slice(1, -1)}</span>
        : t.startsWith("(") ? <span key={i} className="text-[9px]" style={{ color: "var(--ink-mute)" }}>{t}</span>
        : <span key={i} style={{ fontFamily: /[a-z]/.test(t) ? "ui-monospace, monospace" : "'Cinzel', ui-monospace, monospace", fontStyle: /^[a-z]$/.test(t) ? "italic" : "normal", fontSize: 12, fontWeight: 700, color: "var(--ink)" }}>{t}</span>)}
    </span>
  );
}
// CalcTab：src/parts/calc.jsx（開いたときに読み込む）
const CalcTab = lazyPart(() => import("./parts/calc.jsx"), "CalcTab");

// ── 本試験の計算（計算の部屋）と記述式の道場（周回の部屋）：資格対策フォルダの計算マニュアル・論点編・攻略本から ──
const PAST_TOTAL = 40; // 土地の座標20年＋建物の床面積20年
function usePastData(name) {
  const [d, setD] = useState(null);
  useEffect(() => { let on = true; loadData(name).then((x) => { if (on) setD(x || []); }); return () => { on = false; }; }, [name]);
  return d;
}
const eraOrder = (id) => { const m = /([HR])(\d+)/.exec(id || ""); return m ? (m[1] === "H" ? 1988 : 2018) + Number(m[2]) : 0; };
const eraLabel = (id) => { const m = /([HR])(\d+)/.exec(id || ""); return m ? `${m[1] === "H" ? "平成" : "令和"}${m[2] === "1" && m[1] === "R" ? "元" : m[2]}年度` : id; };
const chipSt = (on) => ({ borderRadius: 999, border: `1px solid ${on ? "var(--gold)" : "var(--rule-soft)"}`, background: on ? "var(--cream)" : "var(--paper)", color: "var(--ink)", fontWeight: on ? 800 : 500, cursor: "pointer" });
const pastInp = { background: "var(--paper)", border: "1px solid var(--rule)", borderRadius: 6, color: "var(--ink)", padding: "6px 8px", fontSize: 15, width: "100%", fontFamily: "ui-monospace, monospace" };
// 手順（計算マニュアルの1区切り）
function PastSection({ sec }) {
  return (
    <div className="px-2 py-2 space-y-1.5" style={{ background: "#1f2a44", border: "1px solid #b08a3e", borderRadius: 8 }}>
      <div className="text-[12px]" style={{ color: "#f1dfae", fontWeight: 800 }}>{sec.title}</div>
      {sec.vars && sec.vars.length > 0 && <div className="text-[11px] px-2 py-1" style={{ background: "#2a3757", borderRadius: 6, color: "#dfe8f6" }}>入れる点：{sec.vars.map((v) => `${v.v}＝${v.pt}（${v.val}）`).join("　")}</div>}
      {(sec.steps || []).map((s, i) => (
        <div key={i} className="px-2 py-1.5" style={{ background: "#fdfbf5", borderRadius: 6 }}>
          <div className="flex gap-1.5 items-start"><span className="text-[10px]" style={{ color: "var(--ink-mute)", fontWeight: 800, minWidth: 14 }}>{i + 1}</span><KeySeq seq={s.k} /></div>
          {s.o && <div className="text-[11px] mt-0.5" style={{ color: "#34508c", fontFamily: "ui-monospace, monospace" }}>→ {s.o}</div>}
        </div>
      ))}
      {(sec.notes || []).map((n, i) => <div key={i} className="text-[11px]" style={{ color: "#f1dfae" }}>{n}</div>)}
    </div>
  );
}

// 年度の図（調査図素図など）：問題の画像と同じく、圧縮して自分だけの保存場所（userdata/{uid}/images）に入れる。どの年度の図かは rpg.kijutsu.figs に
function YearFigures({ figKey, state, actions }) {
  const ctx = useContext(QImageContext);
  const ids = ((normRpg(state.rpg).kijutsu || {}).figs || {})[figKey] || [];
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const [viewId, setViewId] = useState(null);
  const fileRef = useRef(null);
  if (!ctx) return null;
  const add = async (files) => {
    const imgs = Array.from(files || []).filter((f) => f && f.type && f.type.startsWith("image/"));
    if (!imgs.length) return;
    setBusy(true); setMsg("");
    const got = [];
    for (const f of imgs) {
      try {
        const { data, w, h } = await compressImageFile(f);
        const id = uid();
        const write = qImageCol(ctx.uid).doc(id).set({ data, w, h, createdAt: new Date().toISOString(), fig: figKey });
        await Promise.race([write, new Promise((r) => setTimeout(r, 8000))]);
        qImageCache.set(id, data);
        got.push(id);
      } catch (e) { setMsg("追加できませんでした：" + e.message); }
    }
    if (got.length) { actions.setKijutsuFigs(figKey, [...ids, ...got]); setMsg(`🖼 ${got.length}枚付けました`); }
    setBusy(false);
  };
  const remove = (id) => {
    if (!confirm("この図を外して削除しますか？")) return;
    actions.setKijutsuFigs(figKey, ids.filter((x) => x !== id));
    qImageCol(ctx.uid).doc(id).delete().catch((e) => console.warn("Figure delete:", e));
    qImageCache.delete(id);
    setViewId(null);
  };
  return (
    <div className="px-2 py-1.5 space-y-1.5" style={{ background: "var(--paper)", border: "1px dashed var(--rule-soft)", borderRadius: 8 }}>
      <div className="flex items-center justify-between gap-2">
        <span className="text-[11px]" style={{ color: "var(--ink-soft)", fontWeight: 700 }}>🖼 この年の図（{ids.length}枚・自分だけが見られます）</span>
        <button disabled={busy} onClick={() => fileRef.current && fileRef.current.click()} className="btn-ghost px-2 py-0.5 text-[11px]">{busy ? "保存中…" : "＋ 図を付ける"}</button>
        <input ref={fileRef} type="file" accept="image/*" multiple style={{ display: "none" }} onChange={(e) => { add(e.target.files); e.target.value = ""; }} />
      </div>
      {ids.length > 0 && <div className="flex gap-2 overflow-x-auto pb-1">{ids.map((id) => <QImageThumb key={id} userId={ctx.uid} id={id} height={110} onOpen={setViewId} />)}</div>}
      {ids.length === 0 && <p className="text-[10px]" style={{ color: "var(--ink-mute)" }}>資格対策フォルダの「記述対策」にある、この年の問題のページ（調査図素図・建物の図）を選ぶと、ここにいつでも出せます。</p>}
      {msg && <div className="text-[11px]" style={{ color: "var(--ink-soft)" }}>{msg}</div>}
      {viewId && <QImageViewer id={viewId} onClose={() => setViewId(null)} onDelete={remove} />}
    </div>
  );
}
// その年の一問一答（成果物の年度別・穴埋めCSVの問題番号で探して、今日タブで解く）
function yearQuestionItems(state, y) {
  const re = yearQuestionRe(y);
  const items = [];
  state.questionBanks.forEach((b) => (b.questions || []).forEach((q) => { if (!q.excluded && re.test(String(q.q || "").trim())) items.push({ bankId: b.id, bankName: b.name, year: b.year || "", qId: q.id }); }));
  return items;
}
function YearQuestionsButton({ y, state }) {
  const items = yearQuestionItems(state, y);
  if (!items.length) return <p className="text-[10px]" style={{ color: "var(--ink-mute)" }}>この年の一問一答は、成果物の年度別CSV（問題番号が「記{y.kind === "land" ? "土" : "建"}{y.era}-01」の形）を取り込むと、ここから解けます。</p>;
  return <button onClick={() => window.dispatchEvent(new CustomEvent("sq-study-items", { detail: { items, kind: "kijutsu-year", title: `${y.label}（${y.kind === "land" ? "土地" : "建物"}）の一問一答` } }))} className="btn-sky w-full py-1.5 text-[11px]">📝 この年の一問一答を解く（{items.length}問）</button>;
}
// 今日のカードの数（ホーム・今日タブ用。カードのデータを読まなくても記録から数える）
function tatakiToday(state) {
  const K = normRpg(state.rpg).kjDeck || {};
  const today = todayStr();
  const due = Object.values(K.c || {}).filter((r) => r.nx <= today).length;
  const intro = Object.keys(K.c || {}).length;
  const newLeft = Math.max(0, Math.min((K.newPer || 20) - (K.newDay && K.newDay.d === today ? K.newDay.k : 0), (K.total || 253) - intro));
  return { due, newLeft, lap: (K.lap || {}).no || 1 };
}
// 本試験の計算・計算の種類の「次に解く日」（記録から。正解が続くほど間が延びる）
function calcDueList(state, eras, today) {
  const c2 = normRpg(state.rpg).calc2 || {};
  const res = (c2.past || {}).res || {};
  const past = [];
  eras.forEach((era) => ["L", "F"].forEach((k) => {
    const r = res[`${k}:${era}`];
    if (!r) return;
    const nx = r.last ? addDays(r.d, DECK_IV[Math.min(6, Math.max(1, r.ok || 1))]) : addDays(r.d, 1);
    if (nx <= today) past.push({ k, era, r, nx });
  }));
  past.sort((a, b) => (a.r.last - b.r.last) || (a.nx < b.nx ? -1 : 1));
  const tl = c2.typeLast || {};
  const types = CALC2_ALL.filter((t) => tl[t] && addDays(tl[t].d, tl[t].s ? DECK_IV[Math.min(6, tl[t].s)] : 1) <= today);
  const untried = eras.length * 2 - Object.keys(res).filter((k) => /^[LF]:/.test(k)).length;
  return { past, types, untried };
}
// ── 弱点集（自動。2026年10月21日）：択一で2回以上まちがえた問題・叩き込みでまちがえたカード・正解率の低い計算・記述式の弱い欄を、
//    記録から自動で集めて科目ごとにまとめる。ちがう日に3回続けて正解（カードは箱3以上・計算は7割以上）で「卒業」して消える ──
const WEAK_GRAD = 3;

// ── 今日やること3つ（2026年10月20日）：記述式の復習日・申請書の叩き込み・今日の復習・本番リハーサル日・ロードマップの遅れ・計算から、
//    その日の朝に3つ選んで rpg.today3 = {d, items:[{id, kind, ...base}]} に残す。できたかどうかは記録から自動で✓ ──
const T3_ERAS = ["H17", "H18", "H19", "H20", "H21", "H22", "H23", "H24", "H25", "H26", "H27", "H28", "H29", "H30", "R1", "R2", "R3", "R4", "R5", "R6"];
function t3Status(state) {
  const today = todayStr();
  const r = normRpg(state.rpg);
  const sc = studyScope(state);
  let due = 0;
  state.questionBanks.forEach((b) => { if (!sc.inScope(b)) return; (b.questions || []).forEach((q) => { if (!q.excluded && q.sr_nextReview && q.sr_nextReview <= today) due++; }); });
  const kj = kjDue((r.kijutsu || {}).res, today);
  const tk = tatakiToday(state);
  const month = today.slice(0, 7);
  const fullThisMonth = ((r.rehearsal || {}).log || []).some((e) => e.full && (e.d || "").startsWith(month));
  const cd = calcDueList(state, T3_ERAS, today);
  // ロードマップ：いまの時期で、期間の進みより遅れている項目
  let behind = null;
  if (rmShow(state)) {
    const ph = rmPhaseNow(today);
    const span = Math.max(1, daysBetween(ph.from, ph.to)), el = Math.min(1, Math.max(0, daysBetween(ph.from, today) / span));
    rmTasks(state, ph).forEach((t) => { if (!t.target) return; const p = roadmapProgress(state, t, ph); const gap = el - p.done / t.target; if (gap > 0.15 && (!behind || gap > behind.gap)) behind = { t, p, gap, ph }; });
  }
  return { due, kj, tk, fullThisMonth, cd, behind, weekend: [0, 6].includes(new Date().getDay()) };
}
function t3Pick(st) {
  const out = [];
  if (st.kj.length) out.push({ id: `kj:${st.kj[0].id}`, kind: "kijutsu", key: st.kj[0].id, label: `記述式の道場：${kjLabel(st.kj[0].id)}をもう一度`, sub: `前回 ${st.kj[0].r.last}点` });
  if (st.tk.due + st.tk.newLeft > 0) out.push({ id: "tataki", kind: "tataki", label: `申請書の叩き込み（復習${st.tk.due}枚・新しい${st.tk.newLeft}枚）`, sub: "目的・原因・添付書類を毎日まわす" });
  if (st.due > 0) out.push({ id: "review", kind: "review", label: `今日の復習（期限が来た${st.due}問）`, sub: "択一の記憶を保つ" });
  if (st.weekend && !st.fullThisMonth) out.push({ id: `rh:${todayStr().slice(0, 7)}`, kind: "rehearsal", label: "今月の本番リハーサル日（150分）", sub: "できれば本番と同じ13時から。修練の塔" });
  if (st.behind) out.push({ id: `rm:${st.behind.t.id}`, kind: "roadmap", base: st.behind.p.done, label: `ロードマップ：${st.behind.t.label}`, sub: `この時期の目標 ${st.behind.t.target}${st.behind.p.unit}に対して ${st.behind.p.done}${st.behind.p.unit}（遅れぎみ）` });
  if (st.cd.past.length) out.push({ id: `pc:${st.cd.past[0].k}${st.cd.past[0].era}`, kind: "pastcalc", k: st.cd.past[0].k, era: st.cd.past[0].era, label: `本試験の計算：${eraLabel(st.cd.past[0].era)}の${st.cd.past[0].k === "L" ? "土地" : "建物"}`, sub: st.cd.past[0].r.last ? "間をあけてもう一度" : "前回まちがえた計算" });
  return out.slice(0, 3);
}
function t3Done(state, it, st) {
  if (it.kind === "kijutsu") return !st.kj.some((x) => `kj:${x.id}` === it.id);
  if (it.kind === "tataki") return st.tk.due + st.tk.newLeft === 0;
  if (it.kind === "review") return st.due === 0;
  if (it.kind === "rehearsal") return st.fullThisMonth;
  if (it.kind === "roadmap") return !st.behind || st.behind.t.id !== it.id.slice(3) || st.behind.p.done > (it.base || 0);
  if (it.kind === "pastcalc") return !st.cd.past.some((x) => `pc:${x.k}${x.era}` === it.id);
  return false;
}
function t3Go(it) {
  const ev = (detail) => window.dispatchEvent(new CustomEvent("sq-open-past", { detail }));
  if (it.kind === "kijutsu") ev({ to: "laps", key: it.key });
  else if (it.kind === "tataki") ev({ to: "laps", tataki: true });
  else if (it.kind === "review") ev({ to: "today" });
  else if (it.kind === "rehearsal") ev({ to: "laps", view: "train" });
  else if (it.kind === "roadmap") openRoadmap();
  else if (it.kind === "pastcalc") ev({ to: "calc", kind: it.k, id: it.era });
}
function TodayThree({ state, actions }) {
  const today = todayStr();
  const r = normRpg(state.rpg);
  const st = t3Status(state);
  const saved = r.today3 && r.today3.d === today ? r.today3.items : null;
  const items = saved || t3Pick(st);
  // その日の3つは朝に決めたものを残す（終わるたびに次が出てきて、終わりが見えなくならないように）
  useEffect(() => { if (!saved && items.length) actions.setToday3({ d: today, items }); }, [today, !!saved]);
  if (!items.length) return null;
  const doneN = items.filter((it) => t3Done(state, it, st)).length;
  return (
    <div className="jp mb-3" style={{ borderRadius: 12, padding: "10px 12px", background: "var(--paper)", border: "1.5px solid var(--sky-deep)" }}>
      <div className="flex items-baseline gap-2 mb-1">
        <span className="text-[14px]" style={{ fontFamily: "'Shippori Mincho B1', serif", fontWeight: 800, color: "var(--ink)" }}>☀ 今日やること {items.length}つ</span>
        <span className="text-[11px]" style={{ color: doneN === items.length ? "#4f7a3a" : "var(--ink-mute)", fontWeight: 700 }}>{doneN === items.length ? "全部できました！ おつかれさまでした" : `${doneN} / ${items.length} できた`}</span>
      </div>
      <div className="space-y-1">
        {items.map((it, i) => { const ok = t3Done(state, it, st); return (
          <button key={it.id} onClick={() => !ok && t3Go(it)} className="w-full text-left flex items-center gap-2 px-2 py-1.5" style={{ borderRadius: 8, border: `1px solid ${ok ? "#6d8454" : "var(--rule-soft)"}`, background: ok ? "rgba(109,132,84,0.1)" : "var(--paper)", cursor: ok ? "default" : "pointer", color: "var(--ink)" }}>
            <span style={{ width: 22, height: 22, flexShrink: 0, borderRadius: 6, border: `1.5px solid ${ok ? "#6d8454" : "var(--rule-soft)"}`, background: ok ? "#6d8454" : "transparent", color: "#fff", fontSize: 13, fontWeight: 900, display: "flex", alignItems: "center", justifyContent: "center" }}>{ok ? "✓" : i + 1}</span>
            <span className="flex-1 min-w-0"><span className="block text-[12px]" style={{ fontWeight: 800, textDecoration: ok ? "line-through" : "none", color: ok ? "var(--ink-mute)" : "var(--ink)" }}>{it.label}</span><span className="block text-[10px]" style={{ color: "var(--ink-mute)" }}>{it.sub}</span></span>
            {!ok && <span className="text-[11px]" style={{ color: "var(--sky-deep)", fontWeight: 800 }}>やる ▶</span>}
          </button>
        ); })}
      </div>
    </div>
  );
}
// ── 令和9年度の目標（上位1%。2026年10月22日）：ホームのいちばん上。目標の点と、令和7年度の得点表（src/data/examstats.js）での位置、
//    いまの実力（本番リハーサル［択一＋記述］・模試の点の新しいもの）と目標までの差 ──
function latestExamScore(state) {
  const r = normRpg(state.rpg);
  const list = [];
  ((r.rehearsal || {}).log || []).forEach((e) => { if (e.full && e.mc != null && e.desc != null) list.push({ d: e.d, mc: Number(e.mc), desc: Number(e.desc), src: "本番リハーサル" }); });
  (r.mocks || []).forEach((m) => { const ta = parseFloat(m.ta), ki = parseFloat(m.ki); if (Number.isFinite(ta) && Number.isFinite(ki)) list.push({ d: m.d, mc: ta, desc: ki, src: m.name || "模試" }); });
  list.sort((a, b) => (a.d < b.d ? 1 : a.d > b.d ? -1 : 0));
  return list[0] || null;
}
function EliteGoalCard({ state }) {
  const G = ELITE_GOAL, S = R7_PM;
  const goalRank = rankOf(S, G.total);
  const top1 = lineOf(S, 0.01);
  const now = latestExamScore(state);
  const nowRank = now ? rankOf(S, now.mc + now.desc) : null;
  const fmt = (v) => (Math.round(v * 10) / 10).toFixed(1);
  const pctTxt2 = (p) => `${p < 0.1 ? (p * 100).toFixed(2) : (p * 100).toFixed(1)}%`;
  const bar = (label, v, goal, base, max = 50) => (
    <div>
      <div className="flex items-baseline text-[11px]"><span style={{ width: 34, color: "var(--ink)", fontWeight: 800 }}>{label}</span><span className="flex-1" style={{ color: "var(--ink-soft)" }}>{fmt(v)} / {max}</span><span style={{ color: v >= goal ? "#4f7a3a" : "var(--brick)", fontWeight: 800 }}>{v >= goal ? "目標達成！" : `目標まで あと ${fmt(goal - v)}`}</span></div>
      <div style={{ position: "relative", height: 9, borderRadius: 5, background: "var(--beige)", overflow: "visible", marginTop: 2 }}>
        <div style={{ width: `${Math.min(100, (v / max) * 100)}%`, height: "100%", borderRadius: 5, background: v >= goal ? "linear-gradient(90deg,#6d8454,#a8c48a)" : v >= base ? "linear-gradient(90deg,#b08a3e,#f2c14e)" : "linear-gradient(90deg,#a24a45,#e0948a)" }} />
        <span title={`基準点 ${base}`} style={{ position: "absolute", left: `${(base / max) * 100}%`, top: -3, width: 2, height: 15, background: "#8a96b0" }} />
        <span title={`目標 ${goal}`} style={{ position: "absolute", left: `${(goal / max) * 100}%`, top: -4, width: 3, height: 17, background: "#c9564e", borderRadius: 1 }} />
      </div>
    </div>
  );
  return (
    <div className="jp mb-3" style={{ borderRadius: 14, padding: "12px 14px", background: "linear-gradient(135deg, #22335c 0%, #34508c 60%, #4f6fa8 100%)", border: "1.5px solid #d6b56a", boxShadow: "inset 0 0 0 3px rgba(253,251,245,0.08), 0 6px 18px rgba(34,51,92,0.25)", color: "#fdfbf5" }}>
      <div className="flex items-baseline gap-2 flex-wrap">
        <span style={{ fontFamily: "'Shippori Mincho B1', serif", fontWeight: 900, fontSize: 17, letterSpacing: "0.04em" }}>🎯 {G.year}の目標　<span style={{ color: "#f2c14e" }}>{G.label}</span></span>
        <span className="text-[10px]" style={{ color: "#c9d4e2" }}>{S.year}の得点表（午後の部 {S.total.toLocaleString()}人）から逆算</span>
      </div>
      <div className="grid grid-cols-3 gap-2 mt-2">
        {[["択一", G.mc, 50, "20問中19問"], ["記述", G.desc, 50, "土地・建物 2問"], ["合計", G.total, 100, goalRank ? `R7なら${goalRank.n}位（上位${pctTxt2(goalRank.pct)}）` : ""]].map(([k, v, max, sub]) => (
          <div key={k} className="text-center py-1.5" style={{ background: "rgba(253,251,245,0.1)", border: "1px solid rgba(214,181,106,0.6)", borderRadius: 10 }}>
            <div className="text-[10px]" style={{ color: "#f1dfae", fontWeight: 700 }}>{k}</div>
            <div style={{ fontFamily: "'Cinzel', serif", fontWeight: 900, fontSize: k === "合計" ? 26 : 22, lineHeight: 1.1, color: k === "合計" ? "#f2c14e" : "#fdfbf5" }}>{fmt(v)}<span style={{ fontSize: 11, color: "#c9d4e2" }}> /{max}</span></div>
            <div className="text-[9px]" style={{ color: "#c9d4e2" }}>{sub}</div>
          </div>
        ))}
      </div>
      <div className="text-[10px] mt-1.5" style={{ color: "#c9d4e2", lineHeight: 1.6 }}>{S.year}：上位1%のライン {fmt(top1)}点 ・ 合格点 {fmt(S.pass)}（基準点 択一{fmt(S.mcBase)}・記述{fmt(S.descBase)}）・ 平均 択一{fmt(S.mcAvg)}・記述{fmt(S.descAvg)}</div>
      <div className="mt-2 px-2.5 py-2" style={{ background: "var(--paper)", borderRadius: 10, color: "var(--ink)" }}>
        {now ? (<>
          <div className="flex items-baseline gap-2 mb-1 flex-wrap">
            <span className="text-[12px]" style={{ fontWeight: 800 }}>いまの実力</span>
            <span className="text-[10px]" style={{ color: "var(--ink-mute)" }}>{now.src}（{now.d.slice(5).replace("-", "/")}）</span>
            <span className="flex-1" />
            <span className="text-[12px]" style={{ fontWeight: 800 }}>合計 {fmt(now.mc + now.desc)}</span>
            {nowRank && <span className="text-[11px]" style={{ color: nowRank.pct <= 0.01 ? "#4f7a3a" : "var(--sky-deep)", fontWeight: 800 }}>R7なら{nowRank.n}位（上位{pctTxt2(nowRank.pct)}）</span>}
          </div>
          <div className="space-y-1.5">{bar("択一", now.mc, G.mc, S.mcBase)}{bar("記述", now.desc, G.desc, S.descBase)}</div>
          <div className="text-[9px] mt-1" style={{ color: "var(--ink-mute)" }}>灰色の線＝R7の基準点、赤い線＝目標。本番リハーサルか模試の点を記録するたびに更新されます。</div>
        </>) : (
          <div className="text-[11px]" style={{ color: "var(--ink-soft)", lineHeight: 1.7 }}>本番リハーサル（修練の塔）か、模試・答練の点（周回の塔 → 計画・記録）を記録すると、いまの実力と「R7なら何位か」がここに出ます。
            <button onClick={() => window.dispatchEvent(new CustomEvent("sq-open-past", { detail: { to: "laps" } }))} className="btn-sky text-[11px] px-2 py-0.5 ml-1">模試の点を記録する</button>
          </div>
        )}
      </div>
    </div>
  );
}
// ── まちづくり（2026年10月22日）：はじまりの街が、小屋から王都へ育つ。育つ条件はレベルと「人口」（定着した問題［記憶が21日以上もつ］×1＋正解したことのある問題×0.2）。
//    段階の絵は public/art/town/stage1〜6.webp（ないあいだは学びの地図のはじまりの街を仮に使う。指示文は docs/まちづくりの絵の指示文.md）。
//    建物はゴールドと素材で建て、勉強に効く効果が付く（getRpgBonuses に足す）。前の日に勉強すると毎日の税収。記録は rpg.town = {stage, built:{建物id: 日付}, taxDay} ──
// 2026年10月22日：街は「街の経験値」だけで育つ（キャラクターのレベルとは別）。問題に答える+1（正解+2）・問題集を1周+30・学習2分ごとに+1
const TOWN_STAGES = [
  { name: "小屋", xp: 0, text: "草原にぽつんと建つ、小さな小屋。ここから冒険が始まる。" },
  { name: "開拓地", xp: 300, text: "草を刈り、柵を立てた。小屋のまわりに畑と道ができはじめた。" },
  { name: "集落", xp: 1000, text: "小さな家が集まり、たき火のまわりに人の声が聞こえる。" },
  { name: "村", xp: 2500, text: "畑と井戸と小さな広場。仲間が行き交う村になった。" },
  { name: "宿場町", xp: 5000, text: "旅人が泊まる宿と市場ができ、街道に人の流れが生まれた。" },
  { name: "町", xp: 9000, text: "石畳の通りに店が並び、学び舎の鐘が鳴る町。" },
  { name: "城下町", xp: 15000, text: "丘の上に城が建ち、城壁の内側に町が広がった。" },
  { name: "街", xp: 24000, text: "水路と橋で結ばれた、にぎやかな街。塔へ続く道も整った。" },
  { name: "都", xp: 36000, text: "尖塔が立ち並ぶ都。空には飛行船が行き交う。" },
  { name: "王都", xp: 52000, text: "白い城がそびえる王都。ここまでの学びが、この都をつくった。" },
];
// 街の経験値を足す（回答・周回・学習時間の記録のときに使う）
const townGain = (rpg, n) => (n > 0 ? { ...(rpg || {}), town: { ...((rpg || {}).town || {}), xp: (((rpg || {}).town || {}).xp || 0) + n } } : rpg);
// 6段階だったころ（2026年10月22日の公開）の段階を、10段階の同じくらいの段階へ
const TOWN_V1_TO_V2 = [0, 2, 3, 5, 7, 9]; // （2026年10月22日に街の経験値へ変えたので、いまは使っていない）
const townArt = (i) => `${ART_URL}town/stage${i + 1}.webp`;
const TOWN_BUILDINGS = [
  { id: "library", name: "図書館", icon: "📚", stage: 2, gold: 300, mats: {}, fx: { xpPct: 3 }, fxText: "経験値+3%", need: (c) => [c.sankoRead >= 5, `参考書の章を5つ読む（いま${c.sankoRead}）`] },
  { id: "survey", name: "測量所", icon: "📐", stage: 2, gold: 300, mats: { "m-zahyo": 3 }, fx: { critPct: 2 }, fxText: "会心率+2%", need: (c) => [c.calcOk >= 30, `計算の塔で30問正解（いま${c.calcOk}）`] },
  { id: "inn", name: "宿屋", icon: "🛏", stage: 4, gold: 500, mats: {}, fx: { dmgCutPct: 3 }, fxText: "被ダメージ-3%・税収の日に回復薬1つ", need: (c) => [c.streak >= 7, `7日続けて学習する（最長${c.streak}日）`] },
  { id: "school", name: "学舎", icon: "🏫", stage: 3, gold: 600, mats: {}, fx: { xpPct: 2 }, fxText: "経験値+2%", need: (c) => [c.allies >= 3, `仲間が3人加わる（いま${c.allies}人）`] },
  { id: "clock", name: "時計台", icon: "🕰", stage: 5, gold: 800, mats: {}, fx: { critPct: 1, xpPct: 2 }, fxText: "会心率+1%・経験値+2%", need: (c) => [c.hours >= 50, `学習時間の合計50時間（いま${c.hours}時間）`] },
  { id: "market", name: "市場", icon: "🏪", stage: 4, gold: 1000, mats: {}, fx: { goldPct: 5 }, fxText: "ゴールド+5%・税収1.5倍", need: (c) => [c.goldEarned >= 5000, `これまでに5,000G かせぐ（いま${c.goldEarned.toLocaleString()}G）`] },
  { id: "smithy", name: "鍛冶屋", icon: "⚒", stage: 6, gold: 1500, mats: { "m-star": 2 }, fx: { bossDmgPct: 5 }, fxText: "ボスへのダメージ+5%", need: (c) => [c.forgeOk >= 5, `鍛冶で5回強化に成功（いま${c.forgeOk}）`] },
  { id: "castle", name: "王城", icon: "🏰", stage: 9, gold: 3000, mats: { "m-sage": 1 }, fx: { xpPct: 5, dropPct: 10 }, fxText: "経験値+5%・素材+10%", need: (c) => [c.settled >= 500, `定着した問題500問（いま${c.settled}）`] },
];
function townStatus(state) {
  const r = normRpg(state.rpg);
  let settled = 0, ever = 0;
  state.questionBanks.forEach((b) => (b.questions || []).forEach((q) => { if (q.excluded) return; if (q.fs && q.fs.s >= 21) settled++; if ((q.correct || 0) > 0) ever++; }));
  const pop = Math.round(settled + ever * 0.2); // 住人（覚えた量。見た目だけ）
  const level = state.player.level;
  const xp = ((r.town || {}).xp) || 0;
  let stage = 0;
  TOWN_STAGES.forEach((s, i) => { if (xp >= s.xp) stage = i; });
  const c2 = r.calc2 || {};
  const cond = {
    settled, ever, pop, level,
    sankoRead: Object.keys(((r.sanko || {}).read) || {}).length,
    calcOk: Object.values(c2.stats || {}).reduce((t, s) => t + (s.ok || 0), 0),
    streak: longestStudyStreak(state).best,
    allies: alliesJoined(r).length,
    hours: Math.floor(state.studyLog.reduce((t, l) => t + (Number(l.minutes) || 0), 0) / 60),
    goldEarned: r.goldEarned || 0,
    forgeOk: (r.forgeLog || {}).ok || 0,
  };
  const built = ((r.town || {}).built) || {};
  return { stage, pop, settled, ever, level, xp, cond, built, next: TOWN_STAGES[stage + 1] || null };
}
// 建てた建物の効果（getRpgBonuses へ）
const townFx = (r) => TOWN_BUILDINGS.filter((b) => ((r.town || {}).built || {})[b.id]).map((b) => buildFx(b, (((r.town || {}).lv || {})[b.id]) || 1));
// 前の日に学習していれば満額、していなければ3割。市場があれば1.5倍、宿屋があれば回復薬1つ
function townTax(state, ts) {
  const y = addDays(todayStr(), -1);
  const studied = state.studyLog.some((l) => l.date === y) || state.questionBanks.some((b) => (b.questions || []).some((q) => (q.ah || []).some((h) => String(h).startsWith(ymdCode(y)))));
  const base = 10 + ts.stage * 15 + Math.floor(ts.pop * 0.2);
  const gold = Math.round(base * (studied ? 1 : 0.3) * (ts.built.market ? 1.5 : 1));
  return { gold, studied, potion: ts.built.inn ? 1 : 0 };
}
// ── 試験の前日・当日・試験後（2026年10月23日。星詠みの書の資格の試験日で、どの資格でも）──
//   前日：やらないこと・持ち物・苦手の軽い確認／当日：最終確認と持ち物／試験後（7日まで）：自己採点と手応え → おつかれさまの会話。
//   記録は rpg.examDay[`${資格id}:${試験日}`] = {chk:{持ち物}, after:{score, feel, note, d}}
function examDayInfo(state) {
  const q = mainQual(state);
  if (!q || !q.examDate) return null;
  const d = daysBetween(todayStr(), q.examDate);
  if (d > 1 || d < -7) return null;
  const key = `${q.id}:${q.examDate}`;
  const rec = (normRpg(state.rpg).examDay || {})[key] || {};
  if (d < 0 && rec.after && rec.after.d !== todayStr()) return null; // 自己採点を記録した日のあとは出さない
  return { q, d, key, rec, phase: d === 1 ? "eve" : d === 0 ? "day" : "after", home: worldOfQual(q).id === "home" };
}
const EXAM_BRING = {
  home: ["受験票", "筆記用具（受験案内で指定されたもの）", "関数電卓（持ち込める機種か受験案内で確認）", "三角定規・定規など作図の道具（受験案内で確認）", "時計（計算機能のないもの）", "昼食・飲み物", "上着（会場の温度調節に）"],
  own: ["受験票（申込みの確認メール）", "顔写真付きの本人確認書類（受験案内で確認）", "会場までの道順と出発の時間", "時計", "飲み物"],
};
const EXAM_DONT = ["新しい問題集・新しい論点に手を出さない（今日は確かめるだけ）", "苦手を深追いしない（まちがえても落ち込まない）", "夜ふかししない（いつもの時間に寝る）"];
const EXAM_FEELS = [["good", "手応えあり"], ["even", "五分五分"], ["hard", "きびしい"]];
// 苦手のトップ20（まちがいの多い順、勉強の範囲の世界）
function examWeakTop(state, n = 20) {
  const sc = studyScope(state);
  const list = [];
  state.questionBanks.forEach((b) => { if (!sc.inScope(b)) return; (b.questions || []).forEach((q) => { if (!q.excluded && (q.wrong || 0) > 0) list.push({ b, q }); }); });
  return list.sort((x, y) => ((y.q.wrong || 0) - (y.q.correct || 0) * 0.3) - ((x.q.wrong || 0) - (x.q.correct || 0) * 0.3)).slice(0, n)
    .map(({ b, q }) => ({ bankId: b.id, bankName: b.name, year: b.year || "", qId: q.id }));
}
function ExamDayCard({ state, actions }) {
  const info = examDayInfo(state);
  const [score, setScore] = useState("");
  const [feel, setFeel] = useState(null);
  const [note, setNote] = useState("");
  if (!info) return null;
  const { q, phase, key, rec } = info;
  const bring = [...(info.home ? EXAM_BRING.home : EXAM_BRING.own), ...((rec.extra || []))];
  const chk = rec.chk || {};
  const weak = examWeakTop(state);
  const startWeak = () => window.dispatchEvent(new CustomEvent("sq-study-items", { detail: { items: weak, kind: "examday", title: phase === "day" ? "試験当日の最終確認" : "前日の軽い確認" } }));
  const head = phase === "eve" ? `明日は ${q.name} の試験です` : phase === "day" ? `今日は ${q.name} の試験の日です` : `${q.name} の試験、おつかれさまでした`;
  const sub = phase === "eve" ? "今日は「確かめる日」。新しいことはせず、早めに休みましょう。" : phase === "day" ? "ここまで積み重ねてきたものを信じて。深呼吸をひとつ。" : "結果がどうであれ、ここまで続けてきたことは本物です。自己採点と手応えを残しておきましょう。";
  const box = (on) => <span style={{ width: 16, height: 16, flexShrink: 0, borderRadius: 4, border: `1.5px solid ${on ? "var(--gold)" : "var(--rule-soft)"}`, background: on ? "var(--gold)" : "var(--paper)", color: "#fff", fontSize: 11, fontWeight: 800, display: "inline-flex", alignItems: "center", justifyContent: "center" }}>{on ? "✓" : ""}</span>;
  return (
    <div className="jp mb-3 px-3 py-2.5 space-y-2" style={{ borderRadius: 14, border: "2px solid #b08a3e", background: phase === "after" ? "linear-gradient(135deg, #eef3e6, #fdfbf5)" : "linear-gradient(135deg, #f6ead0, #fdfbf5)", boxShadow: "0 6px 18px rgba(34,51,92,0.12)" }}>
      <div>
        <div style={{ fontFamily: "'Shippori Mincho B1', serif", fontWeight: 900, fontSize: 17, color: "var(--ink)" }}>{phase === "after" ? "🌸" : "✒"} {head}</div>
        <div className="text-[11px]" style={{ color: "var(--ink-soft)" }}>{sub}</div>
      </div>
      {phase !== "after" && (<>
        {phase === "eve" && (
          <div className="text-[11px]" style={{ color: "var(--ink)" }}>
            <div style={{ fontWeight: 800 }}>今日やらないこと</div>
            {EXAM_DONT.map((t) => <div key={t}>・{t}</div>)}
          </div>
        )}
        <div>
          <div className="text-[11px] mb-0.5" style={{ fontWeight: 800, color: "var(--ink)" }}>持ち物（{bring.filter((t) => chk[t]).length}/{bring.length}）</div>
          <div className="grid gap-1 sm:grid-cols-2">
            {bring.map((t) => <button key={t} onClick={() => actions.examDaySet(key, { chk: { ...chk, [t]: !chk[t] } })} className="flex items-center gap-1.5 text-left text-[11px] px-1.5 py-1" style={{ background: "var(--paper)", border: "1px solid var(--rule-soft)", borderRadius: 6, color: chk[t] ? "var(--ink-mute)" : "var(--ink)", textDecoration: chk[t] ? "line-through" : "none", cursor: "pointer" }}>{box(chk[t])}{t}</button>)}
          </div>
          <button onClick={() => { const t = prompt("持ち物を足す（例：目薬）"); if (t && t.trim()) actions.examDaySet(key, { extra: [...(rec.extra || []), t.trim()] }); }} className="text-[10px] mt-1" style={{ background: "none", border: "none", color: "var(--sky-deep)", cursor: "pointer" }}>＋ 持ち物を足す</button>
          <div className="text-[9px]" style={{ color: "var(--ink-mute)" }}>持ち込めるものは、受験案内でかならず確かめてください。</div>
        </div>
        {weak.length > 0 && <button onClick={startWeak} className="btn-primary w-full py-2 text-xs">{phase === "day" ? "最終確認：苦手のトップ" : "軽く確認：苦手のトップ"}{weak.length}問（答えを見て思い出すだけでOK）</button>}
      </>)}
      {phase === "after" && (rec.after ? (
        <div className="text-[12px]" style={{ color: "#4f7a3a", fontWeight: 800 }}>記録しました。今日はゆっくり休んでください。{rec.after.score ? `（自己採点 ${rec.after.score}）` : ""}</div>
      ) : (
        <div className="space-y-1.5">
          <input className="rpg-input text-xs" value={score} onChange={(e) => setScore(e.target.value)} placeholder="自己採点（例：択一17問・記述35点／法規10問・無線工学9問）" />
          <div className="flex gap-1.5 flex-wrap">{EXAM_FEELS.map(([id, label]) => <button key={id} onClick={() => setFeel(id)} className="text-[12px] px-2.5 py-0.5" style={{ borderRadius: 999, border: `1px solid ${feel === id ? "var(--gold)" : "var(--rule-soft)"}`, background: feel === id ? "var(--cream)" : "var(--paper)", color: "var(--ink)", fontWeight: feel === id ? 800 : 500, cursor: "pointer" }}>{label}</button>)}</div>
          <input className="rpg-input text-xs" value={note} onChange={(e) => setNote(e.target.value)} placeholder="ひとこと（できたこと・次に活かすこと）" />
          <button onClick={() => actions.examDayAfter(key, q, { score: score.trim(), feel, note: note.trim() })} className="btn-primary w-full py-2 text-xs">記録して、おつかれさまを聞く</button>
        </div>
      ))}
    </div>
  );
}
// 連続学習のお守り：休息のランタン（RPG_CONSUMABLES の restTicket）を街の欄で2つまで買える
const CHARM_MAX = 2;
const CHARM_PRICE = 400;
// 資格を取ったときの記念の建物（取得済みの資格の数だけ。2026年10月23日）
const MONUMENT_XP = 300, MONUMENT_GOLD = 500;
function monumentOf(q) {
  const w = worldOfQual(q);
  return w.id !== "home" ? { icon: w.icon, name: `${q.name}の記念塔` } : { icon: "🏛", name: `${q.name}の記念碑` };
}
// 街の絵の上の建物の印の場所（絵の上の%。下の文字の帯にかからない高さ）
const TOWN_SPOTS = { library: [20, 46], survey: [74, 50], inn: [10, 62], school: [36, 36], clock: [52, 28], market: [62, 60], smithy: [28, 62], castle: [46, 14] };
const MONUMENT_SPOTS = [[88, 30], [82, 16], [92, 46], [70, 22], [12, 30]];
// 街に住む仲間（加入した仲間の家の場所。絵の上の%）とおみやげ
const ALLY_TOWN_SPOTS = { rine: [27, 52], kai: [80, 60], mira: [56, 58], kaito: [42, 47], serena: [16, 40], raven: [60, 38], lilia: [34, 26], ezra: [68, 46], fin: [90, 62], mirei: [6, 50], claude: [48, 60] };
const ALLY_HOMES = { rine: "図書館の近く", kai: "測量所の近く", mira: "市場の近く", kaito: "学舎の寮", serena: "宿屋の2階", raven: "時計台の下", lilia: "広場の礼拝堂", ezra: "測量所の隣", fin: "森のそばの小屋", mirei: "鍛冶屋の裏の工房", claude: "歯車の工房" };
const ALLY_GIFT = { gold: 15, bond: 2, xp: 5 };
const allyTownLine = (a) => { const xs = [a.cheer, ...((a.intro || []).slice(-1))].filter(Boolean); return xs.length ? xs[hashStr(todayStr() + a.id) % xs.length] : "今日もよろしくお願いします！"; };
// 建物のレベル（Lv1〜3）：Lv2は効果1.5倍・Lv3は2倍。強くするのに、ゴールド（2倍・4倍）と星霊石、街の段階が要る
const BUILD_LV_MAX = 3;
const BUILD_LV_MULT = [1, 1, 1.5, 2];
const buildFx = (b, lv) => Object.fromEntries(Object.entries(b.fx).map(([k, v]) => [k, Math.round(v * BUILD_LV_MULT[lv] * 10) / 10]));
const buildUpCost = (b, lv) => ({ gold: b.gold * (lv === 2 ? 2 : 4), mats: { ...b.mats, "m-star": ((b.mats || {})["m-star"] || 0) + (lv - 1) }, stage: Math.min(TOWN_STAGES.length - 1, b.stage + (lv === 2 ? 2 : 4)) });
// その日の勉強の数え（街の依頼に使う）：計算・参考書は rpg.townDay、回答は問題の回答日 ah、時間は studyLog
const tdBump = (x, key, n = 1) => { const t = x.townDay && x.townDay.d === todayStr() ? x.townDay : { d: todayStr(), c: {} }; return { ...x, townDay: { ...t, c: { ...t.c, [key]: (t.c[key] || 0) + n } } }; };
function townToday(state) {
  const r = normRpg(state.rpg);
  const today = todayStr(), code = ymdCode(today);
  const sc = studyScope(state);
  let ans = 0, ok = 0, sure = 0, dueLeft = 0;
  state.questionBanks.forEach((b) => (b.questions || []).forEach((q) => {
    (q.ah || []).forEach((h) => { const t = String(h); if (!t.startsWith(code)) return; ans++; const m = t.slice(-1); if (m === "s" || m === "u") ok++; if (m === "s") sure++; });
    if (sc.inScope(b) && !q.excluded && q.sr_nextReview && q.sr_nextReview <= today) dueLeft++;
  }));
  const min = state.studyLog.filter((l) => l.date === today).reduce((t, l) => t + (Number(l.minutes) || 0), 0);
  const c = r.townDay && r.townDay.d === today ? r.townDay.c : {};
  return { ans, ok, sure, min, calc: c.calc || 0, sanko: c.sanko || 0, due0: ans > 0 && dueLeft === 0 ? 1 : 0 };
}
// 街の住人からの依頼：建物を建てるほど、頼みに来る人が増える。毎日3つ（日付で選ぶ）
const TOWN_REQS = [
  { id: "ans20", who: null, icon: "🧑‍🌾", name: "広場の農夫", text: "問題に20問答える", key: "ans", n: 20 },
  { id: "ok15", who: null, icon: "👵", name: "井戸ばたのおばあさん", text: "15問正解する", key: "ok", n: 15 },
  { id: "min30", who: null, icon: "🧒", name: "村の子ども", text: "30分 勉強する（学習タイマー・時間の記録）", key: "min", n: 30 },
  { id: "sanko1", who: "library", icon: "📚", name: "図書館の司書", text: "参考書の章を1つ読む", key: "sanko", n: 1 },
  { id: "calc5", who: "survey", icon: "📐", name: "測量所の親方", text: "計算の問題を5問解く", key: "calc", n: 5 },
  { id: "sure10", who: "inn", icon: "🛏", name: "宿屋のおかみ", text: "◎（自信あり）で10問正解する", key: "sure", n: 10 },
  { id: "ans50", who: "school", icon: "🏫", name: "学舎の先生", text: "問題に50問答える", key: "ans", n: 50 },
  { id: "min60", who: "clock", icon: "🕰", name: "時計台の番人", text: "60分 勉強する", key: "min", n: 60 },
  { id: "due0", who: "market", icon: "🏪", name: "市場の商人", text: "今日の復習を全部終える", key: "due0", n: 1 },
  { id: "ok40", who: "smithy", icon: "⚒", name: "鍛冶屋の職人", text: "40問正解する", key: "ok", n: 40 },
  { id: "ans100", who: "castle", icon: "🏰", name: "王城の大臣", text: "問題に100問答える", key: "ans", n: 100 },
];
const TOWN_REQ_XP = 40, TOWN_REQ_GOLD = 40, TOWN_REQ_BONUS_XP = 60; // 3つ全部で、さらに街の経験値と星霊石
function townReqsToday(state) {
  const built = ((normRpg(state.rpg).town || {}).built) || {};
  const d = todayStr();
  return TOWN_REQS.filter((q) => !q.who || built[q.who]).sort((a, b) => hashStr(d + a.id) - hashStr(d + b.id)).slice(0, 3);
}
function TownRequests({ state, actions }) {
  const r = normRpg(state.rpg);
  const reqs = townReqsToday(state);
  const now = townToday(state);
  const rec = r.townReq && r.townReq.d === todayStr() ? r.townReq : { got: [], bonus: false };
  const allGot = reqs.every((q) => rec.got.includes(q.id));
  return (
    <div className="space-y-1">
      <div className="flex items-baseline gap-2"><span className="text-[12px]" style={{ fontWeight: 800, color: "var(--ink)" }}>📜 街の依頼（今日）</span><span className="text-[10px]" style={{ color: "var(--ink-mute)" }}>1つ 街の経験値+{TOWN_REQ_XP}・{TOWN_REQ_GOLD}G、3つ全部で星霊石。建物を建てると依頼の顔ぶれが増えます</span></div>
      {reqs.map((q) => {
        const v = Math.min(q.n, now[q.key] || 0), done = v >= q.n, got = rec.got.includes(q.id);
        return (
          <div key={q.id} className="flex items-center gap-2 px-2 py-1" style={{ borderRadius: 8, border: `1px solid ${got ? "#6d8454" : done ? "var(--gold)" : "var(--rule-soft)"}`, background: got ? "rgba(109,132,84,0.1)" : "var(--paper)" }}>
            <span style={{ fontSize: 18 }} aria-hidden="true">{q.icon}</span>
            <span className="flex-1 min-w-0">
              <span className="block text-[12px]" style={{ fontWeight: 700, color: "var(--ink)" }}>{q.text}</span>
              <span className="block text-[10px]" style={{ color: "var(--ink-mute)" }}>{q.name}より　{q.key === "due0" ? (done ? "完了" : "まだ") : `${v} / ${q.n}`}</span>
            </span>
            {got ? <span className="text-[10px]" style={{ color: "#4f7a3a", fontWeight: 800 }}>✓ 受け取り済み</span>
              : <button disabled={!done} onClick={() => actions.townReq(q.id, reqs.map((x) => x.id))} className="btn-primary text-[10px] px-2 py-0.5" style={{ opacity: done ? 1 : 0.45 }}>受け取る</button>}
          </div>
        );
      })}
      {allGot && <div className="text-[11px] text-center" style={{ color: "#4f7a3a", fontWeight: 800 }}>今日の依頼は全部こなしました！ 街のみんなが喜んでいます</div>}
    </div>
  );
}
function TownImage({ stage, height = 220 }) {
  const [bad, setBad] = useState(false);
  useEffect(() => { setBad(false); }, [stage]);
  if (bad) return (
    <div role="img" aria-label={`はじまりの${TOWN_STAGES[stage].name}（仮の絵）`} style={{ height, backgroundImage: `url(${ART_URL}townmap.webp)`, backgroundSize: `${300 - stage * 18}% auto`, backgroundPosition: "50% 30%", filter: stage < 2 ? "sepia(0.5) saturate(0.8)" : "none", position: "relative" }}>
      <span className="jp" style={{ position: "absolute", right: 6, bottom: 4, fontSize: 9, color: "#fdfbf5", background: "rgba(20,28,50,0.55)", padding: "1px 6px", borderRadius: 999 }}>この姿の絵は準備中（仮の絵）</span>
    </div>
  );
  // 段階の絵（16:9）は横長のまま、上下を少しだけ切って見せる（下の文字の帯と重ならないよう、少し下寄せ）
  return <img src={townArt(stage)} alt={`はじまりの${TOWN_STAGES[stage].name}`} onError={() => setBad(true)} style={{ display: "block", width: "100%", aspectRatio: "16 / 8", maxHeight: 380, objectFit: "cover", objectPosition: "center 55%" }} />;
}
// ── 資格の本棚（2026年11月24日。ホームのカード）──────────────────────────
// 取った資格を本のように並べる。アプリで「取得済み」にした資格（qualifications の acquired）と、
// アプリの外で取った資格（state.qualShelf.items = [{id, name, date, memo, img, color}]）。
// アプリの資格の写真・ひとことは state.qualShelf.meta[資格id] = {img, memo}。写真は問題の画像と同じ userdata/{uid}/images に圧縮して入れる
// 資格の本の絵（2026年11月24日。利用者の「資格の本棚」フォルダの12資格の表紙・背表紙 → public/art/shelf/{key}-spine.webp・-cover.webp）
// 名前で合わせる（技術士補を技術士より先に）。絵のない資格は今までどおり色の背表紙
const SHELF_ART = [
  { key: "chosashi", name: "土地家屋調査士", re: /土地家屋調査士/ },
  { key: "rikutoku2", name: "第二級陸上特殊無線技士", re: /[二2２]級陸上特殊無線|二陸特/ },
  { key: "ama4", name: "第四級アマチュア無線技士", re: /[四4４]級アマチュア無線|[4４四]アマ/ },
  { key: "gyosei", name: "行政書士", re: /行政書士/ },
  { key: "takken", name: "宅地建物取引士", re: /宅地建物取引|宅建/ },
  { key: "gishiho", name: "技術士補", re: /技術士補/ },
  { key: "gishi", name: "技術士", re: /技術士(?!補)/ },
  { key: "kenchiku2", name: "２級建築士", re: /[二2２]級建築士/ },
  { key: "kenchiku1", name: "１級建築士", re: /[一1１]級建築士/ },
  { key: "doboku2", name: "２級土木施工管理技士", re: /[二2２]級土木施工管理/ },
  { key: "doboku1", name: "１級土木施工管理技士", re: /[一1１]級土木施工管理/ },
  { key: "shiho", name: "司法書士", re: /司法書士/ },
  { key: "sokuryo", name: "測量士", re: /測量士(?!補)/ },
];
// 本棚の絵（public/art/shelf/bookshelf.webp、900×971）の3つの段。絵の上の%：left・width＝棚の内側、top・h＝本を立てる場所（床から上へ）
const SHELF_ROWS = [{ top: 17.7, h: 18.3 }, { top: 43.0, h: 17.7 }, { top: 68.3, h: 17.2 }];
const SHELF_IN = { left: 11.2, width: 77.6 };
const SHELF_ROW_CAP = 19; // 1段に立てる本の数（背表紙の幅から）
const shelfArtOf = (name) => SHELF_ART.find((a) => a.re.test(String(name || ""))) || null;
const shelfArtUrl = (a, kind) => `${ART_URL}shelf/${a.key}-${kind}.webp`;
function shelfBooks(state) {
  const sh = state.qualShelf || {};
  const meta = sh.meta || {};
  const app = (state.qualifications || []).filter((q) => q.acquired).map((q) => {
    const logs = (state.studyLog || []).filter((l) => l.qualId === q.id);
    const dates = logs.map((l) => l.date).filter(Boolean).sort();
    const banks = (state.questionBanks || []).filter((b) => b.qualId === q.id);
    let solved = 0;
    banks.forEach((b) => (b.questions || []).forEach((x) => { if ((x.correct || 0) + (x.wrong || 0) > 0) solved++; }));
    const at = q.acquiredAt ? localDateStr(new Date(q.acquiredAt)) : "";
    return { key: "q:" + q.id, src: "app", id: q.id, name: q.name, date: at, color: q.color || QUAL_COLORS[0],
      min: logs.reduce((a, l) => a + (Number(l.minutes) || 0), 0), from: dates[0] || "", banks: banks.length, solved,
      icon: worldOfQual(q).icon || "📜", img: (meta[q.id] || {}).img || null, memo: (meta[q.id] || {}).memo || "" };
  });
  const ext = (sh.items || []).map((x) => ({ key: "x:" + x.id, src: "ext", id: x.id, name: x.name, date: x.date || "", color: x.color || QUAL_COLORS[1], icon: "📜", img: x.img || null, memo: x.memo || "" }));
  // 取った日の古い順（日付のないものは最後）。絵のある資格は art
  return [...app, ...ext].map((b) => ({ ...b, art: shelfArtOf(b.name) })).sort((a, b) => (a.date || "9999") < (b.date || "9999") ? -1 : (a.date || "9999") > (b.date || "9999") ? 1 : 0);
}
const shelfDate = (d) => (d ? d.replace(/-/g, "/") : "日付なし");
// 本の背表紙：段の高さいっぱいに立てる（絵のある資格は背表紙の絵、無い資格は色の背表紙に縦書きの名前）
function ShelfSpine({ b, onOpen }) {
  const hv = hashStr(b.key);
  if (b.art) return (
    <button onClick={() => onOpen(b.key)} title={`${b.name}（${shelfDate(b.date)}）`} className="flex-shrink-0 relative"
      style={{ height: "100%", aspectRatio: "82 / 440", padding: 0, border: "none", background: "none", cursor: "pointer", filter: "drop-shadow(1px 1px 1.5px rgba(0,0,0,0.45))" }}>
      <img src={shelfArtUrl(b.art, "spine")} alt={b.name} draggable={false} style={{ height: "100%", width: "100%", display: "block" }} />
      {b.src === "app" && <span style={{ position: "absolute", left: "50%", top: "-14%", transform: "translateX(-50%)", fontSize: 9, lineHeight: 1, color: "#f2c14e", textShadow: "0 1px 2px rgba(0,0,0,0.7)" }}>★</span>}
    </button>
  );
  return (
    <button onClick={() => onOpen(b.key)} title={`${b.name}（${shelfDate(b.date)}）`} className="flex-shrink-0 relative flex flex-col items-center justify-between overflow-hidden"
      style={{ height: `${88 + (hv % 3) * 6}%`, aspectRatio: "84 / 440", padding: "3px 0", border: "none", borderRadius: "2px 2px 1px 1px", cursor: "pointer", color: "#fffdf6",
        background: `linear-gradient(90deg, rgba(0,0,0,0.25), rgba(255,255,255,0.14) 20%, rgba(0,0,0,0) 45%, rgba(0,0,0,0.2)), ${b.color}`, boxShadow: "1px 1px 1.5px rgba(0,0,0,0.4)" }}>
      <span style={{ width: "70%", height: 2, background: "rgba(255,236,180,0.85)", flexShrink: 0 }} />
      <span className="jp" style={{ writingMode: "vertical-rl", fontSize: "clamp(7px, 1.6vw, 11px)", fontWeight: 700, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis", minHeight: 0, flex: 1, lineHeight: 1, textShadow: "0 1px 1px rgba(0,0,0,0.4)" }}>{b.name}</span>
      {b.src === "app" && <span style={{ fontSize: 8, lineHeight: 1, color: "#f2c14e", flexShrink: 0 }}>★</span>}
    </button>
  );
}
// コレクション：絵のある12資格のうち、本棚に並んだもの
const shelfGot = (books) => new Set(books.filter((b) => b.art).map((b) => b.art.key));
function QualShelf({ state, onUpdate }) {
  const books = shelfBooks(state);
  const got = shelfGot(books);
  // 1段に並べる数：少ないうちは上の段から5冊ずつ、多くなったら3段に均等に（1段は最大 SHELF_ROW_CAP）
  const per = Math.min(SHELF_ROW_CAP, Math.max(5, Math.ceil(books.length / SHELF_ROWS.length)));
  const [open, setOpen] = useState(null); // null＝閉じている、"all"＝本棚の全体、"q:…"／"x:…"＝その本
  return (
    <div className="mb-4 p-3" style={{ background: "var(--paper)", border: "1px solid var(--rule-soft)", borderRadius: 12 }}>
      <div className="flex items-center justify-between gap-2 mb-2">
        <div className="jp" style={{ fontWeight: 800, color: "var(--ink)" }}>📚 資格の本棚 <span className="text-[11px]" style={{ color: "var(--ink-mute)", fontWeight: 600 }}>{books.length ? `${books.length}冊` : ""}</span><span className="text-[10px] ml-2 px-1.5 inline-block" style={{ borderRadius: 999, background: "rgba(176,138,62,0.15)", color: "#8a6a2a", fontWeight: 700, whiteSpace: "nowrap" }}>コレクション {got.size} / {SHELF_ART.length}</span></div>
        <button onClick={() => setOpen("all")} className="btn-ghost px-2 py-0.5 text-[11px] flex-shrink-0" style={{ whiteSpace: "nowrap" }}>{books.length ? "本棚をひらく" : "＋ 資格を加える"}</button>
      </div>
      <div className="relative mx-auto" style={{ width: "100%", maxWidth: 520, aspectRatio: "900 / 971", backgroundImage: `url(${ART_URL}shelf/bookshelf.webp)`, backgroundSize: "100% 100%", filter: "drop-shadow(0 4px 8px rgba(40,24,8,0.25))" }}>
        {SHELF_ROWS.map((r, ri) => { const row = books.slice(ri * per, (ri + 1) * per); return (
          <div key={ri} className="flex items-end" style={{ position: "absolute", left: `${SHELF_IN.left}%`, width: `${SHELF_IN.width}%`, top: `${r.top}%`, height: `${r.h}%`, gap: "0.4%" }}>
            {row.map((b) => <ShelfSpine key={b.key} b={b} onOpen={setOpen} />)}
          </div>
        ); })}
        {books.length === 0 && <div className="jp text-[11px] text-center px-2 py-1.5" style={{ position: "absolute", left: "14%", right: "14%", top: "47%", transform: "translateY(-50%)", color: "#fdfbf5", background: "rgba(40,24,8,0.55)", borderRadius: 8 }}>取った資格が、ここに本のように並びます。手帳の資格で「取得済み」にするか、前に取った資格を加えてください。</div>}
        {books.length > SHELF_ROWS.length * per && <button onClick={() => setOpen("all")} className="text-[10px] px-2" style={{ position: "absolute", right: "12%", bottom: "4%", borderRadius: 999, border: "none", background: "rgba(40,24,8,0.7)", color: "#fdfbf5", cursor: "pointer" }}>ほか {books.length - SHELF_ROWS.length * per}冊</button>}
      </div>
      {open && <QualShelfModal state={state} books={books} open={open} setOpen={setOpen} onUpdate={onUpdate} />}
    </div>
  );
}
function QualShelfModal({ state, books, open, setOpen, onUpdate }) {
  const ctx = useContext(QImageContext);
  const [adding, setAdding] = useState(false);
  const [form, setForm] = useState({ name: "", date: "", memo: "" });
  const [busy, setBusy] = useState("");
  const [msg, setMsg] = useState("");
  const [viewId, setViewId] = useState(null);
  const fileRef = useRef(null);
  const photoFor = useRef(null);
  const one = open !== "all" ? books.find((b) => b.key === open) : null;
  const list = one ? [one] : books;
  const got = shelfGot(books);
  // 本の情報を書きかえる（アプリの資格は meta、自分で加えた資格は items）
  const patch = (b, p) => onUpdate((sh) => b.src === "app"
    ? { ...sh, meta: { ...(sh.meta || {}), [b.id]: { ...((sh.meta || {})[b.id] || {}), ...p } } }
    : { ...sh, items: (sh.items || []).map((x) => (x.id === b.id ? { ...x, ...p } : x)) });
  const addBook = () => {
    const name = form.name.trim();
    if (!name) { setMsg("資格の名前を入れてください"); return; }
    const n = ((state.qualShelf || {}).items || []).length + (state.qualifications || []).length;
    onUpdate((sh) => ({ ...sh, items: [...(sh.items || []), { id: uid(), name, date: form.date || "", memo: form.memo.trim(), img: null, color: QUAL_COLORS[n % QUAL_COLORS.length] }] }));
    setForm({ name: "", date: "", memo: "" }); setAdding(false); setMsg(`📚「${name}」を本棚に加えました`);
  };
  const removeBook = (b) => {
    if (!confirm(`「${b.name}」を本棚から外しますか？`)) return;
    if (b.img && ctx) { qImageCol(ctx.uid).doc(b.img).delete().catch((e) => console.warn("Shelf image delete:", e)); qImageCache.delete(b.img); }
    onUpdate((sh) => ({ ...sh, items: (sh.items || []).filter((x) => x.id !== b.id) }));
    if (one) setOpen("all");
  };
  const pickPhoto = (b) => { photoFor.current = b; if (fileRef.current) fileRef.current.click(); };
  const addPhoto = async (files) => {
    const b = photoFor.current;
    const f = Array.from(files || []).find((x) => x && x.type && x.type.startsWith("image/"));
    if (!b || !f || !ctx) return;
    setBusy(b.key); setMsg("");
    try {
      const { data, w, h } = await compressImageFile(f);
      const id = uid();
      const write = qImageCol(ctx.uid).doc(id).set({ data, w, h, createdAt: new Date().toISOString(), shelf: b.key });
      await Promise.race([write, new Promise((r) => setTimeout(r, 8000))]);
      qImageCache.set(id, data);
      if (b.img) { qImageCol(ctx.uid).doc(b.img).delete().catch(() => {}); qImageCache.delete(b.img); }
      patch(b, { img: id });
      setMsg("🖼 写真を付けました");
    } catch (e) { setMsg("写真を付けられませんでした：" + e.message); }
    setBusy("");
  };
  const removePhoto = (id) => {
    const b = books.find((x) => x.img === id);
    if (!b || !confirm("この写真を外して削除しますか？")) return;
    patch(b, { img: null });
    if (ctx) { qImageCol(ctx.uid).doc(id).delete().catch((e) => console.warn("Shelf image delete:", e)); qImageCache.delete(id); }
    setViewId(null);
  };
  const inp = { border: "1px solid var(--rule-soft)", background: "var(--paper)", color: "var(--ink)", borderRadius: 6 };
  return createPortal(
    <div onClick={() => setOpen(null)} style={{ position: "fixed", inset: 0, zIndex: 9000, background: "rgba(20,24,32,0.55)", display: "flex", alignItems: "flex-start", justifyContent: "center", overflowY: "auto", padding: "24px 12px" }}>
      <div onClick={(e) => e.stopPropagation()} className="w-full p-3 space-y-3" style={{ maxWidth: 560, background: "var(--paper)", border: "1px solid var(--rule)", borderRadius: 14, color: "var(--ink)" }}>
        <div className="flex items-center justify-between gap-2">
          <div className="jp" style={{ fontWeight: 800, fontSize: 16 }}>📚 資格の本棚{one ? "" : `（${books.length}冊）`}</div>
          <div className="flex gap-1">
            {one && <button onClick={() => setOpen("all")} className="btn-ghost px-2 py-0.5 text-[11px]">本棚の全体</button>}
            <button onClick={() => setOpen(null)} className="btn-ghost px-2 py-0.5 text-[11px]">✕ 閉じる</button>
          </div>
        </div>
        {!one && (
          // 資格のコレクション：取った資格は表紙の絵、まだの資格は影。まだの資格を押すと「前に取った資格」として加えられる
          <div className="p-2" style={{ border: "1px solid var(--rule-soft)", borderRadius: 10, background: "linear-gradient(180deg, rgba(120,84,40,0.10), rgba(120,84,40,0.03))" }}>
            <div className="flex items-baseline gap-2 mb-1.5"><span className="jp text-[13px]" style={{ fontWeight: 800 }}>📖 資格のコレクション</span><span className="text-[11px]" style={{ color: "var(--ink-soft)" }}>{got.size} / {SHELF_ART.length}</span><span className="flex-1" /><span className="text-[10px]" style={{ color: "var(--ink-mute)" }}>取得済みにすると本が届きます</span></div>
            <div className="grid grid-cols-4 sm:grid-cols-6 gap-1.5">
              {SHELF_ART.map((a) => { const has = got.has(a.key); const b = has ? books.find((x) => x.art && x.art.key === a.key) : null; return (
                <button key={a.key} onClick={() => { if (b) setOpen(b.key); else { setForm({ name: a.name, date: "", memo: "" }); setAdding(true); setMsg(""); } }} title={has ? a.name : `${a.name}（まだ）`}
                  className="flex flex-col items-center gap-0.5 p-0.5" style={{ border: "none", background: "none", cursor: "pointer" }}>
                  <img src={shelfArtUrl(a, "cover")} alt={a.name} loading="lazy" draggable={false} style={{ width: "100%", aspectRatio: "450 / 560", objectFit: "contain", filter: has ? "drop-shadow(0 2px 3px rgba(0,0,0,0.3))" : "grayscale(1) brightness(0.55) opacity(0.35)" }} />
                  <span className="jp text-[9px] leading-tight text-center" style={{ color: has ? "var(--ink)" : "var(--ink-mute)", fontWeight: has ? 700 : 400 }}>{has ? (b.src === "app" ? "★ " : "") : ""}{a.name}</span>
                </button>
              ); })}
            </div>
          </div>
        )}
        {!one && books.length > 0 && <p className="text-[11px]" style={{ color: "var(--ink-mute)" }}>取った日の古い順に並んでいます。★ はこのアプリで勉強して取った資格です。押すと、写真やひとことを付けられます。</p>}
        {!one && list.map((b) => (
          // 本棚の全体：1冊を1行で。押すとその本（書きかえはそこで）
          <div key={b.key} role="button" tabIndex={0} onClick={() => setOpen(b.key)} onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); setOpen(b.key); } }} className="w-full text-left flex items-center gap-3 p-2" style={{ border: "1px solid var(--rule-soft)", borderRadius: 10, background: "var(--cream)", cursor: "pointer", color: "var(--ink)" }}>
            {b.art ? <img src={shelfArtUrl(b.art, "cover")} alt="" className="flex-shrink-0" style={{ height: 48, width: "auto" }} /> : <span className="flex-shrink-0 self-stretch" style={{ width: 8, borderRadius: 3, background: b.color }} />}
            <span className="flex-1 min-w-0">
              <span className="jp block" style={{ fontWeight: 800, wordBreak: "break-all" }}>{b.src === "app" ? `★ ${b.icon} ` : "📜 "}{b.name}</span>
              <span className="block text-[11px]" style={{ color: "var(--ink-soft)" }}>{shelfDate(b.date)}{b.memo ? `・${b.memo}` : ""}</span>
            </span>
            {b.img && ctx && <span className="flex-shrink-0" style={{ pointerEvents: "none" }}><QImageThumb userId={ctx.uid} id={b.img} height={40} onOpen={() => {}} /></span>}
            <span className="flex-shrink-0 text-[12px]" style={{ color: "var(--ink-mute)" }}>›</span>
          </div>
        ))}
        {one && list.map((b) => (
          <div key={b.key} className="flex gap-3 p-2" style={{ border: "1px solid var(--rule-soft)", borderRadius: 10, background: "var(--cream)" }}>
            {b.art ? <img src={shelfArtUrl(b.art, "cover")} alt={b.name} className="flex-shrink-0 self-start" style={{ width: 96, height: "auto", filter: "drop-shadow(0 3px 4px rgba(0,0,0,0.3))" }} /> : <div className="flex-shrink-0" style={{ width: 10, borderRadius: 3, background: b.color }} />}
            <div className="flex-1 min-w-0 space-y-1">
              <div className="flex items-start justify-between gap-2">
                <div className="jp" style={{ fontWeight: 800, wordBreak: "break-all" }}>{b.src === "app" ? `${b.icon} ` : "📜 "}{b.name}</div>
                <span className="text-[10px] px-1.5 flex-shrink-0" style={{ borderRadius: 999, background: b.src === "app" ? "var(--gold)" : "var(--rule-soft)", color: b.src === "app" ? "#fffdf6" : "var(--ink-soft)" }}>{b.src === "app" ? "★ アプリで合格" : "登録した資格"}</span>
              </div>
              <div className="text-[11px]" style={{ color: "var(--ink-soft)" }}>
                取った日 {b.src === "ext"
                  ? <input type="date" value={b.date} onChange={(e) => patch(b, { date: e.target.value })} className="text-[11px] px-1" style={inp} />
                  : shelfDate(b.date)}
              </div>
              {b.src === "app" && (
                <div className="text-[11px]" style={{ color: "var(--ink-soft)" }}>
                  {b.min > 0 ? `勉強した時間 ${fmtMin(b.min)}${b.from ? `（${shelfDate(b.from)}から）` : ""}・` : ""}問題集 {b.banks}冊・解いた問題 {b.solved}問
                </div>
              )}
              {b.src === "ext" && <input value={b.name} onChange={(e) => patch(b, { name: e.target.value })} className="w-full text-[12px] px-2 py-1" style={inp} aria-label="資格の名前" />}
              <textarea defaultValue={b.memo} onBlur={(e) => { if (e.target.value !== b.memo) patch(b, { memo: e.target.value.trim() }); }} rows={2} placeholder="ひとこと（試験の思い出・合格番号など）" className="w-full text-[12px] px-2 py-1" style={inp} />
              <div className="flex items-center gap-2 flex-wrap">
                {b.img && ctx && <QImageThumb userId={ctx.uid} id={b.img} height={72} onOpen={setViewId} />}
                {ctx && <button disabled={!!busy} onClick={() => pickPhoto(b)} className="btn-ghost px-2 py-0.5 text-[11px]">{busy === b.key ? "保存中…" : b.img ? "写真を替える" : "＋ 合格証・免状の写真"}</button>}
                {b.src === "ext" && <button onClick={() => removeBook(b)} className="px-2 py-0.5 text-[11px] btn-danger">本棚から外す</button>}
              </div>
            </div>
          </div>
        ))}
        {!one && (adding ? (
          <div className="p-2 space-y-1.5" style={{ border: "1px dashed var(--rule)", borderRadius: 10 }}>
            <div className="jp text-[12px]" style={{ fontWeight: 700 }}>前に取った資格を加える</div>
            <input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="資格の名前（例：測量士補）" className="w-full text-[13px] px-2 py-1" style={inp} />
            <label className="text-[11px] flex items-center gap-2" style={{ color: "var(--ink-soft)" }}>取った日 <input type="date" value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })} className="text-[12px] px-1" style={inp} /></label>
            <input value={form.memo} onChange={(e) => setForm({ ...form, memo: e.target.value })} placeholder="ひとこと（なくてもよい）" className="w-full text-[12px] px-2 py-1" style={inp} />
            <div className="flex gap-2">
              <button onClick={addBook} className="btn-primary px-3 py-1 text-[12px]">本棚に加える</button>
              <button onClick={() => { setAdding(false); setMsg(""); }} className="btn-ghost px-3 py-1 text-[12px]">やめる</button>
            </div>
            <p className="text-[10px]" style={{ color: "var(--ink-mute)" }}>これから受ける資格は、手帳の「資格」で登録してください。合格して「取得済み」にすると、★ の本として自動で並びます。</p>
          </div>
        ) : <button onClick={() => { setAdding(true); setMsg(""); }} className="btn-ghost w-full py-1.5 text-[12px]">＋ 前に取った資格を加える</button>)}
        {msg && <div className="text-[11px]" style={{ color: "var(--ink-soft)" }}>{msg}</div>}
        <input ref={fileRef} type="file" accept="image/*" style={{ display: "none" }} onChange={(e) => { addPhoto(e.target.files); e.target.value = ""; }} />
        {viewId && <QImageViewer id={viewId} onClose={() => setViewId(null)} onDelete={removePhoto} />}
      </div>
    </div>,
    document.body
  );
}
function TownPanel({ state, actions, part }) {
  const [open0, setOpen] = useState(false);
  const full = !part;
  const open = part === "shed" || open0;
  const ts = townStatus(state);
  const r = normRpg(state.rpg);
  const T = r.town || {};
  const st = TOWN_STAGES[Math.min(ts.stage, (T.stage ?? ts.stage))] || TOWN_STAGES[ts.stage];
  const shownStage = Math.min(ts.stage, T.stage ?? ts.stage);
  const tax = townTax(state, ts);
  const taxed = T.taxDay === todayStr();
  const builtN = TOWN_BUILDINGS.filter((b) => ts.built[b.id]).length;
  const [tip, setTip] = useState(null); // 絵の上の印をタップしたときの説明
  const monuments = (state.qualifications || []).filter((q) => q.acquired);
  const blv = (T.lv || {});
  const gift = r.townGift && r.townGift.d === todayStr() ? r.townGift.got : [];
  const marks = [
    ...TOWN_BUILDINGS.filter((b) => ts.built[b.id]).map((b) => ({ id: b.id, icon: b.icon, at: TOWN_SPOTS[b.id] || [50, 40], title: `${b.name}${(blv[b.id] || 1) > 1 ? ` Lv${blv[b.id]}` : ""}`, sub: `効果：${(blv[b.id] || 1) > 1 ? fxText(buildFx(b, blv[b.id])) : b.fxText}`, lv: blv[b.id] || 1 })),
    ...alliesJoined(r).filter((a) => ALLY_TOWN_SPOTS[a.id]).map((a) => ({ id: `al-${a.id}`, ally: a, at: ALLY_TOWN_SPOTS[a.id], title: `${a.name}（${ALLY_HOMES[a.id] || "街"}に住んでいます）`, sub: `💬 ${allyTownLine(a)}`, gift: !gift.includes(a.id) })),
    ...monuments.slice(0, MONUMENT_SPOTS.length).map((q, i) => { const mo = monumentOf(q); return { id: `mo-${q.id}`, icon: mo.icon, at: MONUMENT_SPOTS[i], title: mo.name, sub: `${q.acquiredAt ? `${q.acquiredAt.slice(0, 4)}年${Number(q.acquiredAt.slice(5, 7))}月に合格。` : ""}資格を取った記念` }; }),
  ];
  const bar = (label, v, need) => (
    <div className="text-[10px]" style={{ color: "var(--ink-soft)" }}>
      <div className="flex"><span className="flex-1">{label}</span><span style={{ color: v >= need ? "#4f7a3a" : "var(--ink)", fontWeight: 800 }}>{v.toLocaleString()} / {need.toLocaleString()}</span></div>
      <div style={{ height: 6, borderRadius: 3, background: "var(--beige)", overflow: "hidden" }}><div style={{ width: `${Math.min(100, (v / Math.max(1, need)) * 100)}%`, height: "100%", background: v >= need ? "#6d8454" : "linear-gradient(90deg,#b08a3e,#f2c14e)" }} /></div>
    </div>
  );
  return (
    <div className={full ? "jp mb-3 overflow-hidden" : "jp"} style={full ? { borderRadius: 14, border: "1.5px solid #b08a3e", background: "var(--paper)", boxShadow: "0 6px 18px rgba(34,51,92,0.12)" } : {}}>
      {full && <div style={{ position: "relative" }}>
        <TownImage stage={shownStage} />
        {/* 建てた建物・記念の建物の印（タップで説明） */}
        {marks.map((m) => (
          <button key={m.id} onClick={() => setTip(tip === m.id ? null : m.id)} aria-label={m.title} title={m.title}
            style={{ position: "absolute", left: `${m.at[0]}%`, top: `${m.at[1]}%`, transform: "translate(-50%, -50%)", width: m.ally ? 32 : 30, height: m.ally ? 32 : 30, borderRadius: "50%", border: m.ally ? "2px solid #7fa3d8" : "2px solid #f2c14e", background: m.ally ? `#e9e4d6 url(${ART_URL}${m.ally.img}) ${m.ally.face[0]}% ${m.ally.face[1]}% / 300% auto no-repeat` : "rgba(253,251,245,0.92)", boxShadow: "0 2px 8px rgba(20,28,50,0.45)", fontSize: 15, lineHeight: 1, cursor: "pointer", padding: 0, zIndex: 2 }}>
            {m.ally ? "" : m.icon}
            {m.ally && m.gift && <span style={{ position: "absolute", right: -6, top: -6, fontSize: 12 }}>🎁</span>}
            {m.lv > 1 && <span style={{ position: "absolute", right: -8, bottom: -6, fontSize: 9, fontWeight: 900, color: "#fff", background: "#b08a3e", borderRadius: 999, padding: "0 4px" }}>Lv{m.lv}</span>}
          </button>
        ))}
        {tip && (() => { const m = marks.find((x) => x.id === tip); if (!m) return null; return (
          <div onClick={() => setTip(null)} className="text-[11px]" style={{ position: "absolute", left: `${Math.min(70, Math.max(2, m.at[0] - 14))}%`, top: `calc(${m.at[1]}% + 18px)`, zIndex: 3, maxWidth: 220, padding: "5px 9px", borderRadius: 8, background: "rgba(253,251,245,0.97)", border: "1px solid #b08a3e", boxShadow: "0 4px 14px rgba(20,28,50,0.3)", color: "var(--ink)", cursor: "pointer" }}>
            <b>{m.ally ? "" : `${m.icon} `}{m.title}</b><br /><span style={{ color: "var(--ink-soft)" }}>{m.sub}</span>
            {m.ally && m.gift && <><br /><button onClick={(e) => { e.stopPropagation(); actions.townGift(m.ally.id); setTip(null); }} className="btn-primary text-[10px] px-2 py-0.5 mt-1">🎁 おみやげを受け取る（{ALLY_GIFT.gold}G・絆+{ALLY_GIFT.bond}）</button></>}
          </div>
        ); })()}
        <div style={{ position: "absolute", left: 0, right: 0, bottom: 0, padding: "18px 12px 8px", background: "linear-gradient(0deg, rgba(20,28,50,0.8), rgba(20,28,50,0))", color: "#fdfbf5" }}>
          <div style={{ fontFamily: "'Shippori Mincho B1', serif", fontWeight: 900, fontSize: 18, letterSpacing: "0.06em" }}>🏘 はじまりの{st.name}<span className="text-[11px] ml-2" style={{ color: "#f1dfae" }}>第{shownStage + 1}段階 / {TOWN_STAGES.length}</span></div>
          <div className="text-[11px]" style={{ color: "#dfe8f6" }}>{st.text}</div>
        </div>
      </div>}
      <div className={full ? "px-3 py-2 space-y-2" : "space-y-2"}>
        {full && <><div className="flex items-baseline gap-2 flex-wrap">
          <span className="text-[13px]" style={{ fontWeight: 800, color: "var(--ink)" }}>街の経験値 {ts.xp.toLocaleString()}</span>
          <span className="text-[10px]" style={{ color: "var(--ink-mute)" }}>住人 {ts.pop.toLocaleString()}人（覚えた問題の数）</span>
          <span className="flex-1" />
          <span className="text-[10px]" style={{ color: "var(--ink-soft)" }}>建物 {builtN}/{TOWN_BUILDINGS.length}</span>
        </div>
        {ts.next ? (
          <div className="space-y-1">
            <div className="text-[11px]" style={{ color: "var(--ink)", fontWeight: 700 }}>次は「{ts.next.name}」へ：街の経験値がたまると発展します</div>
            {bar("街の経験値", ts.xp, ts.next.xp)}
            <div className="text-[10px]" style={{ color: "var(--ink-mute)" }}>問題に答える +1（正解は+2）・問題集を1周 +30・学習2分ごとに +1。{HERO_NAME}のレベル（戦いで上がる）とは別に育ちます。</div>
          </div>
        ) : <div className="text-[11px]" style={{ color: "#4f7a3a", fontWeight: 800 }}>王都まで育ちました！ ここまでの学びが、この都をつくりました。</div>}
        {monuments.length > 0 && <div className="text-[10px]" style={{ color: "var(--ink-soft)" }}>記念の建物：{monuments.map((q) => { const mo = monumentOf(q); return `${mo.icon} ${mo.name}`; }).join("　")}</div>}</>}
        {(full || part === "well") && featOn("townReq") && <TownRequests state={state} actions={actions} />}
        {(full || part === "shed") && <div className="flex items-center gap-2 flex-wrap text-[11px]" style={{ color: "var(--ink-soft)" }}>
          <span>🎫 休息のランタン <b style={{ color: "var(--ink)" }}>{r.consumables.restTicket || 0}</b> / {CHARM_MAX}</span>
          <span className="flex-1 text-[10px]" style={{ color: "var(--ink-mute)" }}>学習できなかった日があっても、自動で連続学習を守ります</span>
          <button disabled={(r.consumables.restTicket || 0) >= CHARM_MAX || r.gold < CHARM_PRICE} onClick={() => actions.buyCharm()} className="btn-ghost text-[10px] px-2 py-0.5" style={{ opacity: (r.consumables.restTicket || 0) >= CHARM_MAX || r.gold < CHARM_PRICE ? 0.45 : 1 }}>{CHARM_PRICE}Gで買う</button>
        </div>}
        {(full || part === "well") && <div className="flex items-center gap-2 flex-wrap">
          {taxed ? <span className="text-[11px]" style={{ color: "var(--ink-mute)" }}>💰 今日の税収は受け取りました</span>
            : <button onClick={() => actions.townTax(tax)} className="btn-primary text-[12px] px-3 py-1">💰 税収を受け取る　{tax.gold}G{tax.potion ? "・回復薬1" : ""}</button>}
          {!taxed && <span className="text-[10px]" style={{ color: "var(--ink-mute)" }}>{tax.studied ? "前の日の学習で満額" : "前の日は学習なし（3割）"}</span>}
          <span className="flex-1" />
          {full && <button onClick={() => setOpen(!open)} className="btn-ghost text-[11px] px-2 py-1">{open ? "▲ 建物をとじる" : "🏗 建物を見る・建てる"}</button>}
        </div>}
        {part === "shed" && <div className="text-[11px]" style={{ color: "var(--ink-soft)" }}>建物 {builtN}/{TOWN_BUILDINGS.length}　建てると、その効果がずっと続きます</div>}
        {open && (
          <div className="grid gap-1.5 md:grid-cols-2">
            {TOWN_BUILDINGS.map((b) => {
              const has = !!ts.built[b.id];
              const [ok, needText] = b.need(ts.cond);
              const stageOk = shownStage >= b.stage;
              const matsOk = Object.entries(b.mats).every(([k, v]) => ((r.materials || {})[k] || 0) >= v);
              const can = !has && stageOk && ok && r.gold >= b.gold && matsOk;
              const matText = Object.entries(b.mats).map(([k, v]) => `${(matById(k) || {}).name || k}×${v}`).join("・");
              return (
                <div key={b.id} className="px-2 py-1.5" style={{ borderRadius: 8, border: `1px solid ${has ? "#6d8454" : "var(--rule-soft)"}`, background: has ? "rgba(109,132,84,0.1)" : "var(--paper)", opacity: stageOk || has ? 1 : 0.6 }}>
                  <div className="flex items-center gap-1.5"><span style={{ fontSize: 18 }}>{b.icon}</span><span className="flex-1 text-[13px]" style={{ fontWeight: 800, color: "var(--ink)" }}>{b.name}</span>{has ? <span className="text-[10px]" style={{ color: "#4f7a3a", fontWeight: 800 }}>✓ 建設済み{(blv[b.id] || 1) > 1 ? `　Lv${blv[b.id]}` : ""}</span> : <button disabled={!can} onClick={() => actions.townBuild(b)} className="btn-primary text-[10px] px-2 py-0.5" style={{ opacity: can ? 1 : 0.45 }}>建てる</button>}</div>
                  <div className="text-[10px]" style={{ color: "var(--sky-deep)", fontWeight: 700 }}>効果：{has && (blv[b.id] || 1) > 1 ? fxText(buildFx(b, blv[b.id])) : b.fxText}</div>
                  {has && (blv[b.id] || 1) < BUILD_LV_MAX && (() => {
                    const nl = (blv[b.id] || 1) + 1, c = buildUpCost(b, nl);
                    const okU = shownStage >= c.stage && r.gold >= c.gold && Object.entries(c.mats).every(([k, v]) => ((r.materials || {})[k] || 0) >= v);
                    const mt = Object.entries(c.mats).map(([k, v]) => `${(matById(k) || {}).name || k}×${v}`).join("・");
                    return (
                      <div className="flex items-center gap-1.5 mt-0.5">
                        <span className="flex-1 text-[10px]" style={{ color: "var(--ink-mute)" }}>Lv{nl}へ：{fxText(buildFx(b, nl))}　／　{shownStage >= c.stage ? "" : `「${TOWN_STAGES[c.stage].name}」になると・`}{c.gold.toLocaleString()}G・{mt}</span>
                        <button disabled={!okU} onClick={() => actions.townUpgrade(b)} className="btn-ghost text-[10px] px-2 py-0.5" style={{ opacity: okU ? 1 : 0.45 }}>強くする</button>
                      </div>
                    );
                  })()}
                  {!has && <div className="text-[10px]" style={{ color: "var(--ink-mute)" }}>{!stageOk ? `「${TOWN_STAGES[b.stage].name}」になると建てられる` : <>{ok ? "✓" : "・"} {needText}　／　{b.gold.toLocaleString()}G{matText ? `・${matText}` : ""}</>}</div>}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
// ── 街の絵のホーム（2026年11月24日、試作）──────────────────────────
// ホームのカードを、街の絵の中の物にまとめる。物をタップすると、その中身を下からひらく（SceneSheet）。
// 場所は街の絵（public/art/town/stageN.webp、1400×788）の上の%。小屋・開拓地・集落の絵は、家・机・三脚・井戸・石・橋が同じ位置
// displaySettings.homeScene === false で、今までのカードの並び
const homeSceneOn = (state) => !(state.displaySettings && state.displaySettings.homeScene === false);
const HOME_SCENE_SPOTS = [
  { id: "house", icon: "📚", name: "資格の本棚", at: [48.5, 36] },
  { id: "desk", icon: "📖", name: "今日の学習", at: [40, 71] },
  { id: "tripod", icon: "🧭", name: "道しるべ", at: [25, 59] },
  { id: "tent", icon: "⛺", name: "仲間", at: [69, 44] },
  { id: "well", icon: "💰", name: "依頼・税収", at: [62.5, 71] },
  { id: "shed", icon: "🪵", name: "建物", at: [31, 39] },
  { id: "field", icon: "🌱", name: "資格の進捗", at: [12, 52] },
  { id: "stones", icon: "🎯", name: "目標", at: [19, 78] },
  { id: "bridge", icon: "🗺", name: "地図へ", at: [89, 50] },
];
// 絵の上の数の印：机＝今日の復習、井戸＝受け取れる依頼と税収、テント＝おみやげと試練を待つ仲間
function sceneBadges(state, dueN) {
  const r = normRpg(state.rpg);
  const T = r.town || {};
  let well = T.taxDay === todayStr() ? 0 : 1;
  if (featOn("townReq")) {
    const now = townToday(state);
    const rec = r.townReq && r.townReq.d === todayStr() ? r.townReq : { got: [] };
    well += townReqsToday(state).filter((q) => !rec.got.includes(q.id) && (now[q.key] || 0) >= q.n).length;
  }
  const gift = r.townGift && r.townGift.d === todayStr() ? r.townGift.got : [];
  const tent = alliesJoined(r).filter((a) => !gift.includes(a.id)).length + alliesReady(r).length;
  return { desk: dueN || 0, well, tent };
}
function TownScene({ state, dueN, onSpot, onToday, onCards, alert }) {
  const stage = townShownStage(state);
  const ts = townStatus(state);
  const st = TOWN_STAGES[stage];
  const badges = sceneBadges(state, dueN);
  const [bad, setBad] = useState(false);
  useEffect(() => { setBad(false); }, [stage]);
  const [vw, setVw] = useState(() => window.innerWidth);
  useEffect(() => { const f = () => setVw(window.innerWidth); window.addEventListener("resize", f); return () => window.removeEventListener("resize", f); }, []);
  const phone = vw < 640;
  const scRef = useRef(null);
  // スマホは絵を大きくして横に動かせる（はじめは家が真ん中）
  useEffect(() => { const el = scRef.current; if (el && phone) el.scrollLeft = Math.max(0, el.scrollWidth * 0.485 - el.clientWidth / 2); }, [phone]);
  return (
    <div className="jp mb-3 overflow-hidden" style={{ borderRadius: 14, border: "1.5px solid #b08a3e", background: "var(--paper)", boxShadow: "0 6px 18px rgba(34,51,92,0.12)" }}>
      <div ref={scRef} style={{ overflowX: phone ? "auto" : "hidden", overflowY: "hidden", WebkitOverflowScrolling: "touch" }}>
        <div style={{ position: "relative", width: phone ? 620 : "100%", aspectRatio: "1400 / 788" }}>
          <img src={bad ? `${ART_URL}townmap.webp` : townArt(stage)} onError={() => setBad(true)} alt={`はじまりの${st.name}`} draggable={false} style={{ position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "cover", display: "block" }} />
          {HOME_SCENE_SPOTS.map((s) => { const b = badges[s.id]; return (
            <button key={s.id} onClick={() => onSpot(s.id)} aria-label={s.name} title={s.name}
              style={{ position: "absolute", left: `${s.at[0]}%`, top: `${s.at[1]}%`, transform: "translate(-50%, -50%)", background: "none", border: "none", padding: 0, cursor: "pointer", display: "flex", flexDirection: "column", alignItems: "center", gap: 2, zIndex: 2 }}>
              <span style={{ position: "relative", width: 36, height: 36, borderRadius: "50%", background: "rgba(253,251,245,0.94)", border: "2px solid #f2c14e", boxShadow: "0 2px 8px rgba(20,28,50,0.45)", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 18, lineHeight: 1 }}>
                {s.icon}
                {b > 0 && <span style={{ position: "absolute", right: -8, top: -7, minWidth: 18, height: 18, padding: "0 4px", borderRadius: 999, background: "var(--brick)", color: "#fff", fontSize: 10, fontWeight: 800, display: "flex", alignItems: "center", justifyContent: "center" }}>{b}</span>}
              </span>
              <span style={{ fontSize: 10.5, fontWeight: 800, color: "#fdfbf5", background: "rgba(20,28,50,0.68)", padding: "1px 7px", borderRadius: 999, whiteSpace: "nowrap" }}>{s.name}</span>
            </button>
          ); })}
          {alert && (
            <button onClick={() => onSpot("exam")} style={{ position: "absolute", left: "50%", top: 10, transform: "translateX(-50%)", zIndex: 3, border: "2px solid #f2c14e", background: "linear-gradient(180deg, #b0413e, #8a2d2b)", color: "#fff", fontWeight: 800, fontSize: 12, padding: "4px 12px", borderRadius: 999, boxShadow: "0 3px 10px rgba(20,28,50,0.45)", cursor: "pointer", whiteSpace: "nowrap" }}>📣 {alert}</button>
          )}
        </div>
      </div>
      <div className="px-3 py-2 space-y-1.5">
        <div className="flex items-baseline gap-2 flex-wrap">
          <span style={{ fontFamily: "'Shippori Mincho B1', serif", fontWeight: 900, fontSize: 17, color: "var(--ink)", letterSpacing: "0.05em" }}>🏘 はじまりの{st.name}</span>
          <span className="text-[10px]" style={{ color: "var(--ink-mute)" }}>第{stage + 1}段階 / {TOWN_STAGES.length}</span>
          <span className="flex-1" />
          <span className="text-[10px]" style={{ color: "var(--ink-soft)" }}>街の経験値 {ts.xp.toLocaleString()}{ts.next ? ` / ${ts.next.xp.toLocaleString()}（次は「${ts.next.name}」）` : ""}</span>
        </div>
        {ts.next && <div style={{ height: 5, borderRadius: 3, background: "var(--beige)", overflow: "hidden" }}><div style={{ width: `${Math.min(100, (ts.xp / Math.max(1, ts.next.xp)) * 100)}%`, height: "100%", background: "linear-gradient(90deg,#b08a3e,#f2c14e)" }} /></div>}
        <button onClick={onToday} className="btn-primary w-full py-2 text-sm" style={{ fontWeight: 800 }}>▶ 今日の学習をはじめる{dueN ? `（復習 ${dueN}問）` : ""}</button>
        <div className="flex items-center text-[10px]" style={{ color: "var(--ink-mute)" }}>
          <span className="flex-1">絵の中の印をタップすると、中身がひらきます{phone ? "（絵は横に動かせます）" : ""}</span>
          <button onClick={onCards} style={{ background: "none", border: "none", color: "var(--ink-mute)", textDecoration: "underline", cursor: "pointer", fontSize: 10 }}>カードの並びで見る</button>
        </div>
      </div>
    </div>
  );
}
// 絵の物をタップしたときに、下からひらく窓
function SceneSheet({ title, icon, onClose, children }) {
  useEffect(() => { const f = (e) => { if (e.key === "Escape") onClose(); }; window.addEventListener("keydown", f); return () => window.removeEventListener("keydown", f); }, [onClose]);
  return createPortal(
    <div onClick={onClose} style={{ position: "fixed", inset: 0, zIndex: 8000, background: "rgba(20,28,50,0.45)", display: "flex", alignItems: "flex-end", justifyContent: "center" }}>
      <div onClick={(e) => e.stopPropagation()} className="jp" style={{ width: "100%", maxWidth: 780, maxHeight: "88vh", overflowY: "auto", background: "var(--cream)", borderRadius: "16px 16px 0 0", border: "1.5px solid #b08a3e", borderBottom: "none", boxShadow: "0 -8px 24px rgba(20,28,50,0.3)", padding: "0 12px calc(18px + env(safe-area-inset-bottom))" }}>
        <div className="flex items-center" style={{ position: "sticky", top: 0, zIndex: 5, background: "var(--cream)", padding: "10px 0 8px", marginBottom: 6, borderBottom: "1px solid var(--rule-soft)" }}>
          <span className="flex-1" style={{ fontWeight: 900, fontSize: 15, color: "var(--ink)" }}>{icon} {title}</span>
          <button onClick={onClose} className="btn-ghost text-xs px-2 py-1">✕ とじる</button>
        </div>
        {children}
      </div>
    </div>,
    document.body
  );
}
// テントの中：街に住む仲間（ひとことと1日1回のおみやげ）
function TentAllies({ state, actions }) {
  const r = normRpg(state.rpg);
  const gift = r.townGift && r.townGift.d === todayStr() ? r.townGift.got : [];
  const list = alliesJoined(r);
  if (!list.length) return <div className="text-[12px] px-2 py-3 text-center" style={{ color: "var(--ink-mute)" }}>まだ仲間はいません。ストーリーや試練の塔を進めると、仲間が加わります。</div>;
  return (
    <div className="grid gap-1.5 md:grid-cols-2">
      {list.map((a) => { const can = !gift.includes(a.id); return (
        <div key={a.id} className="flex items-center gap-2 px-2 py-1.5" style={{ borderRadius: 10, border: "1px solid var(--rule-soft)", background: "var(--paper)" }}>
          <span aria-hidden="true" style={{ flexShrink: 0, width: 40, height: 40, borderRadius: "50%", border: "2px solid #7fa3d8", background: a.img && a.face ? `#e9e4d6 url(${ART_URL}${a.img}) ${a.face[0]}% ${a.face[1]}% / 300% auto no-repeat` : "#e9e4d6" }} />
          <span className="flex-1 min-w-0">
            <span className="block text-[12px]" style={{ fontWeight: 800, color: "var(--ink)" }}>{a.name}<span className="text-[10px] ml-1" style={{ color: "var(--ink-mute)", fontWeight: 400 }}>{ALLY_HOMES[a.id] || "街"}に住んでいます</span></span>
            <span className="block text-[11px]" style={{ color: "var(--ink-soft)" }}>💬 {allyTownLine(a)}</span>
          </span>
          {can ? <button onClick={() => actions.townGift(a.id)} className="btn-primary text-[10px] px-2 py-0.5" style={{ flexShrink: 0 }}>🎁 おみやげ</button> : <span className="text-[10px]" style={{ color: "#4f7a3a", fontWeight: 800, flexShrink: 0 }}>✓ 受け取り済み</span>}
        </div>
      ); })}
      <div className="text-[10px] md:col-span-2" style={{ color: "var(--ink-mute)" }}>おみやげ：1日1回 {ALLY_GIFT.gold}G・絆+{ALLY_GIFT.bond}・街の経験値+{ALLY_GIFT.xp}</div>
    </div>
  );
}
// 学びの地図：絵の上の塔をタップすると、その画面へ。下に行き先の一覧（スマホでも押しやすいように）
// 街のいまの段階（演出の済んだ段階まで）
function townShownStage(state) {
  const ts = townStatus(state);
  const T = (normRpg(state.rpg).town) || {};
  return Math.min(ts.stage, T.stage ?? ts.stage);
}
function TownMap({ state, onGo, todayN, todayMin }) {
  const [hot, setHot] = useState(null);
  const [townBad, setTownBad] = useState(false);
  const tStage = townShownStage(state);
  // 画面の大きさに合わせて地図を大きく：PCは画面の高さいっぱいまで、スマホは大きくして横に動かせる
  const [vp, setVp] = useState(() => ({ w: window.innerWidth, h: window.innerHeight }));
  useEffect(() => { const f = () => setVp({ w: window.innerWidth, h: window.innerHeight }); window.addEventListener("resize", f); return () => window.removeEventListener("resize", f); }, []);
  const phone = vp.w < 640;
  const outerW = Math.max(280, Math.min(vp.w - 24, 1600));
  const mapW = Math.round(phone ? Math.max(outerW, Math.min(vp.h * 0.5 * 16 / 9, outerW * 2.2)) : Math.min(outerW, Math.max(640, (vp.h - 150) * 16 / 9)));
  const scrollRef = useRef(null);
  const wmap = curWorld(state).townmap; // 資格の世界の学びの地図（public/art。読み込めなければ王都の地図）
  const [mapBad, setMapBad] = useState(false);
  const mapUrl = wmap && !mapBad ? `${ART_URL}${wmap}` : `${ART_URL}townmap.webp`;
  useEffect(() => { // スマホははじまりの街が真ん中に来るように
    const el = scrollRef.current; const home = LEARN_TOWNS[0];
    if (el && mapW > outerW) el.scrollLeft = Math.max(0, mapW * (home.x + home.w / 2) / 100 - outerW / 2);
  }, [mapW, outerW]);
  const plans = scopedPlans(state).reduce((a, p) => a + planToday(p).pending.length, 0);
  const qual = mainQual(state);
  const badge = { laps: plans ? `今日のタスク ${plans}` : null, home: null };
  return (
    <div className="jp space-y-3">
      <div className="text-center">
        <div style={{ fontFamily: "'Shippori Mincho B1', serif", fontWeight: 900, fontSize: 20, color: "var(--ink)", letterSpacing: "0.08em" }}>学びの地図</div>
        <div className="text-[11px]" style={{ color: "var(--ink-soft)" }}>{qual ? `${qual.name}　` : ""}行きたい場所をタップしてください</div>
      </div>
      <div ref={scrollRef} style={{ width: outerW, marginLeft: `calc(50% - ${outerW / 2}px)`, overflowX: mapW > outerW ? "auto" : "visible", borderRadius: 14, WebkitOverflowScrolling: "touch" }}>
      <div className="relative overflow-hidden select-none" style={{ width: mapW, margin: "0 auto", borderRadius: 14, border: "1.5px solid #b08a3e", boxShadow: "inset 0 0 0 3px rgba(253,251,245,0.6), 0 8px 22px rgba(34,51,92,0.2)", aspectRatio: "16 / 9", background: "#bcd8f0" }}>
        <img src={mapUrl} onError={() => wmap && setMapBad(true)} alt="学びの地図（はじまりの街・周回の塔・計算の塔・修練の塔・図書の塔・冒険の塔）" className="w-full h-full" style={{ objectFit: "cover", display: "block" }} draggable={false} />
        {/* はじまりの街：中央の島に、いまの街の段階の絵（小屋〜王都）と看板 */}
        {!townBad && (
          <div aria-hidden="true" style={{ position: "absolute", left: "36%", top: "18%", width: "28%", height: "33%", pointerEvents: "none", WebkitMaskImage: "radial-gradient(ellipse at center, #000 50%, transparent 71%)", maskImage: "radial-gradient(ellipse at center, #000 50%, transparent 71%)" }}>
            <img src={townArt(tStage)} alt="" onError={() => setTownBad(true)} style={{ width: "100%", height: "100%", objectFit: "cover", objectPosition: "center 55%", display: "block" }} />
          </div>
        )}
        <div aria-hidden="true" style={{ position: "absolute", left: "50%", top: "48.5%", transform: "translate(-50%, -50%)", pointerEvents: "none", padding: `${Math.round(mapW * 0.004)}px ${Math.round(mapW * 0.016)}px`, borderRadius: Math.round(mapW * 0.008), border: "2px solid #b08a3e", background: "linear-gradient(180deg, #fdfbf5, #f1e4c4)", boxShadow: "0 2px 8px rgba(20,28,50,0.35)", color: "#22335c", fontFamily: "'Shippori Mincho B1', serif", fontWeight: 900, fontSize: Math.max(11, Math.round(mapW * 0.022)), whiteSpace: "nowrap", letterSpacing: "0.06em" }}>
          はじまりの{TOWN_STAGES[tStage].name}
        </div>
        {LEARN_TOWNS.map((t) => (
          <button key={t.id} onClick={() => onGo(t.tab)} onMouseEnter={() => setHot(t.id)} onMouseLeave={() => setHot(null)} aria-label={`${t.name}へ`} title={`${t.name}：${t.sub}`}
            style={{ position: "absolute", left: `${t.x}%`, top: `${t.y}%`, width: `${t.w}%`, height: `${t.h}%`, borderRadius: 18, border: hot === t.id ? "2px solid rgba(242,193,78,0.95)" : "2px solid transparent", background: hot === t.id ? "radial-gradient(ellipse, rgba(255,240,190,0.28), transparent 70%)" : "transparent", boxShadow: hot === t.id ? "0 0 18px rgba(242,193,78,0.7)" : "none", cursor: "pointer", transition: "all .15s" }}>
            {badge[t.id] && <span style={{ position: "absolute", right: 4, top: 4, fontSize: 10, fontWeight: 800, color: "#fff", background: "var(--brick)", borderRadius: 999, padding: "1px 7px", whiteSpace: "nowrap" }}>{badge[t.id]}</span>}
          </button>
        ))}
      </div>
      </div>
      {mapW > outerW && <div className="text-center text-[10px]" style={{ color: "var(--ink-mute)", marginTop: 4 }}>← 地図は横に動かせます →</div>}
      <TodayLink state={state} dueN={todayN} dueMin={todayMin} onGo={() => onGo("today")} />
      <div className="grid grid-cols-3 sm:grid-cols-6 gap-1.5">
        {LEARN_TOWNS.map((t) => (
          <button key={t.id} onClick={() => onGo(t.tab)} title={`${t.name}：${t.sub}`} className="relative flex flex-col overflow-hidden" style={{ borderRadius: 10, border: "1px solid #b08a3e", background: "var(--paper)", cursor: "pointer", color: "var(--ink)", padding: 0 }}>
            {/* 塔の外観の絵（public/art/towers/。はじまりの街は地図のその場所を寄せて） */}
            <span aria-hidden="true" style={{ display: "block", width: "100%", aspectRatio: "4 / 3", backgroundImage: TOWER_ART[t.id] ? `url(${ART_URL}towers/${TOWER_ART[t.id]})` : t.id === "home" ? `url(${townArt(tStage)}), url(${mapUrl})` : `url(${mapUrl})`, backgroundSize: TOWER_ART[t.id] ? "cover" : t.id === "home" ? "cover, 400% auto" : "400% auto", backgroundPosition: TOWER_ART[t.id] ? "center 0%" : t.id === "home" ? `center 55%, ${t.cx}% ${t.cy}%` : `${t.cx}% ${t.cy}%`, borderBottom: "1px solid #d6b56a" }} />
            <span className="block w-full text-center px-1 py-1 text-[11px]" style={{ fontWeight: 800, fontFamily: "'Shippori Mincho B1', serif", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{t.id === "home" ? `はじまりの${TOWN_STAGES[tStage].name}` : t.name}</span>
            {badge[t.id] && <span style={{ position: "absolute", right: 3, top: 3, fontSize: 9, fontWeight: 800, color: "#fff", background: "var(--brick)", borderRadius: 999, padding: "0 5px", whiteSpace: "nowrap" }}>{badge[t.id]}</span>}
          </button>
        ))}
      </div>
    </div>
  );
}
// 塔の画面の見出し：地図のその場所を寄せて見せ、「← 地図へ」でもどる
function TowerHead({ town, onMap, map, stage }) {
  if (!town) return null;
  const home = town.id === "home" && stage != null;
  const bg = home ? `url(${townArt(stage)}), url(${ART_URL}townmap.webp)` : map ? `url(${ART_URL}${map}), url(${ART_URL}townmap.webp)` : `url(${ART_URL}townmap.webp)`; // はじまりの街は街の段階の絵。資格の世界の地図（なければ下の王都の地図が見える）
  return (
    <div className="jp relative overflow-hidden mb-3 flex items-center" style={{ height: 58, borderRadius: 12, border: "1px solid #b08a3e", backgroundImage: `linear-gradient(90deg, rgba(253,251,245,0.95) 0%, rgba(253,251,245,0.75) 45%, rgba(253,251,245,0.1) 100%), ${bg}`, backgroundSize: home ? "cover, cover, 300% auto" : "cover, 300% auto, 300% auto", backgroundPosition: home ? `center, center 55%, ${town.cx}% ${town.cy}%` : `center, ${town.cx}% ${town.cy}%, ${town.cx}% ${town.cy}%` }}>
      <button onClick={onMap} className="ml-2 px-2.5 py-1 text-[11px]" style={{ borderRadius: 999, border: "1px solid var(--sky-deep)", background: "var(--paper)", color: "var(--sky-deep)", fontWeight: 800, cursor: "pointer", whiteSpace: "nowrap" }}>← 地図へ</button>
      <span className="ml-3" style={{ fontFamily: "'Shippori Mincho B1', serif", fontWeight: 900, fontSize: 18, color: "#22335c", letterSpacing: "0.08em" }}>{town.icon} {home ? `はじまりの${TOWN_STAGES[stage].name}` : town.name}</span>
    </div>
  );
}
// 復習にかかる時間の見積もり（2026年10月23日）：問題ごとの「答えを見るまでの秒数」（ts の中央値）＋答え合わせ5秒。
//   秒数の記録がない問題は、解いたことがあれば15秒・はじめてなら25秒
function estimateMinutes(state, items) {
  if (!items || !items.length) return 0;
  const qm = new Map();
  const qOf = (bankId, qId) => {
    if (!qm.has(bankId)) { const b = state.questionBanks.find((x) => x.id === bankId); qm.set(bankId, new Map(((b && b.questions) || []).map((q) => [q.id, q]))); }
    return qm.get(bankId).get(qId);
  };
  let sec = 0;
  items.forEach((it) => {
    const q = qOf(it.bankId, it.qId);
    const ts = ((q && q.ts) || []).filter((x) => x > 0).sort((a, b) => a - b);
    const think = ts.length ? Math.min(120, ts[Math.floor(ts.length / 2)]) : q && (q.correct || 0) + (q.wrong || 0) > 0 ? 15 : 25;
    sec += think + 5;
  });
  return Math.max(1, Math.round(sec / 60));
}
const fmtEst = (m) => (m >= 60 ? `約${Math.floor(m / 60)}時間${m % 60 ? `${m % 60}分` : ""}` : `約${m}分`);
// ホームの「今日の学習へ」：今日やること3つの進み具合と復習の数を見せて、今日タブへ（2026年10月22日）
function TodayLink({ state, dueN, dueMin, onGo }) {
  const r = normRpg(state.rpg);
  const items = rmShow(state) && r.today3 && r.today3.d === todayStr() ? r.today3.items : null;
  let done = 0;
  if (items) { const st = t3Status(state); done = items.filter((it) => t3Done(state, it, st)).length; }
  const all = items && done === items.length && !dueN;
  return (
    <button onClick={onGo} className="jp w-full mb-3 flex items-center gap-3 px-4 py-3 text-left" style={{ borderRadius: 12, background: all ? "rgba(109,132,84,0.12)" : "linear-gradient(90deg, #f6ead0, #fdfbf5)", border: `1.5px solid ${all ? "#6d8454" : "var(--sky-deep)"}`, cursor: "pointer" }}>
      <span style={{ fontSize: 26 }} aria-hidden="true">☀</span>
      <span className="flex-1 min-w-0">
        <span className="block text-[15px]" style={{ fontWeight: 800, color: "var(--ink)", fontFamily: "'Shippori Mincho B1', serif" }}>{all ? "今日の学習は全部できました" : "今日の学習をはじめる"}</span>
        <span className="block text-[11px]" style={{ color: "var(--ink-soft)" }}>{[items ? `今日やること ${done}/${items.length}` : rmShow(state) ? "今日やること3つ" : null, dueN ? `復習 ${dueN}問（${fmtEst(dueMin || 0)}）` : null, "すきま時間"].filter(Boolean).join("・")}は下の「今日」で</span>
      </span>
      <span style={{ color: "var(--sky-deep)", fontWeight: 900 }}>▶</span>
    </button>
  );
}
// マイ名言（手帳の「名言」）：好きなアニメ・漫画・本などのセリフを自分で登録し、ホームの吹き出しで偉人の名言とまぜて出す。
// state.myQuotes = [{id, t（セリフ）, by（作品名・人物）, say（ひとこと）}]。本人の学習記録にだけ保存（公開のコードには入れない）
// まとめて登録：1行に1つ「セリフ｜作品名・人物｜ひとこと」（｜ は | やタブでもよい。ひとことは省略可）。同じセリフはとばす
function parseQuoteLines(text, have) {
  const seen = new Set(have.map((x) => x.t));
  const out = [];
  String(text || "").split(/\r?\n/).forEach((line) => {
    const raw = line.trim();
    if (!raw || raw.startsWith("#")) return;
    const [t, by = "", say = ""] = raw.split(/\s*[｜|\t]\s*/);
    const tt = (t || "").replace(/^[「『]|[」』]$/g, "").trim();
    if (!tt || seen.has(tt)) return;
    seen.add(tt);
    out.push({ id: uid(), t: tt, by: by.trim(), say: say.trim() });
  });
  return out;
}
function MyQuotes({ state, onChange }) {
  const list = state.myQuotes || [];
  const [bulk, setBulk] = useState(null); // まとめて登録の欄（null＝閉じている）
  const [bulkMsg, setBulkMsg] = useState("");
  const addBulk = (text) => { const got = parseQuoteLines(text, list); if (got.length) onChange([...list, ...got]); setBulkMsg(got.length ? `${got.length}件を登録しました` : "登録できる行がありませんでした（同じセリフはとばします）"); setBulk(null); };
  const readFile = (file) => { if (!file) return; const fr = new FileReader(); fr.onload = () => addBulk(String(fr.result || "")); fr.readAsText(file, "utf-8"); };
  const [f, setF] = useState({ t: "", by: "", say: "" });
  const [edit, setEdit] = useState(null);
  const save = () => {
    if (!f.t.trim()) return;
    const q = { t: f.t.trim(), by: f.by.trim(), say: f.say.trim() };
    onChange(edit ? list.map((x) => (x.id === edit ? { ...x, ...q } : x)) : [...list, { id: uid(), ...q }]);
    setF({ t: "", by: "", say: "" }); setEdit(null);
  };
  const inp = { background: "var(--paper)", border: "1px solid var(--rule-soft)", borderRadius: 6, color: "var(--ink)" };
  return (
    <Box title={`マイ名言（${list.length}）`} icon={<Bookmark size={18} />}>
      <div className="jp space-y-2">
        <p className="text-[11px]" style={{ color: "var(--ink-soft)", lineHeight: 1.7 }}>好きなアニメ・漫画・本・映画などの心に残るセリフを登録すると、ホームの吹き出しで偉人の名言とまぜて出てきます。登録した言葉は、あなたの学習記録にだけ保存されます。</p>
        <textarea value={f.t} onChange={(e) => setF({ ...f, t: e.target.value })} placeholder="セリフ（例：あきらめない気持ちが、いちばんの武器だ）" rows={2} className="w-full px-2 py-1.5 text-sm" style={inp} />
        <div className="grid grid-cols-2 gap-1.5">
          <input value={f.by} onChange={(e) => setF({ ...f, by: e.target.value })} placeholder="作品名・キャラクター名" className="px-2 py-1.5 text-sm" style={inp} />
          <input value={f.say} onChange={(e) => setF({ ...f, say: e.target.value })} placeholder="ひとこと（なぜ好きか・どう生かすか）" className="px-2 py-1.5 text-sm" style={inp} />
        </div>
        <div className="flex gap-2">
          <button onClick={save} disabled={!f.t.trim()} className="btn-primary flex-1 py-1.5 text-xs">{edit ? "書きかえを保存" : "＋ 登録する"}</button>
          {edit && <button onClick={() => { setEdit(null); setF({ t: "", by: "", say: "" }); }} className="btn-ghost px-3 py-1.5 text-xs">やめる</button>}
        </div>
        {bulk === null ? (
          <div className="flex gap-2 flex-wrap items-center">
            <button onClick={() => { setBulk(""); setBulkMsg(""); }} className="btn-ghost px-3 py-1 text-[11px]">📋 まとめて貼り付けて登録</button>
            <label className="btn-ghost px-3 py-1 text-[11px]" style={{ cursor: "pointer" }}>📂 ファイル（.txt）から登録<input type="file" accept=".txt,text/plain" style={{ display: "none" }} onChange={(e) => { readFile(e.target.files && e.target.files[0]); e.target.value = ""; }} /></label>
            {bulkMsg && <span className="text-[11px]" style={{ color: "var(--sage)", fontWeight: 700 }}>{bulkMsg}</span>}
          </div>
        ) : (
          <div className="space-y-1.5 px-2 py-2" style={{ border: "1px dashed var(--gold)", borderRadius: 8 }}>
            <div className="text-[11px]" style={{ color: "var(--ink-soft)" }}>1行に1つ「セリフ｜作品名・人物｜ひとこと」の形で貼り付けてください（ひとことは省略できます。# で始まる行はとばします）。</div>
            <textarea value={bulk} onChange={(e) => setBulk(e.target.value)} rows={6} placeholder={"例：あきらめない気持ちが、いちばんの武器だ｜作品名・キャラクター名｜試験の前に読み返す"} className="w-full px-2 py-1.5 text-sm" style={inp} />
            <div className="flex gap-2"><button onClick={() => addBulk(bulk)} disabled={!bulk.trim()} className="btn-primary flex-1 py-1.5 text-xs">まとめて登録する</button><button onClick={() => setBulk(null)} className="btn-ghost px-3 py-1.5 text-xs">やめる</button></div>
          </div>
        )}
        {list.length === 0 && <p className="text-xs text-center py-2" style={{ color: "var(--ink-mute)" }}>まだ登録していません。</p>}
        {list.slice().reverse().map((x) => (
          <div key={x.id} className="px-2 py-1.5" style={{ background: "var(--paper)", border: "1px solid var(--rule-soft)", borderRadius: 8 }}>
            <div className="text-[13px]" style={{ color: "var(--ink)", fontWeight: 700, fontFamily: "'Shippori Mincho B1', serif" }}>「{x.t}」</div>
            {x.by && <div className="text-[11px] text-right" style={{ color: "var(--gold)", fontWeight: 700 }}>― {x.by}</div>}
            {x.say && <div className="text-[11px]" style={{ color: "var(--ink-soft)" }}>{x.say}</div>}
            <div className="flex justify-end gap-3 mt-1 text-[10px]">
              <button onClick={() => { setEdit(x.id); setF({ t: x.t, by: x.by || "", say: x.say || "" }); window.scrollTo({ top: 0, behavior: "smooth" }); }} style={{ background: "none", border: "none", color: "var(--sky-deep)", cursor: "pointer", textDecoration: "underline" }}>書きかえる</button>
              <button onClick={() => { if (confirm("この名言を消しますか？")) onChange(list.filter((y) => y.id !== x.id)); }} style={{ background: "none", border: "none", color: "var(--brick)", cursor: "pointer", textDecoration: "underline" }}>消す</button>
            </div>
          </div>
        ))}
      </div>
    </Box>
  );
}
// いちばん近い試験日までの日数（取得済みの資格は除く）
function daysToExam(state) {
  const qs = (state.qualifications || []).filter((q) => !q.acquired && q.examDate).sort((a, b) => (a.examDate < b.examDate ? -1 : 1));
  return qs[0] ? daysUntil(qs[0].examDate) : null;
}
// ── 記述式の道場（周回の部屋） ──
const KJ_MARKS = [["o", "○", 1], ["s", "△", 0.5], ["x", "✕", 0]];
const kjDraftKey = (id) => `sq-kj-draft-${id}`;
function readDraft(id) { try { return JSON.parse(localStorage.getItem(kjDraftKey(id)) || "null") || {}; } catch (e) { return {}; } }
function saveDraft(id, d) { try { localStorage.setItem(kjDraftKey(id), JSON.stringify(d)); } catch (e) { /* 無視 */ } }
function clearDraft(id) { try { localStorage.removeItem(kjDraftKey(id)); } catch (e) { /* 無視 */ } }
const KJ_PURPOSES = [...new Set(CHEAT_ROWS.map((r) => r.p.replace(/（.*?）/g, "")).concat(["土地分合筆登記", "土地地目変更・分合筆登記", "建物表題部変更・合併登記", "合体後の建物の表題登記及び合体前の建物の表題部の登記の抹消", "区分建物表題部変更登記"]))];

// 表示欄の記入（様式の形）
function HyojiGrid({ kind, value, onChange, disabled }) {
  const v = value || {};
  const cols = kind === "land" ? ["① 地番", "② 地目", "③ 地積 ㎡", "登記原因及びその日付"] : ["主である建物又は附属建物", "① 種類", "② 構造", "③ 床面積 ㎡", "登記原因及びその日付"];
  const rows = v.rows || Array.from({ length: 4 }, () => cols.map(() => ""));
  const set = (patch) => onChange({ ...v, rows, ...patch });
  const cell = { border: "1px solid var(--ink-soft)", padding: 0 };
  const inpS = { width: "100%", border: "none", background: "transparent", color: "var(--ink)", fontSize: 12, padding: "5px 4px", fontFamily: "inherit" };
  return (
    <div style={{ overflowX: "auto" }}>
      <table style={{ borderCollapse: "collapse", width: "100%", minWidth: kind === "land" ? 420 : 520, background: "var(--paper)" }}>
        <tbody>
          <tr><td style={{ ...cell, writingMode: "vertical-rl", textAlign: "center", fontSize: 11, width: 22, color: "var(--ink)", fontWeight: 700 }} rowSpan={rows.length + 3}>{kind === "land" ? "土地の表示" : "建物の表示"}</td><td style={{ ...cell, fontSize: 11, textAlign: "center", color: "var(--ink)", width: 64 }}>所在</td><td style={cell} colSpan={cols.length - 1}><input disabled={disabled} value={v.loc || ""} onChange={(e) => set({ loc: e.target.value })} style={inpS} /></td></tr>
          {kind === "bldg" && <tr><td style={{ ...cell, fontSize: 11, textAlign: "center", color: "var(--ink)" }}>家屋番号</td><td style={cell} colSpan={cols.length - 1}><input disabled={disabled} value={v.no || ""} onChange={(e) => set({ no: e.target.value })} style={inpS} /></td></tr>}
          <tr>{cols.map((c) => <td key={c} style={{ ...cell, fontSize: 10, textAlign: "center", color: "var(--ink)", padding: "3px 2px", fontWeight: 700 }}>{c}</td>)}</tr>
          {rows.map((r, i) => (
            <tr key={i}>{r.map((c, j) => <td key={j} style={cell}><input disabled={disabled} value={c} onChange={(e) => { const nr = rows.map((x) => [...x]); nr[i][j] = e.target.value; set({ rows: nr }); }} style={inpS} /></td>)}</tr>
          ))}
          {kind === "land" && <tr><td style={{ ...cell, height: 8 }} colSpan={cols.length} /></tr>}
        </tbody>
      </table>
      {!disabled && <div className="flex gap-2 mt-1 text-[10px]"><button onClick={() => set({ rows: [...rows, cols.map(() => "")] })} className="btn-ghost px-2 py-0.5">＋ 行を足す</button>{rows.length > 2 && <button onClick={() => set({ rows: rows.slice(0, -1) })} className="btn-ghost px-2 py-0.5">－ 行を減らす</button>}</div>}
    </div>
  );
}
// 解法ページの1つの見出しを表示
function KjSection({ sec, tone }) {
  return (
    <div className="px-2 py-1.5 space-y-1" style={{ background: tone === "warn" ? "rgba(201,86,78,0.05)" : "var(--paper)", border: `1px solid ${tone === "warn" ? "#e0948a" : "var(--rule-soft)"}`, borderRadius: 8 }}>
      <div className="text-[11px]" style={{ color: tone === "warn" ? "#c9564e" : "var(--sky-deep)", fontWeight: 800 }}>{sec.h}{sec.note ? `　［${sec.note}］` : ""}</div>
      {sec.items.map((it, i) => it.p ? <div key={i} className="text-[12px]" style={{ color: "var(--ink)", lineHeight: 1.7 }}>{it.p}</div>
        : it.keys ? <PastSection key={i} sec={{ title: "🧮 電卓のキー操作", steps: it.keys }} />
        : it.tbl ? (
          <div key={i} style={{ overflowX: "auto" }}><table style={{ borderCollapse: "collapse", width: "100%", fontSize: 11 }}><tbody>{it.tbl.map((r, j) => <tr key={j}>{r.map((c, k) => <td key={k} style={{ border: "1px solid var(--rule-soft)", padding: "3px 5px", verticalAlign: "top", color: "var(--ink)", fontWeight: j === 0 ? 700 : 400, background: j === 0 ? "var(--cream)" : "transparent", whiteSpace: k === 0 ? "nowrap" : "pre-wrap" }}>{c.join("\n")}</td>)}</tr>)}</tbody></table></div>
        ) : null)}
    </div>
  );
}
// 答案の1つの欄（添付書類は☑、登記の目的は候補つき）
function KjFieldInput({ k, ans, set, disabled }) {
  if (k === "添付書類") {
    const picked = ans[k] || [];
    return (
      <div className="space-y-1">
        <div className="flex flex-wrap gap-1 text-[11px]">{DOC_LIST.map((d) => <button key={d} disabled={disabled} onClick={() => set(k, picked.includes(d) ? picked.filter((x) => x !== d) : [...picked, d])} className="px-2 py-0.5" style={chipSt(picked.includes(d))}>{picked.includes(d) ? "☑ " : ""}{d}</button>)}</div>
        <input disabled={disabled} value={ans[`${k}.memo`] || ""} onChange={(e) => set(`${k}.memo`, e.target.value)} placeholder="件ごとに分けるときのメモ（例：1件目＝…）" style={{ ...pastInp, fontSize: 12, fontFamily: "inherit" }} />
      </div>
    );
  }
  if (k === "登記の目的") return (<><input disabled={disabled} list="kj-purposes" value={ans[k] || ""} onChange={(e) => set(k, e.target.value)} style={{ ...pastInp, fontSize: 13, fontFamily: "inherit" }} /><datalist id="kj-purposes">{KJ_PURPOSES.map((p) => <option key={p} value={p} />)}</datalist></>);
  return <textarea disabled={disabled} value={ans[k] || ""} onChange={(e) => set(k, e.target.value)} rows={k.includes("原因") || k === "申請人" || k.includes("測定") ? 3 : 1} style={{ ...pastInp, fontSize: 13, fontFamily: "inherit", resize: "vertical" }} />;
}
function kjAutoHint(k, model, ans) {
  const mv = model[k] || "";
  if (k === "添付書類" && mv && isSingleApp(mv)) {
    const want = docsIn(mv), got = ans[k] || [];
    const miss = want.filter((d) => !got.includes(d)), extra = got.filter((d) => !want.includes(d));
    return !miss.length && !extra.length ? "✔ 添付書類はぴったり" : `${miss.length ? `足りない：${miss.join("・")}` : ""}${miss.length && extra.length ? "　" : ""}${extra.length ? `余分：${extra.join("・")}` : ""}`;
  }
  if (k === "登記の目的" && mv && !mv.includes("\n")) {
    const norm = (s) => String(s || "").replace(/[（(].*?[）)]/g, "").replace(/\s/g, "");
    return norm(ans[k]) && norm(ans[k]) === norm(mv) ? "✔ 登記の目的は一致" : null;
  }
  return null;
}
// 1年分の答案づくり
function KijutsuRun({ y, state, actions, onExit, startTimer, stopTimer, timerOn, onScored, exitLabel = "記述式の道場へもどる" }) {
  const decide = decideOf(y);
  const [ans, setAns] = useState(() => readDraft(y.id));
  const [phase, setPhase] = useState("q");
  const [marks, setMarks] = useState({});
  const [pits, setPits] = useState([]);
  const [saved, setSaved] = useState(null);
  const mine = useRef(false);
  useEffect(() => { if (!timerOn) { startTimer(null, "qa"); mine.current = true; } return () => { if (mine.current) { stopTimer(); mine.current = false; } }; }, []);
  useEffect(() => { if (phase === "q") saveDraft(y.id, ans); }, [ans, phase]);
  const set = (k, v) => setAns((a) => ({ ...a, [k]: v }));
  const { m: model, why } = modelAnswers(y);
  const pitfalls = ((y.secs || []).find((s) => s.h === "つまずく点") || { items: [] }).items.filter((i) => i.p).map((i) => i.p);
  const items = [...decide, "表示欄"];
  const score = Math.round((100 * items.reduce((t, k) => t + ((KJ_MARKS.find((x) => x[0] === marks[k]) || [0, 0, 0])[2]), 0)) / items.length);
  const hyojiModel = y.kind === "land" ? (y.secs || []).find((s) => s.h === "土地の表示欄") : (y.secs || []).find((s) => s.h === "申請書の要点");
  const shown = ["この年の論点", "地積更正の要否", "床面積 ― 測定基準と算入・不算入", "図面の注意点"];
  const calcLine = ((y.secs || []).find((s) => s.h === "この年に出た計算") || { items: [] }).items.map((i) => i.p).join(" ");
  const field = (k) => <KjFieldInput k={k} ans={ans} set={set} disabled={phase !== "q"} />;
  const autoHint = (k) => kjAutoHint(k, model, ans);
  const save = () => {
    actions.logKijutsu({ id: y.id, score, pits, marks });
    clearDraft(y.id);
    if (mine.current) { stopTimer(); mine.current = false; }
    SFX.play(score >= 80 ? "result" : "defeat");
    setSaved(score);
    if (onScored) onScored(score);
  };
  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between jp text-xs">
        <button onClick={onExit} style={{ color: "var(--ink-soft)", background: "none", border: "none" }}>← {exitLabel}</button>
        <span style={{ color: "var(--ink-soft)", fontWeight: 700 }}>{y.kind === "land" ? "土地" : "建物"}・{y.cat}</span>
      </div>
      <Box title={`${y.label}　${y.title}`} icon={<ScrollIcon size={18} />}>
        <div className="jp space-y-2">
          <div className="text-[10px]" style={{ color: "var(--ink-mute)", fontWeight: 700 }}>事案</div>
          {(y.case || []).map((c, i) => <p key={i} className="text-[13px]" style={{ color: "var(--ink)", lineHeight: 1.8 }}>{c}</p>)}
          {(y.asks || []).length > 0 && (
            <div className="space-y-0.5">{y.asks.map(([q, t], i) => <div key={i} className="text-[12px] flex gap-2" style={{ color: "var(--ink)" }}><b style={{ minWidth: 44 }}>{q}</b><span>{t}</span></div>)}</div>
          )}
          <YearFigures figKey={y.id} state={state} actions={actions} />
          <YearQuestionsButton y={y} state={state} />
          {y.kind === "land" && <button onClick={() => window.dispatchEvent(new CustomEvent("sq-open-past", { detail: { to: "calc", kind: "L", id: y.era } }))} className="btn-ghost w-full py-1.5 text-[11px]">📐 この年の座標計算を計算の部屋で解く</button>}
          {y.kind === "bldg" && <button onClick={() => window.dispatchEvent(new CustomEvent("sq-open-past", { detail: { to: "calc", kind: "F", id: y.era } }))} className="btn-ghost w-full py-1.5 text-[11px]">🏠 この年の床面積を計算の部屋で解く</button>}
        </div>
      </Box>
      <Box title={phase === "q" ? "答案（自分で決めること）" : "答え合わせ（自分で ○△✕ をつける）"} icon={<Pencil size={18} />}>
        <div className="jp space-y-2.5">
          {phase === "q" && <p className="text-[11px]" style={{ color: "var(--ink-soft)" }}>本番の答案のつもりで書きます。書いた内容はこの端末に下書きとして残ります。</p>}
          {items.map((k) => (
            <div key={k} className="space-y-1">
              <div className="text-[12px]" style={{ color: "var(--ink)", fontWeight: 800 }}>{k === "表示欄" ? (y.kind === "land" ? "土地の表示欄" : "建物の表示欄") : k}</div>
              {k === "表示欄" ? <HyojiGrid kind={y.kind} value={ans.hyoji} onChange={(v) => set("hyoji", v)} disabled={phase !== "q"} /> : field(k)}
              {phase === "a" && (<>
                <div className="px-2 py-1.5" style={{ background: "var(--sky-pale)", border: "1px solid var(--gold)", borderRadius: 8 }}>
                  <div className="text-[10px]" style={{ color: "var(--ink-mute)", fontWeight: 700 }}>模範</div>
                  {k === "表示欄" ? (hyojiModel ? <KjSection sec={hyojiModel} /> : <div className="text-[12px]">（この年は表示欄の資料がありません）</div>)
                    : <div className="text-[12px]" style={{ color: "var(--ink)", whiteSpace: "pre-wrap", lineHeight: 1.7 }}>{model[k] || "（資料にありません）"}</div>}
                  {k === "登記の目的" && why && <div className="text-[11px] mt-1" style={{ color: "var(--ink-soft)", whiteSpace: "pre-wrap" }}>{why}</div>}
                  {autoHint(k) && <div className="text-[11px] mt-1" style={{ color: autoHint(k).startsWith("✔") ? "var(--sage)" : "#c9564e", fontWeight: 800 }}>{autoHint(k)}</div>}
                </div>
                <div className="flex gap-1.5">{KJ_MARKS.map(([id, l]) => <button key={id} disabled={saved != null} onClick={() => setMarks({ ...marks, [k]: id })} className="flex-1 py-1 text-sm" style={{ ...chipSt(marks[k] === id), color: id === "o" ? "var(--sage)" : id === "x" ? "#c9564e" : "var(--gold)", fontWeight: 900 }}>{l}</button>)}</div>
              </>)}
            </div>
          ))}
          {phase === "q" && <button onClick={() => { setPhase("a"); window.scrollTo({ top: 0, behavior: "smooth" }); }} className="btn-primary w-full py-2.5">答え合わせへ</button>}
        </div>
      </Box>
      {phase === "a" && (<>
        {(y.secs || []).filter((s) => shown.includes(s.h)).map((s, i) => <KjSection key={i} sec={s} />)}
        {pitfalls.length > 0 && (
          <Box title="つまずく点（はまったものに☑）" icon={<Skull size={18} />}>
            <div className="jp space-y-1">{pitfalls.map((p, i) => <button key={i} disabled={saved != null} onClick={() => setPits(pits.includes(i) ? pits.filter((x) => x !== i) : [...pits, i])} className="w-full text-left text-[12px] px-2 py-1" style={{ ...chipSt(pits.includes(i)), borderRadius: 8, borderColor: pits.includes(i) ? "#e0948a" : "var(--rule-soft)" }}>{pits.includes(i) ? "☑ " : "☐ "}{p.replace(/^・/, "")}</button>)}</div>
          </Box>
        )}
        {calcLine && <div className="jp text-[11px] px-2" style={{ color: "var(--ink-soft)" }}>この年に出た計算：{calcLine}</div>}
        <Box title="採点" icon={<Award size={18} />}>
          <div className="jp space-y-2 text-center">
            <div style={{ fontFamily: "'Cinzel', serif", fontWeight: 900, fontSize: 30, color: score >= 80 ? "var(--gold)" : "var(--ink)" }}>{saved != null ? saved : score}<span className="text-sm">点</span></div>
            <div className="text-[11px]" style={{ color: "var(--ink-soft)" }}>○＝1・△＝0.5・✕（つけていない欄も）＝0 で {items.length}欄を100点に。80点以上で 80G</div>
            {saved != null && <div className="text-[11px]" style={{ color: "var(--ink-soft)" }}>次にこの年を解く日：{kjNextDate({ d: todayStr(), last: saved, hist: [...(((normRpg(state.rpg).kijutsu || {}).res || {})[y.id] || {}).hist || []] })}（今日タブ・ホームでお知らせ）</div>}
            {saved == null ? <button onClick={save} className="btn-primary w-full py-2">この点で記録する</button> : <button onClick={onExit} className="btn-primary w-full py-2">{exitLabel}</button>}
          </div>
        </Box>
      </>)}
    </div>
  );
}

// ── 参考書道場（下のタブ「参考書」）：暗記に特化した参考書。src/data/sankosho.js の章を「読む・隠して覚える・クイズ・問題集に書き出す」 ──
const sankoKey = (subj, ch, i) => `${subj}:${ch}:${i}`;
// 資格ごとの科目のまとまり（目標の資格が無線なら二陸特を先に）
const SANKO_GROUPS = [{ id: "chosashi", name: "土地家屋調査士", subjects: SANKO_SUBJECTS }, { id: "radio", name: "第二級陸上特殊無線技士", subjects: NIRIKUTOKU_SUBJECTS }];
const SANKO_ALL = SANKO_GROUPS.flatMap((g) => g.subjects);
function SankoRef({ refText }) {
  const [open, setOpen] = useState(null);
  if (!refText) return null;
  const r = extractLawRefs([refText])[0];
  return (
    <>
      <button onClick={() => r && setOpen(r)} className="jp text-[10px] px-1.5 py-0" style={{ background: "var(--cream)", border: "1px solid var(--gold)", borderRadius: 999, color: "var(--ink)", cursor: r ? "pointer" : "default" }}>📜 {refText}</button>
      {open && <LawArticleModal target={open} onClose={() => setOpen(null)} />}
    </>
  );
}
// クイズ：聞く列のある行から、同じ列のほかの値をまぎらわしい選択肢に
function sankoQuiz(subj, chapters, n = 10) {
  const pool = [];
  chapters.forEach((ch) => {
    const asks = ch.ask && ch.ask.length ? ch.ask : [];
    ch.rows.forEach((r, i) => asks.forEach((k) => {
      const others = [...new Set(ch.rows.map((x) => x.c[k]).filter((v) => v && v !== r.c[k] && v !== "－"))];
      if (others.length < 1) return;
      pool.push({ key: sankoKey(subj, ch.id, i), ch, r, col: k, ask: `${r.c[0]}　→　${ch.cols[k]}は？`, ans: r.c[k], others });
    }));
  });
  const sh = (a) => a.map((x) => [Math.random(), x]).sort((p, q) => p[0] - q[0]).map((x) => x[1]);
  return sh(pool).slice(0, n).map((q) => ({ ...q, opts: sh([q.ans, ...sh(q.others).slice(0, 3)]) }));
}
function SankoQuizRun({ subj, chapters, actions, onExit, title }) {
  const [qs, setQs] = useState(() => sankoQuiz(subj, chapters));
  const [i, setI] = useState(0);
  const [pick, setPick] = useState(null);
  const [ok, setOk] = useState(0);
  const q = qs[i];
  const choose = (o) => { if (pick != null) return; const good = o === q.ans; setPick(o); if (good) setOk(ok + 1); SFX.play(good ? "defeat" : "miss"); actions.sankoQuizLog(q.key, good); };
  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between jp text-xs"><button onClick={onExit} style={{ color: "var(--ink-soft)", background: "none", border: "none" }}>← もどる</button><span style={{ color: "var(--ink-soft)", fontWeight: 700 }}>{Math.min(i + 1, qs.length)} / {qs.length}　正解 {ok}</span></div>
      <Box title={`クイズ：${title}`} icon={<Sparkles size={18} />}>
        <div className="jp space-y-2">
          {!qs.length && <p className="text-[12px]" style={{ color: "var(--ink-soft)" }}>この章はクイズにしにくい表です。「隠して覚える」で覚えましょう。</p>}
          {q ? (<>
            <div className="text-[10px]" style={{ color: "var(--ink-mute)" }}>{q.ch.title}</div>
            <div className="text-sm px-2 py-1.5" style={{ background: "var(--cream)", border: "1px solid var(--rule-soft)", borderRadius: 8, color: "var(--ink)", fontWeight: 700 }}>{q.ask}</div>
            {q.opts.map((o, k) => <button key={k} onClick={() => choose(o)} className="w-full text-left text-[12px] px-2 py-1.5" style={{ ...chipSt(pick === o), borderRadius: 8, borderColor: pick != null && o === q.ans ? "var(--sage)" : pick === o ? "#e0948a" : "var(--rule-soft)", background: pick != null && o === q.ans ? "rgba(109,132,84,0.12)" : pick === o ? "rgba(201,86,78,0.08)" : "var(--paper)" }}>{o}</button>)}
            {pick != null && <div className="flex items-center gap-2"><SankoRef refText={q.r.ref} /></div>}
            {pick != null && <button onClick={() => { setI(i + 1); setPick(null); }} className="btn-primary w-full py-2">{i + 1 >= qs.length ? "結果へ" : "次へ"}</button>}
          </>) : qs.length > 0 && (
            <div className="text-center space-y-2"><div style={{ fontFamily: "'Cinzel', serif", fontWeight: 900, fontSize: 28, color: "var(--gold)" }}>{ok} / {qs.length}</div><button onClick={() => { setQs(sankoQuiz(subj, chapters)); setI(0); setOk(0); setPick(null); }} className="btn-primary w-full py-2">もう10問</button></div>
          )}
        </div>
      </Box>
    </div>
  );
}
// 1つの章：読む／隠して覚える
function SankoChapter({ subj, ch, state, actions, onExit, onQuiz, onCreateBank }) {
  const [mode, setMode] = useState("read");
  const [opened, setOpened] = useState({});
  const [onlyNew, setOnlyNew] = useState(false);
  const rec = normRpg(state.rpg).sanko || {};
  const known = rec.known || {};
  const miss = (rec.quiz || {}).miss || {};
  useEffect(() => { actions.sankoRead(`${subj}:${ch.id}`); }, [ch.id]);
  const rows = ch.rows.map((r, i) => ({ r, i, key: sankoKey(subj, ch.id, i) })).filter((x) => !(mode === "hide" && onlyNew && known[x.key]));
  const bankName = `参考書：${SANKO_ALL.find((s) => s.id === subj).name}・${ch.title}`;
  const exists = state.questionBanks.some((b) => b.name === bankName);
  const exportBank = () => {
    const cols = ch.ask && ch.ask.length ? ch.ask : ch.cols.map((_, k) => k).slice(1);
    const questions = [];
    ch.rows.forEach((r) => cols.forEach((k) => { if (r.c[k] && r.c[k] !== "－") questions.push({ id: uid(), q: `【${ch.title}】${r.c[0]}　→　${ch.cols[k]}は？`, a: `${r.c[k]}${r.ref ? `【根拠】${r.ref}` : ""}`, correct: 0, wrong: 0, marked: false, clozes: [] }); }));
    if (!questions.length) return;
    onCreateBank({ id: uid(), name: bankName, year: "", qualId: mainQual(state) ? mainQual(state).id : null, questions, clearHistory: [] });
    alert(`問題集「${bankName}」（${questions.length}問）を作りました。問題タブにあります。今日の復習にも出ます。`);
  };
  const doneN = ch.rows.filter((_, i) => known[sankoKey(subj, ch.id, i)]).length;
  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between jp text-xs"><button onClick={onExit} style={{ color: "var(--ink-soft)", background: "none", border: "none" }}>← 目次へ</button><span style={{ color: "var(--ink-soft)", fontWeight: 700 }}>覚えた {doneN}/{ch.rows.length}</span></div>
      <Box title={ch.title} icon={<BookOpen size={18} />}>
        <div className="jp space-y-2">
          <p className="text-[12px]" style={{ color: "var(--ink-soft)", lineHeight: 1.7 }}>{ch.intro}</p>
          <div className="grid grid-cols-3 gap-1 p-1" style={{ background: "var(--paper)", border: "1px solid var(--rule-soft)", borderRadius: 999 }}>
            {[["read", "📖 読む"], ["hide", "🙈 隠して覚える"], ["quiz", "✏ クイズ"]].map(([id, l]) => <button key={id} onClick={() => (id === "quiz" ? onQuiz() : setMode(id))} className="py-1 text-[11px]" style={{ borderRadius: 999, border: "none", fontWeight: 700, cursor: "pointer", background: mode === id ? "linear-gradient(180deg, #cfae62, #a8833a)" : "transparent", color: mode === id ? "#fffdf6" : "var(--ink-soft)" }}>{l}</button>)}
          </div>
          {mode === "hide" && (
            <div className="flex items-center justify-between text-[11px]">
              <button onClick={() => setOnlyNew(!onlyNew)} style={{ background: "none", border: "none", color: "var(--ink)", cursor: "pointer" }}>{onlyNew ? "☑" : "☐"} まだ覚えていない行だけ</button>
              <button onClick={() => setOpened({})} className="btn-ghost px-2 py-0.5">ぜんぶ隠し直す</button>
            </div>
          )}
          {ch.tip && mode === "read" && <div className="text-[12px] px-2 py-1.5" style={{ background: "rgba(214,181,106,0.12)", border: "1px dashed var(--gold)", borderRadius: 8, color: "var(--ink)" }}>💡 {ch.tip}</div>}
          {rows.map(({ r, i, key }) => {
            const isOpen = mode === "read" || opened[key];
            return (
              <div key={key} className="px-2 py-1.5 space-y-1" style={{ background: "var(--paper)", border: `1px solid ${known[key] ? "var(--sage)" : "var(--rule-soft)"}`, borderRadius: 8 }}>
                <div className="flex items-start gap-1.5"><span className="flex-1 text-[13px]" style={{ color: "var(--ink)", fontWeight: 800 }}>{r.c[0]}</span>{known[key] && <span className="text-[10px]" style={{ color: "var(--sage)", fontWeight: 800 }}>✓覚えた</span>}{miss[key] ? <span className="text-[10px]" style={{ color: "#c9564e" }}>✕{miss[key]}</span> : null}</div>
                {isOpen ? r.c.slice(1).map((v, k) => (
                  <div key={k} className="text-[12px] flex gap-1.5" style={{ lineHeight: 1.7 }}><span style={{ color: "var(--ink-mute)", flexShrink: 0, fontSize: 10, paddingTop: 2 }}>{ch.cols[k + 1]}</span><span style={{ color: "var(--ink)" }}>{v}</span></div>
                )) : (
                  <button onClick={() => setOpened({ ...opened, [key]: true })} className="w-full text-[12px] py-2" style={{ background: "repeating-linear-gradient(45deg, rgba(201,86,78,0.12), rgba(201,86,78,0.12) 6px, rgba(201,86,78,0.06) 6px, rgba(201,86,78,0.06) 12px)", border: "1px dashed #e0948a", borderRadius: 6, color: "var(--ink-soft)", cursor: "pointer" }}>{ch.cols.slice(1).join("・")}は？（タップでめくる）</button>
                )}
                <div className="flex items-center gap-1.5 flex-wrap"><SankoRef refText={r.ref} />
                  {mode === "hide" && opened[key] && (<>
                    <button onClick={() => actions.sankoMark(key, true)} className="text-[10px] px-2 py-0.5" style={chipSt(!!known[key])}>✓ 覚えた</button>
                    <button onClick={() => actions.sankoMark(key, false)} className="text-[10px] px-2 py-0.5" style={chipSt(false)}>まだ</button>
                  </>)}
                </div>
              </div>
            );
          })}
          <div className="pt-1 space-y-1" style={{ borderTop: "1px dashed var(--rule-soft)" }}>
            <button disabled={exists} onClick={exportBank} className="btn-ghost w-full py-2 text-[11px]" style={{ opacity: exists ? 0.5 : 1 }}>{exists ? "📚 問題集はもう作ってあります（問題タブ）" : "📚 この章を一問一答の問題集に書き出す（今日の復習に乗る）"}</button>
          </div>
        </div>
      </Box>
    </div>
  );
}
function SankoTab({ state, actions, onCreateBank, req, onReq }) {
  const radio = isRadioQual(mainQual(state));
  const groups = chosenQual(state) ? SANKO_GROUPS.filter((g) => (g.id === "radio") === radio) : radio ? [...SANKO_GROUPS].reverse() : SANKO_GROUPS;
  const [subj, setSubj] = useState(groups[0].subjects[0].id);
  const [view, setView] = useState(null); // {ch} | {quiz: chapters}
  // 問題の「📖 参考書」から：その科目のその章を開く
  useEffect(() => {
    if (!req) return;
    const S0 = SANKO_ALL.find((x) => x.id === req.subj);
    const ch0 = S0 && S0.chapters.find((c) => c.id === req.ch);
    if (S0) setSubj(S0.id);
    if (ch0) setView({ ch: ch0 });
    if (onReq) onReq();
  }, [req]);
  const S = SANKO_ALL.find((s) => s.id === subj);
  const rec = normRpg(state.rpg).sanko || {};
  const known = rec.known || {};
  const quiz = rec.quiz || {};
  useEffect(() => { window.scrollTo({ top: 0 }); }, [view]);
  if (view && view.quiz) return <SankoQuizRun subj={subj} chapters={view.quiz} title={view.title} actions={actions} onExit={() => setView(view.back ? { ch: view.back } : null)} />;
  if (view && view.ch) return <SankoChapter key={view.ch.id} subj={subj} ch={view.ch} state={state} actions={actions} onCreateBank={onCreateBank} onExit={() => setView(null)} onQuiz={() => setView({ quiz: [view.ch], title: view.ch.title, back: view.ch })} />;
  const total = S.chapters.reduce((t, ch) => t + ch.rows.length, 0);
  const done = S.chapters.reduce((t, ch) => t + ch.rows.filter((_, i) => known[sankoKey(subj, ch.id, i)]).length, 0);
  const weak = Object.entries(quiz.miss || {}).filter(([k]) => k.startsWith(`${subj}:`)).sort((a, b) => b[1] - a[1]).slice(0, 5).map(([k, n]) => { const [, chId, i] = k.split(":"); const ch = S.chapters.find((c) => c.id === chId); return ch ? { ch, r: ch.rows[Number(i)], n } : null; }).filter(Boolean);
  return (
    <div className="space-y-3">
      <Box title="参考書道場" icon={<BookOpen size={18} />}>
        <div className="jp space-y-2">
          <p className="text-[12px]" style={{ color: "var(--ink-soft)", lineHeight: 1.7 }}>暗記に特化した参考書です。表で読み、答えの欄を隠して覚え、クイズで確かめます。法令の項目はアプリの条文データ（e-Gov の法令）で確かめたもので、各項目の 📜 から条文が開きます。</p>
          {groups.map((g) => (
            <div key={g.id}>
              <div className="text-[10px] mb-0.5" style={{ color: "var(--ink-mute)", fontWeight: 700 }}>{g.name}</div>
              <div className="flex flex-wrap gap-1.5">{g.subjects.map((s) => <button key={s.id} onClick={() => setSubj(s.id)} className="px-2.5 py-0.5 text-[12px]" style={chipSt(subj === s.id)}>{s.name}</button>)}</div>
            </div>
          ))}
          <div className="grid grid-cols-3 gap-2 text-center">
            {[["覚えた", `${done}/${total}`], ["クイズ", quiz.n ? `${Math.round((quiz.ok / quiz.n) * 100)}%` : "－"], ["章", `${S.chapters.length}`]].map(([k, v]) => <div key={k} style={{ background: "var(--paper)", border: "1px solid var(--rule-soft)", borderRadius: 8, padding: "5px 2px" }}><div className="text-[10px]" style={{ color: "var(--ink-mute)" }}>{k}</div><div className="text-sm" style={{ fontWeight: 800, color: "var(--ink)" }}>{v}</div></div>)}
          </div>
          <button onClick={() => setView({ quiz: S.chapters, title: `${S.name}（全章から10問）` })} className="btn-primary w-full py-2">✏ 全章からクイズ10問</button>
          {weak.length > 0 && (
            <div className="px-2 py-1.5" style={{ background: "rgba(201,86,78,0.05)", border: "1px solid #e0948a", borderRadius: 8 }}>
              <div className="text-[11px] mb-0.5" style={{ color: "#c9564e", fontWeight: 800 }}>クイズでまちがえた項目</div>
              {weak.map((w, k) => <button key={k} onClick={() => setView({ ch: w.ch })} className="w-full text-left text-[11px]" style={{ background: "none", border: "none", color: "var(--ink)", cursor: "pointer" }}>・{w.ch.title}：{w.r.c[0]}<span style={{ color: "var(--ink-mute)" }}>（✕{w.n}）</span></button>)}
            </div>
          )}
        </div>
      </Box>
      <Box title={`${S.name}　目次`} icon={<Bookmark size={18} />}>
        <div className="jp space-y-1.5">
          {S.chapters.map((ch, n) => { const d = ch.rows.filter((_, i) => known[sankoKey(subj, ch.id, i)]).length; return (
            <button key={ch.id} onClick={() => setView({ ch })} className="w-full text-left px-2 py-1.5" style={{ background: "var(--paper)", border: "1px solid var(--rule-soft)", borderRadius: 8, cursor: "pointer" }}>
              <div className="flex items-center gap-2"><span className="text-[11px]" style={{ color: "var(--gold)", fontWeight: 900, width: 22 }}>{n + 1}</span><span className="flex-1 text-[13px]" style={{ color: "var(--ink)", fontWeight: 800 }}>{ch.title}</span><span className="text-[10px]" style={{ color: d === ch.rows.length ? "var(--sage)" : "var(--ink-mute)", fontWeight: 700 }}>{d}/{ch.rows.length}</span></div>
              <div className="text-[11px] pl-7" style={{ color: "var(--ink-soft)" }}>{ch.intro}</div>
              <div className="ml-7 mt-1" style={{ height: 4, borderRadius: 2, background: "var(--beige)", overflow: "hidden" }}><div style={{ width: `${(d / ch.rows.length) * 100}%`, height: "100%", background: "#6d8454" }} /></div>
            </button>
          ); })}
        </div>
      </Box>
    </div>
  );
}

// ============ Character Display (SVG ファンタジーRPG風) ============
function getCharacterTier(level) {
  if (level >= 50) return "tier6";
  if (level >= 40) return "tier5";
  if (level >= 30) return "tier4";
  if (level >= 20) return "tier3";
  if (level >= 10) return "tier2";
  return "tier1";
}
function getTierLabel(tier) {
  return { tier1: "見習い", tier2: "戦士", tier3: "熟練", tier4: "英雄", tier5: "伝説", tier6: "究極" }[tier] || "見習い";
}
function getTierColors(tier) {
  return {
    tier1: ["#c8b898", "#9a8060", null],
    tier2: ["#8aa4c0", "#5878a0", "rgba(100,160,210,0.25)"],
    tier3: ["#d4a840", "#a07820", "rgba(200,170,60,0.35)"],
    tier4: ["#e0b850", "#a07820", "rgba(224,190,60,0.5)"],
    tier5: ["#c03030", "#801010", "rgba(220,60,40,0.5)"],
    tier6: ["#f0e090", "#c89030", "rgba(255,228,80,0.65)"],
  }[tier] || ["#c8b898", "#9a8060", null];
}

// ドット絵の主人公（段階ごと）。画像は public/sprites/tier1.png 〜 tier6.png
const SPRITE_BASE = `${(import.meta.env && import.meta.env.BASE_URL) || "/"}sprites/`;
const CHAR_IMAGES = Object.fromEntries(["tier1", "tier2", "tier3", "tier4", "tier5", "tier6"].map((t) => [t, `${SPRITE_BASE}${t}.png`]));

function CharacterDisplay({ level, job, icon, size = 120, showAura = true }) {
  const tier = getCharacterTier(level);
  const [, , glowColor] = getTierColors(tier);
  const imgSrc = CHAR_IMAGES[tier] || CHAR_IMAGES["tier1"];
  const isUltimate = tier === "tier6";
  return (
    <div style={{ width: size, height: size, position: "relative", display: "inline-block" }}>
      {showAura && glowColor && (
        <div style={{
          position: "absolute", inset: isUltimate ? -12 : -6, borderRadius: "50%",
          background: `radial-gradient(circle, ${glowColor} 0%, transparent 68%)`,
          pointerEvents: "none",
          animation: isUltimate ? "shimmer 2.5s ease-in-out infinite" : "none",
        }} />
      )}
      <img
        src={imgSrc}
        width={size}
        height={size}
        style={{ display: "block", position: "relative", zIndex: 1 }}
        draggable={false}
      />
    </div>
  );
}

// ============ Format helpers ============
// ── ひっかけ言葉の印：問題文の「できない」「以外」「限り」などに印をつける（読み違い対策）。TRAP_MARK.on は StudyRPG が設定から決める ──
const TRAP_MARK = { on: false };
const misreadCount = (state) => { let n = 0; state.questionBanks.forEach((b) => (b.questions || []).forEach((q) => { n += (q.errTypes && q.errTypes.misread) || 0; })); return n; };
const trapMarkOn = (state) => { const v = state.displaySettings && state.displaySettings.trapMark; return v === undefined || v === null ? misreadCount(state) >= 3 : !!v; };
const TRAP_RE = /(することができない|できない|してはならない|ならない|要しない|妨げない|ではない|しない|以外|に限り|に限る|を除き|を除く|のみ|だけ|必ず|常に|すべて|いずれも|誤っている|誤りである|未満|を超え|以上|以下|以内|ただし)/g;
function markTraps(t, keyBase) {
  const out = [];
  let last = 0, m, k = 0;
  TRAP_RE.lastIndex = 0;
  while ((m = TRAP_RE.exec(t))) {
    if (m.index > last) out.push(t.slice(last, m.index));
    out.push(<span key={`${keyBase}t${k++}`} style={{ borderBottom: "2px dotted #c9564e", fontWeight: 700 }}>{m[0]}</span>);
    last = m.index + m[0].length;
  }
  if (last < t.length) out.push(t.slice(last));
  return out;
}
function renderQText(text, formats, ans, stemOnly = false) {
  const ch = ans && (!formats || !formats.length) ? choiceOf(text, ans) : null;
  if (ch && stemOnly) return <span>{TRAP_MARK.on ? markTraps(ch.stem, "s") : ch.stem}</span>;
  if (ch) return (
    <>
      <span>{TRAP_MARK.on ? markTraps(ch.stem, "s") : ch.stem}</span>
      <span className="block mt-2">
        {ch.opts.map((o, i) => (
          <span key={i} className="flex items-baseline gap-1.5 px-2 py-1 mb-1" style={{ background: "var(--paper)", border: "1px solid var(--rule-soft)", borderRadius: 6 }}>
            <span style={{ fontWeight: 800, color: "var(--sky-deep)", flexShrink: 0 }}>({i + 1})</span><span>{TRAP_MARK.on ? markTraps(o, `o${i}`) : o}</span>
          </span>
        ))}
      </span>
    </>
  );
  if (!TRAP_MARK.on || !text) return renderFormattedText(text, formats);
  return renderFormattedText(text, formats, true);
}
function renderFormattedText(text, formats, trap = false) {
  if (!text) return null;
  if (!formats || formats.length === 0) return trap ? <>{markTraps(text, "x")}</> : text;
  const sorted = [...formats].sort((a, b) => a.from - b.from);
  const parts = [];
  let cursor = 0;
  sorted.forEach((f, i) => {
    if (f.from > cursor) parts.push({ text: text.slice(cursor, f.from), type: null, key: `p${i}` });
    parts.push({ text: text.slice(f.from, f.to), type: f.type, color: f.color, key: `f${i}` });
    cursor = f.to;
  });
  if (cursor < text.length) parts.push({ text: text.slice(cursor), type: null, key: 'end' });
  return (
    <>
      {parts.map(({ text: t, type, color, key }) => {
        if (!type) return <span key={key}>{trap ? markTraps(t, key) : t}</span>;
        if (type === 'highlight') return <mark key={key} style={{ background: color || '#FFE082', color: 'inherit', borderRadius: '2px', padding: '0 2px' }}>{t}</mark>;
        if (type === 'bold') return <strong key={key} style={{ fontWeight: 'bold' }}>{t}</strong>;
        if (type === 'underline') return <span key={key} style={{ textDecoration: 'underline', textUnderlineOffset: '3px' }}>{t}</span>;
        return <span key={key}>{t}</span>;
      })}
    </>
  );
}

function Box({ title, icon, children }) {
  return (
    <div className="rpg-box p-1">
      <div className="rpg-inner-border">
        {title && (
          <div className="flex items-center gap-2 mb-3">
            {icon && <span className="box-ico" style={{ color: "var(--sky-deep)" }}>{icon}</span>}
            <h2 className="jp text-sm md:text-base" style={{ color: "var(--ink)" }}>{title}</h2>
          </div>
        )}
        {children}
      </div>
    </div>
  );
}

function Stat({ label, value, accent }) {
  return (
    <div className="sq-stat p-2 text-center" style={{ background: "var(--paper)", border: `1px solid ${accent}` }}>
      <div className="jp text-[10px]" style={{ color: "var(--ink-soft)" }}>{label}</div>
      <div className="jp text-base md:text-lg" style={{ color: accent }}>{value}</div>
    </div>
  );
}

function DecorSwirls() {
  return (
    <div className="absolute inset-0 pointer-events-none" aria-hidden style={{ backgroundImage: "repeating-linear-gradient(0deg, transparent, transparent 2px, rgba(53,65,86,0.012) 2px, rgba(53,65,86,0.012) 4px)" }}>
      <span className="swirl text-3xl" style={{ top: "8%", left: "5%" }}>❦</span>
      <span className="swirl text-2xl" style={{ top: "20%", right: "8%" }}>❧</span>
      <span className="swirl text-2xl" style={{ top: "60%", left: "3%" }}>✦</span>
      <span className="swirl text-3xl" style={{ top: "75%", right: "5%" }}>❦</span>
      <span className="swirl text-xl" style={{ top: "40%", right: "30%" }}>❀</span>
      <span className="swirl text-2xl" style={{ top: "85%", left: "40%" }}>✧</span>
    </div>
  );
}

export default App;

// デモモードの見本帳（demo/icons.html）で使う
export { GameIcon, Ico, RPG_ITEMS, RPG_CONSUMABLES, RPG_BOSSES, DIFFICULTIES, WHITE_CSS };

// src/parts/*.jsx（切り出した画面）が使う名前
export { useWidthRef, narrowLayout, looksRadioBank, radioQualTarget, QuestFailGate, QuestFailBox, useBattleDown, SEASON_BOSSES, monumentOf, seasonBossNow, SEASON_BOSS_REWARD, localDateStr, levelPlan, levelApply, LEVEL_CAPS, LEVEL_SPREAD, featOn, ADV_CLASSES, ADV_NEED, ALLIES, ALLY_EVO, ALLY_SKILLS, ALLY_TRIAL_N, ALLY_TRIAL_PASS, ART_URL, AWAKEN_THRESHOLDS, AnswerHistory, AnswerPanel, BACKUP_KEEP, BASE_LINE, BATTLE, BATTLE_CSS, BATTLE_THEME, BOND_LV, BREW_RECIPES, BackRowAllies, BarCharPicker, BattleResult, BattleStage, Box, CASTLE_FLOORS, CAT_TIERS, CHIBI, CLASS_CHANGE_COST, ConfigToggle, DOC_LIMIT, DailyQuests, ERROR_TYPES, EVO_URL, FINISH_RETENTION, FORGE_MAX, FRAG_IDS, GACHA_COST, GACHA_PITY, GACHA_RATE, HERO_FACES, HERO_NAME, HERO_STAGES, HERO_STAGE_LV, HeroPortrait, HitNumbers, HyojiGrid, JOB_RANKS, JOURNEY_LEN, JOURNEY_PER, KEYCAP, KILL_TIERS, KJ_MARKS, KeySeq, KijutsuRun, KjFieldInput, KjSection, LAWS, LAW_BY_KEY, LUNA_CSS, LUNA_SKILLS, LapRecordsPanel, LawArticleModal, LawRefChips, LunaSprite, MASTERED_STABILITY, MON_BOSS, MON_MASK, MON_PAINTED, MON_STAND, MaterialIcon, Mini, MonPic, PASS_LINE, PAST_TOTAL, PET_THRESHOLDS, PET_TYPES, PartyFace, PastSection, PetIcon, QuestionImages, RARITY, RARITY_RANK, REHEARSAL_DEFAULT, RPG_ACHIEVEMENTS, RPG_CLASSES, RPG_MATERIALS, RPG_SLOTS, RUNE_CRIT, RUNE_DMG, RUNE_FRAG, RUNE_GOLD, RUNE_SLOTS, RehearsalRun, RevealButton, RivalCard, RoadmapBanner, SEASON_RANKS, SEC_PASS, SKILL_RESET_COST, SKILL_TREE, SMAP_ORDER, SQ_CLEAR, SR_DEFAULTS, STAGE_URL, STORY_CHAPTERS, STUDY_GROUP_PASS, STUDY_PREFS, SkillCutIn, SkyLayer, Stat, StudyScopeBar, TAME_AT, TAME_DMG, TAME_EVERY, TOWER_LAYERS, TOWER_MAX, TOWER_PASS, TRAP_MARK, TrainingRoom, TreasureChest, WEAK_GRAD, WEEKLY_REWARD, XP_QA_REVENGE, YearFigures, addDays, alliesJoined, alliesReady, allyById, allyEvoStage, auraOf, backRow, backupCol, bankWorldId, battleParty, bondFx, bondLevel, bounties, bringIntoView, buildPoolFromBanks, byRegionOrder, calcDueList, calculateStatus, castleCtx, castleFloorOf, catCounts, chapterIndex, chipSt, choiceOf, chosenQual, classRankIndex, combatPower, correctDayStreak, curWorld, daysBetween, daysUntil, dexStatus, dungeonBestOf, effectiveSr, equippedWeaponId, eraLabel, estimateMinutes, examPlan, extractLawRefs, finishInfo, fmtEst, fmtMin, forgeCost, forgedFx, forgettingItems, formatErrTypes, fragCount, fxText, gapItems, getAwakening, getCharacterTier, getClassInfo, getFsrsScheduler, getLevelTitle, getPetInfo, getRpgBonuses, getTierLabel, getXpForNextLevel, hashStr, healthReport, heroEvoArt, heroStage, homeCharOf, homeSide, isCheckpoint, isQuestionAutoWeak, isQuestionWeak, isRadioQual, joinProg, journeyEvent, kjAutoHint, lawChangeOf, lawIndex, lawRefCounts, lawsInScope, loadLaw, longestStudyStreak, mainQual, makeBackup, markTraps, matById, monSpecies, monStandUrl, monsterFor, monthlyReport, nextTitles, normRpg, parseLocalDate, passChance, passPower, pastInp, pctTxt, planBankName, planBankOf, planToday, planTotal, powerLogOf, prevMonthOf, refsOfQ, regionCleared, regionConquest, regionInfo, regionQuests, regionRank, regionStageUrl, rehearsalCfg, renderFormattedText, renderQText, rewardText, rivalPowerAt, rollChest, rollRpgItem, rpgEquippedItems, rpgInvItem, rpgItemById, runeHits, runeName, runeRegions, scopedPlans, seasonPoints, seasonRank, seasonRewardText, setDisplay, setStatus, shuffle, shuffleArr, skillPointsTotal, skillPointsUsed, splitHits, sqOpen, sqStars, sqStarsOf, starBooks, startAllyTrial, storyClears, studyScope, subjectJobs, tatakiToday, themeOf, titleLeft, toFsrsCard, todayStr, towerLayer, uid, useLawChanges, usePastData, weekKey, weeklyReport, worldArc, worldChapters, worldOfQual, worldPassChance, worldsInUse, ymdCode };
