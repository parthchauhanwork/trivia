import { initializeApp } from "https://www.gstatic.com/firebasejs/11.1.0/firebase-app.js";
import {
  getAuth,
  onAuthStateChanged,
  signInWithEmailAndPassword,
  signOut
} from "https://www.gstatic.com/firebasejs/11.1.0/firebase-auth.js";
import {
  getDatabase,
  ref,
  set,
  get,
  push,
  remove,
  onValue,
  update
} from "https://www.gstatic.com/firebasejs/11.1.0/firebase-database.js";
import { firebaseConfig, ALLOWED_ADMIN_EMAILS } from "./firebase-config.js";

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getDatabase(app);

const AVATARS = [
  { emoji: "🦊", bg: "#ffedd5" }, { emoji: "🐼", bg: "#e2e8f0" },
  { emoji: "🦁", bg: "#fef3c7" }, { emoji: "🐸", bg: "#dcfce7" },
  { emoji: "🐨", bg: "#e5e7eb" }, { emoji: "🐯", bg: "#ffedd5" },
  { emoji: "🦉", bg: "#ede9fe" }, { emoji: "🐧", bg: "#dbeafe" },
  { emoji: "🐙", bg: "#fce7f3" }, { emoji: "🦄", bg: "#f3e8ff" },
  { emoji: "🐢", bg: "#d1fae5" }, { emoji: "🐝", bg: "#fef9c3" },
  { emoji: "🐻", bg: "#fde68a" }, { emoji: "🐰", bg: "#ffe4e6" },
  { emoji: "🦋", bg: "#e0f2fe" }, { emoji: "🐬", bg: "#cffafe" }
];

function renderAvatarHTML(avatarId, size = 34) {
  const av = AVATARS[(Number(avatarId) || 0) % AVATARS.length];
  return `<span class="avatar-badge" style="width:${size}px;height:${size}px;font-size:${Math.round(size * 0.6)}px;background:${av.bg}">${av.emoji}</span>`;
}

const STORAGE_SESSION_KEY = "bharat_iq_active_session_pin";
const STORAGE_SETTINGS_KEY = "bharat_iq_host_settings";

const DEFAULT_SETTINGS = {
  theme: "midnight",
  showOnPlayer: false
};

let settings = { ...DEFAULT_SETTINGS };
try {
  const saved = JSON.parse(localStorage.getItem(STORAGE_SETTINGS_KEY) || "{}");
  settings = { ...DEFAULT_SETTINGS, ...saved };
} catch (_) {}

const BUILTIN_QUIZ = {
  id: "builtin-indian-gk",
  title: "Indian General Knowledge",
  theme: "saffron",
  questions: [
    {
      type: "multiple",
      question: 'Which Indian state is known as the "Land of Five Rivers"?',
      options: ["Haryana", "Punjab", "Uttar Pradesh", "Bihar"],
      correct: "2",
      time: 20,
      points: "standard",
      note: 'Punjab means "five waters" in Persian, referring to the Jhelum, Chenab, Ravi, Beas, and Sutlej rivers.',
      questionImage: "",
      revealImage: ""
    },
    {
      type: "truefalse",
      question: "India is the only country in the world that has a living root bridge heritage.",
      options: ["True", "False"],
      correct: "true",
      time: 10,
      points: "standard",
      note: "Meghalaya's Khasi and Jaintia tribes weave rubber tree roots over decades.",
      questionImage: "",
      revealImage: ""
    }
  ]
};


const HOST_SYMBOLS = [
  `<svg class="shape-icon" viewBox="0 0 100 100" fill="#ffffff" aria-hidden="true"><polygon points="50,12 90,88 10,88"/></svg>`,
  `<svg class="shape-icon" viewBox="0 0 100 100" fill="#ffffff" aria-hidden="true"><polygon points="50,8 92,50 50,92 8,50"/></svg>`,
  `<svg class="shape-icon" viewBox="0 0 100 100" fill="#ffffff" aria-hidden="true"><circle cx="50" cy="50" r="40"/></svg>`,
  `<svg class="shape-icon" viewBox="0 0 100 100" fill="#ffffff" aria-hidden="true"><rect x="14" y="14" width="72" height="72" rx="10"/></svg>`
];

const STORAGE_STAGE_SCALE_KEY = "bharat_iq_stage_scale";
const stageWrap = document.getElementById("stage-resize-wrap");
const stagePuller = document.getElementById("stage-puller");
let stageScale = 1;
try {
  const savedScale = Number(localStorage.getItem(STORAGE_STAGE_SCALE_KEY));
  if (savedScale >= 0.8 && savedScale <= 1.8) stageScale = savedScale;
} catch (_) {}
if (stageWrap) stageWrap.style.setProperty("--stage-scale", stageScale.toFixed(3));

let draggingStage = false, sStartX = 0, sStartY = 0, sStartScale = 1;
if (stagePuller && stageWrap) {
  stagePuller.addEventListener("pointerdown", (e) => {
    draggingStage = true;
    sStartX = e.clientX;
    sStartY = e.clientY;
    sStartScale = stageScale;
    stagePuller.setPointerCapture(e.pointerId);
  });
  stagePuller.addEventListener("pointermove", (e) => {
    if (!draggingStage) return;
    const delta = Math.max(e.clientX - sStartX, e.clientY - sStartY);
    stageScale = Math.max(0.8, Math.min(1.8, sStartScale + delta / 220));
    stageWrap.style.setProperty("--stage-scale", stageScale.toFixed(3));
    localStorage.setItem(STORAGE_STAGE_SCALE_KEY, stageScale.toFixed(3));
  });
  stagePuller.addEventListener("pointerup", (e) => {
    draggingStage = false;
    stagePuller.releasePointerCapture(e.pointerId);
  });
}

const authView = document.getElementById("auth-view");
const dashboardView = document.getElementById("dashboard-view");
const hostView = document.getElementById("host-view");
const authError = document.getElementById("auth-error");

let activeSessionPin = localStorage.getItem(STORAGE_SESSION_KEY) || null;
let activeQuiz = null;
let activeQIndex = 0;
let hostUnsub = null;
let hostTimerInterval = null;
let autoRevealTriggeredForKey = null;
let lastRevealRenderedKey = null;
let podiumRenderedForSession = null;
const prevScores = {};

let editingQuizId = null;
let editingQuestions = [];

function applySettingsToUI() {
  document.body.dataset.theme = settings.theme || "midnight";
  document.getElementById("admin-theme-select").value = settings.theme || "midnight";
  document.getElementById("setting-show-on-player").checked = !!settings.showOnPlayer;
}
applySettingsToUI();

// Stretchable QR + PIN puller
const qrWrap = document.getElementById("qr-resize-wrap");
const qrPuller = document.getElementById("qr-puller");
let draggingQR = false, startX = 0, startY = 0, startScale = 1, curScale = 1;
if (qrPuller && qrWrap) {
  qrPuller.addEventListener("pointerdown", (e) => {
    draggingQR = true;
    startX = e.clientX;
    startY = e.clientY;
    startScale = curScale;
    qrPuller.setPointerCapture(e.pointerId);
  });
  qrPuller.addEventListener("pointermove", (e) => {
    if (!draggingQR) return;
    const delta = Math.max(e.clientX - startX, e.clientY - startY);
    curScale = Math.max(0.75, Math.min(2.2, startScale + delta / 180));
    qrWrap.style.setProperty("--qr-scale", curScale.toFixed(3));
  });
  qrPuller.addEventListener("pointerup", (e) => {
    draggingQR = false;
    qrPuller.releasePointerCapture(e.pointerId);
  });
}

// Settings modal controls
const settingsModal = document.getElementById("settings-modal");
const openSettings = () => settingsModal.classList.remove("hidden");
const closeSettings = () => settingsModal.classList.add("hidden");

document.getElementById("open-settings-btn").addEventListener("click", openSettings);
document.getElementById("host-settings-btn").addEventListener("click", openSettings);
document.getElementById("close-settings-btn").addEventListener("click", closeSettings);
settingsModal.addEventListener("click", (e) => {
  if (e.target === settingsModal) closeSettings();
});

document.getElementById("save-settings-btn").addEventListener("click", async () => {
  settings = {
    theme: document.getElementById("admin-theme-select").value,
    showOnPlayer: document.getElementById("setting-show-on-player").checked
  };
  localStorage.setItem(STORAGE_SETTINGS_KEY, JSON.stringify(settings));
  applySettingsToUI();

  if (activeSessionPin) {
    await update(ref(db, `sessions/${activeSessionPin}`), {
      theme: settings.theme,
      showOnPlayer: settings.showOnPlayer
    });
  }
  closeSettings();
});

// Auth state
onAuthStateChanged(auth, (user) => {
  if (!user) {
    authView.classList.remove("hidden");
    dashboardView.classList.add("hidden");
    hostView.classList.add("hidden");
    return;
  }
  if (ALLOWED_ADMIN_EMAILS.length > 0 && !ALLOWED_ADMIN_EMAILS.includes(user.email)) {
    signOut(auth);
    authError.textContent = "This account is not authorized as a host/admin.";
    authError.classList.remove("hidden");
    return;
  }
  document.getElementById("admin-user-label").textContent = user.email;
  authView.classList.add("hidden");
  dashboardView.classList.remove("hidden");
  loadQuizLibrary();
  checkResumableSession();
});

document.getElementById("login-btn").addEventListener("click", async () => {
  authError.classList.add("hidden");
  const email = document.getElementById("admin-email").value.trim();
  const pw = document.getElementById("admin-password").value;
  try {
    await signInWithEmailAndPassword(auth, email, pw);
  } catch (err) {
    authError.textContent = err.message;
    authError.classList.remove("hidden");
  }
});

document.getElementById("logout-btn").addEventListener("click", () => signOut(auth));

async function checkResumableSession() {
  const banner = document.getElementById("active-session-banner");
  if (!activeSessionPin) return banner.classList.add("hidden");
  const snap = await get(ref(db, `sessions/${activeSessionPin}`));
  if (!snap.exists()) {
    localStorage.removeItem(STORAGE_SESSION_KEY);
    activeSessionPin = null;
    return banner.classList.add("hidden");
  }
  const s = snap.val();
  if (s.status === "ended") return banner.classList.add("hidden");
  document.getElementById("banner-session-title").textContent = `Live Session: ${s.quizTitle || "Quiz"}`;
  document.getElementById("banner-session-meta").textContent = `PIN: ${activeSessionPin} · Status: ${(s.status || "lobby").toUpperCase()} · Q${(s.currentIndex || 0) + 1}`;
  banner.classList.remove("hidden");
}

document.getElementById("resume-session-btn").addEventListener("click", async () => {
  if (!activeSessionPin) return;
  const snap = await get(ref(db, `sessions/${activeSessionPin}`));
  if (!snap.exists()) return;
  const s = snap.val();
  activeQuiz = { title: s.quizTitle, theme: s.theme, questions: s.questions || [] };
  activeQIndex = s.currentIndex || 0;
  enterHostView(activeSessionPin, s);
});

document.getElementById("discard-session-btn").addEventListener("click", async () => {
  if (!activeSessionPin) return;
  await update(ref(db, `sessions/${activeSessionPin}`), { status: "finished" });
  localStorage.removeItem(STORAGE_SESSION_KEY);
  activeSessionPin = null;
  document.getElementById("active-session-banner").classList.add("hidden");
});

function parseCSV(text) {
  const rows = [];
  let row = [], cur = "", inQuotes = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i], next = text[i + 1];
    if (inQuotes) {
      if (ch === '"' && next === '"') { cur += '"'; i++; }
      else if (ch === '"') inQuotes = false;
      else cur += ch;
    } else {
      if (ch === '"') inQuotes = true;
      else if (ch === ",") { row.push(cur); cur = ""; }
      else if (ch === "\n" || ch === "\r") {
        if (ch === "\r" && next === "\n") i++;
        row.push(cur);
        if (row.some(c => c.trim() !== "")) rows.push(row);
        row = []; cur = "";
      } else cur += ch;
    }
  }
  if (cur.length || row.length) {
    row.push(cur);
    if (row.some(c => c.trim() !== "")) rows.push(row);
  }
  if (!rows.length) return [];
  const [header, ...data] = rows;
  const idx = (name) => header.indexOf(name);
  return data.map(r => {
    const type = (r[idx("type")] || "multiple").trim().toLowerCase();
    const qi = idx("questionImage"), ri = idx("revealImage");
    return {
      type,
      question: (r[idx("question")] || "").trim(),
      options: type === "truefalse"
        ? ["True", "False"]
        : [r[idx("option1")], r[idx("option2")], r[idx("option3")], r[idx("option4")]].map(v => (v || "").trim()),
      correct: (r[idx("correct")] || "").trim().toLowerCase(),
      time: Number(r[idx("time")] || (type === "truefalse" ? 10 : 20)),
      points: (r[idx("points")] || "standard").trim().toLowerCase(),
      note: (r[idx("note")] || "").trim(),
      questionImage: qi >= 0 ? (r[qi] || "").trim() : "",
      revealImage: ri >= 0 ? (r[ri] || "").trim() : ""
    };
  });
}

document.getElementById("save-quiz-btn").addEventListener("click", async () => {
  const title = document.getElementById("new-quiz-title").value.trim();
  const theme = document.getElementById("new-quiz-theme").value;
  const file = document.getElementById("new-quiz-csv").files[0];
  const status = document.getElementById("upload-status");
  if (!title) return (status.textContent = "Enter a quiz title first.");
  if (!file) return (status.textContent = "Select a CSV file.");
  const reader = new FileReader();
  reader.onload = async () => {
    const questions = parseCSV(reader.result);
    if (!questions.length) return (status.textContent = "No valid rows in CSV.");
    const newRef = push(ref(db, "quizzes"));
    await set(newRef, { title, theme, questions, createdAt: Date.now() });
    status.textContent = `Saved "${title}" (${questions.length} Qs).`;
    document.getElementById("new-quiz-title").value = "";
    document.getElementById("new-quiz-csv").value = "";
    loadQuizLibrary();
  };
  reader.readAsText(file);
});

async function loadQuizLibrary() {
  const grid = document.getElementById("quiz-library-grid");
  grid.innerHTML = "";
  const snap = await get(ref(db, "quizzes"));
  const list = [BUILTIN_QUIZ];
  if (snap.exists()) {
    const val = snap.val();
    Object.keys(val).forEach(id => list.push({ id, ...val[id] }));
  }
  list.forEach(quiz => {
    const card = document.createElement("div");
    card.className = "card";
    card.style.display = "flex";
    card.style.flexDirection = "column";
    card.style.gap = "0.55rem";
    card.innerHTML = `
      <div style="display:flex; justify-content:space-between; align-items:center;">
        <span class="pill">${quiz.theme || "midnight"}</span>
        <span class="muted small">${(quiz.questions || []).length} Qs</span>
      </div>
      <h3>${quiz.title}</h3>
    `;
    const btnRow = document.createElement("div");
    btnRow.style.display = "flex";
    btnRow.style.gap = "0.4rem";
    btnRow.style.flexWrap = "wrap";
    btnRow.style.marginTop = "auto";

    const hostBtn = document.createElement("button");
    hostBtn.className = "btn btn-primary btn-sm";
    hostBtn.textContent = "Host Live";
    hostBtn.onclick = () => startHostSession(quiz);
    btnRow.appendChild(hostBtn);

    const editBtn = document.createElement("button");
    editBtn.className = "btn btn-ghost btn-sm";
    editBtn.textContent = "Edit Console";
    editBtn.onclick = () => openEditor(quiz);
    btnRow.appendChild(editBtn);

    if (quiz.id !== BUILTIN_QUIZ.id) {
      const delBtn = document.createElement("button");
      delBtn.className = "btn btn-danger btn-sm";
      delBtn.textContent = "Delete Quiz";
      delBtn.onclick = async () => {
        if (!confirm(`Delete "${quiz.title}" from your library?`)) return;
        await remove(ref(db, `quizzes/${quiz.id}`));
        if (editingQuizId === quiz.id) {
          editingQuizId = null;
          editorConsole.classList.add("hidden");
        }
        loadQuizLibrary();
      };
      btnRow.appendChild(delBtn);
    }
    card.appendChild(btnRow);
    grid.appendChild(card);
  });
}

const editorConsole = document.getElementById("editor-console");
const editorList = document.getElementById("editor-questions-list");

function openEditor(quiz) {
  editingQuizId = quiz.id === BUILTIN_QUIZ.id ? null : quiz.id;
  editingQuestions = JSON.parse(JSON.stringify(quiz.questions || []));
  document.getElementById("editor-heading").textContent = editingQuizId ? `Editing: ${quiz.title}` : `Clone & Edit: ${quiz.title}`;
  document.getElementById("editor-title").value = quiz.title || "";
  document.getElementById("editor-theme").value = quiz.theme || "midnight";
  document.getElementById("editor-status").textContent = "";
  editorConsole.classList.remove("hidden");
  renderEditorQuestions();
  editorConsole.scrollIntoView({ behavior: "smooth" });
}

document.getElementById("new-blank-quiz-btn").addEventListener("click", () => {
  openEditor({
    id: null,
    title: "New Custom Quiz",
    theme: settings.theme || "midnight",
    questions: [{ type: "multiple", question: "", options: ["", "", "", ""], correct: "1", time: 20, points: "standard", note: "", questionImage: "", revealImage: "" }]
  });
});

document.getElementById("editor-close-btn").addEventListener("click", () => editorConsole.classList.add("hidden"));
document.getElementById("editor-add-q-btn").addEventListener("click", () => {
  editingQuestions.push({ type: "multiple", question: "", options: ["", "", "", ""], correct: "1", time: 20, points: "standard", note: "", questionImage: "", revealImage: "" });
  renderEditorQuestions();
});

function renderEditorQuestions() {
  editorList.innerHTML = "";
  editingQuestions.forEach((q, idx) => {
    const card = document.createElement("div");
    card.className = "editor-q-card";
    const opts = q.options || ["", "", "", ""];
    card.innerHTML = `
      <div class="editor-q-head">
        <strong>Question ${idx + 1}</strong>
        <button class="btn btn-danger btn-sm" data-del="${idx}">Remove</button>
      </div>
      <div class="grid-3">
        <div>
          <label>Type</label>
          <select data-field="type" data-idx="${idx}">
            <option value="multiple" ${q.type === "multiple" ? "selected" : ""}>Multiple Choice</option>
            <option value="truefalse" ${q.type === "truefalse" ? "selected" : ""}>True / False</option>
          </select>
        </div>
        <div>
          <label>Time (sec)</label>
          <input type="number" min="5" max="120" value="${q.time || 20}" data-field="time" data-idx="${idx}" />
        </div>
        <div>
          <label>Points</label>
          <select data-field="points" data-idx="${idx}">
            <option value="standard" ${q.points !== "double" ? "selected" : ""}>Standard (up to 1000)</option>
            <option value="double" ${q.points === "double" ? "selected" : ""}>Double (up to 2000)</option>
          </select>
        </div>
      </div>
      <div>
        <label>Question Text</label>
        <input value="${escapeAttr(q.question || "")}" data-field="question" data-idx="${idx}" placeholder="Enter question..." />
      </div>
      ${q.type === "truefalse" ? "" : `
        <div class="grid-2">
          ${[0,1,2,3].map(oi => `
            <div>
              <label>Option ${oi + 1}</label>
              <input value="${escapeAttr(opts[oi] || "")}" data-opt="${oi}" data-idx="${idx}" />
            </div>
          `).join("")}
        </div>
      `}
      <div class="grid-3">
        <div>
          <label>Correct Answer (${q.type === "truefalse" ? "true / false" : "1 - 4"})</label>
          <input value="${escapeAttr(q.correct || "1")}" data-field="correct" data-idx="${idx}" />
        </div>
        <div>
          <label>Question Image URL</label>
          <input value="${escapeAttr(q.questionImage || "")}" data-field="questionImage" data-idx="${idx}" placeholder="https://..." />
        </div>
        <div>
          <label>Reveal Image URL</label>
          <input value="${escapeAttr(q.revealImage || "")}" data-field="revealImage" data-idx="${idx}" placeholder="https://..." />
        </div>
      </div>
      <div style="display:flex; gap:0.65rem; align-items:center;">
        ${q.questionImage ? `<img class="editor-thumb" src="${escapeAttr(q.questionImage)}" alt="Q preview" />` : ""}
        ${q.revealImage ? `<img class="editor-thumb" src="${escapeAttr(q.revealImage)}" alt="R preview" />` : ""}
        <div style="flex:1;">
          <label>Behind the Scenes Note</label>
          <input value="${escapeAttr(q.note || "")}" data-field="note" data-idx="${idx}" />
        </div>
      </div>
    `;
    editorList.appendChild(card);
  });

  editorList.querySelectorAll("[data-del]").forEach(btn => {
    btn.onclick = () => { editingQuestions.splice(Number(btn.dataset.del), 1); renderEditorQuestions(); };
  });
  editorList.querySelectorAll("[data-field]").forEach(el => {
    el.addEventListener("change", () => {
      const i = Number(el.dataset.idx), f = el.dataset.field;
      editingQuestions[i][f] = f === "time" ? Number(el.value || 20) : el.value;
      if (f === "type") renderEditorQuestions();
    });
  });
  editorList.querySelectorAll("[data-opt]").forEach(el => {
    el.addEventListener("change", () => {
      const i = Number(el.dataset.idx), oi = Number(el.dataset.opt);
      editingQuestions[i].options = editingQuestions[i].options || ["", "", "", ""];
      editingQuestions[i].options[oi] = el.value;
    });
  });
}

function escapeAttr(str) {
  return String(str).replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");
}

document.getElementById("editor-save-btn").addEventListener("click", async () => {
  const title = document.getElementById("editor-title").value.trim() || "Untitled Quiz";
  const theme = document.getElementById("editor-theme").value;
  const payload = { title, theme, questions: editingQuestions, updatedAt: Date.now() };
  if (editingQuizId) await update(ref(db, `quizzes/${editingQuizId}`), payload);
  else {
    const newRef = push(ref(db, "quizzes"));
    payload.createdAt = Date.now();
    await set(newRef, payload);
    editingQuizId = newRef.key;
  }
  document.getElementById("editor-status").textContent = "Saved to Firebase library!";
  loadQuizLibrary();
});

async function startHostSession(quiz) {
  const pin = String(Math.floor(100000 + Math.random() * 900000));
  activeSessionPin = pin;
  activeQuiz = quiz;
  activeQIndex = 0;
  autoRevealTriggeredForKey = null;
  lastRevealRenderedKey = null;
  podiumRenderedForSession = null;
  Object.keys(prevScores).forEach(k => delete prevScores[k]);
  localStorage.setItem(STORAGE_SESSION_KEY, pin);

  const sessionObj = {
    quizTitle: quiz.title,
    theme: quiz.theme || settings.theme || "midnight",
    status: "lobby",
    currentIndex: 0,
    questionStartedAt: null,
    showOnPlayer: !!settings.showOnPlayer,
    questions: quiz.questions,
    createdAt: Date.now()
  };

  await set(ref(db, `sessions/${pin}`), sessionObj);
  enterHostView(pin, sessionObj);
}

function enterHostView(pin, sessionObj) {
  activeSessionPin = pin;
  document.body.dataset.theme = sessionObj.theme || settings.theme || "midnight";
  document.body.classList.add("locked-view");
  dashboardView.classList.add("hidden");
  hostView.classList.remove("hidden");

  document.getElementById("host-quiz-title").textContent = sessionObj.quizTitle || "Live Quiz";
  document.getElementById("host-pin-pill").textContent = `PIN: ${pin}`;
  document.getElementById("host-pin-big").textContent = pin;

  const joinUrl = new URL("index.html", window.location.href);
  joinUrl.searchParams.set("pin", pin);
  document.getElementById("join-url-label").textContent = joinUrl.href;

  const qrContainer = document.getElementById("qr-container");
  qrContainer.innerHTML = "";
  new QRCode(qrContainer, { text: joinUrl.href, width: 170, height: 170 });

  listenAsHost(pin);
}

function animateValue(el, start, end, duration = 650) {
  if (start === end) { el.textContent = `${end} pts`; return; }
  const t0 = performance.now();
  const step = (now) => {
    const p = Math.min(1, (now - t0) / duration);
    const eased = 1 - Math.pow(1 - p, 3);
    el.textContent = `${Math.round(start + (end - start) * eased)} pts`;
    if (p < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

function listenAsHost(pin) {
  if (hostUnsub) hostUnsub();
  const sRef = ref(db, `sessions/${pin}`);
  hostUnsub = onValue(sRef, async (snap) => {
    const s = snap.val();
    if (!s) return;

    activeQuiz = { title: s.quizTitle, theme: s.theme, questions: s.questions || [] };
    activeQIndex = s.currentIndex || 0;

    const playersObj = s.players || {};
    const players = Object.entries(playersObj).map(([id, p]) => ({ id, ...p }));
    const idx = s.currentIndex || 0;
    const answersForQ = (s.answers && s.answers[idx]) ? s.answers[idx] : {};
    const answeredCount = Object.keys(answersForQ).length;

    document.getElementById("host-player-count").textContent =
      s.status === "question" ? `${answeredCount}/${players.length} answered` : `${players.length} players`;

    const pList = document.getElementById("host-player-list");
    pList.innerHTML = "";
    players.forEach(p => {
      const chip = document.createElement("span");
      chip.className = "player-chip";
      chip.innerHTML = `${renderAvatarHTML(p.avatarId, 28)}<span>${p.name}</span>`;
      pList.appendChild(chip);
    });

    const revealKey = `${pin}_${idx}`;
    if (
      s.status === "question" &&
      players.length >= 1 &&
      answeredCount >= players.length &&
      autoRevealTriggeredForKey !== revealKey
    ) {
      autoRevealTriggeredForKey = revealKey;
      await update(sRef, { status: "reveal" });
      return;
    }

    const lobby = document.getElementById("host-lobby");
    const qArea = document.getElementById("host-question-area");
    const lbArea = document.getElementById("host-leaderboard-area");
    const prevBtn = document.getElementById("host-prev-btn");
    const revealBtn = document.getElementById("host-reveal-btn");
    const nextBtn = document.getElementById("host-next-btn");
    const endBtn = document.getElementById("host-end-btn");

    document.getElementById("host-status-label").textContent = (s.status || "lobby").toUpperCase();

    if (s.status === "lobby") {
      clearHostTimer();
      lobby.classList.remove("hidden"); qArea.classList.add("hidden"); lbArea.classList.add("hidden");
      prevBtn.classList.add("hidden"); revealBtn.classList.add("hidden"); nextBtn.classList.add("hidden");
      endBtn.classList.remove("hidden");
      return;
    }

    if (s.status === "finished") {
      clearHostTimer();
      lobby.classList.add("hidden"); qArea.classList.add("hidden"); lbArea.classList.remove("hidden");
      prevBtn.classList.add("hidden"); revealBtn.classList.add("hidden"); nextBtn.classList.add("hidden"); endBtn.classList.add("hidden");

      const podiumKey = `${pin}_finished`;
      if (podiumRenderedForSession !== podiumKey) {
        podiumRenderedForSession = podiumKey;
        const ranked = [...players].sort((a, b) => (b.score || 0) - (a.score || 0)).slice(0, 5);
        const podiumOrder = [
          { p: ranked[1], rank: 2 },
          { p: ranked[0], rank: 1 },
          { p: ranked[2], rank: 3 }
        ].filter(x => x.p);
        const mentions = ranked.slice(3, 5);

        document.getElementById("host-leaderboard").innerHTML = `
          <div class="podium-stage">
            ${podiumOrder.map(({ p, rank }) => `
              <div class="podium-slot rank-${rank}">
                ${renderAvatarHTML(p.avatarId, rank === 1 ? 58 : 48)}
                <strong style="text-align:center;">${p.name}</strong>
                <div class="podium-block">
                  <div style="font-size:1.5rem;">#${rank}</div>
                  <div class="small">${p.score || 0} pts</div>
                </div>
              </div>
            `).join("")}
          </div>
          ${mentions.length ? `
            <div class="podium-mentions">
              ${mentions.map((p, i) => `
                <div class="mention-chip">
                  <span>⭐ #${i + 4}</span>
                  ${renderAvatarHTML(p.avatarId, 28)}
                  <span>${p.name}</span>
                  <span class="muted small">${p.score || 0} pts</span>
                </div>
              `).join("")}
            </div>
          ` : ""}
        `;
      }
      return;
    }

    lobby.classList.add("hidden"); lbArea.classList.add("hidden"); qArea.classList.remove("hidden");

    const qList = s.questions || [];
    const q = qList[idx];
    if (!q) return;

    const isRevealed = s.status === "reveal";
    document.getElementById("host-q-counter").textContent = `Q${idx + 1} of ${qList.length}`;
    document.getElementById("host-question-text").textContent = q.question;

    const duration = Number(q.time || 20);
    if (isRevealed) {
      clearHostTimer();
      document.getElementById("host-timer-pill").textContent = "Revealed";
      document.getElementById("host-timer-fill").style.width = "0%";
    } else {
      startHostTimer(duration, s.questionStartedAt || Date.now());
    }

    const mediaSlot = document.getElementById("host-media-slot");
    const imgEl = document.getElementById("host-stage-image");
    const imgSrc = isRevealed && q.revealImage ? q.revealImage : q.questionImage;
    if (imgSrc) {
      imgEl.onerror = () => { mediaSlot.classList.add("hidden"); };
      imgEl.src = imgSrc;
      mediaSlot.classList.remove("hidden");
    } else {
      imgEl.removeAttribute("src");
      mediaSlot.classList.add("hidden");
    }

    const grid = document.getElementById("host-options-grid");
    grid.innerHTML = "";
    const opts = q.type === "truefalse" ? ["True", "False"] : (q.options || []);
    opts.forEach((opt, i) => {
      const val = q.type === "truefalse" ? opt.toLowerCase() : String(i + 1);
      const div = document.createElement("div");
      div.className = "option-btn";
      if (isRevealed && val === String(q.correct).toLowerCase()) div.classList.add("correct");
      div.innerHTML = `<span class="option-key">${HOST_SYMBOLS[i % 4]}</span><span>${opt}</span>`;
      grid.appendChild(div);
    });

    const top5Box = document.getElementById("host-reveal-top5");
    if (isRevealed) {
      top5Box.classList.remove("hidden");
      if (lastRevealRenderedKey !== revealKey) {
        lastRevealRenderedKey = revealKey;
        const top5 = [...players].sort((a, b) => (b.score || 0) - (a.score || 0)).slice(0, 5);
        top5Box.innerHTML = "";
        top5.forEach((p, rIdx) => {
          const from = prevScores[p.id] ?? 0;
          const to = p.score || 0;
          const delta = to - from;
          prevScores[p.id] = to;
          const row = document.createElement("div");
          row.className = "lb-row";
          row.innerHTML = `
            <div style="display:flex;align-items:center;gap:0.6rem;">
              <span>#${rIdx + 1}</span>
              ${renderAvatarHTML(p.avatarId, 34)}
              <span>${p.name}</span>
            </div>
            <div style="display:flex;align-items:center;gap:0.5rem;">
              ${delta > 0 ? `<span class="score-delta">+${delta}</span>` : ""}
              <span class="score-val">${from} pts</span>
            </div>
          `;
          top5Box.appendChild(row);
          animateValue(row.querySelector(".score-val"), from, to, 650);
        });
      }
    } else {
      top5Box.classList.add("hidden");
    }

    const noteCard = document.getElementById("host-note-card");
    if (isRevealed && q.note) {
      document.getElementById("host-note-text").textContent = q.note;
      noteCard.classList.remove("hidden");
    } else noteCard.classList.add("hidden");

    prevBtn.classList.toggle("hidden", idx === 0);
    revealBtn.classList.toggle("hidden", isRevealed);
    nextBtn.classList.toggle("hidden", !isRevealed);
    endBtn.classList.remove("hidden");
  });
}

function clearHostTimer() {
  if (hostTimerInterval) { clearInterval(hostTimerInterval); hostTimerInterval = null; }
}

function startHostTimer(durationSec, startedAt) {
  clearHostTimer();
  const pill = document.getElementById("host-timer-pill");
  const fill = document.getElementById("host-timer-fill");
  const tick = () => {
    const elapsed = (Date.now() - startedAt) / 1000;
    const rem = Math.max(0, Math.ceil(durationSec - elapsed));
    const pct = Math.max(0, Math.min(100, (1 - elapsed / durationSec) * 100));
    pill.textContent = `${rem}s`;
    fill.style.width = `${pct}%`;
    fill.classList.toggle("urgent", rem <= 5);
    if (rem <= 0 && activeSessionPin) {
      clearHostTimer();
      update(ref(db, `sessions/${activeSessionPin}`), { status: "reveal" }).catch(() => {});
    }
  };
  tick();
  hostTimerInterval = setInterval(tick, 250);
}

document.getElementById("start-game-btn").addEventListener("click", () => {
  if (!activeSessionPin) return;
  autoRevealTriggeredForKey = null;
  update(ref(db, `sessions/${activeSessionPin}`), { status: "question", currentIndex: 0, questionStartedAt: Date.now() });
});
document.getElementById("host-prev-btn").addEventListener("click", () => {
  if (!activeSessionPin) return;
  autoRevealTriggeredForKey = null;
  update(ref(db, `sessions/${activeSessionPin}`), { status: "question", currentIndex: Math.max(0, activeQIndex - 1), questionStartedAt: Date.now() });
});
document.getElementById("host-reveal-btn").addEventListener("click", () => {
  if (!activeSessionPin) return;
  update(ref(db, `sessions/${activeSessionPin}`), { status: "reveal" });
});
document.getElementById("host-next-btn").addEventListener("click", () => {
  if (!activeSessionPin || !activeQuiz) return;
  const next = activeQIndex + 1;
  autoRevealTriggeredForKey = null;
  if (next >= (activeQuiz.questions || []).length) update(ref(db, `sessions/${activeSessionPin}`), { status: "finished" });
  else update(ref(db, `sessions/${activeSessionPin}`), { status: "question", currentIndex: next, questionStartedAt: Date.now() });
});
document.getElementById("host-end-btn").addEventListener("click", () => {
  if (!activeSessionPin) return;
  update(ref(db, `sessions/${activeSessionPin}`), { status: "finished" });
});
document.getElementById("host-back-studio-btn").addEventListener("click", () => {
  lofiEngine.setMode("off");
  if (hostMusicSelect) hostMusicSelect.value = "off";
  clearHostTimer();
  if (hostUnsub) { hostUnsub(); hostUnsub = null; }
  document.body.classList.remove("locked-view");
  hostView.classList.add("hidden");
  dashboardView.classList.remove("hidden");
  checkResumableSession();
});


// Web Audio API Lo-Fi Music Engine (zero external MP3 dependencies)
const lofiEngine = (() => {
  let ctx = null;
  let timer = null;
  let mode = "off";
  let step = 0;

  const chords = {
    chill: [
      [261.63, 311.13, 392.00, 466.16], // Cm7
      [207.65, 261.63, 311.13, 392.00], // Abmaj7
      [155.56, 196.00, 233.08, 311.13], // Ebmaj7
      [196.00, 233.08, 293.66, 392.00]  // Gm7
    ],
    rainy: [
      [220.00, 261.63, 329.63, 392.00], // Am7
      [174.61, 220.00, 261.63, 349.23], // Fmaj7
      [130.81, 196.00, 246.94, 329.63], // Cmaj7
      [196.00, 246.94, 293.66, 349.23]  // G7
    ],
    pulse: [
      [146.83, 220.00, 261.63, 329.63], // Dm9
      [196.00, 246.94, 293.66, 392.00], // G6
      [130.81, 196.00, 261.63, 329.63], // Cmaj7
      [164.81, 246.94, 329.63, 392.00]  // Em7
    ]
  };

  function ensureCtx() {
    if (!ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (AudioCtx) ctx = new AudioCtx();
    }
    if (ctx && ctx.state === "suspended") {
      ctx.resume().catch(() => {});
    }
  }

  function playNote(freq, duration, gainPeak, type = "triangle", when = 0) {
    if (!ctx) return;
    const now = ctx.currentTime + when;
    const osc = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();

    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);

    filter.type = "lowpass";
    filter.frequency.setValueAtTime(mode === "pulse" ? 1350 : 820, now);

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(gainPeak, now + 0.04);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);

    osc.start(now);
    osc.stop(now + duration + 0.05);
  }

  function tick() {
    if (mode === "off" || !ctx) return;
    const prog = chords[mode] || chords.chill;
    const chord = prog[Math.floor(step / 4) % prog.length];
    const beat = step % 4;

    // Warm bass on beat 0 & 2
    if (beat === 0 || beat === 2) {
      playNote(chord[0] * 0.5, 0.75, 0.055, "sine", 0);
    }
    // Soft chord pad
    chord.forEach((f, idx) => {
      playNote(f, 0.85, mode === "pulse" ? 0.022 : 0.018, idx % 2 === 0 ? "triangle" : "sine", beat * 0.03);
    });
    // Gentle lo-fi pluck
    if (beat === 1 || beat === 3) {
      const pluckFreq = chord[(step + 2) % chord.length] * (mode === "pulse" ? 2 : 1);
      playNote(pluckFreq, 0.25, 0.02, "sine", 0.05);
    }
    step++;
  }

  function setMode(nextMode) {
    mode = nextMode || "off";
    if (timer) {
      clearInterval(timer);
      timer = null;
    }
    if (mode === "off") return;
    ensureCtx();
    step = 0;
    tick();
    const intervalMs = mode === "pulse" ? 460 : mode === "rainy" ? 680 : 580;
    timer = setInterval(tick, intervalMs);
  }

  return { setMode };
})();

const hostMusicSelect = document.getElementById("host-music-select");
if (hostMusicSelect) {
  hostMusicSelect.addEventListener("change", () => {
    lofiEngine.setMode(hostMusicSelect.value);
  });
}
