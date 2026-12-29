// Replace with your own Firebase project config from Firebase Console -> Project Settings
// Keep your project on the no-cost Spark plan (no credit card required).
export const firebaseConfig = {
  apiKey: "YOUR_API_KEY",
  authDomain: "YOUR_PROJECT_ID.firebaseapp.com",
  databaseURL: "https://YOUR_PROJECT_ID-default-rtdb.firebaseio.com",
  projectId: "YOUR_PROJECT_ID",
  storageBucket: "YOUR_PROJECT_ID.appspot.com",
  messagingSenderId: "YOUR_SENDER_ID",
  appId: "YOUR_APP_ID"
};

// Optional: restrict which email addresses can use the Host/Admin dashboard.
// Leave empty [] to allow any authenticated user you created in Firebase Auth.
export const ALLOWED_ADMIN_EMAILS = [
  // "you@example.com"
];
