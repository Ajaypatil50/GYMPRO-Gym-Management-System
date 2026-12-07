import { firebaseConfig } from './firebase-config.js';

const $ = (s) => document.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const todayStr = () => fmt(new Date());
function fmt(d) { return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`; }
function addMonthsMinusDay(dateStr, n) {
  const d = new Date(dateStr + 'T00:00:00'); const day = d.getDate();
  d.setDate(1); d.setMonth(d.getMonth() + n);
  d.setDate(Math.min(day, new Date(d.getFullYear(), d.getMonth()+1, 0).getDate()));
  d.setDate(d.getDate() - 1); return fmt(d);
}
function toast(msg) { const t = $('#toast'); t.textContent = msg; t.classList.remove('hidden'); setTimeout(() => t.classList.add('hidden'), 2500); }

const DUMBBELL = `<svg class="dumbbell" viewBox="0 0 200 80" fill="currentColor" aria-hidden="true"><rect x="40" y="36" width="120" height="8" rx="4" opacity=".85"/><rect x="22" y="12" width="16" height="56" rx="4"/><rect x="6" y="24" width="14" height="32" rx="4" opacity=".8"/><rect x="162" y="12" width="16" height="56" rx="4"/><rect x="180" y="24" width="14" height="32" rx="4" opacity=".8"/></svg>`;
function animateCounters() {
  document.querySelectorAll('[data-count]').forEach(el => {
    const end = Number(el.dataset.count), pre = el.dataset.prefix || '', t0 = performance.now();
    const step = (t) => { const p = Math.min((t - t0) / 900, 1); el.textContent = pre + Math.round(end * p).toLocaleString('en-IN'); if (p < 1) requestAnimationFrame(step); };
    requestAnimationFrame(step);
  });
}

/* ---------- Backend: Firebase ya localStorage ---------- */
let db, auth;
async function initBackend() {
  if (firebaseConfig) {
    const V = '10.12.2', base = `https://www.gstatic.com/firebasejs/${V}/`;
    const [A, F, U] = await Promise.all([import(base+'firebase-app.js'), import(base+'firebase-firestore.js'), import(base+'firebase-auth.js')]);
    const app = A.initializeApp(firebaseConfig), fs = F.getFirestore(app), au = U.getAuth(app);
    db = {
      async list(c) { const s = await F.getDocs(F.collection(fs, c)); return s.docs.map(d => ({ id: d.id, ...d.data() })); },
      async add(c, o) { await F.addDoc(F.collection(fs, c), o); },
      async update(c, id, o) { await F.updateDoc(F.doc(fs, c, id), o); },
      async remove(c, id) { await F.deleteDoc(F.doc(fs, c, id)); }
    };
    auth = {
      onChange: (cb) => U.onAuthStateChanged(au, u => cb(!!u)),
      login: (e, p) => U.signInWithEmailAndPassword(au, e, p),
      logout: () => U.signOut(au)
    };
    $('#modeNote').textContent = 'Firebase mode: use the email and password created in Firebase Authentication.';
  } else {
    const key = (c) => 'gym_' + c, read = (c) => JSON.parse(localStorage.getItem(key(c)) || '[]');
    const write = (c, a) => localStorage.setItem(key(c), JSON.stringify(a));
    db = {
      async list(c) { return read(c); },
      async add(c, o) { const a = read(c); a.push({ id: Date.now().toString(36) + Math.random().toString(36).slice(2,6), ...o }); write(c, a); },
      async update(c, id, o) { write(c, read(c).map(x => x.id === id ? { ...x, ...o } : x)); },
      async remove(c, id) { write(c, read(c).filter(x => x.id !== id)); }
    };
    let cb = () => {};
    auth = {
      onChange: (f) => { cb = f; f(sessionStorage.getItem('gym_admin') === '1'); },
      login: async (u, p) => { if (u === 'admin' && p === 'admin123') { sessionStorage.setItem('gym_admin', '1'); cb(true); } else throw new Error('bad'); },
      logout: async () => { sessionStorage.removeItem('gym_admin'); cb(false); }
    };
    $('#modeNote').textContent = 'Demo mode (localStorage): admin / admin123. Add your Firebase config to use a real database.';
  }
}

/* ---------- Data helpers ---------- */
let D = { members: [], plans: [], trainers: [], subscriptions: [] };
async function load() {
  for (const c of Object.keys(D)) D[c] = await db.list(c);
  if (!D.plans.length && !D.trainers.length) {
    for (const p of [['Monthly',1,1500,'Basic gym access'],['Quarterly',3,4000,'3 months access'],['Half Yearly',6,7500,'6 months + diet chart'],['Yearly',12,13000,'12 months + trainer support']])
      await db.add('plans', { name: p[0], duration_months: p[1], price: p[2], description: p[3] });
    for (const t of [['Rahul Sharma','9876543210','Weight Training'],['Priya Patel','9123456780','Yoga & Cardio'],['Imran Khan','9988776655','CrossFit']])
      await db.add('trainers', { name: t[0], phone: t[1], specialization: t[2] });
    D.plans = await db.list('plans'); D.trainers = await db.list('trainers');
  }
}
const byId = (arr, id) => arr.find(x => x.id === id);
const isActive = (s) => s.start_date <= todayStr() && todayStr() <= s.end_date;
function memberStatus(m) {
  const subs = D.subscriptions.filter(s => s.member_id === m.id);
  if (!subs.length) return '<span class="badge none">No plan</span>';
  const last = subs.reduce((a, b) => a.end_date > b.end_date ? a : b);
  return subs.some(isActive) ? `<span class="badge active">Active till ${esc(last.end_date)}</span>` : `<span class="badge expired">Expired ${esc(last.end_date)}</span>`;
}

/* ---------- Form dialog ---------- */
function openForm(title, fields, values, onSave) {
  const f = $('#dlgForm');
  f.innerHTML = `<h3>${esc(title)}</h3>` + fields.map(x => {
    const v = values[x.k] ?? '';
    const input = x.options
      ? `<select name="${x.k}" ${x.required ? 'required' : ''}>${x.options.map(o => `<option value="${esc(o.v)}" ${String(o.v) === String(v) ? 'selected' : ''}>${esc(o.t)}</option>`).join('')}</select>`
      : `<input name="${x.k}" type="${x.type || 'text'}" value="${esc(v)}" ${x.required ? 'required' : ''} ${x.pattern ? `pattern="${x.pattern}"` : ''} ${x.min !== undefined ? `min="${x.min}"` : ''} ${x.step ? `step="${x.step}"` : ''}>`;
    return `<label>${esc(x.label)}${input}</label>`;
  }).join('') + `<button class="btn" value="save">Save</button> <button class="btn gray" value="cancel" formnovalidate>Cancel</button>`;
  f.onsubmit = async (e) => {
    if (e.submitter?.value !== 'save') return;
    const o = {}; new FormData(f).forEach((val, k) => o[k] = val);
    await onSave(o); await render(); toast('Saved successfully ✔');
  };
  $('#dlg').showModal();
}
const trainerOpts = () => [{ v: '', t: '— None —' }, ...D.trainers.map(t => ({ v: t.id, t: t.name }))];

/* ---------- Views ---------- */
let view = 'dashboard', search = '';
const views = {
  dashboard() {
    const active = new Set(D.subscriptions.filter(isActive).map(s => s.member_id)).size;
    const ym = todayStr().slice(0, 7);
    const income = D.subscriptions.filter(s => s.start_date.startsWith(ym)).reduce((a, s) => a + Number(s.amount), 0);
    const in7 = fmt(new Date(Date.now() + 7 * 864e5));
    const exp = D.subscriptions.filter(s => s.end_date >= todayStr() && s.end_date <= in7).sort((a, b) => a.end_date.localeCompare(b.end_date));
    return `<div class="hero"><div><h1>💪 Welcome back, Admin</h1><p>Today's goal: keep every member fit and active!</p></div>${DUMBBELL}</div><div class="stats">
      <div class="stat"><b data-count="${D.members.length}">0</b>Total Members</div>
      <div class="stat"><b data-count="${active}">0</b>Active Members</div>
      <div class="stat"><b data-count="${D.trainers.length}">0</b>Trainers</div>
      <div class="stat"><b data-count="${income}" data-prefix="₹">0</b>This Month's Income</div></div>
      <div class="card"><h3>Memberships expiring in the next 7 days</h3><div class="tablewrap"><table>
      <tr><th>Member</th><th>Phone</th><th>Plan</th><th>Expiry</th></tr>
      ${exp.map(s => { const m = byId(D.members, s.member_id) || {}, p = byId(D.plans, s.plan_id) || {};
        return `<tr><td>${esc(m.name)}</td><td>${esc(m.phone)}</td><td>${esc(p.name)}</td><td>${esc(s.end_date)}</td></tr>`; }).join('') || '<tr><td colspan="4">None.</td></tr>'}
      </table></div></div>`;
  },
  members() {
    const q = search.toLowerCase();
    const rows = D.members.filter(m => [m.name, m.email, m.phone].join(' ').toLowerCase().includes(q));
    return `<h1>Members</h1><div class="bar"><input id="q" placeholder="Name / email / phone search" value="${esc(search)}">
      <button class="btn" data-act="addMember">+ New Member</button></div>
      <div class="tablewrap"><table><tr><th>Name</th><th>Phone</th><th>Email</th><th>Trainer</th><th>Status</th><th>Actions</th></tr>
      ${rows.map(m => `<tr><td>${esc(m.name)}</td><td>${esc(m.phone)}</td><td>${esc(m.email)}</td>
        <td>${esc(byId(D.trainers, m.trainer_id)?.name || '—')}</td><td>${memberStatus(m)}</td>
        <td><button class="btn sm" data-act="editMember" data-id="${m.id}">Edit</button>
        <button class="btn sm gray" data-act="subFor" data-id="${m.id}">Subscribe</button>
        <button class="btn sm red" data-act="delMember" data-id="${m.id}">Delete</button></td></tr>`).join('') || '<tr><td colspan="6">No members found.</td></tr>'}
      </table></div>`;
  },
  plans() {
    return `<h1>Membership Plans</h1><div class="bar"><button class="btn" data-act="addPlan">+ New Plan</button></div>
      <div class="tablewrap"><table><tr><th>Plan</th><th>Duration</th><th>Price</th><th>Description</th><th>Actions</th></tr>
      ${[...D.plans].sort((a, b) => a.duration_months - b.duration_months).map(p => `<tr><td>${esc(p.name)}</td><td>${esc(p.duration_months)} months</td>
        <td>₹${Number(p.price).toLocaleString('en-IN')}</td><td>${esc(p.description)}</td>
        <td><button class="btn sm" data-act="editPlan" data-id="${p.id}">Edit</button>
        <button class="btn sm red" data-act="delPlan" data-id="${p.id}">Delete</button></td></tr>`).join('')}
      </table></div>`;
  },
  trainers() {
    return `<h1>Trainers</h1><div class="bar"><button class="btn" data-act="addTrainer">+ New Trainer</button></div>
      <div class="tablewrap"><table><tr><th>Name</th><th>Phone</th><th>Specialization</th><th>Assigned Members</th><th>Actions</th></tr>
      ${D.trainers.map(t => `<tr><td>${esc(t.name)}</td><td>${esc(t.phone)}</td><td>${esc(t.specialization)}</td>
        <td>${D.members.filter(m => m.trainer_id === t.id).length}</td>
        <td><button class="btn sm" data-act="editTrainer" data-id="${t.id}">Edit</button>
        <button class="btn sm red" data-act="delTrainer" data-id="${t.id}">Delete</button></td></tr>`).join('')}
      </table></div>`;
  },
  subscriptions() {
    const rows = [...D.subscriptions].sort((a, b) => b.start_date.localeCompare(a.start_date));
    return `<h1>Subscriptions</h1><div class="bar"><button class="btn" data-act="addSub">+ New Subscription / Renewal</button></div>
      <div class="tablewrap"><table><tr><th>Member</th><th>Plan</th><th>Start</th><th>End</th><th>Amount</th><th>Status</th><th></th></tr>
      ${rows.map(s => { const m = byId(D.members, s.member_id) || { name: '(deleted)' }, p = byId(D.plans, s.plan_id) || { name: '(deleted)' };
        const st = s.end_date < todayStr() ? '<span class="badge expired">Expired</span>' : s.start_date > todayStr() ? '<span class="badge none">Upcoming</span>' : '<span class="badge active">Active</span>';
        return `<tr><td>${esc(m.name)}</td><td>${esc(p.name)}</td><td>${esc(s.start_date)}</td><td>${esc(s.end_date)}</td>
          <td>₹${Number(s.amount).toLocaleString('en-IN')}</td><td>${st}</td>
          <td><button class="btn sm red" data-act="delSub" data-id="${s.id}">Delete</button></td></tr>`; }).join('') || '<tr><td colspan="7">No subscriptions found.</td></tr>'}
      </table></div>`;
  }
};

async function render() {
  await load();
  $('#view').innerHTML = views[view]();
  animateCounters();
  document.querySelectorAll('nav a[data-view]').forEach(a => a.classList.toggle('on', a.dataset.view === view));
  const q = $('#q'); if (q) q.oninput = () => { search = q.value; const pos = q.selectionStart; $('#view').innerHTML = views.members(); const n = $('#q'); n.focus(); n.setSelectionRange(pos, pos); n.oninput = q.oninput; };
}

/* ---------- Actions ---------- */
const memberFields = () => [
  { k: 'name', label: 'Full Name', required: true }, { k: 'email', label: 'Email', type: 'email', required: true },
  { k: 'phone', label: 'Phone (10 digit)', required: true, pattern: '[0-9]{10}' },
  { k: 'gender', label: 'Gender', options: ['Male', 'Female', 'Other'].map(x => ({ v: x, t: x })) },
  { k: 'dob', label: 'Date of Birth', type: 'date' }, { k: 'address', label: 'Address' },
  { k: 'trainer_id', label: 'Assigned Trainer', options: trainerOpts() },
  { k: 'joined_on', label: 'Joining Date', type: 'date', required: true }
];
const planFields = [{ k: 'name', label: 'Plan Name', required: true }, { k: 'duration_months', label: 'Duration (months)', type: 'number', min: 1, required: true },
  { k: 'price', label: 'Price (₹)', type: 'number', min: 0, step: '0.01', required: true }, { k: 'description', label: 'Description' }];
const trainerFields = [{ k: 'name', label: 'Name', required: true }, { k: 'phone', label: 'Phone' }, { k: 'specialization', label: 'Specialization' }];

function subForm(memberId = '') {
  openForm('New Subscription', [
    { k: 'member_id', label: 'Member', required: true, options: [{ v: '', t: '— Select —' }, ...D.members.map(m => ({ v: m.id, t: `${m.name} (${m.phone})` }))] },
    { k: 'plan_id', label: 'Plan', required: true, options: D.plans.map(p => ({ v: p.id, t: `${p.name} — ₹${p.price}` })) },
    { k: 'start_date', label: 'Start Date', type: 'date', required: true }
  ], { member_id: memberId, start_date: todayStr() }, async (o) => {
    const p = byId(D.plans, o.plan_id);
    await db.add('subscriptions', { member_id: o.member_id, plan_id: p.id, start_date: o.start_date, end_date: addMonthsMinusDay(o.start_date, Number(p.duration_months)), amount: Number(p.price) });
  });
}

const actions = {
  addMember: () => openForm('Member Registration', memberFields(), { gender: 'Male', joined_on: todayStr(), trainer_id: '' },
    async (o) => { if (D.members.some(m => m.email.toLowerCase() === o.email.toLowerCase())) { toast('This email is already registered.'); return; } await db.add('members', o); }),
  editMember: (id) => openForm('Edit Member', memberFields(), byId(D.members, id), (o) => db.update('members', id, o)),
  delMember: async (id) => { if (!confirm('Delete this member and all their subscriptions?')) return;
    for (const s of D.subscriptions.filter(s => s.member_id === id)) await db.remove('subscriptions', s.id);
    await db.remove('members', id); await render(); },
  subFor: (id) => subForm(id),
  addPlan: () => openForm('New Plan', planFields, {}, (o) => db.add('plans', { ...o, duration_months: Number(o.duration_months), price: Number(o.price) })),
  editPlan: (id) => openForm('Edit Plan', planFields, byId(D.plans, id), (o) => db.update('plans', id, { ...o, duration_months: Number(o.duration_months), price: Number(o.price) })),
  delPlan: async (id) => { if (D.subscriptions.some(s => s.plan_id === id)) { toast('This plan is used in subscriptions and cannot be deleted.'); return; }
    if (confirm('Are you sure you want to delete this?')) { await db.remove('plans', id); await render(); } },
  addTrainer: () => openForm('New Trainer', trainerFields, {}, (o) => db.add('trainers', o)),
  editTrainer: (id) => openForm('Edit Trainer', trainerFields, byId(D.trainers, id), (o) => db.update('trainers', id, o)),
  delTrainer: async (id) => { if (!confirm('Are you sure you want to delete this?')) return;
    for (const m of D.members.filter(m => m.trainer_id === id)) await db.update('members', m.id, { trainer_id: '' });
    await db.remove('trainers', id); await render(); },
  addSub: () => subForm(),
  delSub: async (id) => { if (confirm('Are you sure you want to delete this?')) { await db.remove('subscriptions', id); await render(); } }
};

/* ---------- Startup ---------- */
document.addEventListener('click', (e) => {
  const nav = e.target.closest('nav a[data-view]'); if (nav) { e.preventDefault(); view = nav.dataset.view; render(); return; }
  const b = e.target.closest('[data-act]'); if (b) actions[b.dataset.act](b.dataset.id);
});
$('#logoutBtn').onclick = (e) => { e.preventDefault(); auth.logout(); };
$('#loginForm').onsubmit = async (e) => {
  e.preventDefault(); $('#loginError').classList.add('hidden');
  try { await auth.login($('#loginId').value.trim(), $('#loginPw').value); }
  catch { $('#loginError').textContent = 'Invalid login details.'; $('#loginError').classList.remove('hidden'); }
};
await initBackend();
auth.onChange((loggedIn) => {
  $('#loginView').classList.toggle('hidden', loggedIn);
  $('#appView').classList.toggle('hidden', !loggedIn);
  if (loggedIn) render();
});
