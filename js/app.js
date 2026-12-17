/* =========================================================
   Puzzle Challenge – kiosk stopwatch + leaderboard
   Everything runs in the browser. Scores are kept in this
   device's localStorage, so no internet or server is needed.
   ========================================================= */
(() => {
  'use strict';

  // ---------------- Settings you may want to change ----------------
  const CONFIG = {
    COUNTDOWN_SECONDS: 3,          // 3-2-1-GO before the stopwatch starts (0 = start instantly)
    TOP_N: 10,                     // rows shown on the leaderboard
    MAX_STORED: 500,               // players kept on the device (top 10 are never dropped)
    MIN_RUN_MS: 3000,              // FINISH is ignored for the first 3 s (stops accidental double taps)
    MAX_RUN_MS: 2 * 60 * 60 * 1000,// a game left running for 2 h is cancelled automatically
    ATTRACT_AFTER_MS: 45000,       // idle game screen shows the leaderboard after 45 s (0 = off)
    BOARD_RETURN_MS: 25000,        // leaderboard goes back to the game screen after 25 s
    RESULT_AUTOSAVE_MS: 120000,    // name screen left alone for 2 min saves with a default name
    NAME_MAX: 14,
    ADMIN_PIN: '2580',             // hold the top-left corner 3 s, then enter this ('' = no PIN)
    ADMIN_HOLD_MS: 3000,
    SOUND: true,
  };

  const KEYS = {
    records: 'puzzleChallenge.records.v1',
    run: 'puzzleChallenge.run.v1',
    counter: 'puzzleChallenge.playerCounter.v1',
  };

  const $ = (s) => document.querySelector(s);
  const el = {
    screens: { home: $('#screenHome'), board: $('#screenBoard') },
    timer: $('#timer'), timerLabel: $('#timerLabel'), hint: $('#hint'),
    start: $('#btnStart'), finish: $('#btnFinish'), cancel: $('#btnCancel'),
    boardBtn: $('#btnBoard'), back: $('#btnBack'),
    boardList: $('#boardList'), boardSub: $('#boardSub'),
    countdown: $('#countdown'), countNum: $('#countNum'),
    result: $('#result'), resultTime: $('#resultTime'), resultRank: $('#resultRank'),
    nameText: $('#nameText'), keyboard: $('#keyboard'), save: $('#btnSave'), skip: $('#btnSkip'),
    confirm: $('#confirm'), confirmText: $('#confirmText'), confirmYes: $('#confirmYes'), confirmNo: $('#confirmNo'),
    admin: $('#admin'), adminPin: $('#adminPin'), adminPanel: $('#adminPanel'), pinDots: $('#pinDots'), pinPad: $('#pinPad'),
    adminStats: $('#adminStats'), adminList: $('#adminList'), exportBtn: $('#btnExport'), clearAll: $('#btnClearAll'),
    hotspot: $('#adminHotspot'), video: $('#bgVideo'), confetti: $('#confetti'),
  };

  // ---------------- Storage ----------------
  function readJSON(key, fallback) {
    try { const v = JSON.parse(localStorage.getItem(key)); return v ?? fallback; } catch { return fallback; }
  }
  function writeJSON(key, value) {
    try { localStorage.setItem(key, JSON.stringify(value)); } catch (e) { console.error('Save failed', e); }
  }
  function loadRecords() {
    const list = readJSON(KEYS.records, []);
    return Array.isArray(list) ? list.filter((r) => r && typeof r.ms === 'number' && r.id) : [];
  }
  const ranked = (list) => [...list].sort((a, b) => a.ms - b.ms || a.at - b.at);
  function trimRecords(list) {
    if (list.length <= CONFIG.MAX_STORED) return list;
    const top = ranked(list).slice(0, CONFIG.TOP_N);
    const ids = new Set(top.map((r) => r.id));
    const recent = list.filter((r) => !ids.has(r.id)).sort((a, b) => b.at - a.at).slice(0, CONFIG.MAX_STORED - top.length);
    return [...top, ...recent];
  }
  let records = loadRecords();
  function persistRecords() { records = trimRecords(records); writeJSON(KEYS.records, records); }
  function nextPlayerNumber() {
    const n = (parseInt(localStorage.getItem(KEYS.counter), 10) || records.length) + 1;
    localStorage.setItem(KEYS.counter, String(n));
    return n;
  }
  const rankOf = (ms) => records.filter((r) => r.ms <= ms).length + 1;

  // ---------------- Helpers ----------------
  const pad = (n) => String(n).padStart(2, '0');
  function fmt(ms) {
    ms = Math.max(0, Math.floor(ms));
    const cs = Math.floor(ms / 10) % 100, s = Math.floor(ms / 1000) % 60, m = Math.floor(ms / 60000), h = Math.floor(m / 60);
    return h ? `${h}:${pad(m % 60)}:${pad(s)}.${pad(cs)}` : `${pad(m)}:${pad(s)}.${pad(cs)}`;
  }
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const ordinal = (n) => n + (['th', 'st', 'nd', 'rd'][(n % 100 - 20) % 10] || ['th', 'st', 'nd', 'rd'][n % 100] || 'th');
  function initials(name) {
    const parts = name.trim().split(/\s+/).filter(Boolean);
    return ((parts[0] || '?')[0] + (parts.length > 1 ? parts[parts.length - 1][0] : (parts[0] || '')[1] || '')).toUpperCase();
  }
  function hue(str) { let h = 0; for (const c of str) h = (h * 31 + c.charCodeAt(0)) % 360; return h; }

  // ---------------- Sound (generated, works offline) ----------------
  let audio = null;
  function beep(freq = 880, dur = 0.15, type = 'sine', vol = 0.25) {
    if (!CONFIG.SOUND) return;
    try {
      audio = audio || new (window.AudioContext || window.webkitAudioContext)();
      if (audio.state === 'suspended') audio.resume();
      const o = audio.createOscillator(), g = audio.createGain(), t = audio.currentTime;
      o.type = type; o.frequency.value = freq;
      g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      o.connect(g).connect(audio.destination); o.start(t); o.stop(t + dur + 0.02);
    } catch { /* no audio available */ }
  }
  const fanfare = () => [523, 659, 784, 1047].forEach((f, i) => setTimeout(() => beep(f, 0.22, 'triangle', 0.3), i * 130));

  // ---------------- Screens & idle timers ----------------
  let screen = 'home';
  let idleTimer = 0;
  function showScreen(name, opts = {}) {
    screen = name;
    for (const [k, node] of Object.entries(el.screens)) node.classList.toggle('active', k === name);
    if (name === 'board') renderBoard(opts.highlight);
    resetIdle();
  }
  function resetIdle() {
    clearTimeout(idleTimer);
    if (phase === 'result' || overlayOpen()) return;
    if (screen === 'board') idleTimer = setTimeout(() => showScreen('home'), CONFIG.BOARD_RETURN_MS);
    else if (screen === 'home' && phase === 'idle' && CONFIG.ATTRACT_AFTER_MS)
      idleTimer = setTimeout(() => showScreen('board'), CONFIG.ATTRACT_AFTER_MS);
  }
  const overlayOpen = () => !el.admin.hidden || !el.confirm.hidden;

  // ---------------- Game state ----------------
  // phase: idle | countdown | running | result
  let phase = 'idle';
  let run = null; // { start: epoch ms, end?: epoch ms }
  let rafId = 0;

  function setPhase(p) {
    phase = p;
    document.body.classList.toggle('running', p === 'running');
    el.start.disabled = p !== 'idle';
    el.finish.disabled = p !== 'running';
    el.cancel.hidden = p !== 'running';
    el.boardBtn.style.visibility = p === 'idle' ? 'visible' : 'hidden';
    el.timerLabel.textContent = { idle: 'READY?', countdown: 'GET READY…', running: 'TIME', result: 'FINISHED' }[p];
    el.hint.classList.remove('warn');
    el.hint.innerHTML = {
      idle: 'Tap <b>START</b>, then build the puzzle as fast as you can!',
      countdown: 'Get ready…',
      running: 'Puzzle complete? Tap <b>FINISH</b>!',
      result: '',
    }[p];
    resetIdle();
  }

  function startGame() {
    if (phase !== 'idle') return;
    showScreen('home');
    el.timer.textContent = fmt(0);
    setPhase('countdown');
    const steps = [];
    for (let i = CONFIG.COUNTDOWN_SECONDS; i > 0; i--) steps.push(String(i));
    steps.push('GO!');
    el.countdown.hidden = false;
    let i = 0;
    const next = () => {
      const label = steps[i];
      el.countNum.textContent = label;
      // Drop the animation class and force a reflow first: setting the same
      // class again would not restart the animation, leaving 2 and 1 invisible.
      el.countNum.className = 'count-num';
      void el.countNum.offsetWidth;
      el.countNum.className = 'count-num pop' + (label === 'GO!' ? ' go' : '');
      if (label === 'GO!') {
        beep(1320, 0.4, 'square', 0.22);
        beginRun();
        setTimeout(() => { el.countdown.hidden = true; }, 700);
      } else {
        beep(660, 0.15, 'square', 0.2);
        i++;
        setTimeout(next, 1000);
      }
    };
    next();
  }

  function beginRun(existing) {
    run = existing || { start: Date.now() };
    writeJSON(KEYS.run, run);
    setPhase('running');
    cancelAnimationFrame(rafId);
    const tick = () => {
      if (phase !== 'running') return;
      const elapsed = Date.now() - run.start;
      el.timer.textContent = fmt(elapsed);
      if (elapsed > CONFIG.MAX_RUN_MS) { abandonGame(); return; }
      rafId = requestAnimationFrame(tick);
    };
    tick();
  }

  function finishGame() {
    if (phase !== 'running') return;
    const now = Date.now();
    if (now - run.start < CONFIG.MIN_RUN_MS) {
      el.hint.textContent = 'Too quick! Finish the puzzle first.';
      el.hint.classList.add('warn');
      return;
    }
    run.end = now;
    writeJSON(KEYS.run, run);     // survive a page reload while entering the name
    cancelAnimationFrame(rafId);
    el.timer.textContent = fmt(run.end - run.start);
    beep(988, 0.12, 'triangle', 0.3); setTimeout(() => beep(1319, 0.3, 'triangle', 0.3), 120);
    showResult();
  }

  function abandonGame() {
    cancelAnimationFrame(rafId);
    run = null;
    localStorage.removeItem(KEYS.run);
    el.timer.textContent = fmt(0);
    el.countdown.hidden = true;
    setPhase('idle');
  }

  // ---------------- Result + name entry ----------------
  let nameBuf = '';
  let autosaveTimer = 0;
  function showResult() {
    setPhase('result');
    const ms = run.end - run.start;
    const rank = rankOf(ms);
    el.resultTime.textContent = fmt(ms);
    el.resultRank.textContent = rank === 1
      ? (records.length ? '🏆 NEW RECORD! You are #1!' : '🏆 First time on the board — you are #1!')
      : rank <= CONFIG.TOP_N ? `⭐ You made the TOP ${CONFIG.TOP_N}: ${ordinal(rank)} place!`
      : `You placed ${ordinal(rank)} of ${records.length + 1}`;
    nameBuf = '';
    renderName();
    el.result.hidden = false;
    if (rank === 1) { fanfare(); confetti(); }
    armAutosave();
  }
  function armAutosave() {
    clearTimeout(autosaveTimer);
    autosaveTimer = setTimeout(() => saveResult(), CONFIG.RESULT_AUTOSAVE_MS);
  }
  function renderName() {
    el.nameText.innerHTML = nameBuf ? esc(nameBuf) : '<span class="placeholder">YOUR NAME</span>';
  }
  function saveResult() {
    if (phase !== 'result' || !run || !run.end) return;
    clearTimeout(autosaveTimer);
    const name = nameBuf.trim().replace(/\s+/g, ' ') || `PLAYER ${nextPlayerNumber()}`;
    if (nameBuf.trim()) nextPlayerNumber();
    const rec = {
      id: Date.now().toString(36) + Math.random().toString(36).slice(2, 7),
      name, ms: run.end - run.start, at: run.end,
    };
    records.push(rec);
    persistRecords();
    run = null;
    localStorage.removeItem(KEYS.run);
    el.result.hidden = true;
    el.timer.textContent = fmt(0);
    setPhase('idle');
    showScreen('board', { highlight: rec.id });
  }

  function buildKeyboard() {
    const rows = ['1234567890', 'QWERTYUIOP', 'ASDFGHJKL', 'ZXCVBNM⌫'];
    el.keyboard.innerHTML = rows.map((r) => `<div class="kb-row">${[...r].map((k) =>
      k === '⌫' ? '<button class="key wide" data-key="back" type="button">⌫ DEL</button>'
                : `<button class="key" data-key="${k}" type="button">${k}</button>`).join('')}</div>`).join('')
      + '<div class="kb-row"><button class="key space" data-key=" " type="button">SPACE</button>'
      + '<button class="key wide" data-key="-" type="button">-</button><button class="key wide" data-key="." type="button">.</button></div>';
    el.keyboard.addEventListener('pointerdown', (e) => {
      const k = e.target.closest('[data-key]');
      if (!k) return;
      e.preventDefault();
      const key = k.dataset.key;
      if (key === 'back') nameBuf = nameBuf.slice(0, -1);
      else if (nameBuf.length < CONFIG.NAME_MAX && !(key === ' ' && (!nameBuf || nameBuf.endsWith(' ')))) nameBuf += key;
      beep(1500, 0.03, 'square', 0.06);
      renderName();
      armAutosave();
    });
  }

  // ---------------- Leaderboard ----------------
  const clockSVG = '<svg viewBox="0 0 24 24"><circle cx="12" cy="13.5" r="7.5"/><path d="M12 9.5v4l2.5 2M9.5 2.5h5M12 2.5V6M18.5 6.5l1.5-1.5"/></svg>';
  function rowHTML(r, rank, me, i) {
    const medal = rank <= 3 ? ` medal r${rank}` : '';
    return `<li class="row${medal}${me ? ' me' : ''}" style="animation-delay:${i * 60}ms">
      <div class="rank"><span>${rank}</span></div>
      <div class="avatar" style="background:hsl(${hue(r.name)} 70% 42%)">${esc(initials(r.name))}</div>
      <div class="name">${esc(r.name)}</div>
      <div class="time">${clockSVG}${fmt(r.ms)}</div></li>`;
  }
  function renderBoard(highlightId) {
    const all = ranked(records);
    el.boardSub.textContent = all.length ? `${all.length} PLAYER${all.length === 1 ? '' : 'S'} SO FAR` : '';
    if (!all.length) {
      el.boardList.innerHTML = '<li class="empty">No times yet.<br>Be the first on the board!</li>';
      return;
    }
    const top = all.slice(0, CONFIG.TOP_N);
    let html = top.map((r, i) => rowHTML(r, i + 1, r.id === highlightId, i)).join('');
    const myIndex = highlightId ? all.findIndex((r) => r.id === highlightId) : -1;
    if (myIndex >= CONFIG.TOP_N) html += `<li class="gap">⋮</li>` + rowHTML(all[myIndex], myIndex + 1, true, top.length + 1);
    el.boardList.innerHTML = html;
  }

  // ---------------- Confirm dialog ----------------
  function confirmDialog(text, onYes) {
    el.confirmText.textContent = text;
    el.confirm.hidden = false;
    clearTimeout(idleTimer);
    const close = () => { el.confirm.hidden = true; el.confirmYes.onclick = el.confirmNo.onclick = null; resetIdle(); };
    el.confirmNo.onclick = close;
    el.confirmYes.onclick = () => { close(); onYes(); };
  }

  // ---------------- Admin (hidden) ----------------
  let holdTimer = 0, pin = '';
  function openAdmin() {
    el.admin.hidden = false;
    clearTimeout(idleTimer);
    pin = '';
    renderPin();
    el.adminPin.hidden = !CONFIG.ADMIN_PIN;
    el.adminPanel.hidden = !!CONFIG.ADMIN_PIN;
    if (!CONFIG.ADMIN_PIN) renderAdmin();
  }
  function closeAdmin() { el.admin.hidden = true; resetIdle(); if (screen === 'board') renderBoard(); }
  function renderPin() {
    el.pinDots.innerHTML = [...CONFIG.ADMIN_PIN].map((_, i) => `<i class="${i < pin.length ? 'on' : ''}"></i>`).join('');
  }
  function buildPinPad() {
    el.pinPad.innerHTML = ['1', '2', '3', '4', '5', '6', '7', '8', '9', 'C', '0', '⌫']
      .map((k) => `<button class="key" type="button" data-pin="${k}">${k}</button>`).join('');
    el.pinPad.addEventListener('click', (e) => {
      const k = e.target.closest('[data-pin]')?.dataset.pin;
      if (!k) return;
      if (k === 'C') pin = ''; else if (k === '⌫') pin = pin.slice(0, -1); else pin += k;
      renderPin();
      if (pin.length >= CONFIG.ADMIN_PIN.length) {
        if (pin === CONFIG.ADMIN_PIN) { el.adminPin.hidden = true; el.adminPanel.hidden = false; renderAdmin(); }
        else { el.pinDots.classList.remove('bad'); void el.pinDots.offsetWidth; el.pinDots.classList.add('bad'); pin = ''; setTimeout(renderPin, 400); }
      }
    });
  }
  function renderAdmin() {
    const all = ranked(records);
    el.adminStats.textContent = `${all.length} player${all.length === 1 ? '' : 's'} stored on this device (keeps up to ${CONFIG.MAX_STORED}).`;
    el.adminList.innerHTML = all.length ? all.map((r, i) => `<div class="admin-row">
        <span>#${i + 1}</span>
        <span>${esc(r.name)}<small>${new Date(r.at).toLocaleString()}</small></span>
        <b>${fmt(r.ms)}</b>
        <button class="del" type="button" data-del="${r.id}">DELETE</button></div>`).join('')
      : '<p style="text-align:center;padding:4%">No records.</p>';
  }
  // Two taps to confirm destructive admin actions
  function armed(btn, label, fn) {
    if (btn.dataset.armed) { fn(); return; }
    const orig = btn.textContent;
    btn.dataset.armed = '1'; btn.classList.add('armed'); btn.textContent = label;
    setTimeout(() => { if (btn.isConnected) { delete btn.dataset.armed; btn.classList.remove('armed'); btn.textContent = orig; } }, 3000);
  }
  function exportCSV() {
    const rows = [['rank', 'name', 'time', 'milliseconds', 'date']]
      .concat(ranked(records).map((r, i) => [i + 1, r.name, fmt(r.ms), r.ms, new Date(r.at).toISOString()]));
    const csv = rows.map((r) => r.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(',')).join('\r\n');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }));
    a.download = `puzzle-leaderboard-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  }

  // ---------------- Confetti ----------------
  function confetti() {
    const c = el.confetti, ctx = c.getContext('2d');
    const W = (c.width = innerWidth), H = (c.height = innerHeight);
    const colors = ['#ffc531', '#3fd8ff', '#ff4f6d', '#5be36b', '#ffffff', '#9b6bff'];
    const parts = Array.from({ length: 160 }, () => ({
      x: Math.random() * W, y: -Math.random() * H * 0.5, w: 6 + Math.random() * 8, h: 10 + Math.random() * 10,
      vx: -2 + Math.random() * 4, vy: 3 + Math.random() * 5, r: Math.random() * 6, vr: -0.2 + Math.random() * 0.4,
      c: colors[(Math.random() * colors.length) | 0],
    }));
    const end = performance.now() + 3500;
    (function frame(t) {
      ctx.clearRect(0, 0, W, H);
      for (const p of parts) {
        p.x += p.vx; p.y += p.vy; p.r += p.vr;
        ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.r); ctx.fillStyle = p.c; ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h); ctx.restore();
      }
      if (t < end) requestAnimationFrame(frame); else ctx.clearRect(0, 0, W, H);
    })(performance.now());
  }

  // ---------------- Kiosk helpers ----------------
  let wakeLock = null;
  async function keepAwake() {
    try { if ('wakeLock' in navigator && !wakeLock) { wakeLock = await navigator.wakeLock.request('screen'); wakeLock.addEventListener('release', () => { wakeLock = null; }); } } catch { /* not allowed */ }
  }
  function goFullscreen() {
    const standalone = matchMedia('(display-mode: fullscreen), (display-mode: standalone)').matches;
    if (!standalone && !document.fullscreenElement && document.documentElement.requestFullscreen) {
      document.documentElement.requestFullscreen({ navigationUI: 'hide' }).catch(() => {});
    }
  }
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') keepAwake(); });
  document.addEventListener('contextmenu', (e) => e.preventDefault());
  document.addEventListener('dblclick', (e) => e.preventDefault());
  document.addEventListener('pointerdown', () => { keepAwake(); goFullscreen(); resetIdle(); }, { capture: true });

  // Background video: fade in once it can play; if the file is missing the CSS background stays.
  el.video.addEventListener('playing', () => el.video.classList.add('ready'));
  el.video.addEventListener('error', () => el.video.remove());
  el.video.play?.().catch(() => {});

  // ---------------- Wire up ----------------
  el.start.addEventListener('click', startGame);
  el.finish.addEventListener('click', finishGame);
  el.cancel.addEventListener('click', () => confirmDialog('Cancel this game? The time will not be saved.', abandonGame));
  el.boardBtn.addEventListener('click', () => showScreen('board'));
  el.back.addEventListener('click', () => showScreen('home'));
  $('#btnReset').addEventListener('click', () => {
    if (!records.length) return;
    confirmDialog(`Reset the leaderboard? All ${records.length} saved times will be deleted. This cannot be undone.`, () => {
      records = []; persistRecords(); localStorage.removeItem(KEYS.counter); renderBoard();
    });
  });
  el.save.addEventListener('click', saveResult);
  el.skip.addEventListener('click', () => { nameBuf = ''; saveResult(); });

  el.hotspot.addEventListener('pointerdown', () => { holdTimer = setTimeout(openAdmin, CONFIG.ADMIN_HOLD_MS); });
  ['pointerup', 'pointerleave', 'pointercancel'].forEach((ev) => el.hotspot.addEventListener(ev, () => clearTimeout(holdTimer)));
  el.admin.addEventListener('click', (e) => {
    if (e.target.closest('[data-close]')) return closeAdmin();
    const del = e.target.closest('[data-del]');
    if (del) armed(del, 'SURE?', () => { records = records.filter((r) => r.id !== del.dataset.del); persistRecords(); renderAdmin(); });
  });
  el.exportBtn.addEventListener('click', exportCSV);
  el.clearAll.addEventListener('click', () => armed(el.clearAll, 'TAP AGAIN TO ERASE ALL', () => {
    records = []; persistRecords(); localStorage.removeItem(KEYS.counter); renderAdmin();
  }));

  // Keep scores in sync if the app is open in two tabs
  window.addEventListener('storage', (e) => { if (e.key === KEYS.records) { records = loadRecords(); if (screen === 'board') renderBoard(); } });

  buildKeyboard();
  buildPinPad();

  // Resume a game that was running (or finished) before a reload / crash
  const saved = readJSON(KEYS.run, null);
  if (saved && saved.start && Date.now() - saved.start < CONFIG.MAX_RUN_MS) {
    if (saved.end) { run = saved; el.timer.textContent = fmt(run.end - run.start); showResult(); }
    else beginRun(saved);
  } else {
    localStorage.removeItem(KEYS.run);
    setPhase('idle');
  }

  // Ask the browser not to clear our storage, and enable offline mode
  navigator.storage?.persist?.().catch(() => {});
  if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
    navigator.serviceWorker.register('sw.js').catch((e) => console.warn('Offline mode unavailable', e));
  }

  // Debug hook for testing in a desktop browser console
  window.PuzzleChallenge = { CONFIG, get records() { return records; }, fmt };
})();
