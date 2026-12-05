/* Life Tracker: Google sign-in + cloud sync (Firebase). Loaded by life-tracker.html as a module. */
import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import { getAuth, GoogleAuthProvider, signInWithPopup, signOut, onAuthStateChanged } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import { getFirestore, doc, getDoc, setDoc, onSnapshot } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

const firebaseConfig = {
  apiKey: "AIzaSyCkaF9OqSGEQ01_Q403a2P2wJqJqEbB8g4",
  authDomain: "life-tracker-fb029.firebaseapp.com",
  projectId: "life-tracker-fb029",
  storageBucket: "life-tracker-fb029.firebasestorage.app",
  messagingSenderId: "863115649076",
  appId: "1:863115649076:web:125572b33297ef94472a61",
  measurementId: "G-CLX02JZ6XL"
};

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const fs = getFirestore(app);

const UID_KEY = 'lifeTrackerUid';
const origSet = Storage.prototype.setItem;
let user = null, ready = false, timer = null, unsub = null;

const empty = () => ({ tasks: [], tx: [], meals: [], grat: [] });
const valid = d => d && ['tasks', 'tx', 'meals', 'grat'].every(k => Array.isArray(d[k]));
const mergeData = (a, b) => {
  const out = empty();
  for (const k of Object.keys(out)) {
    const m = new Map();
    [...(a[k] || []), ...(b[k] || [])].forEach(x => m.set(x.id, x));
    out[k] = [...m.values()];
  }
  return out;
};

/* ---------- small sign-in box in the header ---------- */
const box = document.createElement('div');
box.style.cssText = 'display:flex;gap:8px;align-items:center;font-size:12px;color:var(--muted)';
const status = document.createElement('span');
const btn = document.createElement('button');
btn.className = 'btn ghost small';
box.append(status, btn);
(document.querySelector('.nav-inner') || document.body).appendChild(box);
const setStatus = t => { status.textContent = t; };
function render() {
  if (user) { btn.textContent = 'Sign out'; setStatus('☁️ ' + (user.displayName || user.email)); }
  else { btn.textContent = '☁️ Sign in with Google'; setStatus(''); }
}
btn.onclick = async () => {
  if (user) { await signOut(auth); return; }
  try { await signInWithPopup(auth, new GoogleAuthProvider()); }
  catch (e) { alert('Sign-in failed: ' + (e.code || e.message)); }
};
render();

/* ---------- local <-> cloud ---------- */
function applyLocal(data) {
  db = data;
  origSet.call(localStorage, KEY, JSON.stringify(db));
  renderCurrent();
}
async function push() {
  if (!user || !ready) return;
  try {
    await setDoc(doc(fs, 'users', user.uid), { data: JSON.stringify(db), updated: Date.now() });
    setStatus('☁️ Synced · ' + (user.displayName || user.email));
  } catch (e) { console.error(e); setStatus('⚠️ Sync failed'); }
}
// Push to the cloud shortly after every save() in the tracker
Storage.prototype.setItem = function (k, v) {
  origSet.apply(this, arguments);
  if (k === KEY && this === localStorage) { clearTimeout(timer); timer = setTimeout(push, 800); }
};

onAuthStateChanged(auth, async u => {
  user = u; ready = false;
  if (unsub) { unsub(); unsub = null; }
  render();
  if (!u) return;
  setStatus('Syncing…');
  try {
    const ref = doc(fs, 'users', u.uid);
    const snap = await getDoc(ref);
    const lastUid = localStorage.getItem(UID_KEY);
    let remote = null;
    if (snap.exists()) { try { remote = JSON.parse(snap.data().data); } catch (e) {} }
    if (!valid(remote)) remote = null;
    let result;
    if (remote && lastUid === u.uid) result = remote;                 // normal: cloud is the truth
    else if (remote && lastUid === null) result = mergeData(remote, db); // first sign-in: combine both
    else if (remote) result = remote;                                 // different account on this browser
    else result = (lastUid && lastUid !== u.uid) ? empty() : db;      // nothing in cloud yet: upload local
    applyLocal(result);
    localStorage.setItem(UID_KEY, u.uid);
    ready = true;
    await push();
    // Live updates from your other devices
    unsub = onSnapshot(ref, s => {
      if (s.metadata.hasPendingWrites || !s.exists()) return;
      try {
        const r = JSON.parse(s.data().data);
        if (valid(r) && JSON.stringify(r) !== JSON.stringify(db)) applyLocal(r);
      } catch (e) {}
    });
  } catch (e) {
    console.error(e);
    setStatus('⚠️ Could not sync (check Firestore setup)');
  }
});
