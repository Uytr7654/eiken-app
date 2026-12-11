'use strict';

/* =========================================================
 * 保存まわり
 * 単語データはリポジトリには含めず、この端末のブラウザ内
 * （localStorage）にだけ保存します。
 * ========================================================= */
const KEYS = {
  words: 'eiken.words.v1',
  settings: 'eiken.settings.v1',
  reading: 'eiken.reading.v1',
};

function load(key, fallback) {
  try {
    const v = localStorage.getItem(key);
    return v ? JSON.parse(v) : fallback;
  } catch (e) {
    return fallback;
  }
}
function save(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch (e) {
    toast('保存できませんでした（容量不足の可能性があります）');
  }
}

const state = {
  words: load(KEYS.words, []),
  settings: Object.assign(
    { rate: 1.0, quizMode: 'en2ja', quizScope: 'all', voiceURI: '', autoSpeak: true, view: 'quiz' },
    load(KEYS.settings, {})
  ),
  reading: load(KEYS.reading, {}), // { passageId: { best, total, last } }
};
const saveWords = () => save(KEYS.words, state.words);
const saveSettings = () => save(KEYS.settings, state.settings);
const saveReading = () => save(KEYS.reading, state.reading);

/* =========================================================
 * 小さな道具
 * ========================================================= */
const $ = (sel, root = document) => root.querySelector(sel);
function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
function uid() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
}
function shuffle(arr) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}
function toast(msg) {
  const t = $('#toast');
  t.textContent = msg;
  t.hidden = false;
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => { t.hidden = true; }, 2400);
}
const norm = s => String(s || '').trim().toLowerCase();
const findWordByEn = (en, exceptId) => state.words.find(w => norm(w.en) === norm(en) && w.id !== exceptId);
function newWord(en, ja, ex = '') {
  return { id: uid(), en: en.trim(), ja: ja.trim(), ex: ex.trim(), ok: 0, ng: 0, streak: 0, last: 0, added: Date.now() };
}
/** 苦手＝間違えたことがあり、まだ3回連続で正解していない単語 */
const isWeak = w => w.ng > 0 && (w.streak || 0) < 3;

/* =========================================================
 * 読み上げ（Web Speech API）
 * ========================================================= */
const Speech = {
  supported: 'speechSynthesis' in window,
  voices: [],
  last: '',
  init() {
    if (!this.supported) return;
    const loadVoices = () => {
      this.voices = speechSynthesis.getVoices().filter(v => /^en([-_]|$)/i.test(v.lang));
      if (state.settings.view === 'settings') renderSettings();
    };
    loadVoices();
    if (speechSynthesis.addEventListener) speechSynthesis.addEventListener('voiceschanged', loadVoices);
    else speechSynthesis.onvoiceschanged = loadVoices;
  },
  voice() {
    const vs = this.voices;
    return vs.find(v => v.voiceURI === state.settings.voiceURI)
      || vs.find(v => /en[-_]US/i.test(v.lang) && v.localService)
      || vs.find(v => /en[-_]US/i.test(v.lang))
      || vs[0] || null;
  },
  /** 長い文章は途中で止まる端末があるので、文ごとに分けて順番に読む */
  speak(text, remember = true) {
    if (!this.supported) { toast('この端末・ブラウザは読み上げに対応していません'); return; }
    text = String(text || '').trim();
    if (!text) return;
    if (remember) this.last = text;
    speechSynthesis.cancel();
    const parts = text.match(/[^.!?]+[.!?]+["')\]]*\s*|[^.!?]+$/g) || [text];
    const v = this.voice();
    for (const p of parts) {
      const s = p.trim();
      if (!s) continue;
      const u = new SpeechSynthesisUtterance(s);
      u.lang = v ? v.lang : 'en-US';
      if (v) u.voice = v;
      u.rate = state.settings.rate;
      speechSynthesis.speak(u);
    }
  },
  again() {
    if (this.last) this.speak(this.last);
    else toast('まだ何も読み上げていません');
  },
  stop() {
    if (this.supported) speechSynthesis.cancel();
  },
};

/* =========================================================
 * 画面切りかえ
 * ========================================================= */
const TITLES = { quiz: '単語クイズ', reading: '長文読解', words: '単語帳', settings: '設定' };
const RENDER = {
  quiz: () => renderQuiz(),
  reading: () => renderReading(),
  words: () => renderWords(),
  settings: () => renderSettings(),
};

function showView(name) {
  if (!RENDER[name]) name = 'quiz';
  state.settings.view = name;
  saveSettings();
  for (const sec of document.querySelectorAll('.view')) sec.hidden = sec.id !== 'view-' + name;
  for (const b of document.querySelectorAll('.tabbar button')) b.classList.toggle('active', b.dataset.view === name);
  $('#title').textContent = TITLES[name];
  $('#speechbar').hidden = name === 'settings';
  if (name === 'quiz' && !quiz.current) nextQuestion(false);
  else RENDER[name]();
  window.scrollTo(0, 0);
}

/* =========================================================
 * 単語クイズ（間違えた単語ほど多く出題）
 * ========================================================= */
const quiz = {
  current: null,
  choices: null,   // 4択の選択肢（単語オブジェクト）。4語未満のときは null（カード形式）
  answered: false,
  picked: null,
  revealed: false, // カード形式で答えを見たか
  recent: [],      // 直近に出た単語（すぐ同じ単語が出ないように）
  session: { n: 0, ok: 0 },
};

/** 出題の重み：間違いが多いほど大きく、連続正解するほど小さく。未出題はやや優先。 */
function weightOf(w) {
  let x = (1 + (w.ng || 0) * 2) / (1 + (w.streak || 0) * 1.5);
  if ((w.ok || 0) + (w.ng || 0) === 0) x += 1;
  return Math.max(0.15, x);
}

function quizPool() {
  return state.settings.quizScope === 'weak' ? state.words.filter(isWeak) : state.words;
}

function pickWord(pool) {
  const avoid = Math.min(3, Math.floor(pool.length / 2));
  const recent = new Set(quiz.recent.slice(-avoid));
  const cands = avoid > 0 ? pool.filter(w => !recent.has(w.id)) : pool;
  const weights = cands.map(weightOf);
  let r = Math.random() * weights.reduce((a, b) => a + b, 0);
  for (let i = 0; i < cands.length; i++) {
    r -= weights[i];
    if (r <= 0) return cands[i];
  }
  return cands[cands.length - 1];
}

function nextQuestion(autoSpeak = true) {
  quiz.answered = false;
  quiz.picked = null;
  quiz.revealed = false;
  quiz.current = null;
  quiz.choices = null;
  const pool = quizPool();
  if (pool.length) {
    const w = pickWord(pool);
    quiz.current = w;
    quiz.recent.push(w.id);
    if (quiz.recent.length > 10) quiz.recent.shift();

    // 選択肢を作る（同じ表記の選択肢が並ばないようにする）
    const key = state.settings.quizMode === 'en2ja' ? 'ja' : 'en';
    const used = new Set([norm(w[key])]);
    const distractors = [];
    for (const o of shuffle(state.words.filter(x => x.id !== w.id))) {
      if (used.has(norm(o[key]))) continue;
      used.add(norm(o[key]));
      distractors.push(o);
      if (distractors.length === 3) break;
    }
    if (distractors.length >= 3) quiz.choices = shuffle([w, ...distractors]);
  }
  renderQuiz();
  if (autoSpeak && quiz.current && state.settings.autoSpeak && state.settings.quizMode === 'en2ja') {
    Speech.speak(quiz.current.en);
  }
}

function record(w, correct) {
  if (correct) {
    w.ok = (w.ok || 0) + 1;
    w.streak = (w.streak || 0) + 1;
    quiz.session.ok++;
  } else {
    w.ng = (w.ng || 0) + 1;
    w.streak = 0;
  }
  w.last = Date.now();
  quiz.session.n++;
  saveWords();
}

function answerQuiz(choiceId) {
  if (quiz.answered || !quiz.current) return;
  const w = quiz.current;
  const correct = choiceId === w.id;
  quiz.answered = true;
  quiz.picked = choiceId;
  record(w, correct);
  renderQuiz();
  if (state.settings.autoSpeak && state.settings.quizMode === 'ja2en') Speech.speak(w.en);
}

function renderQuiz() {
  const v = $('#view-quiz');
  const s = state.settings;
  const weakCount = state.words.filter(isWeak).length;
  const en2ja = s.quizMode === 'en2ja';
  let html = `
    <div class="seg-row">
      <div class="seg" role="group" aria-label="出題形式">
        <button type="button" data-act="mode" data-val="en2ja" class="${en2ja ? 'on' : ''}">英→日</button>
        <button type="button" data-act="mode" data-val="ja2en" class="${!en2ja ? 'on' : ''}">日→英</button>
      </div>
      <div class="seg" role="group" aria-label="出題範囲">
        <button type="button" data-act="scope" data-val="all" class="${s.quizScope === 'all' ? 'on' : ''}">全部 ${state.words.length}</button>
        <button type="button" data-act="scope" data-val="weak" class="${s.quizScope === 'weak' ? 'on' : ''}">苦手 ${weakCount}</button>
      </div>
    </div>
    <p class="muted small">今回：${quiz.session.n}問中 ${quiz.session.ok}問正解${quiz.session.n ? `（${Math.round(quiz.session.ok / quiz.session.n * 100)}%）` : ''}</p>`;

  const w = quiz.current;
  if (!state.words.length) {
    html += `
      <div class="card empty">
        <div class="big-emoji">📚</div>
        <p>まだ単語が登録されていません。<br>「単語帳」から単語を追加してください。</p>
        <button type="button" class="btn primary" data-act="go-words">単語を追加する</button>
      </div>`;
  } else if (!w) {
    html += `
      <div class="card empty">
        <div class="big-emoji">🎉</div>
        <p>苦手な単語はありません！</p>
        <button type="button" class="btn primary" data-act="scope" data-val="all">全部の単語で出題</button>
      </div>`;
  } else {
    const promptText = en2ja ? w.en : w.ja;
    const badge = isWeak(w) ? '<span class="badge">苦手</span>'
      : (w.ok + w.ng === 0 ? '<span class="badge new">初出題</span>' : '<span></span>');
    html += `<div class="card">
      <div class="card-top">${badge}
        <button type="button" class="btn small" data-act="edit">✏️ 修正</button>
      </div>
      <div class="prompt ${en2ja ? 'en' : ''}" lang="${en2ja ? 'en' : 'ja'}">${esc(promptText)}</div>
      ${en2ja ? '<div class="prompt-speak"><button type="button" class="chip" data-act="speak-word">🔊 発音を聞く</button></div>' : ''}`;

    if (quiz.choices) {
      // 4択
      html += '<div class="choices">' + quiz.choices.map((c, i) => {
        let cls = '';
        if (quiz.answered) cls = c.id === w.id ? 'correct' : (c.id === quiz.picked ? 'wrong' : 'dim');
        return `<button type="button" class="choice ${cls}" data-act="choose" data-id="${esc(c.id)}" ${quiz.answered ? 'disabled' : ''}
          ${en2ja ? '' : 'lang="en"'}>${i + 1}. ${esc(en2ja ? c.ja : c.en)}</button>`;
      }).join('') + '</div>';
      if (!quiz.answered) {
        html += '<button type="button" class="btn dontknow" data-act="choose" data-id="">🤔 わからない</button>';
      }
    } else if (!quiz.answered) {
      // 単語が4語未満のときはカード形式
      html += `<p class="muted small center">※ 単語が4語以上になると4択クイズになります</p>`;
      if (!quiz.revealed) {
        html += '<button type="button" class="btn primary big" data-act="reveal">答えを見る</button>';
      } else {
        html += `<div class="answer-reveal">${esc(en2ja ? w.ja : w.en)}</div>
          <div class="row">
            <button type="button" class="btn big" style="flex:1" data-act="self" data-val="1">⭕ わかった</button>
            <button type="button" class="btn big" style="flex:1" data-act="self" data-val="0">❌ まだ</button>
          </div>`;
      }
    }

    if (quiz.answered) {
      const ok = quiz.picked === w.id;
      html += `
        <div class="feedback ${ok ? 'ok' : 'ng'}">
          <div class="fb-title">${ok ? '⭕ 正解！' : '❌ 不正解'}</div>
          <div class="fb-word" lang="en">${esc(w.en)}
            <button type="button" class="icon-btn" data-act="speak-word" aria-label="発音">🔊</button></div>
          <div>${esc(w.ja)}</div>
          ${w.ex ? `<div class="ex" lang="en"><span>${esc(w.ex)}</span>
            <button type="button" class="icon-btn" data-act="speak-ex" aria-label="例文を読む">🔊</button></div>` : ''}
          <div class="muted small">この単語の成績：⭕${w.ok}回 ❌${w.ng}回${isWeak(w) ? '（苦手リスト入り）' : ''}</div>
        </div>
        <button type="button" class="btn primary big" data-act="next">次へ →</button>`;
    }
    html += '</div>';
  }
  v.innerHTML = html;
}

function onQuizClick(e) {
  const b = e.target.closest('[data-act]');
  if (!b) return;
  const w = quiz.current;
  switch (b.dataset.act) {
    case 'mode':
      state.settings.quizMode = b.dataset.val; saveSettings(); nextQuestion(); break;
    case 'scope':
      state.settings.quizScope = b.dataset.val; saveSettings(); nextQuestion(); break;
    case 'choose':
      answerQuiz(b.dataset.id); break;
    case 'reveal':
      quiz.revealed = true; renderQuiz();
      if (state.settings.autoSpeak && w) Speech.speak(w.en);
      break;
    case 'self':
      if (!w) return;
      record(w, b.dataset.val === '1');
      nextQuestion(); break;
    case 'next':
      nextQuestion(); break;
    case 'speak-word':
      if (w) Speech.speak(w.en); break;
    case 'speak-ex':
      if (w) Speech.speak(w.ex); break;
    case 'edit':
      if (w) openEdit(w, deleted => { if (deleted) nextQuestion(false); else renderQuiz(); });
      break;
    case 'go-words':
      showView('words'); break;
  }
}

/* =========================================================
 * 長文読解
 * ========================================================= */
const reading = { id: null, answers: {} }; // answers: { 問題番号: 選んだ番号 }
const PASSAGES = window.PASSAGES || [];
const currentPassage = () => PASSAGES.find(p => p.id === reading.id);

/** 空所 {{A}} を表示用・読み上げ用に置きかえる */
function fillBlanks(text, passage, forSpeech) {
  return text.replace(/\{\{(\w+)\}\}/g, (m, key) => {
    const qi = passage.questions.findIndex(q => q.blank === key);
    const answered = qi >= 0 && reading.answers[qi] !== undefined;
    const ans = answered ? passage.questions[qi].choices[passage.questions[qi].answer] : null;
    if (forSpeech) return answered ? ans : 'blank';
    return answered
      ? `<span class="blank filled">${esc(ans)}</span>`
      : `<span class="blank">（ ${esc(key)} ）</span>`;
  });
}
const paraHtml = (p, passage) => fillBlanks(esc(p), passage, false);
const paraSpeech = (p, passage) => fillBlanks(p, passage, true);

function renderReading() {
  const v = $('#view-reading');
  const p = currentPassage();
  if (!p) {
    v.innerHTML = '<p class="muted small">読みたい長文を選んでください。英文の読み上げや、答えたあとの解説も見られます。</p>'
      + PASSAGES.map(ps => {
        const r = state.reading[ps.id];
        const badge = r ? `<span class="score-badge">最高 ${r.best}/${r.total}</span>` : '<span class="score-badge none">未挑戦</span>';
        const words = ps.paragraphs.join(' ').split(/\s+/).length;
        return `<button type="button" class="card passage-item" data-act="open" data-id="${esc(ps.id)}">
          <h3>${esc(ps.title)}</h3>
          <div class="row small muted">${ps.format === 'email' ? '✉️ Eメール' : '📰 記事'} ・ 約${words}語 ・ ${ps.questions.length}問 <span class="spacer"></span>${badge}</div>
        </button>`;
      }).join('');
    return;
  }

  const total = p.questions.length;
  const doneCount = Object.keys(reading.answers).length;
  const score = p.questions.filter((q, i) => reading.answers[i] === q.answer).length;

  let html = `<div class="row">
      <button type="button" class="btn small" data-act="back">← 一覧へ</button>
      <span class="spacer"></span>
      <button type="button" class="btn small primary" data-act="speak-all">🔊 全文を読む</button>
    </div>
    <article class="card passage">
      <h2>${esc(p.title)}</h2>`;
  if (p.format === 'email' && p.header) {
    html += `<div class="mail-head" lang="en">
      <div><b>From:</b> ${esc(p.header.from)}</div>
      <div><b>To:</b> ${esc(p.header.to)}</div>
      ${p.header.date ? `<div><b>Date:</b> ${esc(p.header.date)}</div>` : ''}
      <div><b>Subject:</b> ${esc(p.header.subject)}</div>
    </div>`;
  }
  html += p.paragraphs.map((para, i) =>
    `<p class="para" lang="en"><button type="button" class="icon-btn para-speak" data-act="speak-para" data-i="${i}" aria-label="この段落を読む">🔊</button>${paraHtml(para, p)}</p>`
  ).join('');
  html += `<p class="muted small">🔊 で段落ごとに読み上げ。「🔁 もう一回」で同じところをもう一度聞けます。</p></article>
    <div class="card"><h2>問題（${doneCount}/${total}）</h2>`;

  p.questions.forEach((q, i) => {
    const picked = reading.answers[i];
    const answered = picked !== undefined;
    html += `<div class="q">
      <p class="q-text" lang="en"><span class="qnum">(${i + 1})</span>${esc(q.q)}</p>
      <div class="choices">` + q.choices.map((c, j) => {
        let cls = '';
        if (answered) cls = j === q.answer ? 'correct' : (j === picked ? 'wrong' : 'dim');
        return `<button type="button" class="choice ${cls}" lang="en" data-act="answer" data-q="${i}" data-c="${j}" ${answered ? 'disabled' : ''}>${j + 1}. ${esc(c)}</button>`;
      }).join('') + '</div>';
    if (answered) {
      const ok = picked === q.answer;
      html += `<div class="feedback ${ok ? 'ok' : 'ng'}">
        <div class="fb-title">${ok ? '⭕ 正解！' : `❌ 不正解（正解は ${q.answer + 1}）`}</div>
        <div class="exp">${esc(q.explanation)}</div>
      </div>`;
    }
    html += '</div>';
  });

  if (doneCount === total) {
    html += `<div class="feedback ${score === total ? 'ok' : 'ng'}" style="margin-top:18px">
        <div class="result-box">結果：${total}問中 ${score}問正解 ${score === total ? '🎉' : ''}</div>
      </div>
      <button type="button" class="btn primary big" data-act="retry">もう一度解く</button>`;
  }
  html += '</div>';
  v.innerHTML = html;
}

function onReadingClick(e) {
  const b = e.target.closest('[data-act]');
  if (!b) return;
  const p = currentPassage();
  switch (b.dataset.act) {
    case 'open':
      reading.id = b.dataset.id; reading.answers = {};
      renderReading(); window.scrollTo(0, 0); break;
    case 'back':
      Speech.stop(); reading.id = null; renderReading(); window.scrollTo(0, 0); break;
    case 'speak-all':
      if (p) Speech.speak(p.paragraphs.map(x => paraSpeech(x, p)).join(' ')); break;
    case 'speak-para':
      if (p) Speech.speak(paraSpeech(p.paragraphs[+b.dataset.i], p)); break;
    case 'answer': {
      if (!p) return;
      const qi = +b.dataset.q;
      if (reading.answers[qi] !== undefined) return;
      reading.answers[qi] = +b.dataset.c;
      const total = p.questions.length;
      if (Object.keys(reading.answers).length === total) {
        const score = p.questions.filter((q, i) => reading.answers[i] === q.answer).length;
        const prev = state.reading[p.id];
        state.reading[p.id] = { best: Math.max(score, prev ? prev.best : 0), total, last: score };
        saveReading();
      }
      renderReading();
      break;
    }
    case 'retry':
      reading.answers = {}; renderReading(); window.scrollTo(0, 0); break;
  }
}

/* =========================================================
 * 単語帳（追加・一覧・修正）
 * ========================================================= */
const wordsUI = { query: '', sort: 'weak' };

function renderWords() {
  const v = $('#view-words');
  v.innerHTML = `
    <p class="muted small">単語はこのスマホのブラウザの中だけに保存されます（GitHubには保存されません）。機種変更などに備えて、ときどき「設定」からバックアップしてください。</p>
    <details class="card" ${state.words.length ? '' : 'open'}>
      <summary>➕ 単語を1つ追加</summary>
      <form id="addForm">
        <label>英単語<input name="en" required autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" placeholder="例：achieve"></label>
        <label>意味<input name="ja" required autocomplete="off" placeholder="例：達成する"></label>
        <label>例文（任意）<input name="ex" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="例：She achieved her goal."></label>
        <button type="submit" class="btn primary big">追加する</button>
      </form>
    </details>
    <details class="card">
      <summary>📋 まとめて追加</summary>
      <p class="small muted">1行に1語ずつ「英単語,意味」の形で入力します。<br>
      Excel・Googleスプレッドシートからコピーした「英単語｜意味｜例文」の3列にも対応しています（タブ区切り）。</p>
      <textarea id="bulkText" rows="6" autocapitalize="off" spellcheck="false" placeholder="achieve,達成する&#10;environment,環境&#10;opportunity,機会"></textarea>
      <button type="button" class="btn primary big" data-act="bulk">まとめて追加する</button>
    </details>
    <div class="toolbar">
      <input type="search" id="wordSearch" placeholder="🔍 検索" value="${esc(wordsUI.query)}" autocapitalize="off">
      <select id="wordSort" aria-label="並び順">
        <option value="weak">苦手順</option>
        <option value="new">新しい順</option>
        <option value="abc">ABC順</option>
      </select>
    </div>
    <div id="wordListWrap"></div>`;
  $('#wordSort').value = wordsUI.sort;
  renderWordList();
}

function renderWordList() {
  const wrap = $('#wordListWrap');
  if (!wrap) return;
  const q = norm(wordsUI.query);
  let list = state.words.filter(w => !q || norm(w.en).includes(q) || norm(w.ja).includes(q));
  if (wordsUI.sort === 'weak') list.sort((a, b) => weightOf(b) - weightOf(a) || b.ng - a.ng);
  else if (wordsUI.sort === 'new') list.sort((a, b) => (b.added || 0) - (a.added || 0));
  else list.sort((a, b) => a.en.localeCompare(b.en, 'en', { sensitivity: 'base' }));

  const weak = state.words.filter(isWeak).length;
  let html = `<p class="small muted">全${state.words.length}語（苦手 ${weak}語）${q ? ` ・ 検索結果 ${list.length}語` : ''}</p>`;
  if (!list.length) {
    html += `<p class="muted center">${state.words.length ? '見つかりませんでした' : 'まだ単語がありません'}</p>`;
  } else {
    html += '<ul class="wordlist">' + list.map(w => `
      <li>
        <div class="w-main">
          <div class="w-en" lang="en">${esc(w.en)}</div>
          <div class="w-ja">${esc(w.ja)}</div>
        </div>
        <div class="w-stat">⭕${w.ok || 0} <span class="${isWeak(w) ? 'weak' : ''}">❌${w.ng || 0}</span></div>
        <button type="button" class="icon-btn" data-act="speak" data-id="${esc(w.id)}" aria-label="発音">🔊</button>
        <button type="button" class="icon-btn" data-act="edit" data-id="${esc(w.id)}" aria-label="修正">✏️</button>
      </li>`).join('') + '</ul>';
  }
  wrap.innerHTML = html;
}

/** まとめて追加のテキストを解析 */
function parseBulk(text) {
  const items = [];
  const bad = [];
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;
    let en, ja, ex = '';
    if (line.includes('\t')) {
      [en, ja, ex = ''] = line.split('\t').map(s => s.trim());
    } else {
      const m = line.match(/^([^,，]+)[,，](.+)$/);
      if (m) { en = m[1]; ja = m[2]; }
    }
    if (en && ja) items.push({ en: en.trim(), ja: ja.trim(), ex: (ex || '').trim() });
    else bad.push(line);
  }
  return { items, bad };
}

function onWordsClick(e) {
  const b = e.target.closest('[data-act]');
  if (!b) return;
  const w = state.words.find(x => x.id === b.dataset.id);
  switch (b.dataset.act) {
    case 'speak':
      if (w) Speech.speak(w.en); break;
    case 'edit':
      if (w) openEdit(w, () => renderWordList()); break;
    case 'bulk': {
      const ta = $('#bulkText');
      const { items, bad } = parseBulk(ta.value);
      let added = 0, dup = 0;
      for (const it of items) {
        if (findWordByEn(it.en)) { dup++; continue; }
        state.words.push(newWord(it.en, it.ja, it.ex));
        added++;
      }
      saveWords();
      ta.value = bad.join('\n');
      let msg = `${added}語を追加しました`;
      if (dup) msg += `（登録済み ${dup}語はスキップ）`;
      if (bad.length) msg += `。読み取れない行が${bad.length}行あります`;
      toast(msg);
      quiz.current = null;
      renderWordList();
      break;
    }
  }
}

function onWordsSubmit(e) {
  if (e.target.id !== 'addForm') return;
  e.preventDefault();
  const f = e.target;
  const en = f.en.value.trim(), ja = f.ja.value.trim(), ex = f.ex.value.trim();
  if (!en || !ja) return;
  const dup = findWordByEn(en);
  if (dup && !confirm(`「${dup.en}」はすでに登録されています（意味：${dup.ja}）。\nそれでも追加しますか？`)) return;
  state.words.push(newWord(en, ja, ex));
  saveWords();
  f.reset();
  f.en.focus();
  toast(`「${en}」を追加しました`);
  quiz.current = null;
  renderWordList();
}

/* =========================================================
 * 修正ダイアログ（クイズ画面・単語帳の両方から使う）
 * ========================================================= */
let editing = null; // { word, done }

function openEdit(word, done) {
  editing = { word, done };
  const f = $('#editForm');
  f.en.value = word.en;
  f.ja.value = word.ja;
  f.ex.value = word.ex || '';
  f.resetStats.checked = false;
  $('#editDialog').showModal();
}

function closeEdit() {
  $('#editDialog').close();
}

function initEditDialog() {
  const dlg = $('#editDialog');
  const f = $('#editForm');
  f.addEventListener('submit', e => {
    e.preventDefault();
    if (!editing) return;
    const en = f.en.value.trim(), ja = f.ja.value.trim(), ex = f.ex.value.trim();
    if (!en || !ja) { toast('英単語と意味は必ず入力してください'); return; }
    const w = editing.word;
    const dup = findWordByEn(en, w.id);
    if (dup && !confirm(`「${dup.en}」は別にも登録されています。このまま保存しますか？`)) return;
    Object.assign(w, { en, ja, ex });
    if (f.resetStats.checked) Object.assign(w, { ok: 0, ng: 0, streak: 0 });
    saveWords();
    const done = editing.done;
    editing = null;
    closeEdit();
    toast('修正しました');
    if (done) done(false);
  });
  $('#editCancel').addEventListener('click', () => { editing = null; closeEdit(); });
  $('#editDelete').addEventListener('click', () => {
    if (!editing) return;
    const w = editing.word;
    if (!confirm(`「${w.en}」を削除しますか？`)) return;
    state.words = state.words.filter(x => x.id !== w.id);
    saveWords();
    if (quiz.current && quiz.current.id === w.id) quiz.current = null;
    const done = editing.done;
    editing = null;
    closeEdit();
    toast('削除しました');
    if (done) done(true);
  });
  // 背景タップで閉じる
  dlg.addEventListener('click', e => { if (e.target === dlg) { editing = null; closeEdit(); } });
}

/* =========================================================
 * 設定・バックアップ
 * ========================================================= */
function renderSettings() {
  const v = $('#view-settings');
  const s = state.settings;
  const voiceOpts = Speech.voices.length
    ? Speech.voices.map(vc => `<option value="${esc(vc.voiceURI)}">${esc(vc.name)}（${esc(vc.lang)}）</option>`).join('')
    : '<option value="">（標準の声）</option>';
  v.innerHTML = `
    <div class="card">
      <h2>🔊 読み上げ</h2>
      ${Speech.supported ? '' : '<p class="small" style="color:var(--ng)">このブラウザは読み上げに対応していません。</p>'}
      <label>声<select id="voiceSel"><option value="">自動（アメリカ英語）</option>${Speech.voices.length ? voiceOpts : ''}</select></label>
      <label>速度：<b id="rate2Out">${s.rate.toFixed(1)}x</b>
        <input type="range" id="rate2" min="0.5" max="1.5" step="0.1" value="${s.rate}" style="width:100%"></label>
      <label class="check"><input type="checkbox" id="autoSpeak" ${s.autoSpeak ? 'checked' : ''}> クイズで英単語を自動で読み上げる</label>
      <button type="button" class="btn" data-act="test-voice" style="margin-top:10px">▶ テスト再生</button>
    </div>

    <div class="card stack">
      <h2>💾 バックアップ</h2>
      <p class="small muted">単語と成績は、このスマホのブラウザ内だけに保存されています。ブラウザのデータ削除や機種変更で消えるので、ときどき書き出して保存しておきましょう。</p>
      <button type="button" class="btn" data-act="export">⬇️ バックアップを書き出す（ファイル）</button>
      <button type="button" class="btn" data-act="copy-tsv">📋 単語一覧をコピー（スプレッドシート用）</button>
      <label class="btn" style="color:var(--text);margin-top:8px">⬆️ バックアップを読み込む
        <input type="file" id="importFile" accept=".json,application/json" hidden>
      </label>
      <p class="small muted" id="persistInfo"></p>
    </div>

    <div class="card stack">
      <h2>🧹 リセット</h2>
      <button type="button" class="btn" data-act="reset-stats">成績だけリセット（単語は残す）</button>
      <button type="button" class="btn danger" data-act="delete-all">すべての単語を削除</button>
    </div>

    <p class="small muted center">登録単語：${state.words.length}語</p>`;
  $('#voiceSel').value = Speech.voices.some(vc => vc.voiceURI === s.voiceURI) ? s.voiceURI : '';
  updatePersistInfo();
}

async function updatePersistInfo() {
  const el = $('#persistInfo');
  if (!el || !navigator.storage || !navigator.storage.persisted) return;
  try {
    const p = await navigator.storage.persisted();
    el.textContent = p ? '✅ データは消えにくい設定（永続化）になっています。' : 'ℹ️ ホーム画面に追加して使うと、データが消えにくくなります。';
  } catch (e) { /* 何もしない */ }
}

function exportBackup() {
  const data = {
    app: 'eiken-pre2plus',
    version: 1,
    exportedAt: new Date().toISOString(),
    words: state.words,
    reading: state.reading,
  };
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  const d = new Date();
  const pad = n => String(n).padStart(2, '0');
  a.href = url;
  a.download = `eiken-backup-${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}.json`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
  toast('バックアップを書き出しました');
}

function importBackup(file) {
  const reader = new FileReader();
  reader.onload = () => {
    let data;
    try { data = JSON.parse(reader.result); } catch (e) { toast('ファイルを読み込めませんでした'); return; }
    const list = Array.isArray(data) ? data : data.words;
    if (!Array.isArray(list)) { toast('バックアップの形式が正しくありません'); return; }
    const clean = list
      .filter(w => w && w.en && w.ja)
      .map(w => ({
        id: String(w.id || uid()), en: String(w.en), ja: String(w.ja), ex: String(w.ex || ''),
        ok: +w.ok || 0, ng: +w.ng || 0, streak: +w.streak || 0, last: +w.last || 0, added: +w.added || Date.now(),
      }));
    const replace = confirm(`${clean.length}語のデータがあります。\n\nOK → 今の単語をすべて置きかえる\nキャンセル → 今の単語に追加する（同じ単語は追加しない）`);
    if (replace) {
      state.words = clean;
      if (data.reading && typeof data.reading === 'object') { state.reading = data.reading; saveReading(); }
      toast(`${clean.length}語を読み込みました`);
    } else {
      let added = 0;
      for (const w of clean) {
        if (findWordByEn(w.en)) continue;
        if (state.words.some(x => x.id === w.id)) w.id = uid();
        state.words.push(w);
        added++;
      }
      toast(`${added}語を追加しました`);
    }
    saveWords();
    quiz.current = null;
    renderSettings();
  };
  reader.readAsText(file);
}

async function copyTsv() {
  const text = state.words.map(w => [w.en, w.ja, w.ex || ''].join('\t')).join('\n');
  try {
    await navigator.clipboard.writeText(text);
    toast(`${state.words.length}語をコピーしました`);
  } catch (e) {
    toast('コピーできませんでした');
  }
}

function onSettingsClick(e) {
  const b = e.target.closest('[data-act]');
  if (!b) return;
  switch (b.dataset.act) {
    case 'test-voice':
      Speech.speak('Hello! Let\'s study English together. This is the reading speed.'); break;
    case 'export':
      exportBackup(); break;
    case 'copy-tsv':
      copyTsv(); break;
    case 'reset-stats':
      if (!confirm('すべての単語の成績（正解・不正解の回数）と長文の記録をリセットしますか？')) return;
      for (const w of state.words) Object.assign(w, { ok: 0, ng: 0, streak: 0, last: 0 });
      state.reading = {};
      saveWords(); saveReading();
      quiz.session = { n: 0, ok: 0 };
      toast('成績をリセットしました');
      renderSettings();
      break;
    case 'delete-all':
      if (!state.words.length) { toast('単語はありません'); return; }
      if (!confirm(`${state.words.length}語をすべて削除します。よろしいですか？`)) return;
      if (!confirm('本当に削除しますか？（元に戻せません。必要ならバックアップを先に書き出してください）')) return;
      state.words = [];
      saveWords();
      quiz.current = null;
      toast('すべての単語を削除しました');
      renderSettings();
      break;
  }
}

function onSettingsChange(e) {
  const t = e.target;
  if (t.id === 'voiceSel') {
    state.settings.voiceURI = t.value; saveSettings();
    Speech.speak('This is the selected voice.', false);
  } else if (t.id === 'autoSpeak') {
    state.settings.autoSpeak = t.checked; saveSettings();
  } else if (t.id === 'importFile' && t.files[0]) {
    importBackup(t.files[0]);
    t.value = '';
  }
}

/* =========================================================
 * 速度スライダー（上のバーと設定画面で共通）
 * ========================================================= */
function setRate(r) {
  r = Math.min(1.5, Math.max(0.5, Math.round(r * 10) / 10));
  state.settings.rate = r;
  saveSettings();
  $('#rate').value = r;
  $('#rateOut').textContent = r.toFixed(1) + 'x';
  const r2 = $('#rate2'); if (r2) r2.value = r;
  const r2o = $('#rate2Out'); if (r2o) r2o.textContent = r.toFixed(1) + 'x';
}

/* =========================================================
 * 起動
 * ========================================================= */
function init() {
  Speech.init();
  initEditDialog();

  $('#rate').addEventListener('input', e => setRate(parseFloat(e.target.value)));
  $('#againBtn').addEventListener('click', () => Speech.again());
  $('#stopBtn').addEventListener('click', () => Speech.stop());
  setRate(state.settings.rate);

  for (const b of document.querySelectorAll('.tabbar button')) {
    b.addEventListener('click', () => { Speech.stop(); showView(b.dataset.view); });
  }

  $('#view-quiz').addEventListener('click', onQuizClick);
  $('#view-reading').addEventListener('click', onReadingClick);
  $('#view-words').addEventListener('click', onWordsClick);
  $('#view-words').addEventListener('submit', onWordsSubmit);
  $('#view-words').addEventListener('input', e => {
    if (e.target.id === 'wordSearch') { wordsUI.query = e.target.value; renderWordList(); }
  });
  $('#view-words').addEventListener('change', e => {
    if (e.target.id === 'wordSort') { wordsUI.sort = e.target.value; renderWordList(); }
  });
  $('#view-settings').addEventListener('click', onSettingsClick);
  $('#view-settings').addEventListener('change', onSettingsChange);
  $('#view-settings').addEventListener('input', e => {
    if (e.target.id === 'rate2') setRate(parseFloat(e.target.value));
  });

  showView(state.settings.view);

  // ホーム画面に追加したときにデータが消えにくくなるよう依頼
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});

  // オフラインでも使えるように
  if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
    navigator.serviceWorker.register('sw.js').catch(() => {});
  }
}

document.addEventListener('DOMContentLoaded', init);
