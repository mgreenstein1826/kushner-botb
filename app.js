import { initializeApp } from "https://www.gstatic.com/firebasejs/11.0.2/firebase-app.js";
import { getAuth, GoogleAuthProvider, signInWithPopup, signInWithRedirect, getRedirectResult, onAuthStateChanged, signOut } from "https://www.gstatic.com/firebasejs/11.0.2/firebase-auth.js";
import { getFirestore, doc, getDoc, setDoc, updateDoc, deleteDoc, onSnapshot, collection, arrayUnion } from "https://www.gstatic.com/firebasejs/11.0.2/firebase-firestore.js";
import { firebaseConfig } from "./firebase-config.js";

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const fdb = getFirestore(app);
const wrap = s => ({exists: s.exists(), id: s.id, data: () => s.data()});
const db = {
 doc: p => { const r = doc(fdb, p); return {
  get: async () => wrap(await getDoc(r)), set: d => setDoc(r, d), update: d => updateDoc(r, d), delete: () => deleteDoc(r),
  onSnapshot: (cb, eb) => onSnapshot(r, s => cb(wrap(s)), eb)}; },
 collection: p => ({onSnapshot: (cb, eb) => onSnapshot(collection(fdb, p), s => cb({docs: s.docs.map(wrap)}), eb)})
};

const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const uidGen = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const fmt = t => t ? new Date(t).toLocaleString([], {month:'short', day:'numeric', hour:'numeric', minute:'2-digit'}) : '';
const STATUS = {pending:'Waiting for review', approved:'Approved', declined:'Not approved'};
const pill = s => `<span class="pill ${esc(s)}">${esc(STATUS[s] || s)}</span>`;

let me = null, admin = false, account = null, unsubs = [];
let mine = null, mineLoaded = false, bands = [], news = [];
let filter = 'all', tableView = false;
const openBands = new Set();

/* countdown */
{
 const show = new Date(2027, 3, 1), now = new Date(); now.setHours(0,0,0,0);
 const d = Math.round((show - now) / 864e5);
 $('countdown').textContent = d > 1 ? d + ' days to go' : d === 1 ? 'Tomorrow!' : d === 0 ? 'Tonight!' : '';
}

/* ---------- row editors ---------- */
function rowHTML(kind, v = {}) {
 if (kind === 'm') return `<div class="row"><input aria-label="Member name" placeholder="Name" data-k="name" value="${esc(v.name)}"><input aria-label="Instruments" placeholder="Instrument(s) or vocals" data-k="instrument" value="${esc(v.instrument)}"><button type="button" class="x" aria-label="Remove">×</button></div>`;
 return `<div class="row song"><input aria-label="Song title" placeholder="Song title" data-k="title" value="${esc(v.title)}"><input aria-label="Artist" placeholder="Artist or Original" data-k="artist" value="${esc(v.artist)}"><button type="button" class="x" aria-label="Remove">×</button></div>`;
}
function setRows(box, kind, list) {
 const items = list && list.length ? list : [{}];
 $(box).innerHTML = items.map(v => rowHTML(kind, v)).join('');
}
function getRows(box) {
 return [...$(box).querySelectorAll('.row')].map(r => {
  const o = {}; r.querySelectorAll('input').forEach(i => o[i.dataset.k] = i.value.trim()); return o;
 }).filter(o => Object.values(o).some(Boolean));
}
for (const [btn, box, kind] of [['a-add-member','a-members','m'],['a-add-song','a-songs','s'],['c-add-member','c-members','m'],['c-add-song','c-songs','s']]) {
 $(btn).addEventListener('click', () => { $(box).insertAdjacentHTML('beforeend', rowHTML(kind)); $(box).lastElementChild.querySelector('input').focus(); snap(); });
}
document.addEventListener('click', e => {
 const x = e.target.closest('.x');
 if (x) { const rows = x.closest('.rows'); x.closest('.row').remove(); if (!rows.children.length) rows.insertAdjacentHTML('beforeend', rowHTML(rows.id.endsWith('members') ? 'm' : 's')); snap(); }
 const st = e.target.closest('[data-step]');
 if (st) { const i = st.parentElement.querySelector('input'); i.value = Math.max(0, Math.min(20, (+i.value || 0) + +st.dataset.step)); snap(); }
});
setRows('a-members', 'm'); setRows('a-songs', 's'); setRows('c-members', 'm'); setRows('c-songs', 's');

/* ---------- keep typed work across reloads ---------- */
function formState() {
 return {
  a: {leader:$('a-leader').value, grade:$('a-grade').value, phone:$('a-phone').value, email:$('a-email').value, band:$('a-band').value, mics:$('a-mics').value, needs:$('a-needs').value, notes:$('a-notes').value, members:getRows('a-members'), songs:getRows('a-songs')},
  c: {mics:$('c-mics').value, needs:$('c-needs').value, reason:$('c-reason').value, members:getRows('c-members'), songs:getRows('c-songs')},
  bt: $('band-text').value, nt: $('news-text').value, touched: true
 };
}
let restored = null;
const DRAFT = 'botb-draft-v1';
function snap() { try { localStorage.setItem(DRAFT, JSON.stringify(formState())); } catch {} }
function clearDraft(part) { try { const d = JSON.parse(localStorage.getItem(DRAFT) || 'null'); if (d) { d[part] = {}; localStorage.setItem(DRAFT, JSON.stringify(d)); } } catch {} }
document.addEventListener('input', snap, true);
function applyA(a) {
 $('a-leader').value = a.leader || ''; $('a-grade').value = a.grade || ''; $('a-phone').value = a.phone || ''; $('a-email').value = a.email || '';
 $('a-band').value = a.band || ''; $('a-mics').value = a.mics ?? 1; $('a-needs').value = a.needs || ''; $('a-notes').value = a.notes || '';
 setRows('a-members', 'm', a.members); setRows('a-songs', 's', a.songs);
}
function applyC(c) {
 $('c-mics').value = c.mics ?? ''; $('c-needs').value = c.needs || ''; $('c-reason').value = c.reason || '';
 setRows('c-members', 'm', c.members); setRows('c-songs', 's', c.songs);
}
const boot = d => { if (d && d.touched) { restored = d; applyA(d.a || {}); applyC(d.c || {}); $('band-text').value = d.bt || ''; $('news-text').value = d.nt || ''; } };
try { boot(JSON.parse(localStorage.getItem(DRAFT) || 'null')); } catch {}

/* ---------- routing ---------- */
const VIEWS = ['home','apply','change','messages','dashboard','setup'];
function route() {
 let v = location.hash.slice(1);
 if (!VIEWS.includes(v) || (v === 'dashboard' && !admin)) v = admin && !location.hash ? 'dashboard' : 'home';
 document.querySelectorAll('section[data-view]').forEach(s => s.classList.toggle('on', s.dataset.view === v));
 document.querySelectorAll('#nav a').forEach(a => { if (a.getAttribute('href') !== '#' + v) a.removeAttribute('aria-current'); else a.setAttribute('aria-current', 'page'); });
 if (v === 'messages' && mine) markRead();
 renderSetup();
}
addEventListener('hashchange', route);

/* ---------- message helper ---------- */
function note(id, text, kind = 'ok') { $(id).innerHTML = text ? `<div class="msg ${kind}">${esc(text)}</div>` : ''; }

/* ---------- band side render ---------- */
function renderMine() {
 const m = mine;
 // home
 if (!account) { $('home-body').innerHTML = `<div class="box status"><div><h3>Sign in to see your band</h3><p style="margin:4px 0 0">Use the Google account of the head of the band.</p></div><button class="gbtn" data-signin>${G} Sign in with Google</button></div>`; }
 else if (!mineLoaded) { $('home-body').innerHTML = '<p class="empty">Loading your band…</p>'; }
 else if (!m) {
  $('home-body').innerHTML = `<div class="box status"><div><h3>You haven't signed up yet</h3><p style="margin:4px 0 0">The head of each band submits one request to perform.</p></div><a class="btn" style="text-decoration:none;padding:12px 22px;border-radius:999px" href="#apply">Sign up your band</a></div>`;
 } else {
  const pend = (m.changes || []).filter(c => c.status === 'pending').length;
  $('home-body').innerHTML = `
   <div class="box status"><div><p class="hint" style="margin:0">Request to perform</p><h3>${esc(m.bandName)}</h3></div><div>${pill(m.status)}</div></div>
   ${m.statusNote ? `<div class="msg ${m.status === 'declined' ? 'err' : 'ok'}"><b>Note from the organizer:</b> ${esc(m.statusNote)}</div>` : ''}
   ${pend ? `<div class="msg ok">${pend} change request${pend > 1 ? 's are' : ' is'} waiting for the organizer.</div>` : ''}
   <div class="grid2" style="margin-top:16px">
    <div class="box">${detailsHTML(m, false)}</div>
    <div class="box"><h3>Songs</h3>${songsHTML(m.songs)}<h3 style="margin-top:16px">Members</h3>${membersHTML(m.members)}
     <div class="acts">${m.status === 'pending' ? '<a class="ghost" style="text-decoration:none;padding:9px 18px;border-radius:999px;border:1.5px solid var(--line)" href="#apply">Edit my request</a>' : '<a class="ghost" style="text-decoration:none;padding:9px 18px;border-radius:999px;border:1.5px solid var(--line)" href="#change">Request a change</a>'}</div></div>
   </div>`;
 }
 // apply form state
 const locked = m && m.status !== 'pending';
 $('apply-form').querySelectorAll('input,select,textarea,button').forEach(el => el.disabled = !!locked);
 $('apply-btn').textContent = m ? 'Save changes to my request' : 'Submit request to perform';
 $('apply-lede').textContent = locked
  ? 'Your request has been reviewed, so it is locked. To change anything, use Request a change.'
  : m ? 'You already sent this. You can still edit it until the organizer reviews it.' : 'One form per band, filled out by the head of the band. You can edit it until the organizer reviews it.';
 $('nav-apply').textContent = m ? 'My request' : 'Sign up';
 // change tab
 if (!m) { $('change-locked').innerHTML = '<div class="msg ok">Sign up first. Once you have a request in, you can ask for changes here.</div>'; $('change-form').hidden = true; }
 else if (m.status === 'pending') { $('change-locked').innerHTML = '<div class="msg ok">Your request hasn\'t been reviewed yet, so you can still edit it directly on <a href="#apply">My request</a>.</div>'; $('change-form').hidden = true; }
 else { $('change-locked').innerHTML = ''; $('change-form').hidden = false; }
 const cl = (m?.changes || []).slice().reverse();
 $('change-list').innerHTML = cl.length ? cl.map(c => `<div class="cr"><div style="display:flex;justify-content:space-between;gap:10px;flex-wrap:wrap"><b>${esc(fmt(c.at))}</b>${pill(c.status)}</div><p style="margin:4px 0;white-space:pre-wrap">${esc(c.reason)}</p>${diffHTML(c.before, c.proposed)}${c.reply ? `<p style="margin:4px 0"><b>Organizer:</b> ${esc(c.reply)}</p>` : ''}</div>`).join('') : '<p class="empty">None yet.</p>';
 // thread
 renderThread('band-thread', m?.msgs, 'band');
 const unread = (m?.msgs || []).filter(x => x.from === 'admin' && x.at > (m.bandReadAt || 0)).length;
 $('unread-band').hidden = !unread; $('unread-band').textContent = unread;
 if (unread && location.hash === '#messages') markRead();
}
function detailsHTML(m, full) {
 return `<dl>
  <dt>Head of band</dt><dd>${esc(m.leader?.name)}${m.leader?.grade ? ', ' + esc(m.leader.grade) : ''}</dd>
  ${full ? `<dt>Phone</dt><dd>${esc(m.leader?.phone) || '—'}</dd><dt>Email</dt><dd>${esc(m.leader?.email) || '—'}</dd>` : ''}
  <dt>Mics</dt><dd><b>${esc(m.mics)}</b></dd>
  <dt>Stage needs</dt><dd style="white-space:pre-wrap">${esc(m.needs) || '—'}</dd>
  ${m.notes ? `<dt>Notes</dt><dd style="white-space:pre-wrap">${esc(m.notes)}</dd>` : ''}
  <dt>Submitted</dt><dd>${esc(fmt(m.submittedAt))}</dd>
 </dl>`;
}
const songsHTML = s => s?.length ? `<ol style="margin:0;padding-left:20px">${s.map(x => `<li>${esc(x.title)}${x.artist ? ' <span class="hint">· ' + esc(x.artist) + '</span>' : ''}</li>`).join('')}</ol>` : '<p class="empty">No songs listed.</p>';
const membersHTML = s => s?.length ? `<ul class="plain">${s.map(x => `<li><b>${esc(x.name)}</b>${x.instrument ? ' · ' + esc(x.instrument) : ''}</li>`).join('')}</ul>` : '<p class="empty">No members listed.</p>';
const memStr = l => (l || []).map(x => x.name + (x.instrument ? ' (' + x.instrument + ')' : '')).join(', ');
const songStr = l => (l || []).map(x => x.title + (x.artist ? ' (' + x.artist + ')' : '')).join(', ');
function diffHTML(b, p) {
 if (!b || !p) return '';
 const rows = [['Members', memStr(b.members), memStr(p.members)], ['Songs', songStr(b.songs), songStr(p.songs)], ['Mics', String(b.mics), String(p.mics)], ['Stage needs', b.needs || '', p.needs || '']]
  .filter(r => r[1] !== r[2]);
 return rows.length ? rows.map(r => `<div class="diff"><b>${r[0]}:</b> <del>${esc(r[1]) || 'none'}</del> → <ins>${esc(r[2]) || 'none'}</ins></div>`).join('') : '<div class="diff hint">No field changes, just the note above.</div>';
}
function renderThread(id, msgs, side) {
 const list = msgs || [];
 const el = $(id);
 el.innerHTML = list.length ? list.map(x => `<div class="bub ${x.from === side ? 'me' : ''}">${esc(x.text)}<small>${x.from === 'admin' ? 'Organizer' : 'Band'} · ${esc(fmt(x.at))}</small></div>`).join('') : '<p class="empty">No messages yet. Say hi!</p>';
 el.scrollTop = el.scrollHeight;
}
function renderNews() {
 const items = news.slice().sort((a, b) => b.at - a.at);
 const h = items.map(n => `<div class="news">${esc(n.text)}<small>${esc(fmt(n.at))}</small></div>`).join('');
 $('news-list').innerHTML = h || '<p class="empty">No announcements yet.</p>';
 $('home-news').innerHTML = items[0] ? `<div class="news">${esc(items[0].text)}<small>${esc(fmt(items[0].at))}</small></div><a href="#messages">See all messages</a>` : '<p class="empty">No announcements yet.</p>';
 $('news-admin').innerHTML = items.length ? '<p class="hint" style="margin:0 0 6px">Posted</p>' + items.map(n => `<div class="news" style="display:flex;gap:10px;justify-content:space-between;align-items:flex-start"><div>${esc(n.text)}<small>${esc(fmt(n.at))}</small></div><button class="ghost small" data-delnews="${esc(n.id)}">Delete</button></div>`).join('') : '';
}

/* ---------- band actions ---------- */
function fillApplyFromMine() {
 if (!mine || (restored && restored.a && (restored.a.band || restored.a.leader))) return;
 applyA({leader:mine.leader?.name, grade:mine.leader?.grade, phone:mine.leader?.phone, email:mine.leader?.email, band:mine.bandName, mics:mine.mics, needs:mine.needs, notes:mine.notes, members:mine.members, songs:mine.songs});
}
function fillChangeFromMine() {
 if (!mine || (restored && restored.c && restored.c.reason)) return;
 applyC({mics:mine.mics, needs:mine.needs, reason:'', members:mine.members, songs:mine.songs});
}
let busy = false;
$('apply-form').addEventListener('submit', async e => {
 e.preventDefault();
 if (busy) return;
 if (!me) return note('apply-msg', 'Sign in with Google first (top of the page).', 'err');
 const a = formState().a;
 const miss = [];
 if (!a.leader.trim()) miss.push('your name');
 if (!a.band.trim()) miss.push('the band name');
 if (!a.members.length) miss.push('at least one member');
 if (!a.songs.length) miss.push('at least one song');
 if (miss.length) return note('apply-msg', 'Please add ' + miss.join(', ') + '.', 'err');
 busy = true; $('apply-btn').disabled = true;
 const now = Date.now();
 const data = {uid: me, leader:{name:a.leader.trim(), grade:a.grade, phone:a.phone.trim(), email:a.email.trim()}, bandName:a.band.trim(), members:a.members, songs:a.songs, mics: Math.max(0, +a.mics || 0), needs:a.needs.trim(), notes:a.notes.trim(), updatedAt: now};
 try {
  const ref = db.doc('bands/' + me);
  const cur = await ref.get();
  if (cur.exists) {
   if (cur.data().status !== 'pending') throw new Error('locked');
   await ref.update(data);
   note('apply-msg', 'Saved. The organizer will see your updated request.');
  } else {
   await ref.set({...data, status:'pending', statusNote:'', submittedAt: now, changes: [], msgs: [], bandReadAt: 0, adminReadAt: 0});
   note('apply-msg', 'Request sent! Check Your band for your status.');
  }
  restored = null; clearDraft('a');
 } catch (err) {
  note('apply-msg', err.message === 'locked' ? 'Your request was just reviewed, so it is locked now. Use Request a change instead.' : 'That didn\'t save. Check your connection and try again. If it keeps happening, DM @rkyhs_botb on Instagram.', 'err');
 }
 busy = false; $('apply-btn').disabled = false;
});
$('change-form').addEventListener('submit', async e => {
 e.preventDefault();
 if (!me || !mine || busy) return;
 const c = formState().c;
 if (!c.reason.trim()) return note('change-msg', 'Please explain what is changing and why.', 'err');
 busy = true;
 try {
  const ref = db.doc('bands/' + me);
  const cur = (await ref.get()).data();
  const before = {members:cur.members, songs:cur.songs, mics:cur.mics, needs:cur.needs || ''};
  const proposed = {members:c.members, songs:c.songs, mics:Math.max(0, +c.mics || 0), needs:c.needs.trim()};
  await ref.update({changes: arrayUnion({id: uidGen(), at: Date.now(), reason: c.reason.trim(), before, proposed, status: 'pending', reply: ''})});
  $('c-reason').value = ''; restored = null; snap();
  note('change-msg', 'Change request sent. Nothing changes until the organizer approves it.');
 } catch { note('change-msg', 'That didn\'t send. Try again in a moment.', 'err'); }
 busy = false;
});
$('band-send').addEventListener('submit', async e => {
 e.preventDefault();
 const text = $('band-text').value.trim();
 if (!text || busy) return;
 if (!me) return note('band-send-msg', 'Sign in with Google first (top of the page).', 'err');
 if (!mine) return note('band-send-msg', 'Sign up first, then you can message the organizer here. Until then, reach out on Instagram @rkyhs_botb.', 'err');
 busy = true;
 try {
  await db.doc('bands/' + me).update({msgs: arrayUnion({id: uidGen(), at: Date.now(), from: 'band', text})});
  $('band-text').value = ''; note('band-send-msg', ''); snap();
 } catch { note('band-send-msg', 'That didn\'t send. Try again in a moment.', 'err'); }
 busy = false;
});
let marking = false;
async function markRead() {
 if (!mine || marking) return;
 const last = Math.max(0, ...(mine.msgs || []).filter(x => x.from === 'admin').map(x => x.at));
 if (last <= (mine.bandReadAt || 0)) return;
 marking = true;
 try { await db.doc('bands/' + me).update({bandReadAt: last}); } catch {}
 marking = false;
}

/* ---------- admin ---------- */
const FILTERS = [['all','All'],['pending','Waiting'],['approved','Approved'],['declined','Not approved'],['todo','Needs you']];
function needsYou(b) {
 return b.status === 'pending' || (b.changes || []).some(c => c.status === 'pending') || (b.msgs || []).some(m => m.from === 'band' && m.at > (b.adminReadAt || 0));
}
function renderAdmin() {
 if (!admin) return;
 const by = s => bands.filter(b => b.status === s).length;
 const chg = bands.reduce((n, b) => n + (b.changes || []).filter(c => c.status === 'pending').length, 0);
 const unread = bands.reduce((n, b) => n + (b.msgs || []).filter(m => m.from === 'band' && m.at > (b.adminReadAt || 0)).length, 0);
 const mics = bands.filter(b => b.status === 'approved').reduce((n, b) => Math.max(n, +b.mics || 0), 0);
 $('stats').innerHTML = [
  ['Bands signed up', bands.length], ['Waiting for review', by('pending'), by('pending')], ['Approved', by('approved')],
  ['Change requests', chg, chg], ['Unread messages', unread, unread], ['Most mics, one band', mics]
 ].map(([l, n, hot]) => `<div class="stat ${hot ? 'hot' : ''}"><b>${n}</b>${l}</div>`).join('');
 const todo = bands.filter(needsYou).length;
 $('todo-admin').hidden = !todo; $('todo-admin').textContent = todo;
 $('chips').innerHTML = FILTERS.map(([k, l]) => `<button class="chip" data-filter="${k}" aria-pressed="${filter === k}">${l}</button>`).join(' ');

 const q = $('q').value.trim().toLowerCase();
 const list = bands.filter(b => filter === 'all' || (filter === 'todo' ? needsYou(b) : b.status === filter))
  .filter(b => !q || JSON.stringify([b.bandName, b.leader, b.members, b.songs]).toLowerCase().includes(q))
  .sort((a, b) => (needsYou(b) - needsYou(a)) || (a.submittedAt - b.submittedAt));

 $('bands').hidden = tableView; $('table-wrap').hidden = !tableView;
 $('show-table').textContent = tableView ? 'Card view' : 'Table view';
 if (tableView) {
  $('table-wrap').innerHTML = `<table><thead><tr><th>Band</th><th>Status</th><th>Head of band</th><th>Contact</th><th>Members and instruments</th><th>Songs</th><th>Mics</th><th>Stage needs</th></tr></thead><tbody>${list.map(b => `<tr><td><b>${esc(b.bandName)}</b></td><td>${pill(b.status)}</td><td>${esc(b.leader?.name)}<br><span class="hint">${esc(b.leader?.grade)}</span></td><td>${esc(b.leader?.phone)}<br>${esc(b.leader?.email)}</td><td>${(b.members || []).map(m => esc(m.name) + (m.instrument ? ' · ' + esc(m.instrument) : '')).join('<br>')}</td><td>${(b.songs || []).map((s, i) => (i + 1) + '. ' + esc(s.title) + (s.artist ? ' · ' + esc(s.artist) : '')).join('<br>')}</td><td><b>${esc(b.mics)}</b></td><td>${esc(b.needs)}</td></tr>`).join('')}</tbody></table>`;
  return;
 }
 if (!list.length) { $('bands').innerHTML = `<p class="empty">${bands.length ? 'No bands match.' : 'No bands have signed up yet. Share this page with the head of each band so they can sign up.'}</p>`; return; }

 // patch: keep focused field intact by rebuilding only bands whose data changed
 const box = $('bands');
 const want = list.map(b => b.id);
 [...box.children].forEach(el => { if (!want.includes(el.dataset.id)) el.remove(); });
 if (box.querySelector('.empty')) box.innerHTML = '';
 list.forEach((b, i) => {
  const sig = JSON.stringify(b);
  let el = box.querySelector(`[data-id="${CSS.escape(b.id)}"]`);
  if (!el || el.dataset.sig !== sig) {
   const focused = el && el.contains(document.activeElement);
   const keep = el ? [...el.querySelectorAll('textarea,input')].map(t => [t.dataset.f, t.value]) : [];
   const n = document.createElement('details');
   n.className = 'band'; n.dataset.id = b.id; n.dataset.sig = sig; n.open = openBands.has(b.id);
   n.innerHTML = bandCard(b);
   n.addEventListener('toggle', () => { n.open ? openBands.add(b.id) : openBands.delete(b.id); if (n.open) adminRead(b.id); const t = n.querySelector('.thread'); if (t) t.scrollTop = t.scrollHeight; });
   keep.forEach(([f, v]) => { const t = n.querySelector(`[data-f="${f}"]`); if (t && v) t.value = v; });
   if (el) el.replaceWith(n); else box.appendChild(n);
   el = n;
   const t = el.querySelector('.thread'); if (t) t.scrollTop = t.scrollHeight;
   if (focused) el.querySelector('[data-f="reply"]')?.focus();
  }
  if (box.children[i] !== el) box.insertBefore(el, box.children[i]);
 });
}
function bandCard(b) {
 const pend = (b.changes || []).filter(c => c.status === 'pending').length;
 const unread = (b.msgs || []).filter(m => m.from === 'band' && m.at > (b.adminReadAt || 0)).length;
 const id = esc(b.id);
 return `<summary>
   <div><h3>${esc(b.bandName)}</h3><div class="sub">${esc(b.leader?.name)} · ${(b.members || []).length} members · ${(b.songs || []).length} songs · ${esc(b.mics)} mics</div></div>
   <div class="flags">${pill(b.status)}${pend ? `<span class="flag">${pend} change${pend > 1 ? 's' : ''}</span>` : ''}${unread ? `<span class="flag">${unread} new message${unread > 1 ? 's' : ''}</span>` : ''}</div>
  </summary>
  <div class="inner">
   <div class="panel">${detailsHTML(b, true)}
    <h3 style="margin-top:16px">Decision</h3>
    <label for="sn-${id}" class="hint">Note to the band (optional, they'll see it)</label>
    <textarea id="sn-${id}" data-f="snote" style="min-height:60px">${esc(b.statusNote)}</textarea>
    <div class="acts">
     <button class="ok-btn small" data-act="approve" data-id="${id}">${b.status === 'approved' ? 'Approved ✓ (update note)' : 'Approve'}</button>
     <button class="no-btn small" data-act="decline" data-id="${id}">${b.status === 'declined' ? 'Not approved (update note)' : 'Don\'t approve'}</button>
     ${b.status !== 'pending' ? `<button class="ghost small" data-act="reset" data-id="${id}">Move back to waiting</button>` : ''}
    </div>
   </div>
   <div class="panel"><h3>Songs</h3>${songsHTML(b.songs)}<h3 style="margin-top:16px">Members and instruments</h3>${membersHTML(b.members)}
    <div class="acts"><button class="ghost small" data-act="copy" data-id="${id}">Copy band info</button></div></div>
   <div class="panel"><h3>Change requests</h3>${(b.changes || []).length ? b.changes.slice().reverse().map(c => `
     <div class="cr"><div style="display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap"><b>${esc(fmt(c.at))}</b>${pill(c.status)}</div>
      <p style="margin:4px 0;white-space:pre-wrap">${esc(c.reason)}</p>${diffHTML(c.before, c.proposed)}
      ${c.status === 'pending' ? `<label class="hint" for="cr-${esc(c.id)}">Reply (optional)</label><input id="cr-${esc(c.id)}" data-f="cr-${esc(c.id)}">
       <div class="acts"><button class="ok-btn small" data-act="capprove" data-id="${id}" data-c="${esc(c.id)}">Approve and apply</button><button class="no-btn small" data-act="cdecline" data-id="${id}" data-c="${esc(c.id)}">Don't approve</button></div>` : (c.reply ? `<p style="margin:4px 0" class="hint">You replied: ${esc(c.reply)}</p>` : '')}
     </div>`).join('') : '<p class="empty">None.</p>'}</div>
   <div class="panel"><h3>Messages with this band</h3>
    <div class="thread">${(b.msgs || []).length ? b.msgs.map(m => `<div class="bub ${m.from === 'admin' ? 'me' : ''}">${esc(m.text)}<small>${m.from === 'admin' ? 'You' : 'Band'} · ${esc(fmt(m.at))}</small></div>`).join('') : '<p class="empty">No messages yet.</p>'}</div>
    <div class="send"><div style="flex:1"><label class="hint" for="rp-${id}">Message ${esc(b.bandName)}</label><textarea id="rp-${id}" data-f="reply"></textarea></div><button class="btn small" data-act="msg" data-id="${id}">Send</button></div>
   </div>
  </div>`;
}
async function adminRead(id) {
 const b = bands.find(x => x.id === id);
 if (!b) return;
 const last = Math.max(0, ...(b.msgs || []).filter(m => m.from === 'band').map(m => m.at));
 if (last > (b.adminReadAt || 0)) { try { await db.doc('bands/' + id).update({adminReadAt: last}); } catch {} }
}
function bandText(b) {
 return `${b.bandName}\nHead of band: ${b.leader?.name || ''}${b.leader?.grade ? ' (' + b.leader.grade + ')' : ''}\nMembers: ${memStr(b.members)}\nSongs:\n${(b.songs || []).map((s, i) => `  ${i + 1}. ${s.title}${s.artist ? ' (' + s.artist + ')' : ''}`).join('\n')}\nMics: ${b.mics}${b.needs ? '\nStage needs: ' + b.needs : ''}`;
}
async function copy(text) {
 try { await navigator.clipboard.writeText(text); note('copy-msg', 'Copied. Paste it into your slides or a doc.'); }
 catch { note('copy-msg', 'Your browser blocked copying. Use Table view and select the text instead.', 'err'); }
 setTimeout(() => note('copy-msg', ''), 4000);
}
document.addEventListener('click', async e => {
 const f = e.target.closest('[data-filter]');
 if (f) { filter = f.dataset.filter; renderAdmin(); return; }
 const dn = e.target.closest('[data-delnews]');
 if (dn) { try { await db.doc('news/' + dn.dataset.delnews).delete(); } catch { note('news-msg', 'Could not delete. Try again.', 'err'); } return; }
 const a = e.target.closest('[data-act]');
 if (!a || !admin) return;
 const id = a.dataset.id, card = a.closest('.band'), b = bands.find(x => x.id === id);
 if (!b) return;
 if (a.dataset.act === 'copy') return copy(bandText(b));
 a.disabled = true;
 const ref = db.doc('bands/' + id);
 try {
  const cur = (await ref.get()).data();
  if (a.dataset.act === 'approve' || a.dataset.act === 'decline' || a.dataset.act === 'reset') {
   const status = {approve:'approved', decline:'declined', reset:'pending'}[a.dataset.act];
   await ref.update({status, statusNote: card.querySelector('[data-f="snote"]').value.trim(), reviewedAt: Date.now()});
  } else if (a.dataset.act === 'msg') {
   const t = card.querySelector('[data-f="reply"]'); const text = t.value.trim();
   if (!text) { a.disabled = false; return; }
   const last = Math.max(0, ...(cur.msgs || []).filter(m => m.from === 'band').map(m => m.at));
   await ref.update({msgs: arrayUnion({id: uidGen(), at: Date.now(), from: 'admin', text}), adminReadAt: last});
   t.value = '';
  } else {
   const cid = a.dataset.c, ok = a.dataset.act === 'capprove';
   const reply = (card.querySelector(`[data-f="cr-${CSS.escape(cid)}"]`)?.value || '').trim();
   const changes = (cur.changes || []).map(c => c.id === cid ? {...c, status: ok ? 'approved' : 'declined', reply, decidedAt: Date.now()} : c);
   const c = changes.find(x => x.id === cid);
   await ref.update(ok && c ? {changes, ...c.proposed} : {changes});
  }
 } catch { note('copy-msg', 'That didn\'t save. Try again.', 'err'); a.disabled = false; }
});
$('q').addEventListener('input', renderAdmin);
$('show-table').addEventListener('click', () => { tableView = !tableView; renderAdmin(); });
$('copy-all').addEventListener('click', () => {
 const ap = bands.filter(b => b.status === 'approved').sort((a, b) => a.submittedAt - b.submittedAt);
 if (!ap.length) return note('copy-msg', 'No approved bands yet.', 'err');
 copy('Kushner Battle of the Bands · April 1, 2027\n\n' + ap.map(bandText).join('\n\n'));
});
$('news-form').addEventListener('submit', async e => {
 e.preventDefault();
 const text = $('news-text').value.trim();
 if (!text || !admin) return;
 const id = uidGen();
 try { await db.doc('news/' + id).set({id, text, at: Date.now()}); $('news-text').value = ''; note('news-msg', 'Posted. Every band sees it under Messages.'); snap(); }
 catch { note('news-msg', 'That didn\'t post. Try again.', 'err'); }
});

/* ---------- sign in ---------- */
const G = '<svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true"><path fill="#EA4335" d="M24 9.5c3.5 0 6.6 1.2 9.1 3.6l6.8-6.8C35.8 2.4 30.3 0 24 0 14.6 0 6.6 5.4 2.6 13.2l7.9 6.2C12.4 13.6 17.7 9.5 24 9.5z"/><path fill="#4285F4" d="M46.5 24.5c0-1.6-.1-3.1-.4-4.5H24v9h12.7c-.6 3-2.3 5.5-4.8 7.2l7.7 6c4.5-4.2 6.9-10.3 6.9-17.7z"/><path fill="#FBBC05" d="M10.5 28.6c-.5-1.4-.8-3-.8-4.6s.3-3.2.8-4.6l-7.9-6.2C1 16.6 0 20.2 0 24s1 7.4 2.6 10.8l7.9-6.2z"/><path fill="#34A853" d="M24 48c6.5 0 11.9-2.1 15.9-5.8l-7.7-6c-2.2 1.5-5 2.3-8.2 2.3-6.3 0-11.6-4.1-13.5-9.8l-7.9 6.2C6.6 42.6 14.6 48 24 48z"/></svg>';
const provider = new GoogleAuthProvider();
provider.setCustomParameters({prompt: 'select_account'});
async function signIn() {
 try { await signInWithPopup(auth, provider); }
 catch (e) {
  if (/popup-blocked|operation-not-supported|web-storage/.test(e.code || '')) return signInWithRedirect(auth, provider);
  if (!/popup-closed|cancelled-popup/.test(e.code || '')) $('acct-text').textContent = 'Sign-in didn\'t work (' + (e.code || 'unknown error') + '). Try again, or DM @rkyhs_botb on Instagram.';
 }
}
getRedirectResult(auth).catch(() => {});
document.addEventListener('click', e => {
 if (e.target.closest('[data-signin]')) signIn();
 if (e.target.closest('[data-signout]')) signOut(auth);
 const cp = e.target.closest('[data-copyid]');
 if (cp) navigator.clipboard.writeText(me).then(() => cp.textContent = 'Copied', () => cp.textContent = 'Select the ID and copy it');
});
function renderAccount() {
 const signedIn = !!account;
 $('acct-text').innerHTML = signedIn
  ? `Signed in as <b>${esc(account.displayName || account.email)}</b>${admin ? ' · organizer' : ''}`
  : 'Sign in with Google to sign up your band, check your status or message the organizer.';
 $('acct-btns').innerHTML = signedIn
  ? '<button class="ghost small" data-signout>Sign out</button>'
  : `<button class="gbtn" data-signin>${G} Sign in with Google</button>`;
 for (const id of ['apply-form', 'change-form', 'band-send']) $(id).classList.toggle('locked', !signedIn);
 $('nav-admin').hidden = !admin;
}
function renderSetup() {
 if (location.hash !== '#setup') return;
 if (!account) { $('setup-body').innerHTML = '<p>Sign in with Google first, using the account you want to run the dashboard from.</p>'; return; }
 if (admin) { $('setup-body').innerHTML = '<p><b>You\'re set up as the organizer.</b> Open the <a href="#dashboard">Organizer dashboard</a>.</p>'; return; }
 $('setup-body').innerHTML = `<p>Your user ID:</p><p><code style="font-size:18px;user-select:all">${esc(me)}</code> <button class="ghost small" data-copyid>Copy</button></p>
  <ol style="padding-left:20px;margin:0">
   <li>Open <a href="https://console.firebase.google.com/project/${esc(firebaseConfig.projectId)}/firestore/databases/-default-/data" target="_blank" rel="noopener">your Firestore database</a>.</li>
   <li>Click <b>Start collection</b> (or <b>+ Add collection</b>). Collection ID: <b>admins</b>. Click <b>Next</b>.</li>
   <li>Document ID: paste the user ID above.</li>
   <li>Add one field: name <b>role</b>, type string, value <b>organizer</b>. Click <b>Save</b>.</li>
   <li>Come back here and refresh the page.</li>
  </ol>`;
}

function resetState() {
 unsubs.forEach(u => u()); unsubs = [];
 me = null; admin = false; mine = null; mineLoaded = false; bands = [];
}
onAuthStateChanged(auth, async u => {
 resetState(); account = u;
 if (!u) { renderAccount(); renderMine(); route(); return; }
 me = u.uid;
 try { admin = (await db.doc('admins/' + me).get()).exists; } catch { admin = false; }
 if (!$('a-leader').value && u.displayName) $('a-leader').value = u.displayName;
 if (!$('a-email').value && u.email) $('a-email').value = u.email;
 renderAccount(); route(); renderMine();
 unsubs.push(db.doc('bands/' + me).onSnapshot(s => {
  const first = !mineLoaded;
  mine = s.exists ? {id: me, ...s.data()} : null; mineLoaded = true;
  if (first) { fillApplyFromMine(); fillChangeFromMine(); }
  else if (mine && mine.status !== 'pending' && !$('c-reason').value) fillChangeFromMine();
  renderMine();
 }, () => { mineLoaded = true; renderMine(); }));
 if (admin) unsubs.push(db.collection('bands').onSnapshot(s => { bands = s.docs.map(d => ({...d.data(), id: d.id})); renderAdmin(); }, () => note('copy-msg', 'Could not load bands. Refresh the page.', 'err')));
});
db.collection('news').onSnapshot(s => { news = s.docs.map(d => ({id: d.id, ...d.data()})); renderNews(); }, () => {});
route();
