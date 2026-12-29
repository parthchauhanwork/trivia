export const firebaseConfig = {
  apiKey: "AIzaSyAA9U0a18ui5_lk9pU8vfZyznaAuh8tATE",
  authDomain: "trivia-c46c7.firebaseapp.com",
  databaseURL: "https://trivia-c46c7-default-rtdb.asia-southeast1.firebasedatabase.app/",
  projectId: "trivia-c46c7",
  storageBucket: "trivia-c46c7.firebasestorage.app",
  messagingSenderId: "940507954930",
  appId: "1:940507954930:web:a76718bb14a920e9449a6b"
};

export const ALLOWED_ADMIN_EMAILS = [
  "parthchauhanwork@gmail.com"
];
```[cite: 4, 10]

### Next Steps
* Confirm `databaseURL` matches the exact URL shown in **Realtime Database** (if you haven't set it yet, leave it as your project's RTDB URL)[cite: 4].
* Save, commit, and push `firebase-config.js` to GitHub Pages, then hard-refresh `admin.html` (`Ctrl+Shift+R` or `Cmd+Shift+R`).
* If it still points to line 17, paste your current `firebase-config.js` here and I'll spot the exact character.
