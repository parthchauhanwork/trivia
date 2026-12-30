import { initializeApp } from "https://www.gstatic.com/firebasejs/11.1.0/firebase-app.js";
import {
  getDatabase,
  ref,
  get,
  set,
  onValue,
  update
} from "https://www.gstatic.com/firebasejs/11.1.0/firebase-database.js";
import { firebaseConfig } from "./firebase-config.js";

const app = initializeApp(firebaseConfig);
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

const KAHOO_SYMBOLS = [
  `<svg class="shape-icon" viewBox="0 0 100 100" fill="#ffffff" aria-hidden="true"><polygon points="50,12 90,88 10,88"/></svg>`,
  `<svg class="shape-icon" viewBox="0 0 100 100" fill="#ffffff" aria-hidden="true"><polygon points="50,8 92,50 50,92 8,50"/></svg>`,
  `<svg class="shape-icon" viewBox="0 0 100 100" fill="#ffffff" aria-hidden="true"><circle cx="50" cy="50" r="40"/></svg>`,
  `<svg class="shape-icon" viewBox="0 0 100 100" fill="#ffffff" aria-hidden="true"><rect x="14" y="14" width="72" height="72" rx="10"/></svg>`
];

function renderAvatarHTML(avatarId, size = 32) {
  const av = AVATARS[(Number(avatarId) || 0) % AVATARS.length];
  return `<span class="avatar-badge" style="width:${size}px;height:${size}px;font-size:${Math.round(size * 0.6)}px;background:${av.bg}">${av.emoji}</span>`;
}

const params = new URLSearchParams(window.location.search);
const urlPin = params.get("pin");
const pinInput = document.getElementById("pin-input");
if (urlPin) pinInput.value = urlPin.replace(/\D/g, "").slice(0, 6);

let currentPin = null;
let playerId = null;
let playerName = "";
let playerAvatarId = 0;
let playerScore = 0;
let timerId = null;
let answeredForQ = new Set();

const joinView = document.getElementById("join-view");
const playView = document.getElementById("play-view");
const joinError = document.getElementById("join-error");

function showError(msg) {
  joinError.textContent = msg;
  joinError.classList.remove("hidden");
}

document.getElementById("join-btn").addEventListener("click", async () => {
  joinError.classList.add("hidden");
  const pin = pinInput.value.trim();
  const name = document.getElementById("name-input").value.trim();

  if (!pin || pin.length < 4) return showError("Enter a valid game PIN.");
  if (!name) return showError("Enter your nickname.");

  const sessionSnap = await get(ref(db, `sessions/${pin}`));
  if (!sessionSnap.exists()) return showError("Session not found. Check the PIN.");

  const existing = sessionSnap.val().players ? Object.values(sessionSnap.val().players) : [];
  const used = new Set(existing.map(p => p.avatarId));
  let avatarId = 0;
  while (used.has(avatarId) && avatarId < AVATARS.length) avatarId++;
  if (avatarId >= AVATARS.length) avatarId = existing.length % AVATARS.length;

  currentPin = pin;
  playerName = name;
  playerAvatarId = avatarId;
  playerId = `p_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;

  await set(ref(db, `sessions/${pin}/players/${playerId}`), {
    name,
    score: 0,
    avatarId,
    joinedAt: Date.now()
  });

  document.getElementById("player-name-label").innerHTML = `${renderAvatarHTML(avatarId, 28)} <span>${name}</span>`;
  document.getElementById("player-name-label").style.display = "inline-flex";
  document.getElementById("player-name-label").style.alignItems = "center";
  document.getElementById("player-name-label").style.gap = "0.45rem";
  document.getElementById("session-pin-label").textContent = `PIN: ${pin}`;
  joinView.classList.add("hidden");
  playView.classList.remove("hidden");

  listenToSession(pin);
});

document.getElementById("leave-btn").addEventListener("click", () => {
  clearInterval(timerId);
  window.location.href = window.location.pathname;
});

function computeKahootPoints(q, startedAt, speedScoring = true) {
  const baseMax = q.points === "double" ? 2000 : 1000;
  if (!speedScoring) return q.points === "double" ? 1000 : 500;
  const durationMs = Math.max(1000, Number(q.time || 20) * 1000);
  const elapsedMs = Math.max(0, Date.now() - (startedAt || Date.now()));
  const ratio = Math.max(0, Math.min(1, 1 - elapsedMs / durationMs));
  return Math.round(baseMax * (0.5 + 0.5 * ratio));
}

function listenToSession(pin) {
  onValue(ref(db, `sessions/${pin}`), (snap) => {
    const s = snap.val();
    if (!s) return;

    if (s.theme) document.body.dataset.theme = s.theme;

    const myData = s.players && s.players[playerId];
    if (myData) {
      playerScore = myData.score || 0;
      document.getElementById("p-score-pill").textContent = `${playerScore} pts`;
    }

    const lobby = document.getElementById("p-lobby");
    const qWrap = document.getElementById("p-question-wrap");
    const fin = document.getElementById("p-finished");

    if (s.status === "lobby") {
      lobby.classList.remove("hidden");
      qWrap.classList.add("hidden");
      fin.classList.add("hidden");
      document.getElementById("p-q-counter").textContent = "Lobby";
      return;
    }

    if (s.status === "finished") {
      clearInterval(timerId);
      lobby.classList.add("hidden");
      qWrap.classList.add("hidden");
      fin.classList.remove("hidden");
      document.getElementById("p-final-avatar").innerHTML = renderAvatarHTML(playerAvatarId, 68);
      document.getElementById("p-final-score").textContent = `${playerScore} pts`;
      document.getElementById("p-final-rank").textContent = "Great game!";
      return;
    }

    lobby.classList.add("hidden");
    fin.classList.add("hidden");
    qWrap.classList.remove("hidden");

    const qList = s.questions || [];
    const idx = s.currentIndex ?? 0;
    const q = qList[idx];
    if (!q) return;

    const isRevealed = s.status === "reveal";
    const showOnPlayer = s.showOnPlayer === true;
    document.getElementById("p-q-counter").textContent = `Question ${idx + 1} of ${qList.length}`;
    const qTextEl = document.getElementById("p-question-text");
    qTextEl.textContent = q.question;
    qTextEl.classList.toggle("hidden", !showOnPlayer);

    const ptsPill = document.getElementById("p-points-pill");
    ptsPill.textContent = q.points === "double" ? "2x Double (2000)" : "Speed (1000)";
    ptsPill.classList.toggle("double", q.points === "double");

    const imgSlot = document.getElementById("p-media-slot");
    const imgEl = document.getElementById("p-stage-image");
    const imgSrc = showOnPlayer ? (isRevealed && q.revealImage ? q.revealImage : q.questionImage) : "";
    if (imgSrc) {
      imgEl.onerror = () => { imgSlot.classList.add("hidden"); };
      imgEl.src = imgSrc;
      imgSlot.classList.remove("hidden");
    } else {
      imgEl.removeAttribute("src");
      imgSlot.classList.add("hidden");
    }

    const durationSec = Number(q.time || 20);
    const startedAt = s.questionStartedAt || Date.now();
    clearInterval(timerId);
    const updateTimer = () => {
      const elapsed = (Date.now() - startedAt) / 1000;
      const rem = Math.max(0, Math.ceil(durationSec - elapsed));
      const pct = Math.max(0, Math.min(100, (1 - elapsed / durationSec) * 100));
      document.getElementById("p-timer-pill").textContent = isRevealed ? "Revealed" : `${rem}s`;
      const fill = document.getElementById("p-timer-fill");
      if (fill) {
        fill.style.width = isRevealed ? "0%" : `${pct}%`;
        fill.classList.toggle("urgent", !isRevealed && rem <= 5);
      }
    };
    updateTimer();
    if (!isRevealed) timerId = setInterval(updateTimer, 250);

    const grid = document.getElementById("p-options-grid");
    grid.innerHTML = "";
    grid.classList.add("ergonomic-pad");
    const opts = q.type === "truefalse" ? ["True", "False"] : (q.options || []);
    const myAns = s.answers && s.answers[idx] ? s.answers[idx][playerId] : null;

    opts.forEach((opt, i) => {
      const val = q.type === "truefalse" ? opt.toLowerCase() : String(i + 1);
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "option-btn";
      btn.disabled = isRevealed || answeredForQ.has(idx) || !!myAns;

      if (myAns && myAns.choice === val) btn.classList.add("selected");
      if (isRevealed) {
        if (val === String(q.correct).toLowerCase()) btn.classList.add("correct");
        else if (myAns && myAns.choice === val) btn.classList.add("wrong");
      }

      btn.innerHTML = showOnPlayer ? `${KAHOO_SYMBOLS[i % 4]}<span>${opt}</span>` : `${KAHOO_SYMBOLS[i % 4]}`;

      btn.addEventListener("click", async () => {
        if (answeredForQ.has(idx) || isRevealed || myAns) return;
        answeredForQ.add(idx);
        const correct = val === String(q.correct).toLowerCase();
        const gained = correct ? computeKahootPoints(q, startedAt, s.speedScoring !== false) : 0;

        await set(ref(db, `sessions/${pin}/answers/${idx}/${playerId}`), {
          choice: val,
          correct,
          pointsEarned: gained,
          at: Date.now()
        });
        if (gained > 0) {
          const nextScore = (playerScore || 0) + gained;
          playerScore = nextScore;
          await update(ref(db, `sessions/${pin}/players/${playerId}`), { score: nextScore });
        }
        document.getElementById("p-status-msg").textContent =
          correct ? `Locked in! (+${gained} pts)` : "Answer locked in. Waiting for reveal...";
      });

      grid.appendChild(btn);
    });

    const noteCard = document.getElementById("p-note-card");
    const statusMsg = document.getElementById("p-status-msg");
    if (isRevealed) {
      if (showOnPlayer && q.note) {
        document.getElementById("p-note-text").textContent = q.note;
        noteCard.classList.remove("hidden");
      } else {
        noteCard.classList.add("hidden");
      }
      if (!myAns) statusMsg.textContent = "Time's up — no answer submitted.";
      else statusMsg.textContent = myAns.correct ? `Correct! +${myAns.pointsEarned || 0} pts` : "Not quite — check the highlight.";
    } else {
      noteCard.classList.add("hidden");
      statusMsg.textContent = myAns ? "Answer locked in. Waiting for others..." : "";
    }
  });
}
