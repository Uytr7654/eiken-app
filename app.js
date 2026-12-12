'use strict';

/* =========================================================
 * 保存（このスマホのブラウザ内 localStorage のみ）
 * ========================================================= */
const KEY = {
  words: 'eikenP2.words',       // 単語データ（no の若い順）
  latest: 'eikenP2.latest',     // { no: { m: 'o'|'t'|'x', t: ミリ秒 } } 単語ごとの最新の記録
  history: 'eikenP2.history',   // [{ t, n: no, m, d: モード }] 押した履歴すべて
  settings: 'eikenP2.settings',
};
function load(k, def) {
  try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : def; } catch (e) { return def; }
}
function save(k, v) {
  try { localStorage.setItem(k, JSON.stringify(v)); }
  catch (e) { toast('保存できませんでした（容量不足の可能性）'); }
}

const COUNTDOWN_SEC = 5;
const GAP_SEC = 0.7;      // 繰り返し読み上げの間の無音（秒）
const DEFAULT_RATE = 0.7; // 最初の読み上げ速度

let words = load(KEY.words, []);
let latest = load(KEY.latest, {});
let history = load(KEY.history, []);
const settings = Object.assign({ rate: DEFAULT_RATE, voiceURI: '', lastNo: null, revType: 'xt', listTab: null }, load(KEY.settings, {}));
const saveSettings = () => save(KEY.settings, settings);
// 以前の版で保存された速度（1.0倍など）を、1回だけ新しい初期値 0.7倍 に切りかえる
if (!settings.rateV2) { settings.rate = DEFAULT_RATE; settings.rateV2 = true; saveSettings(); }

const MARK = { o: '〇', t: '△', x: '×' };

/* =========================================================
 * 道具
 * ========================================================= */
const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
function toast(msg) {
  const t = $('#toast');
  t.textContent = msg; t.hidden = false;
  clearTimeout(toast.tm);
  toast.tm = setTimeout(() => { t.hidden = true; }, 2600);
}
const pad = n => String(n).padStart(2, '0');
const dateKey = t => { const d = new Date(t); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
const timeStr = t => { const d = new Date(t); return `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`; };
const wordByNo = no => words.find(w => w.no === no);

/* =========================================================
 * 読み上げ
 * ========================================================= */
const Speech = {
  ok: 'speechSynthesis' in window,
  voices: [],
  init() {
    if (!this.ok) return;
    const lv = () => { this.voices = speechSynthesis.getVoices().filter(v => /^en([-_]|$)/i.test(v.lang)); renderVoiceSel(); };
    lv();
    if (speechSynthesis.addEventListener) speechSynthesis.addEventListener('voiceschanged', lv);
  },
  voice() {
    const vs = this.voices;
    return vs.find(v => v.voiceURI === settings.voiceURI) || vs.find(v => /en[-_]US/i.test(v.lang)) || vs[0] || null;
  },
  token: 0, // 止めたときに、無音の待ち中の読み上げも取り消すための番号
  /** text を n 回読み上げる。間に GAP_SEC 秒の無音を入れる（単語・例文とも同じ速度・同じ間隔） */
  speakTimes(text, n) {
    if (!this.ok || !text) return;
    const my = ++this.token;
    const v = this.voice();
    let i = 0;
    const next = () => {
      if (my !== this.token || i >= n) return;
      i++;
      const u = new SpeechSynthesisUtterance(text);
      u.lang = v ? v.lang : 'en-US';
      if (v) u.voice = v;
      u.rate = settings.rate;
      let done = false;
      const after = () => {
        if (done) return;
        done = true;
        if (i < n) setTimeout(next, GAP_SEC * 1000);
      };
      u.onend = after;
      u.onerror = after;
      speechSynthesis.speak(u);
    };
    next();
  },
  cancel() {
    this.token++;
    // 何も読んでいないときに cancel すると、直後の speak が鳴らない端末があるので必要なときだけ
    if (this.ok && (speechSynthesis.speaking || speechSynthesis.pending)) speechSynthesis.cancel();
  },
};

/* =========================================================
 * 画面切りかえ
 * ========================================================= */
const SCREENS = ['home', 'study', 'list', 'review', 'stats', 'data'];
function show(name) {
  if (name !== 'study') { stopStudy(); }
  for (const s of SCREENS) $('#scr-' + s).hidden = s !== name;
  window.scrollTo(0, 0);
  ({ home: renderHome, list: renderList, review: renderReview, stats: renderStats, data: renderData }[name] || (() => {}))();
}

/* =========================================================
 * 日ごとの学習数（〇△×を押した回数）
 * ========================================================= */
function dailyCounts() {
  const c = {};
  for (const h of history) { const k = dateKey(h.t); c[k] = (c[k] || 0) + 1; }
  return c;
}
function weekStart(d = new Date()) { // 月曜はじまり
  const s = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  s.setDate(s.getDate() - ((s.getDay() + 6) % 7));
  return s;
}
function todayAndWeek() {
  const c = dailyCounts();
  const today = c[dateKey(Date.now())] || 0;
  const ws = weekStart();
  let week = 0;
  for (let i = 0; i < 7; i++) {
    const d = new Date(ws); d.setDate(ws.getDate() + i);
    week += c[dateKey(d)] || 0;
  }
  return { today, week, ws };
}

/* =========================================================
 * ホーム
 * ========================================================= */
function resumeIndex() {
  if (!words.length) return 0;
  if (settings.lastNo == null) return 0;
  const i = words.findIndex(w => w.no >= settings.lastNo);
  return i < 0 ? 0 : i;
}
function renderHome() {
  const { today } = todayAndWeek();
  $('#homeInfo').textContent = `登録 ${words.length}語 ／ 今日の学習 ${today}語`;
  if (!words.length) {
    $('#resumeInfo').textContent = 'まず「データ」から単語データを取り込んでください。';
  } else {
    const w = words[resumeIndex()];
    $('#resumeInfo').textContent = settings.lastNo == null ? `No.${w.no} ${w.word} から始めます` : `前回の続き：No.${w.no} ${w.word}`;
  }
}

/* =========================================================
 * 学習（学習モード・復習モード共通）
 * ========================================================= */
const ss = { mode: 'learn', label: '学習', queue: [], idx: 0, revealed: false, exOpen: false, timer: null, deadline: 0 };
const curWord = () => wordByNo(ss.queue[ss.idx]);

function startLearn(fromIndex) {
  if (!words.length) { toast('単語データがありません。「データ」から取り込んでください。'); show('data'); return; }
  ss.mode = 'learn'; ss.label = '学習';
  ss.queue = words.map(w => w.no);
  ss.idx = Math.max(0, Math.min(fromIndex, ss.queue.length - 1));
  show('study');
  showWord();
}

function startReview(type, from, to, label) {
  const want = { x: ['x'], t: ['t'], xt: ['x', 't'] }[type];
  const q = words.filter(w => w.no >= from && w.no <= to && latest[w.no] && want.includes(latest[w.no].m)).map(w => w.no);
  if (!q.length) { toast('対象の単語がありません'); return; }
  ss.mode = 'review';
  ss.label = `復習(${{ x: '×', t: '△', xt: '×と△' }[type]}・${label})`;
  ss.queue = q;
  ss.idx = 0;
  show('study');
  showWord();
}

function clearTimer() { if (ss.timer) { clearInterval(ss.timer); ss.timer = null; } }
function stopStudy() { clearTimer(); Speech.cancel(); }

function showWord() {
  const w = curWord();
  if (!w) { show('home'); return; }
  clearTimer();
  Speech.cancel();
  ss.revealed = false;
  ss.exOpen = false;

  $('#studyPos').textContent = `${ss.label}　${ss.idx + 1} / ${ss.queue.length}`;
  $('#wNo').textContent = `No.${w.no}` + (latest[w.no] ? `　前回 ${MARK[latest[w.no].m]}` : '');
  $('#wWord').textContent = w.word;
  $('#wIpa').textContent = [w.ipa, w.pos].filter(Boolean).join('　');
  $('#wWarn').innerHTML = (w.warnings || []).map(s => `<span class="warn">⚠ ${esc(s)}</span>`).join('');
  $('#exToggle').hidden = !w.example_en;
  $('#exToggle').textContent = '▶例文';
  $('#exEn').hidden = true;
  $('#exEn').textContent = w.example_en || '';

  $('#rMeaning').textContent = w.meaning || '';
  $('#rDetails').innerHTML = (w.details || []).map(s => `<li>${esc(s)}</li>`).join('');
  $('#rExEn').textContent = w.example_en || '';
  $('#rExJa').textContent = w.example_ja || '';
  $('#reveal').hidden = true;

  if (ss.mode === 'learn') { settings.lastNo = w.no; saveSettings(); }
  window.scrollTo(0, 0);
  Speech.speakTimes(w.word, 3);
  startCountdown();
}

function startCountdown() {
  clearTimer();
  ss.revealed = false;
  $('#reveal').hidden = true;
  ss.deadline = Date.now() + COUNTDOWN_SEC * 1000;
  const cd = $('#countdown');
  cd.classList.remove('paused');
  const tick = () => {
    const left = Math.ceil((ss.deadline - Date.now()) / 1000);
    if (left <= 0) reveal();
    else cd.textContent = left;
  };
  tick();
  ss.timer = setInterval(tick, 100);
}

function reveal() {
  clearTimer();
  ss.revealed = true;
  $('#countdown').textContent = '';
  $('#reveal').hidden = false;
}

function pauseCountdown() {
  if (!ss.timer) return;
  clearTimer();
  const cd = $('#countdown');
  cd.classList.add('paused');
  cd.textContent = '⏸ 停止中';
}

function toggleExample() {
  const w = curWord();
  if (!w || !w.example_en) return;
  ss.exOpen = !ss.exOpen;
  $('#exToggle').textContent = ss.exOpen ? '▼例文' : '▶例文';
  $('#exEn').hidden = !ss.exOpen;
  if (ss.exOpen) {
    // 単語の読み上げとカウントダウンを止めて、例文を2回
    pauseCountdown();
    Speech.cancel();
    Speech.speakTimes(w.example_en, 2);
  }
  // 閉じたときは何もしない
}

function mark(m) {
  const w = curWord();
  if (!w) return;
  const t = Date.now();
  latest[w.no] = { m, t };
  history.push({ t, n: w.no, m, d: ss.label });
  save(KEY.latest, latest);
  save(KEY.history, history);
  if (ss.idx < ss.queue.length - 1) {
    ss.idx++;
    showWord();
  } else {
    if (ss.mode === 'learn') { settings.lastNo = w.no + 1; saveSettings(); }
    stopStudy();
    toast(ss.mode === 'learn' ? '最後の単語まで終わりました！\n次は最初から始まります' : '復習が終わりました！');
    show('home');
  }
}

function onControl(act) {
  const w = curWord();
  if (!w) return;
  switch (act) {
    case 'o': case 't': case 'x': mark(act); break;
    case 'repeat':
      Speech.cancel();
      Speech.speakTimes(w.word, 3);
      startCountdown();
      break;
    case 'prev':
      if (ss.idx > 0) ss.idx--;
      showWord();
      break;
    case 'pause': pauseCountdown(); break;
    case 'show': reveal(); break;
  }
}

/* =========================================================
 * 単語一覧
 * ========================================================= */
function markHtml(no) {
  const r = latest[no];
  return r ? `<span class="mk ${r.m}">${MARK[r.m]}</span>` : '<span class="mk none">－</span>';
}
function renderList() {
  const tabsEl = $('#listTabs'), body = $('#listBody');
  if (!words.length) { tabsEl.innerHTML = ''; body.innerHTML = '<li>単語データがありません</li>'; return; }
  const maxNo = words[words.length - 1].no;
  const nTabs = Math.max(1, Math.ceil(maxNo / 100));
  if (settings.listTab == null || settings.listTab >= nTabs) {
    settings.listTab = settings.lastNo ? Math.min(nTabs - 1, Math.max(0, Math.floor((settings.lastNo - 1) / 100))) : 0;
  }
  let tabs = '';
  for (let i = 0; i < nTabs; i++) {
    tabs += `<button type="button" data-tab="${i}" class="${i === settings.listTab ? 'on' : ''}">${i * 100 + 1}-${(i + 1) * 100}</button>`;
  }
  tabsEl.innerHTML = tabs;
  const from = settings.listTab * 100 + 1, to = from + 99;
  const rows = words.filter(w => w.no >= from && w.no <= to);
  body.innerHTML = rows.length
    ? rows.map(w => `<li data-no="${w.no}"><span class="n">${w.no}</span><span class="w" lang="en">${esc(w.word)}</span>${markHtml(w.no)}</li>`).join('')
    : '<li>この範囲に単語はありません</li>';
  const on = tabsEl.querySelector('.on');
  if (on) on.scrollIntoView({ block: 'nearest', inline: 'center' });
}

/* =========================================================
 * 復習
 * ========================================================= */
function renderReview() {
  for (const b of document.querySelectorAll('#revType button')) b.classList.toggle('on', b.dataset.val === settings.revType);
  const want = { x: ['x'], t: ['t'], xt: ['x', 't'] }[settings.revType];
  const hit = w => latest[w.no] && want.includes(latest[w.no].m);
  const box = $('#revBlocks');
  if (!words.length) { box.innerHTML = '<p class="muted">単語データがありません</p>'; return; }
  const maxNo = words[words.length - 1].no;
  let html = `<button type="button" class="btn" data-from="1" data-to="${maxNo}" data-label="全部" ${words.filter(hit).length ? '' : 'disabled'}>
    <span>全部</span><span>${words.filter(hit).length}語</span></button>`;
  for (let s = 1; s <= maxNo; s += 50) {
    const e = s + 49;
    const n = words.filter(w => w.no >= s && w.no <= e && hit(w)).length;
    html += `<button type="button" class="btn" data-from="${s}" data-to="${e}" data-label="${s}-${e}" ${n ? '' : 'disabled'}>
      <span>${s}-${e}</span><span>${n}語</span></button>`;
  }
  box.innerHTML = html;
}

/* =========================================================
 * 成果
 * ========================================================= */
function renderStats() {
  const { today, week, ws } = todayAndWeek();
  $('#stToday').textContent = today;
  $('#stWeek').textContent = week;
  $('#stWeekLabel').textContent = `今週（${ws.getMonth() + 1}/${ws.getDate()}〜）`;
  const c = dailyCounts();
  const days = [];
  const now = new Date();
  for (let i = 13; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - i);
    days.push({ d, n: c[dateKey(d)] || 0 });
  }
  const max = Math.max(1, ...days.map(x => x.n));
  $('#chart').innerHTML = days.map((x, i) => `
    <div class="bar-col ${i === 13 ? 'today' : ''}" data-tip="${x.d.getMonth() + 1}/${x.d.getDate()}：${x.n}語" title="${x.d.getMonth() + 1}/${x.d.getDate()}：${x.n}語">
      <div class="bar" style="height:${(x.n / max) * 100}%"></div>
      <div class="bar-lbl">${x.d.getDate()}</div>
    </div>`).join('');
  $('#chartTip').textContent = '棒をタップすると数が見られます';
}

async function shareResult() {
  const { today, week, ws } = todayAndWeek();
  const d = new Date();
  const text = `英検準2級プラス 単語学習\n今日（${d.getMonth() + 1}/${d.getDate()}）：${today}語\n今週（${ws.getMonth() + 1}/${ws.getDate()}〜）：${week}語`;
  if (navigator.share) {
    try { await navigator.share({ text }); } catch (e) { /* キャンセル */ }
  } else {
    // Web Share API が使えないブラウザは LINE の共有ページを開く
    window.open('https://line.me/R/share?text=' + encodeURIComponent(text), '_blank');
  }
}

/* =========================================================
 * データ（取り込み・書き出し）
 * ========================================================= */
function toArr(v) {
  if (Array.isArray(v)) return v.map(s => String(s ?? '')).filter(s => s.trim());
  return v ? [String(v)] : [];
}
function normalizeWord(o) {
  if (!o || typeof o !== 'object') return null;
  const no = Number(o.no);
  if (!Number.isFinite(no)) return null;
  return {
    no,
    word: String(o.word ?? ''),
    ipa: String(o.ipa ?? ''),
    pos: String(o.pos ?? ''),
    meaning: String(o.meaning ?? ''),
    details: toArr(o.details),
    example_en: String(o.example_en ?? ''),
    example_ja: String(o.example_ja ?? ''),
    warnings: toArr(o.warnings),
  };
}
/** 貼り付けたテキストを JSON として読む（配列・1語・{words:[...]}・1行1語にも対応） */
function parseWordsText(text) {
  text = text.trim().replace(/^﻿/, '');
  let data;
  try { data = JSON.parse(text); }
  catch (e) {
    data = JSON.parse('[' + text.replace(/,\s*$/, '').replace(/\}\s*,?\s*\n\s*\{/g, '},{') + ']');
  }
  if (data && !Array.isArray(data)) data = Array.isArray(data.words) ? data.words : [data];
  return data;
}
function importWords(text) {
  let list;
  try { list = parseWordsText(text); } catch (e) { toast('JSONを読み取れませんでした。形式を確認してください'); return false; }
  const map = new Map(words.map(w => [w.no, w]));
  let added = 0, updated = 0, bad = 0;
  for (const o of list) {
    const w = normalizeWord(o);
    if (!w) { bad++; continue; }
    if (map.has(w.no)) updated++; else added++;
    map.set(w.no, w);
  }
  words = [...map.values()].sort((a, b) => a.no - b.no);
  save(KEY.words, words);
  toast(`追加 ${added}語 ／ 上書き ${updated}語` + (bad ? `\n番号がなく読めなかったもの ${bad}件` : ''));
  renderData();
  return true;
}

async function exportJson(obj, filename) {
  const json = JSON.stringify(obj, null, 2);
  const file = new File([json], filename, { type: 'application/json' });
  // iPhoneのホーム画面アプリではダウンロードが使えないので共有シート（「ファイルに保存」）を使う
  if (navigator.standalone && navigator.canShare && navigator.canShare({ files: [file] })) {
    try { await navigator.share({ files: [file] }); } catch (e) { /* キャンセル */ }
    return;
  }
  const url = URL.createObjectURL(file);
  const a = document.createElement('a');
  a.href = url; a.download = filename;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}
const today8 = () => dateKey(Date.now()).replace(/-/g, '');

function exportRecords() {
  const lat = {};
  for (const [no, r] of Object.entries(latest)) lat[no] = { mark: MARK[r.m], date: dateKey(r.t), time: timeStr(r.t), ts: r.t };
  exportJson({
    type: 'eikenP2-records',
    exportedAt: new Date().toISOString(),
    latest: lat,
    history: history.map(h => ({
      date: dateKey(h.t), time: timeStr(h.t), mode: h.d, no: h.n,
      word: (wordByNo(h.n) || {}).word || '', mark: MARK[h.m], ts: h.t,
    })),
  }, `eiken-records-${today8()}.json`);
}

function importRecords(text) {
  const REV = { '〇': 'o', '△': 't', '×': 'x' };
  let d;
  try { d = JSON.parse(text); } catch (e) { toast('ファイルを読み取れませんでした'); return; }
  if (!d || d.type !== 'eikenP2-records' || !Array.isArray(d.history)) { toast('学習記録のファイルではありません'); return; }
  if (!confirm('今の学習記録を、このファイルの内容に置きかえます。よろしいですか？')) return;
  latest = {};
  for (const [no, r] of Object.entries(d.latest || {})) if (REV[r.mark]) latest[no] = { m: REV[r.mark], t: +r.ts || 0 };
  history = d.history.filter(h => REV[h.mark]).map(h => ({ t: +h.ts || 0, n: +h.no, m: REV[h.mark], d: String(h.mode || '') }));
  save(KEY.latest, latest); save(KEY.history, history);
  toast(`記録を読み込みました（履歴 ${history.length}件）`);
  renderData();
}

function renderVoiceSel() {
  const sel = $('#voiceSel');
  if (!sel) return;
  sel.innerHTML = '<option value="">自動（アメリカ英語）</option>'
    + Speech.voices.map(v => `<option value="${esc(v.voiceURI)}">${esc(v.name)}（${esc(v.lang)}）</option>`).join('');
  sel.value = Speech.voices.some(v => v.voiceURI === settings.voiceURI) ? settings.voiceURI : '';
}
function renderData() {
  renderVoiceSel();
  $('#dataInfo').textContent = `単語 ${words.length}語 ／ 記録 ${Object.keys(latest).length}語 ／ 履歴 ${history.length}件`;
}

function readFile(input, cb) {
  const f = input.files[0];
  if (!f) return;
  const r = new FileReader();
  r.onload = () => cb(String(r.result));
  r.readAsText(f);
  input.value = '';
}

/* =========================================================
 * 起動
 * ========================================================= */
function init() {
  Speech.init();

  // 速度（0.3〜1.5）
  const rs = $('#rateSel');
  for (let r = 3; r <= 15; r++) rs.insertAdjacentHTML('beforeend', `<option value="${r / 10}">${(r / 10).toFixed(1)}x</option>`);
  rs.value = String(settings.rate);
  if (rs.value === '') { rs.value = String(DEFAULT_RATE); settings.rate = DEFAULT_RATE; }
  rs.addEventListener('change', () => { settings.rate = parseFloat(rs.value); saveSettings(); });

  // ホーム
  $('#startBtn').addEventListener('click', () => startLearn(resumeIndex())); // このタップで iPhone の音が出るようになる
  document.addEventListener('click', e => {
    const g = e.target.closest('[data-go]');
    if (g) show(g.dataset.go);
  });

  // 学習画面
  $('#studyHome').addEventListener('click', () => show('home'));
  $('#exToggle').addEventListener('click', toggleExample);
  $('.controls').addEventListener('click', e => {
    const b = e.target.closest('[data-act]');
    if (b) onControl(b.dataset.act);
  });

  // 一覧
  $('#listTabs').addEventListener('click', e => {
    const b = e.target.closest('[data-tab]');
    if (!b) return;
    settings.listTab = +b.dataset.tab; saveSettings(); renderList(); window.scrollTo(0, 0);
  });
  $('#listBody').addEventListener('click', e => {
    const li = e.target.closest('[data-no]');
    if (!li) return;
    startLearn(words.findIndex(w => w.no === +li.dataset.no));
  });

  // 復習
  $('#revType').addEventListener('click', e => {
    const b = e.target.closest('[data-val]');
    if (!b) return;
    settings.revType = b.dataset.val; saveSettings(); renderReview();
  });
  $('#revBlocks').addEventListener('click', e => {
    const b = e.target.closest('[data-from]');
    if (!b || b.disabled) return;
    startReview(settings.revType, +b.dataset.from, +b.dataset.to, b.dataset.label);
  });

  // 成果
  $('#chart').addEventListener('click', e => {
    const c = e.target.closest('.bar-col');
    if (!c) return;
    for (const x of document.querySelectorAll('.bar-col')) x.classList.toggle('sel', x === c);
    $('#chartTip').textContent = c.dataset.tip;
  });
  $('#shareBtn').addEventListener('click', shareResult);

  // データ
  $('#importPaste').addEventListener('click', () => {
    const t = $('#importText').value;
    if (!t.trim()) { toast('JSONを貼り付けてください'); return; }
    if (importWords(t)) $('#importText').value = '';
  });
  $('#importFile').addEventListener('change', e => readFile(e.target, importWords));
  $('#importRecords').addEventListener('change', e => readFile(e.target, importRecords));
  $('#expWords').addEventListener('click', () => {
    if (!words.length) { toast('単語データがありません'); return; }
    exportJson(words, `eiken-words-${today8()}.json`);
  });
  $('#expRecords').addEventListener('click', exportRecords);
  $('#voiceSel').addEventListener('change', e => {
    settings.voiceURI = e.target.value; saveSettings();
    Speech.cancel(); Speech.speakTimes('This is the selected voice.', 1);
  });
  $('#delRecords').addEventListener('click', () => {
    if (!confirm('学習記録（〇△×・履歴・学習数）をすべて削除します。よろしいですか？')) return;
    latest = {}; history = [];
    save(KEY.latest, latest); save(KEY.history, history);
    toast('学習記録を削除しました'); renderData();
  });
  $('#delWords').addEventListener('click', () => {
    if (!confirm('単語データをすべて削除します。よろしいですか？\n（学習記録は残ります）')) return;
    words = []; save(KEY.words, words); settings.lastNo = null; saveSettings();
    toast('単語データを削除しました'); renderData();
  });

  show('home');

  if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
  if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
    navigator.serviceWorker.register('sw.js').catch(() => {});
  }
}

document.addEventListener('DOMContentLoaded', init);
