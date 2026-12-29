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

// Built-in default quiz so your library isn't empty on first login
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
      note: "Meghalaya's Khasi and Jaintia tribes weave rubber tree roots over decades to build bridges strong enough for decades.",
      questionImage: "",
      revealImage: ""
    },
    {
      type: "multiple",
      question: "Which ancient Indian university, destroyed in the 12th century, once hosted scholars from China, Korea, and Persia?",
      options: ["Takshashila", "Vikramashila", "Nalanda", "Vallabhi"],
      correct: "3",
      time: 30,
      points: "double",
      note: "Nalanda in Bihar operated for over 700 years and had a nine-story library called Dharmaganja with millions of manuscripts.",
      questionImage: "",
      revealImage: ""
    }
  ]
};

const authView = document.getElementById("auth-view");
const dashboardView = document.getElementById("dashboard-view");
const hostView = document.getElementById("host-view");
const authError = document.getElementById("auth-error");

let activeSessionPin = null;
let activeQuiz = null;
let activeQIndex = 0;

// Theme selector
document.getElementById("admin-theme-select").addEventListener("change", (e) => {
  document.body.dataset.theme = e.target.value;
});

// Auth state listener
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

// CSV Parser supporting optional questionImage / revealImage columns
function parseCSV(text) {
  const rows = [];
  let row = [];
  let cur = "";
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    const next = text[i + 1];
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

  const [header, ...data] = rows;
  const idx = (name) => header.indexOf(name);
  return data.map(r => {
    const type = (r[idx("type")] || "multiple").trim().toLowerCase();
    const qi = idx("questionImage");
    const ri = idx("revealImage");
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

// Save new quiz to Firebase RTDB
document.getElementById("save-quiz-btn").addEventListener("click", async () => {
  const title = document.getElementById("new-quiz-title").value.trim();
  const theme = document.getElementById("new-quiz-theme").value;
  const file = document.getElementById("new-quiz-csv").files[0];
  const status = document.getElementById("upload-status");

  if (!title) return (status.textContent = "Enter a quiz title first.");
  if (!file) return (status.textContent = "Select a CSV file to upload.");

  const reader = new FileReader();
  reader.onload = async () => {
    const questions = parseCSV(reader.result);
    if (!questions.length) return (status.textContent = "No valid rows found in CSV.");
    const newRef = push(ref(db, "quizzes"));
    await set(newRef, {
      title,
      theme,
      questions,
      createdAt: Date.now()
    });
    status.textContent = `Saved "${title}" (${questions.length} questions).`;
    document.getElementById("new-quiz-title").value = "";
    document.getElementById("new-quiz-csv").value = "";
    loadQuizLibrary();
  };
  reader.readAsText(file);
});

// Load quiz library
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
    btnRow.style.gap = "0.45rem";
    btnRow.style.marginTop = "auto";

    const hostBtn = document.createElement("button");
    hostBtn.className = "btn btn-primary";
    hostBtn.textContent = "Host Live";
    hostBtn.onclick = () => startHostSession(quiz);
    btnRow.appendChild(hostBtn);

    if (quiz.id !== BUILTIN_QUIZ.id) {
      const delBtn = document.createElement("button");
      delBtn.className = "btn btn-ghost";
      delBtn.textContent = "Delete";
      delBtn.onclick = async () => {
        await remove(ref(db, `quizzes/${quiz.id}`));
        loadQuizLibrary();
      };
      btnRow.appendChild(delBtn);
    }

    card.appendChild(btnRow);
    grid.appendChild(card);
  });
}

// Start a live Kahoot-style session
async function startHostSession(quiz) {
  const pin = String(Math.floor(100000 + Math.random() * 900000));
  activeSessionPin = pin;
  activeQuiz = quiz;
  activeQIndex = 0;

  await set(ref(db, `sessions/${pin}`), {
    quizTitle: quiz.title,
    theme: quiz.theme || "midnight",
    status: "lobby",
    currentIndex: 0,
    questions: quiz.questions,
    createdAt: Date.now()
  });

  document.body.dataset.theme = quiz.theme || "midnight";
  document.body.classList.add("locked-view");
  dashboardView.classList.add("hidden");
  hostView.classList.remove("hidden");

  document.getElementById("host-quiz-title").textContent = quiz.title;
  document.getElementById("host-pin-pill").textContent = `PIN: ${pin}`;
  document.getElementById("host-pin-big").textContent = pin;

  // Build direct GitHub Pages join URL for QR code
  const joinUrl = new URL("index.html", window.location.href);
  joinUrl.searchParams.set("pin", pin);
  document.getElementById("join-url-label").textContent = joinUrl.href;

  const qrContainer = document.getElementById("qr-container");
  qrContainer.innerHTML = "";
  new QRCode(qrContainer, {
    text: joinUrl.href,
    width: 180,
    height: 180
  });

  listenAsHost(pin);
}

function listenAsHost(pin) {
  onValue(ref(db, `sessions/${pin}`), (snap) => {
    const s = snap.val();
    if (!s) return;

    const players = s.players ? Object.values(s.players) : [];
    document.getElementById("host-player-count").textContent = `${players.length} players`;

    const pList = document.getElementById("host-player-list");
    pList.innerHTML = "";
    players.forEach(p => {
      const chip = document.createElement("span");
      chip.className = "player-chip";
      chip.textContent = p.name;
      pList.appendChild(chip);
    });

    const lobby = document.getElementById("host-lobby");
    const qArea = document.getElementById("host-question-area");
    const lbArea = document.getElementById("host-leaderboard-area");
    const revealBtn = document.getElementById("host-reveal-btn");
    const nextBtn = document.getElementById("host-next-btn");
    const endBtn = document.getElementById("host-end-btn");

    document.getElementById("host-status-label").textContent = s.status.toUpperCase();

    if (s.status === "lobby") {
      lobby.classList.remove("hidden");
      qArea.classList.add("hidden");
      lbArea.classList.add("hidden");
      revealBtn.classList.add("hidden");
      nextBtn.classList.add("hidden");
      endBtn.classList.remove("hidden");
      return;
    }

    if (s.status === "finished") {
      lobby.classList.add("hidden");
      qArea.classList.add("hidden");
      lbArea.classList.remove("hidden");
      revealBtn.classList.add("hidden");
      nextBtn.classList.add("hidden");
      endBtn.classList.remove("hidden");

      const lb = document.getElementById("host-leaderboard");
      lb.innerHTML = "";
      players
        .sort((a, b) => (b.score || 0) - (a.score || 0))
        .forEach((p, idx) => {
          const row = document.createElement("div");
          row.className = "lb-row";
          row.innerHTML = `<span>#${idx + 1} ${p.name}</span><span>${p.score || 0} pts</span>`;
          lb.appendChild(row);
        });
      return;
    }

    // Active question / reveal
    lobby.classList.add("hidden");
    lbArea.classList.add("hidden");
    qArea.classList.remove("hidden");

    const q = (s.questions || [])[s.currentIndex || 0];
    if (!q) return;

    const isRevealed = s.status === "reveal";
    document.getElementById("host-question-text").textContent = q.question;

    const mediaSlot = document.getElementById("host-media-slot");
    const imgEl = document.getElementById("host-stage-image");
    const imgSrc = isRevealed && q.revealImage ? q.revealImage : q.questionImage;
    if (imgSrc) {
      imgEl.src = imgSrc;
      mediaSlot.classList.remove("hidden");
    } else {
      mediaSlot.classList.add("hidden");
    }

    const grid = document.getElementById("host-options-grid");
    grid.innerHTML = "";
    const opts = q.type === "truefalse" ? ["True", "False"] : (q.options || []);
    opts.forEach((opt, i) => {
      const val = q.type === "truefalse" ? opt.toLowerCase() : String(i + 1);
      const btn = document.createElement("div");
      btn.className = "option-btn";
      if (isRevealed && val === String(q.correct).toLowerCase()) btn.classList.add("correct");
      btn.innerHTML = `<span class="option-key">${q.type === "truefalse" ? opt[0] : i + 1}</span><span>${opt}</span>`;
      grid.appendChild(btn);
    });

    const noteCard = document.getElementById("host-note-card");
    if (isRevealed && q.note) {
      document.getElementById("host-note-text").textContent = q.note;
      noteCard.classList.remove("hidden");
    } else {
      noteCard.classList.add("hidden");
    }

    revealBtn.classList.toggle("hidden", isRevealed);
    nextBtn.classList.toggle("hidden", !isRevealed);
    endBtn.classList.remove("hidden");
  });
}

document.getElementById("start-game-btn").addEventListener("click", () => {
  if (!activeSessionPin) return;
  update(ref(db, `sessions/${activeSessionPin}`), { status: "question", currentIndex: 0 });
});

document.getElementById("host-reveal-btn").addEventListener("click", () => {
  if (!activeSessionPin) return;
  update(ref(db, `sessions/${activeSessionPin}`), { status: "reveal" });
});

document.getElementById("host-next-btn").addEventListener("click", () => {
  if (!activeSessionPin || !activeQuiz) return;
  const next = activeQIndex + 1;
  if (next >= activeQuiz.questions.length) {
    update(ref(db, `sessions/${activeSessionPin}`), { status: "finished" });
  } else {
    activeQIndex = next;
    update(ref(db, `sessions/${activeSessionPin}`), { status: "question", currentIndex: next });
  }
});

document.getElementById("host-end-btn").addEventListener("click", () => {
  if (!activeSessionPin) return;
  update(ref(db, `sessions/${activeSessionPin}`), { status: "finished" });
});

document.getElementById("host-exit-btn").addEventListener("click", () => {
  document.body.classList.remove("locked-view");
  hostView.classList.add("hidden");
  dashboardView.classList.remove("hidden");
});
