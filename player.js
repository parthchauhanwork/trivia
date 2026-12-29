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

// Pre-fill PIN from QR code URL (?pin=123456)
const params = new URLSearchParams(window.location.search);
const urlPin = params.get("pin");
const pinInput = document.getElementById("pin-input");
if (urlPin) pinInput.value = urlPin.replace(/\D/g, "").slice(0, 6);

let currentPin = null;
let playerId = null;
let playerName = "";
let playerScore = 0;
let currentQIndex = -1;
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

  if (!pin || pin.length < 4) return showError("Please enter a valid Game PIN.");
  if (!name) return showError("Please enter your nickname.");

  const sessionSnap = await get(ref(db, `sessions/${pin}`));
  if (!sessionSnap.exists()) return showError("No active quiz found with that PIN.");

  currentPin = pin;
  playerName = name;
  playerId = `p_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;

  await set(ref(db, `sessions/${pin}/players/${playerId}`), {
    name,
    score: 0,
    joinedAt: Date.now()
  });

  document.getElementById("player-name-label").textContent = name;
  document.getElementById("session-pin-label").textContent = `PIN: ${pin}`;
  joinView.classList.add("hidden");
  playView.classList.remove("hidden");

  listenToSession(pin);
});

document.getElementById("leave-btn").addEventListener("click", () => {
  clearInterval(timerId);
  window.location.href = window.location.pathname;
});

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
      document.getElementById("p-final-score").textContent = `${playerScore} pts`;
      document.getElementById("p-q-counter").textContent = "Finished";
      return;
    }

    // Active question or reveal
    lobby.classList.add("hidden");
    fin.classList.add("hidden");
    qWrap.classList.remove("hidden");

    const qList = s.questions || [];
    const idx = s.currentIndex ?? 0;
    const q = qList[idx];
    if (!q) return;

    const isRevealed = s.status === "reveal";
    document.getElementById("p-q-counter").textContent = `Question ${idx + 1} of ${qList.length}`;
    document.getElementById("p-question-text").textContent = q.question;

    const ptsPill = document.getElementById("p-points-pill");
    ptsPill.textContent = q.points === "double" ? "2× Double" : "Standard";
    ptsPill.classList.toggle("double", q.points === "double");

    // Image (supports separate questionImage & revealImage URLs)
    const imgSlot = document.getElementById("p-media-slot");
    const imgEl = document.getElementById("p-stage-image");
    const imgSrc = isRevealed && q.revealImage ? q.revealImage : q.questionImage;
    if (imgSrc) {
      imgEl.src = imgSrc;
      imgSlot.classList.remove("hidden");
    } else {
      imgSlot.classList.add("hidden");
    }

    // Timer
    if (idx !== currentQIndex) {
      currentQIndex = idx;
      clearInterval(timerId);
      let t = Number(q.time || 20);
      const timerPill = document.getElementById("p-timer-pill");
      timerPill.textContent = `${t}s`;
      timerId = setInterval(() => {
        t--;
        timerPill.textContent = `${Math.max(0, t)}s`;
        timerPill.classList.toggle("urgent", t <= 5);
        if (t <= 0) clearInterval(timerId);
      }, 1000);
    }
    if (isRevealed) clearInterval(timerId);

    // Options
    const grid = document.getElementById("p-options-grid");
    grid.innerHTML = "";
    const opts = q.type === "truefalse" ? ["True", "False"] : (q.options || []);
    const myAns = s.answers && s.answers[idx] ? s.answers[idx][playerId] : null;

    opts.forEach((opt, i) => {
      const val = q.type === "truefalse" ? opt.toLowerCase() : String(i + 1);
      const btn = document.createElement("button");
      btn.className = "option-btn";
      btn.disabled = isRevealed || answeredForQ.has(idx);

      if (myAns && myAns.choice === val) btn.classList.add("selected");
      if (isRevealed) {
        if (val === String(q.correct).toLowerCase()) btn.classList.add("correct");
        else if (myAns && myAns.choice === val) btn.classList.add("wrong");
      }

      const key = document.createElement("span");
      key.className = "option-key";
      key.textContent = q.type === "truefalse" ? opt[0] : String(i + 1);
      const txt = document.createElement("span");
      txt.textContent = opt;
      btn.append(key, txt);

      btn.addEventListener("click", async () => {
        if (answeredForQ.has(idx) || isRevealed) return;
        answeredForQ.add(idx);
        const correct = val === String(q.correct).toLowerCase();
        const gained = correct ? (q.points === "double" ? 200 : 100) : 0;

        await set(ref(db, `sessions/${pin}/answers/${idx}/${playerId}`), {
          choice: val,
          correct,
          at: Date.now()
        });
        if (gained > 0) {
          await update(ref(db, `sessions/${pin}/players/${playerId}`), {
            score: (playerScore || 0) + gained
          });
        }
        document.getElementById("p-status-msg").textContent = "Answer locked! Waiting for host reveal...";
      });

      grid.appendChild(btn);
    });

    // Note card
    const noteCard = document.getElementById("p-note-card");
    const statusMsg = document.getElementById("p-status-msg");
    if (isRevealed) {
      if (q.note) {
        document.getElementById("p-note-text").textContent = q.note;
        noteCard.classList.remove("hidden");
      } else {
        noteCard.classList.add("hidden");
      }
      if (!myAns) statusMsg.textContent = "Time's up!";
      else statusMsg.textContent = myAns.correct ? "✅ Correct!" : "❌ Not quite!";
    } else {
      noteCard.classList.add("hidden");
      if (!myAns) statusMsg.textContent = "";
    }
  });
}
