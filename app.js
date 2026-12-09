import * as THREE from './three.module.min.js';

import { createClient } from './supabase-js.mjs';

/* ============================================================
 مساحة العمل 💼
 إعادة بناء على لغة تصميم مساحة "3D Virtual Office":
 ثيم داكن (#16211e / #1f2d29 / أكسنت #2f8f89)، خط IBM Plex Sans Arabic،
 مشهد 3D قاعدة عسكرية داكنة تفاعلية (خلفية كحلي غامق #05080d، شبكة،
 شاشات سماوية مضيئة، منصة قيادة مرتفعة لمكتب المدير، رادار أخضر)،
 غرفة 36×24: استقبال قدام، أوضة اجتماعات زجاج ورا-شمال،
 لوحة مهام على الحيطة الخلفية، مناطق أقسام ملوّنة بمكاتب مرتبة.

 تخزين مشترك على Supabase + دخول وروابط دعوة.
 لو السيرفر مش متاح بترجع للتخزين المحلي في المتصفح.
 ============================================================ */

const SUPABASE_URL = 'https://wgwdjclqlhifoxdbznub.supabase.co';

const SUPABASE_KEY = 'sb_publishable_UMxXOFSkI6AIrnG1GG_zWQ_jmG2HtOd';

const SITE_URL = location.origin + '/';

const TEAM_NAMES = { manager: 'الإدارة', hanafi: 'فريق الإنتاج', muse: 'فريق المتابعة' };
const TEAM_COLORS = { manager: 0x8d6e63, hanafi: 0x5b8e7d, muse: 0x4a7fb5 };
const TEAM_CSS = { manager: '#8d6e63', hanafi: '#5b8e7d', muse: '#4a7fb5' };
const ROLE_NAMES = { manager: 'مدير', supervisor: 'مشرف', member: 'عضو' };

const STATUS = [
  { id: 'new', label: 'مهام جديدة' },
  { id: 'doing', label: 'قيد التنفيذ' },
  { id: 'review', label: 'بانتظار المراجعة' },
  { id: 'done', label: 'مكتملة' },
];
const STATUS_LABEL = Object.fromEntries(STATUS.map(s => [s.id, s.label]));
const STATUS_SHORT = { new: 'جديدة', doing: 'قيد التنفيذ', review: 'بانتظار المراجعة', done: 'مكتملة' };

const LEAD_STAGES = ['جديد', 'تم التواصل', 'مهتم', 'مقفول'];

const AVAIL = {
  available: { label: 'متاح', color: '#3d9970' },
  busy: { label: 'مشغول', color: '#e8a33d' },
  away: { label: 'خارج', color: '#d95f4b' },
  off: { label: 'إجازة', color: '#9aa5a1' },
};

/* مناطق الأقسام: 3 أعمدة × صف واحد في الحزام الوسطي (z من -6.8 لـ 8.3).
   ترتيب RTL: الإدارة يمين (x=12)، الإنتاج وسط (x=0)، المتابعة شمال (x=-12). */
const ZONES = [
  { team: 'manager', x: 12, z: 0.75, w: 11.65, d: 15.15 },
  { team: 'hanafi', x: 0, z: 0.75, w: 11.65, d: 15.15 },
  { team: 'muse', x: -12, z: 0.75, w: 11.65, d: 15.15 },
];

/* المكاتب: صفّان في كل منطقة (خلفي z=-3.15 وأمامي z=4.65)،
   المسافة بين المكاتب في الصف 3.4 — زي ترتيب المساحة. */
const DESKS = [
  { id: 'm', team: 'manager', label: 'مكتب المدير', x: 12, z: -3.15 },
  { id: 'h1', team: 'hanafi', label: 'إنتاج الفيديو', x: -1.7, z: -3.15 },
  { id: 'h2', team: 'hanafi', label: 'النشر', x: 1.7, z: -3.15 },
  { id: 'h3', team: 'hanafi', label: 'البحث عن وظايف', x: -1.7, z: 4.65 },
  { id: 'h4', team: 'hanafi', label: 'الصحة', x: 1.7, z: 4.65 },
  { id: 'a1', team: 'muse', label: 'النشر والجدولة', x: -13.7, z: -3.15 },
  { id: 'a2', team: 'muse', label: 'المراجعة', x: -10.3, z: -3.15 },
  { id: 'a3', team: 'muse', label: 'تحليل الأداء', x: -13.7, z: 4.65 },
  { id: 'a4', team: 'muse', label: 'الدعم', x: -10.3, z: 4.65 },
];

const MEET = { x: -12, z: -9.5 };

const KEY = 'hanafi-office-v1';
const HANDOVER_KEY = 'hanafi-office-v1-handovers';
const AVAIL_KEY = 'hanafi-office-v1-availability';

let db = { members: [], tasks: [], leads: [], meetings: [] };
let handovers = [];
let availMap = {};
let sb = null;
let session = null;
let myMember = null;
const remote = { ok: false };
const inviteToken = new URLSearchParams(location.search).get('invite');

let selectedMemberId = null;
let deptFilter = null;
let boardFilter = 'all';
let sceneMode = '3d'; // '3d' | '2d'

/* ---------------- البيانات التجريبية (أدوار بس — من غير أسماء أشخاص) ---------------- */
function seed() {
  return {
    members: [
      { id: 'u1', name: 'المدير', team: 'manager', role: 'manager', desk: 'm' },
      { id: 'u2', name: 'مدير الإنتاج', team: 'hanafi', role: 'manager', desk: 'h1' },
      { id: 'u3', name: 'مسؤول النشر', team: 'hanafi', role: 'supervisor', desk: 'h2' },
      { id: 'u4', name: 'مسؤول التوظيف', team: 'hanafi', role: 'member', desk: 'h3' },
      { id: 'u5', name: 'مسؤول الصحة', team: 'hanafi', role: 'member', desk: 'h4' },
      { id: 'u6', name: 'مدير المتابعة', team: 'muse', role: 'manager', desk: 'a1' },
      { id: 'u7', name: 'مسؤول المراجعة', team: 'muse', role: 'supervisor', desk: 'a2' },
      { id: 'u8', name: 'مسؤول تحليل الأداء', team: 'muse', role: 'member', desk: 'a3' },
      { id: 'u9', name: 'مسؤول الدعم', team: 'muse', role: 'member', desk: 'a4' },
    ],
    tasks: [
      { id: 't1', title: 'مونتاج فيديو تعريفي', memberId: 'u2', status: 'doing', priority: 'عالية', due: '2026-12-11', notes: 'النسخة النهائية للنشر', project: 'الإنتاج', output: 'فيديو جاهز للنشر' },
      { id: 't2', title: 'نشر منشور جديد على انستجرام', memberId: 'u6', status: 'review', priority: 'متوسطة', due: '2026-12-09', notes: '', project: 'النشر', output: 'المنشور منشور' },
      { id: 't3', title: 'تجهيز قائمة مهام الأسبوع', memberId: 'u4', status: 'new', priority: 'متوسطة', due: '', notes: '', project: 'التخطيط', output: '' },
      { id: 't4', title: 'مراجعة تقرير الأداء الشهري', memberId: 'u1', status: 'doing', mine: true, priority: 'عالية', due: '2026-12-10', notes: '', project: 'المتابعة', output: 'تقرير معتمد' },
      { id: 't5', title: 'الرد على استفسارات العملاء', memberId: 'u9', status: 'new', priority: 'منخفضة', due: '2026-12-08', notes: '', project: 'الدعم', output: '' },
    ],
    meetings: [
      { id: 'g1', title: 'اجتماع افتتاح المكتب', date: '2026-12-09', notes: 'اتفقنا: فريق الإنتاج (فيديوهات، نشر، وظايف، صحة) وفريق المتابعة، ولوحة مهام مشتركة بينهم.' },
    ],
    leads: [
      { id: 'l1', name: 'شركة تجريبية', source: 'انستجرام', stage: 'مهتم', notes: 'عايزين فيديو تعريفي' },
    ],
  };
}

/* ---------------- التخزين: مشترك (Supabase) أو محلي احتياطي ---------------- */
function fallbackLoad() {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) { db = JSON.parse(raw); return; }
  } catch (e) { /* تجاهل */ }
  db = seed();
  save();
}

function save() { if (!remote.ok) localStorage.setItem(KEY, JSON.stringify(db)); }

function loadHandovers() {
  try { handovers = JSON.parse(localStorage.getItem(HANDOVER_KEY) || '[]'); }
  catch (e) { handovers = []; }
}
function saveHandovers() { try { localStorage.setItem(HANDOVER_KEY, JSON.stringify(handovers)); } catch (e) { /* تجاهل */ } }

function loadAvail() {
  try { availMap = JSON.parse(localStorage.getItem(AVAIL_KEY) || '{}'); }
  catch (e) { availMap = {}; }
}
function saveAvail() { try { localStorage.setItem(AVAIL_KEY, JSON.stringify(availMap)); } catch (e) { /* تجاهل */ } }

function uid(p) { return p + Math.random().toString(36).slice(2, 9); }

function memberAvail(id) { return availMap[id] || 'available'; }

/* ملاحظة migration: حقول المشروع والمخرج المطلوب وحالة التوافر وسجل التسليم
   موجودة في الواجهة والتخزين المحلي بس — لسه مفيش أعمدة لها في Supabase.
   الحفظ البعيد بيبعت الأعمدة الحالية بس عشان ميتكسرش. */

const fromRow = {
  member: r => ({ id: r.id, name: r.name, team: r.team, role: r.role, desk: r.desk, userId: r.user_id }),
  task: r => ({ id: r.id, title: r.title, memberId: r.member_id, status: r.status, mine: !!r.mine, priority: r.priority || 'متوسطة', due: r.due_date || '', notes: r.notes || '' }),
  lead: r => ({ id: r.id, name: r.name, source: r.channel || '', stage: r.stage, notes: r.note || '' }),
  meet: r => ({ id: r.id, title: r.title, date: r.when_text || '', notes: r.notes || '' }),
};

async function fetchAll() {
  const [m, t, l, g] = await Promise.all([
    sb.from('office_members').select('*').order('created_at'),
    sb.from('office_tasks').select('*').order('created_at'),
    sb.from('office_leads').select('*').order('created_at'),
    sb.from('office_meetings').select('*').order('created_at'),
  ]);
  const err = m.error || t.error || l.error || g.error;
  if (err) throw err;
  db = {
    members: m.data.map(fromRow.member),
    tasks: t.data.map(fromRow.task),
    leads: l.data.map(fromRow.lead),
    meetings: g.data.map(fromRow.meet),
  };
  myMember = session ? (db.members.find(x => x.userId === session.user.id) || null) : null;
}

async function refresh() {
  if (remote.ok) {
    try { await fetchAll(); }
    catch (e) {
      remote.ok = false;
      if (!session) {
        // زائر من غير دخول والقراءة المجهولة مقفولة (RLS) — شاشة دخول بدل بيانات تجريبية
        showPrivateGate();
      } else {
        fallbackLoad();
        toast('السيرفر مش رادي — شغالين على النسخة المحلية دلوقتي');
      }
    }
  }
  renderAll();
  syncAvatars();
}

/* ---------------- الدخول والعضوية ---------------- */
function guessName() {
  const meta = session && session.user && session.user.user_metadata;
  if (meta && meta.name) return meta.name;
  if (session && session.user && session.user.email) return session.user.email.split('@')[0];
  return '';
}

async function ensureMembership() {
  if (!session) return;
  if (inviteToken) {
    const { data, error } = await sb.rpc('office_redeem_invite', { p_token: inviteToken, p_name: guessName() });
    if (error || !data || data.ok !== true) {
      toast('لينك الدعوة مش شغال أو اتستخدم قبل كده — كلم المدير');
    } else if (!data.already) {
      toast('أهلًا بيك في المكتب 🎉');
    }
  }
  await fetchAll();
  if (!myMember) {
    const { data } = await sb.rpc('office_bootstrap', { p_name: guessName() });
    if (data && data.ok) {
      await fetchAll();
      toast('اتسجلت كمدير للمكتب 👑');
    } else if (data && data.error === 'needs_invite') {
      toast('حسابك اتعمل، بس محتاج لينك دعوة من المدير عشان تدخل المكتب');
      openModal('authModal');
      document.getElementById('authHint').textContent = 'محتاج لينك دعوة من المدير عشان تكمل.';
    }
  }
  if (myMember && myMember.role === 'manager' && !myMember.desk && !db.members.some(m => m.desk === 'm')) {
    await sb.from('office_members').update({ desk: 'm' }).eq('id', myMember.id);
    await fetchAll();
  }
}

async function doLogin() {
  const email = document.getElementById('authEmail').value.trim();
  const password = document.getElementById('authPass').value;
  if (!email || !password) return;
  const { data, error } = await sb.auth.signInWithPassword({ email, password });
  if (error) { toast('البيانات مش صح أو الحساب مش موجود ❌'); return; }
  session = data.session;
  await afterAuth();
}

async function doSignup() {
  const email = document.getElementById('authEmail').value.trim();
  const password = document.getElementById('authPass').value;
  const name = document.getElementById('authName').value.trim();
  if (!email || !password) return;
  const { data, error } = await sb.auth.signUp({ email, password, options: { data: { name } } });
  if (error) { toast('التسجيل مكملش: ' + (error.message || '')); return; }
  if (!data.session) { toast('اتعمل الحساب — جرب تدخل بيه دلوقتي'); return; }
  session = data.session;
  await afterAuth();
}

async function afterAuth() {
  remote.ok = true; // الدخول نجح يعني السيرفر متاح — أعد تفعيل المزامنة البعيدة
  hidePrivateGate();
  try { await ensureMembership(); } catch (e) { /* الشبكة */ }
  await refresh();
  updateMeUI();
  closeModal('authModal');
}

async function doLogout() {
  await sb.auth.signOut();
  session = null; myMember = null;
  await refresh();
  updateMeUI();
  toast('خرجت من الحساب');
}

function updateMeUI() {
  const chip = document.getElementById('meChip');
  if (myMember) chip.textContent = `👤 ${myMember.name} (${ROLE_NAMES[myMember.role]})`;
  else if (session) chip.textContent = '👤 حساب لسه مستني دعوة';
  else chip.textContent = '👀 بتتفرج كضيف';
  document.getElementById('btnAuth').style.display = session ? 'none' : '';
  document.getElementById('btnLogout').style.display = session ? '' : 'none';
}

/* ---------------- الصلاحيات ---------------- */
function myRole() { return myMember ? myMember.role : 'anon'; }
function canAddMember() { return myRole() === 'manager'; }
function canAssign() { return myRole() === 'manager' || myRole() === 'supervisor'; }
function canApprove() { return canAssign(); }
function canLead() { return canAssign(); }
function denyMsg(need) {
  let msg = `مش من صلاحياتك تعمل كده — محتاج ${need}.`;
  if (!session) msg += ' سجل دخول من زرار "دخول" اللي فوق.';
  return msg;
}

function toast(msg) {
  const t = document.getElementById('toast');
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(t._tm);
  t._tm = setTimeout(() => t.classList.remove('show'), 2600);
}

/* ---------------- التنقّل بين التبويبات والنوافذ ---------------- */
const VIEWS = ['office', 'today', 'board', 'leads', 'meetings'];

function showView(name) {
  VIEWS.forEach(v => document.getElementById('view-' + v).classList.toggle('active', v === name));
  document.querySelectorAll('.nav-btn').forEach(b => b.classList.toggle('active', b.dataset.view === name));
  if (name === 'office') resizeRenderer();
  if (name === 'today') renderToday();
  if (name === 'board') renderBoard();
  if (name === 'leads') renderLeads();
  if (name === 'meetings') renderMeetings();
  window.scrollTo({ top: 0 });
}

document.querySelectorAll('.nav-btn').forEach(b => b.addEventListener('click', () => showView(b.dataset.view)));

function openModal(id) { document.getElementById(id).classList.add('open'); }
function closeModal(id) { document.getElementById(id).classList.remove('open'); }

/* شاشة دخول للزائر غير المسجل: بدل ما يشوف بيانات تجريبية لما القراءة
   المجهولة تتقفل (RLS)، بيشوف شاشة دخول برسالة المكتب الخاص. */
function showPrivateGate() { document.getElementById('privateGate').classList.add('show'); }
function hidePrivateGate() { document.getElementById('privateGate').classList.remove('show'); }
document.querySelectorAll('.modal-overlay .close').forEach(b => b.addEventListener('click', () => closeModal(b.dataset.close)));
document.querySelectorAll('.modal-overlay').forEach(o => o.addEventListener('click', e => { if (e.target === o) o.classList.remove('open'); }));

document.getElementById('btnAuth').addEventListener('click', () => openModal('authModal'));
document.getElementById('btnGateLogin').addEventListener('click', () => openModal('authModal'));
document.getElementById('btnLogout').addEventListener('click', doLogout);
document.getElementById('btnLogin').addEventListener('click', doLogin);
document.getElementById('btnSignup').addEventListener('click', doSignup);
document.getElementById('authForm').addEventListener('submit', e => e.preventDefault());

document.getElementById('viewMode').addEventListener('change', e => {
  const on = e.target.value === 'client';
  document.body.classList.toggle('client-view', on);
  toast(on ? 'وضع العرض للعميل 👔 — قراءة بس، من غير أزرار تعديل' : 'رجعنا للوضع العادي');
});

/* ---------------- المشهد ثلاثي الأبعاد (على مخطط المساحة: غرفة 36×24) ---------------- */
const wrap = document.getElementById('sceneWrap');
const container = document.getElementById('scene');
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x05080d);
scene.fog = new THREE.Fog(0x05080d, 40, 95);

const camera = new THREE.PerspectiveCamera(46, 1, 0.1, 300);
const orbitTarget = new THREE.Vector3(0, 0, 1);
const sph = { r: 34, polar: 0.98, az: 0.56 }; // كاميرا البداية زي المساحة (15,19,25)
let topHeight = 42;

let renderer = null;
try {
  renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.15;
  container.appendChild(renderer.domElement);
} catch (e) {
  const warn = document.createElement('div');
  warn.style.cssText = 'position:absolute;inset:0;display:flex;align-items:center;justify-content:center;color:#9db3ab;font-size:15px;padding:20px;text-align:center';
  warn.textContent = 'المتصفح ده مش بيدعم 3D — تقدر تستخدم اللوحات من التبويبات اللي فوق عادي';
  container.appendChild(warn);
}

function fovByAspect() {
  const a = wrap.clientWidth / Math.max(1, wrap.clientHeight);
  return a < 0.8 ? 68 : a < 1.2 ? 57 : 46;
}

function applyCamera() {
  if (sceneMode === '2d') {
    camera.up.set(0, 0, -1);
    camera.position.set(orbitTarget.x, topHeight, orbitTarget.z + 0.01);
    camera.fov = 46;
  } else {
    camera.up.set(0, 1, 0);
    const sp = Math.sin(sph.polar), cp = Math.cos(sph.polar);
    camera.position.set(
      orbitTarget.x + sph.r * sp * Math.sin(sph.az),
      orbitTarget.y + sph.r * cp,
      orbitTarget.z + sph.r * sp * Math.cos(sph.az),
    );
    camera.fov = fovByAspect();
  }
  camera.aspect = wrap.clientWidth / Math.max(1, wrap.clientHeight);
  camera.updateProjectionMatrix();
  camera.lookAt(orbitTarget);
}

function resizeRenderer() {
  if (!renderer) return;
  renderer.setSize(wrap.clientWidth, wrap.clientHeight);
  applyCamera();
}
if (typeof ResizeObserver !== 'undefined') new ResizeObserver(resizeRenderer).observe(wrap);

/* الإضاءة: ضوء قمري بارد + ملء بارد + سماوي على منصة القيادة + دافئ عند الاستقبال — ستايل قاعدة عسكرية داكنة */
scene.add(new THREE.HemisphereLight(0x8fb8d8, 0x0a0f14, 0.55));
const sun = new THREE.DirectionalLight(0xbfd9ff, 0.9);
sun.position.set(18, 30, 12);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
sun.shadow.camera.left = -30; sun.shadow.camera.right = 30;
sun.shadow.camera.top = 30; sun.shadow.camera.bottom = -30;
scene.add(sun);
const fill = new THREE.DirectionalLight(0xcfe4ff, 0.35);
fill.position.set(-12, 14, -6);
scene.add(fill);
const cmdLight = new THREE.PointLight(0x22d3ee, 15, 22, 1.6);
cmdLight.position.set(12, 4.5, -3.15);
scene.add(cmdLight);
const warmLight = new THREE.PointLight(0xffb45e, 6, 12, 1.8);
warmLight.position.set(0, 3, 10.1);
scene.add(warmLight);

/* الأرضية + قرص خارجي + شبكة خفيفة + الحيطان (ضهر وجناب بس — من غير حيطة قدام) */
const floor = new THREE.Mesh(
  new THREE.BoxGeometry(37.2, 0.5, 25.2),
  new THREE.MeshStandardMaterial({ color: 0x11161d }),
);
floor.position.y = -0.25;
floor.receiveShadow = true;
scene.add(floor);
const grid = new THREE.GridHelper(36, 18, 0x1e4256, 0x14202c);
grid.position.y = 0.01;
grid.scale.set(1, 1, 24 / 36);
grid.material.transparent = true;
grid.material.opacity = 0.45;
scene.add(grid);

const ground = new THREE.Mesh(
  new THREE.CircleGeometry(90, 48),
  new THREE.MeshStandardMaterial({ color: 0x070b10 }),
);
ground.rotation.x = -Math.PI / 2;
ground.position.y = -0.51;
ground.receiveShadow = true;
scene.add(ground);

function wall(w, h, d, x, y, z) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshStandardMaterial({ color: 0x0e141b }));
  m.position.set(x, y, z);
  m.receiveShadow = true;
  scene.add(m);
}
wall(36, 3.4, 0.4, 0, 1.7, -12);
wall(0.4, 3.4, 24, -18, 1.7, 0);
wall(0.4, 3.4, 24, 18, 1.7, 0);

/* لافتات نصية */
function makeLabel(text, opts = {}) {
  const { w = 512, h = 128, bg = 'rgba(15,23,42,0.88)', fg = '#ffffff', fs = 60, scale = 2.6 } = opts;
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const ctx = c.getContext('2d');
  if (bg && bg !== 'transparent') {
    ctx.fillStyle = bg;
    const r = 28;
    ctx.beginPath();
    ctx.roundRect(4, 4, w - 8, h - 8, r);
    ctx.fill();
  }
  ctx.fillStyle = fg;
  ctx.direction = 'rtl';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = `600 ${fs}px 'IBM Plex Sans Arabic', system-ui, Tahoma, sans-serif`;
  ctx.fillText(text, w / 2, h / 2 + 2);
  const tex = new THREE.CanvasTexture(c);
  tex.anisotropy = 4;
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true }));
  sp.scale.set(scale, scale * h / w, 1);
  return sp;
}

/* الاستقبال: مكتب تركوازي + لافتة + نبتتين */
const reception = new THREE.Group();
reception.position.set(0, 0, 10.1);
const recDesk = new THREE.Mesh(new THREE.BoxGeometry(7, 1.15, 1.6), new THREE.MeshStandardMaterial({ color: 0x0b3b3a, emissive: 0x14b8a6, emissiveIntensity: 0.35 }));
recDesk.position.y = 0.58;
recDesk.castShadow = true; recDesk.receiveShadow = true;
reception.add(recDesk);
const recSign = makeLabel('الاستقبال', { bg: 'rgba(5,12,18,0.95)', fg: '#9fd8e8', scale: 3.4, fs: 62 });
recSign.position.set(0, 2.6, 0);
reception.add(recSign);
[[-5.4], [5.4]].forEach(([px]) => {
  const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.34, 0.55, 16), new THREE.MeshStandardMaterial({ color: 0x6b3a24 }));
  pot.position.set(px, 0.28, 0.1); pot.castShadow = true;
  reception.add(pot);
  const bush = new THREE.Mesh(new THREE.SphereGeometry(0.55, 16, 12), new THREE.MeshStandardMaterial({ color: 0x2f5d3a }));
  bush.position.set(px, 0.95, 0.1); bush.castShadow = true;
  reception.add(bush);
});
scene.add(reception);

/* المجموعات القابلة للضغط + الأفاتار + خامات المكاتب للـ hover + الرادار —
   لازم تتعرف قبل أوضة الاجتماعات ولوحة المهام (ترتيبها بعدها كان بيكسر
   تحميل الموديول كله: ReferenceError TDZ). */
const clickable = [];
const avatarGroups = {};
const avatarBaseY = {};
const deskTopMats = {};
let radarSweep = null;

/* أوضة الاجتماعات (ورا-شمال): زجاج + ترابيزة خشب + 10 كراسي */
const MEET_GROUP = new THREE.Group();
MEET_GROUP.position.set(MEET.x, 0, MEET.z);
const meetFloor = new THREE.Mesh(new THREE.PlaneGeometry(12, 5), new THREE.MeshStandardMaterial({ color: 0x131a21 }));
meetFloor.rotation.x = -Math.PI / 2; meetFloor.position.y = 0.02; meetFloor.receiveShadow = true;
MEET_GROUP.add(meetFloor);
const glass = new THREE.MeshStandardMaterial({ color: 0xbcd8dd, transparent: true, opacity: 0.38 });
const glassFront = new THREE.Mesh(new THREE.BoxGeometry(12, 2.6, 0.12), glass);
glassFront.position.set(0, 1.3, 2.5);
MEET_GROUP.add(glassFront);
const glassEast = new THREE.Mesh(new THREE.BoxGeometry(0.12, 2.6, 5), glass);
glassEast.position.set(6, 1.3, 0);
MEET_GROUP.add(glassEast);
const meetTable = new THREE.Mesh(new THREE.BoxGeometry(5.6, 0.18, 2.2), new THREE.MeshStandardMaterial({ color: 0x4a3524 }));
meetTable.position.y = 0.78; meetTable.castShadow = true; meetTable.receiveShadow = true;
MEET_GROUP.add(meetTable);
[[-2.2], [2.2]].forEach(([lx]) => {
  const leg = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.78, 1.8), new THREE.MeshStandardMaterial({ color: 0x33241a }));
  leg.position.set(lx, 0.39, 0);
  MEET_GROUP.add(leg);
});
const chairGeo = new THREE.BoxGeometry(0.85, 0.9, 0.85);
const chairMat = new THREE.MeshStandardMaterial({ color: 0x222e33 });
for (let i = 0; i < 5; i++) {
  const x = -2.4 + i * 1.2;
  const c1 = new THREE.Mesh(chairGeo, chairMat); c1.position.set(x, 0.45, -1.6); c1.castShadow = true; MEET_GROUP.add(c1);
  const c2 = new THREE.Mesh(chairGeo, chairMat); c2.position.set(x, 0.45, 1.6); c2.castShadow = true; MEET_GROUP.add(c2);
}
const meetSign = makeLabel('غرفة الاجتماعات 🤝', { bg: 'rgba(5,12,18,0.95)', fg: '#9fd8e8', scale: 4.0, fs: 58 });
meetSign.position.set(0, 3.1, 0);
MEET_GROUP.add(meetSign);
let meetPill = null;
function updateMeetingPill() {
  if (meetPill) { MEET_GROUP.remove(meetPill); meetPill = null; }
  const latest = db.meetings.slice().reverse()[0];
  if (!latest) return;
  meetPill = makeLabel(`${latest.title}${latest.date ? ' — ' + latest.date : ''}`, { w: 1024, h: 96, bg: 'rgba(5,12,18,0.92)', fg: '#d7f3fa', fs: 44, scale: 5.2 });
  meetPill.position.set(0, 2.45, 0);
  MEET_GROUP.add(meetPill);
}
MEET_GROUP.traverse(o => { o.userData.meetRoom = true; });
clickable.push(MEET_GROUP);
scene.add(MEET_GROUP);

/* لوحة المهام على الحيطة الخلفية (اضغط عليها تفتح لوحة المهام) */
const boardPanel = new THREE.Group();
boardPanel.position.set(6.5, 1.85, -11.85);
const boardSlab = new THREE.Mesh(new THREE.BoxGeometry(13, 2.7, 0.18), new THREE.MeshStandardMaterial({ color: 0x0b1a20, emissive: 0x0e7490, emissiveIntensity: 0.3 }));
boardSlab.castShadow = true;
boardPanel.add(boardSlab);
const boardText = makeLabel('لوحة المهام 📋', { w: 1024, h: 160, bg: 'transparent', fg: '#d9f6ff', fs: 72, scale: 9 });
boardText.position.set(0, 0, 0.15);
boardPanel.add(boardText);
boardPanel.traverse(o => { o.userData.boardPanel = true; });
clickable.push(boardPanel);
scene.add(boardPanel);

/* مناطق الأقسام: بلاطة ملوّنة + لافتة اسم القسم عند الحافة الأمامية */
function buildZones() {
  for (const z of ZONES) {
    const slab = new THREE.Mesh(
      new THREE.BoxGeometry(z.w, 0.07, z.d),
      new THREE.MeshStandardMaterial({ color: TEAM_COLORS[z.team], transparent: true, opacity: 0.3, emissive: TEAM_COLORS[z.team], emissiveIntensity: 0.18 }),
    );
    slab.position.set(z.x, 0.035, z.z);
    slab.receiveShadow = true;
    scene.add(slab);
    const lbl = makeLabel(TEAM_NAMES[z.team], { bg: 'rgba(5,12,18,0.92)', fg: '#bfe9f5', scale: 3.6, fs: 56 });
    lbl.position.set(z.x, 0.5, z.z + z.d / 2 - 0.6);
    scene.add(lbl);
  }
}
buildZones();

/* المكاتب: داكنة + شاشة سماوية مضيئة + لمبة دافئة صغيرة + كرسي + لافتة — مكتب المدير على منصة مرتفعة */

function buildDesk(d) {
  const g = new THREE.Group();
  g.position.set(d.x, d.id === 'm' ? 0.35 : 0, d.z); // مكتب المدير على منصة القيادة المرتفعة
  const top = new THREE.Mesh(new THREE.BoxGeometry(2.3, 0.75, 1.05), new THREE.MeshStandardMaterial({ color: 0x1b2530, roughness: 0.55, metalness: 0.35 }));
  top.position.y = 0.38; top.castShadow = true; top.receiveShadow = true;
  g.add(top);
  deskTopMats[d.id] = top.material; // للـ hover
  const scr = new THREE.Mesh(
    new THREE.BoxGeometry(0.95, 0.6, 0.06),
    new THREE.MeshStandardMaterial({ color: 0x061014, emissive: 0x22d3ee, emissiveIntensity: 0.9 }),
  );
  scr.position.set(0, 1.05, -0.28);
  scr.rotation.x = -0.12;
  g.add(scr);
  const stand = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.3, 0.12), new THREE.MeshStandardMaterial({ color: 0x11161d }));
  stand.position.set(0, 0.82, -0.28);
  g.add(stand);
  const lamp = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.14, 0.14), new THREE.MeshStandardMaterial({ color: 0x3a2a12, emissive: 0xff9d45, emissiveIntensity: 1.4 }));
  lamp.position.set(0.95, 0.85, 0.3);
  g.add(lamp);
  const chair = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.5, 0.7), new THREE.MeshStandardMaterial({ color: 0x232d3a }));
  chair.position.set(0, 0.25, 1.1);
  chair.castShadow = true;
  g.add(chair);
  const lbl = makeLabel(d.label, { bg: 'rgba(5,12,18,0.92)', fg: '#cfeef7', scale: 3.0, fs: 54 });
  lbl.position.set(0, 2.15, 0);
  g.add(lbl);
  g.traverse(o => { o.userData.deskId = d.id; });
  clickable.push(g);
  scene.add(g);
}
/* منصة القيادة المرتفعة تحت مكتب المدير (dais) بحافة سماوية مضيئة عند الأرض */
const dais = new THREE.Group();
dais.position.set(12, 0, -3.15);
const daisBase = new THREE.Mesh(new THREE.BoxGeometry(4.4, 0.35, 3.2), new THREE.MeshStandardMaterial({ color: 0x141c26 }));
daisBase.position.y = 0.175; daisBase.castShadow = true; daisBase.receiveShadow = true;
dais.add(daisBase);
const daisGlow = new THREE.Mesh(new THREE.BoxGeometry(4.5, 0.06, 3.3), new THREE.MeshStandardMaterial({ color: 0x0b2a33, emissive: 0x0891b2, emissiveIntensity: 0.6 }));
daisGlow.position.y = 0.03;
dais.add(daisGlow);
scene.add(dais);

/* رادار أخضر مضيء — أكسنت القاعدة العسكرية (قرص + حلقات + مسح دوّار + نقط) */
const radar = new THREE.Group();
radar.position.set(14.2, 0, 9.8);
const radarBase = new THREE.Mesh(new THREE.CircleGeometry(1.7, 40), new THREE.MeshBasicMaterial({ color: 0x06130c }));
radarBase.rotation.x = -Math.PI / 2; radarBase.position.y = 0.02;
radar.add(radarBase);
[0.55, 1.1, 1.65].forEach(r => {
  const ring = new THREE.Mesh(new THREE.RingGeometry(r - 0.03, r + 0.03, 48), new THREE.MeshBasicMaterial({ color: 0x22ff88, transparent: true, opacity: 0.55, side: THREE.DoubleSide }));
  ring.rotation.x = -Math.PI / 2; ring.position.y = 0.03;
  radar.add(ring);
});
const sweepPivot = new THREE.Group(); sweepPivot.position.y = 0.04; radar.add(sweepPivot);
const sweep = new THREE.Mesh(new THREE.CircleGeometry(1.6, 24, 0, 0.7), new THREE.MeshBasicMaterial({ color: 0x22ff88, transparent: true, opacity: 0.28, side: THREE.DoubleSide }));
sweep.rotation.x = -Math.PI / 2; sweepPivot.add(sweep);
radarSweep = sweepPivot;
[[0.7, 0.5], [-0.9, 0.8], [0.3, -1.0]].forEach(([bx, bz]) => {
  const blip = new THREE.Mesh(new THREE.CircleGeometry(0.07, 12), new THREE.MeshBasicMaterial({ color: 0x4dff9d }));
  blip.rotation.x = -Math.PI / 2; blip.position.set(bx, 0.05, bz);
  radar.add(blip);
});
const radarLbl = makeLabel('رادار 📡', { bg: 'rgba(5,12,18,0.92)', fg: '#7dffb0', scale: 1.7, fs: 54 });
radarLbl.position.set(0, 0.9, 0);
radar.add(radarLbl);
scene.add(radar);

DESKS.forEach(buildDesk);

/* الأفاتار: كبسولة بلون الفريق + راس + لافتة اسم + خاتم توافر على الأرض */
function buildAvatar(member) {
  const d = DESKS.find(x => x.id === member.desk);
  if (!d) return;
  const color = TEAM_COLORS[member.team];
  const g = new THREE.Group();
  const lift = d.id === 'm' ? 0.35 : 0; // أفاتار المدير واقف على المنصة
  g.position.set(d.x, lift, d.z + 1.15);
  const bodyMat = new THREE.MeshStandardMaterial({ color });
  const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.34, 0.62, 6, 14), bodyMat);
  body.position.y = 0.82;
  body.castShadow = true;
  g.add(body);
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.27, 20, 16), new THREE.MeshStandardMaterial({ color: 0xe8b48c }));
  head.position.y = 1.62;
  head.castShadow = true;
  g.add(head);
  const open = db.tasks.filter(t => t.memberId === member.id && t.status !== 'done').length;
  const lbl = makeLabel(member.name + (open > 0 ? ` (${open})` : ''), { bg: 'rgba(5,12,18,0.92)', fg: '#e8f6fa', scale: 2.4, fs: 46 });
  lbl.position.set(0, 2.25, 0);
  g.add(lbl);
  const av = AVAIL[memberAvail(member.id)] || AVAIL.available;
  const ring = new THREE.Mesh(
    new THREE.RingGeometry(0.52, 0.68, 32),
    new THREE.MeshBasicMaterial({ color: new THREE.Color(av.color), side: THREE.DoubleSide }),
  );
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.02;
  g.add(ring);
  if (selectedMemberId === member.id) {
    const outer = new THREE.Mesh(
      new THREE.RingGeometry(0.78, 0.9, 32),
      new THREE.MeshBasicMaterial({ color: 0xe8a33d, side: THREE.DoubleSide }),
    );
    outer.rotation.x = -Math.PI / 2;
    outer.position.y = 0.02;
    g.add(outer);
    bodyMat.emissive = new THREE.Color(0xe8a33d);
    bodyMat.emissiveIntensity = 0.55;
  }
  g.traverse(o => { o.userData.memberId = member.id; o.userData.deskId = member.desk; });
  clickable.push(g);
  scene.add(g);
  avatarGroups[member.id] = g;
  avatarBaseY[member.id] = lift;
}

function syncAvatars() {
  Object.values(avatarGroups).forEach(g => {
    scene.remove(g);
    const i = clickable.indexOf(g);
    if (i >= 0) clickable.splice(i, 1);
  });
  for (const k in avatarGroups) delete avatarGroups[k];
  db.members.filter(m => m.desk).forEach(m => buildAvatar(m));
  updateMeetingPill();
}

/* ---------------- التحكم: مدار بالسحب + عجلة + قرص (2D: سحب للتحريك) ---------------- */
const pointers = new Map();
let downInfo = null;
let pinchDist = 0;

function canvasPos(e) {
  const r = renderer.domElement.getBoundingClientRect();
  return { x: e.clientX - r.left, y: e.clientY - r.top, w: r.width, h: r.height };
}

if (renderer) {
  renderer.domElement.addEventListener('pointerdown', e => {
    renderer.domElement.setPointerCapture(e.pointerId);
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.size === 2) {
      const [a, b] = [...pointers.values()];
      pinchDist = Math.hypot(a.x - b.x, a.y - b.y);
      downInfo = null;
    } else {
      downInfo = { x: e.clientX, y: e.clientY, t: performance.now(), moved: false };
    }
  });
  renderer.domElement.addEventListener('pointermove', e => {
    if (!pointers.has(e.pointerId)) return;
    const prev = pointers.get(e.pointerId);
    const dx = e.clientX - prev.x, dy = e.clientY - prev.y;
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.size === 2) {
      const [a, b] = [...pointers.values()];
      const dist = Math.hypot(a.x - b.x, a.y - b.y);
      if (pinchDist > 0 && dist > 0) zoomBy(pinchDist / dist);
      pinchDist = dist;
      return;
    }
    if (downInfo && Math.abs(e.clientX - downInfo.x) + Math.abs(e.clientY - downInfo.y) > 6) downInfo.moved = true;
    if (sceneMode === '3d') {
      sph.az -= dx * 0.005;
      sph.polar = Math.max(0.2, Math.min(1.35, sph.polar - dy * 0.005));
    } else {
      const scale = (topHeight * 0.85) / Math.max(1, wrap.clientHeight);
      orbitTarget.x -= dx * scale;
      orbitTarget.z -= dy * scale;
      orbitTarget.x = Math.max(-16, Math.min(16, orbitTarget.x));
      orbitTarget.z = Math.max(-10, Math.min(10, orbitTarget.z));
    }
  });
  const endPointer = e => {
    if (pointers.has(e.pointerId)) pointers.delete(e.pointerId);
    if (pointers.size < 2) pinchDist = 0;
    if (downInfo && !downInfo.moved && performance.now() - downInfo.t < 400) {
      const p = canvasPos(e);
      handleTap(p.x, p.y, p.w, p.h);
    }
    downInfo = null;
  };
  renderer.domElement.addEventListener('pointerup', endPointer);
  renderer.domElement.addEventListener('pointercancel', endPointer);
  renderer.domElement.addEventListener('wheel', e => {
    e.preventDefault();
    zoomBy(Math.exp(e.deltaY * 0.001));
  }, { passive: false });
}

function zoomBy(f) {
  if (sceneMode === '3d') sph.r = Math.max(14, Math.min(55, sph.r * f));
  else topHeight = Math.max(20, Math.min(60, topHeight * f));
}

const ray = new THREE.Raycaster();
function handleTap(x, y, w, h) {
  const ndc = new THREE.Vector2((x / w) * 2 - 1, -(y / h) * 2 + 1);
  ray.setFromCamera(ndc, camera);
  const hits = ray.intersectObjects(clickable, true);
  if (!hits.length) return;
  let o = hits[0].object;
  while (o && !o.userData.memberId && !o.userData.deskId && !o.userData.meetRoom && !o.userData.boardPanel) o = o.parent;
  if (!o) return;
  if (o.userData.memberId) selectMember(o.userData.memberId, true);
  else if (o.userData.boardPanel) showView('board');
  else if (o.userData.meetRoom) showView('meetings');
  else if (o.userData.deskId) openDeskModal(o.userData.deskId);
}

/* توهج خفيف عند مرور الفأرة على المكاتب (والأفاتار بتوهج مكتب صاحبه) */
let hoveredDeskId = null;
function setDeskHover(id) {
  if (hoveredDeskId === id) return;
  if (hoveredDeskId && deskTopMats[hoveredDeskId]) {
    const m = deskTopMats[hoveredDeskId];
    m.emissive.setHex(0x000000); m.emissiveIntensity = 0;
  }
  hoveredDeskId = id;
  if (id && deskTopMats[id]) {
    const m = deskTopMats[id];
    m.emissive.setHex(0x22d3ee); m.emissiveIntensity = 0.35;
  }
  if (renderer) renderer.domElement.style.cursor = id ? 'pointer' : '';
}
if (renderer) {
  renderer.domElement.addEventListener('pointermove', e => {
    if (pointers.size > 0) { setDeskHover(null); return; }
    const p = canvasPos(e);
    const ndc = new THREE.Vector2((p.x / p.w) * 2 - 1, -(p.y / p.h) * 2 + 1);
    ray.setFromCamera(ndc, camera);
    const hits = ray.intersectObjects(clickable, true);
    let id = null;
    if (hits.length) {
      let o = hits[0].object;
      while (o && !o.userData.deskId) o = o.parent;
      if (o) id = o.userData.deskId;
    }
    setDeskHover(id);
  });
  renderer.domElement.addEventListener('pointerleave', () => setDeskHover(null));
}

document.getElementById('btn3d').addEventListener('click', () => {
  sceneMode = '3d';
  document.getElementById('btn3d').classList.add('active');
  document.getElementById('btn2d').classList.remove('active');
  orbitTarget.set(0, 0, 1);
  resizeRenderer();
});
document.getElementById('btn2d').addEventListener('click', () => {
  sceneMode = '2d';
  document.getElementById('btn2d').classList.add('active');
  document.getElementById('btn3d').classList.remove('active');
  orbitTarget.set(0, 0, 1);
  resizeRenderer();
});

/* ---------------- حلقة الرسم ---------------- */
let lastT = performance.now();
function loop(now) {
  const t = now / 1000;
  for (const id in avatarGroups) {
    avatarGroups[id].position.y = (avatarBaseY[id] || 0) + Math.sin(t * 1.5 + id.charCodeAt(1)) * 0.045;
  }
  if (radarSweep) radarSweep.rotation.y = -t * 0.9;
  if (renderer && document.getElementById('view-office').classList.contains('active')) {
    applyCamera();
    renderer.render(scene, camera);
  }
  requestAnimationFrame(loop);
}
if (renderer) requestAnimationFrame(loop);

/* ---------------- أدوات مساعدة ---------------- */
function memberName(id) { const m = db.members.find(x => x.id === id); return m ? m.name : 'مش معين'; }
function memberTeam(id) { const m = db.members.find(x => x.id === id); return m ? m.team : 'manager'; }
function openCount(id) { return db.tasks.filter(t => t.memberId === id && t.status !== 'done').length; }
function todayStr() { return new Date().toISOString().slice(0, 10); }
function isLate(t) { return t.status !== 'done' && t.due && t.due < todayStr(); }

const PRIORITY_STYLE = { 'عالية': '#dc2626', 'متوسطة': '#b45309', 'منخفضة': '#64748b' };

function dueHtml(t) {
  if (!t.due) return '';
  if (isLate(t)) return `<div><span class="k">تاريخ التسليم: </span><span class="v due-late">${t.due} — متأخرة</span></div>`;
  if (t.due === todayStr() && t.status !== 'done') return `<div><span class="k">تاريخ التسليم: </span><span class="v due-today">${t.due} — مستحق اليوم</span></div>`;
  return `<div><span class="k">تاريخ التسليم: </span><span class="v">${t.due}</span></div>`;
}

function taskRows(t) {
  return `
    ${t.project ? `<div><span class="k">المشروع: </span><span class="v">${t.project}</span></div>` : ''}
    <div><span class="k">المسؤول عن التسليم: </span><span class="v">${memberName(t.memberId)}</span></div>
    ${dueHtml(t)}
    ${t.output ? `<div><span class="k">المخرج المطلوب: </span><span class="v">${t.output}</span></div>` : ''}`;
}

/* كارت مهمة موحد — زي كارت المساحة: عنوان + صفوف تعريف + بانر قرار + أزرار */
function taskCard(t) {
  const hos = handovers.filter(h => h.taskId === t.id);
  return `
    <div class="task" data-task="${t.id}">
      <div class="t-title">${t.title}${t.mine ? ' 📌' : ''}</div>
      <div class="t-rows">
        ${taskRows(t)}
        <div><span class="k">الحالة: </span><span class="v">${STATUS_LABEL[t.status]}</span></div>
      </div>
      ${t.status === 'review' ? '<div class="decision-banner">⏳ مستنية قرار المالك</div>' : ''}
      ${t.notes ? `<div class="t-notes">${t.notes}</div>` : ''}
      ${hos.length ? `<button class="handover-link" data-hist="${t.id}" type="button">سجل التسليم (${hos.length}) ▾</button><div class="handover-list" id="hist-${t.id}" style="display:none">${hos.map(h => `<div>🔁 ${memberName(h.fromMemberId)} ← ${memberName(h.toMemberId)} — ${h.at}</div>`).join('')}</div>` : ''}
      <div class="t-actions">
        <select data-move="${t.id}" title="نقل إلى">
          ${STATUS.map(s => `<option value="${s.id}" ${s.id === t.status ? 'selected' : ''}>${STATUS_SHORT[s.id]}</option>`).join('')}
        </select>
        <button class="btn small gray" data-act="handover" data-id="${t.id}" type="button">تسليم لقسم آخر 🔁</button>
        <button class="btn small gray" data-act="edit" data-id="${t.id}" type="button">تعديل ✏️</button>
      </div>
    </div>`;
}

/* معالجة ضغطات كروت المهام (نقل الحالة / تسليم / تعديل / فتح التفاصيل / سجل التسليم) */
async function handleTaskClick(e, container) {
  const histBtn = e.target.closest('[data-hist]');
  if (histBtn) {
    const list = document.getElementById('hist-' + histBtn.dataset.hist);
    if (list) list.style.display = list.style.display === 'none' ? 'grid' : 'none';
    return true;
  }
  const b = e.target.closest('button[data-act]');
  if (b) {
    const t = db.tasks.find(x => x.id === b.dataset.id);
    if (!t) return true;
    if (b.dataset.act === 'edit') { openTaskEdit(t.id); return true; }
    if (b.dataset.act === 'handover') { openTaskModal(t.id, true); return true; }
    return true;
  }
  const sel = e.target.closest('select[data-move]');
  if (sel) return true; // التغيير بيتعالج في حدث change
  const card = e.target.closest('.task[data-task]');
  if (card) { openTaskModal(card.dataset.task, false); return true; }
  return false;
}

document.addEventListener('change', async e => {
  const sel = e.target.closest('select[data-move]');
  if (!sel) return;
  const t = db.tasks.find(x => x.id === sel.dataset.move);
  if (!t) return;
  if (sel.value === 'done' && !canApprove()) { toast(denyMsg('مشرف أو مدير')); sel.value = t.status; return; }
  const ok = await setTaskStatus(t.id, sel.value);
  if (!ok) { sel.value = t.status; return; }
  renderAll();
  toast(`المهمة بقت: ${STATUS_LABEL[sel.value]}`);
});

/* ---------------- لوحة اليوم ---------------- */
function renderToday() {
  const today = todayStr();
  const late = db.tasks.filter(t => t.status !== 'done' && t.due && t.due < today);
  const dueToday = db.tasks.filter(t => t.status !== 'done' && t.due === today);
  const waiting = db.tasks.filter(t => t.status === 'review');
  const badge = document.getElementById('todayBadge');
  const n = late.length + waiting.length;
  badge.style.display = n ? '' : 'none';
  badge.textContent = n;
  const sec = (dot, label, list) => `
    <div class="day-sec">
      <h3><span class="day-dot ${dot}"></span> ${label} <span class="count">${list.length}</span></h3>
      <div class="cards-grid">${list.length ? list.map(t => taskCard(t)).join('') : '<div class="empty">مفيش حاجة هنا.</div>'}</div>
    </div>`;
  document.getElementById('todaySections').innerHTML =
    sec('late', 'متأخرة', late) +
    sec('due', 'مستحقة النهارده', dueToday) +
    sec('wait', 'مستنية قرار', waiting);
}

/* ---------------- لوحة المهام (4 أعمدة) ---------------- */
function renderBoard() {
  const hint = document.getElementById('taskFormHint');
  hint.textContent = canAssign() ? '' : denyMsg('مشرف أو مدير عشان تكلف مهمة');
  document.getElementById('taskFormBtn').disabled = !canAssign();

  const sel = document.getElementById('taskMember');
  const prev = sel.value;
  sel.innerHTML = db.members.map(m => `<option value="${m.id}">${m.name} (${TEAM_NAMES[m.team] || m.team})</option>`).join('');
  if (prev && db.members.some(m => m.id === prev)) sel.value = prev;

  const pool = db.tasks.filter(t => boardFilter === 'all' ? true : boardFilter === 'mine' ? t.mine : !t.mine);
  document.getElementById('boardGrid').innerHTML = STATUS.map(s => {
    const tasks = pool.filter(t => t.status === s.id);
    return `<div class="col"><h3>${s.label} <span class="count-pill">${tasks.length}</span></h3>
      <div class="tasks">${tasks.length ? tasks.map(t => taskCard(t)).join('') : '<div class="empty">مفيش مهام هنا.</div>'}</div></div>`;
  }).join('');
}

/* مستمعا ضغطات كروت المهام — مرة واحدة على مستوى الصفحة */
document.getElementById('view-today').addEventListener('click', e => handleTaskClick(e));
document.getElementById('view-board').addEventListener('click', e => handleTaskClick(e));

document.getElementById('boardFilter').addEventListener('change', e => { boardFilter = e.target.value; renderBoard(); });

/* ---------------- الأعضاء وكارت العضو ---------------- */
function renderDeptChips() {
  document.getElementById('deptChips').innerHTML = ['manager', 'hanafi', 'muse'].map(team => {
    const c = TEAM_CSS[team];
    const active = deptFilter === team;
    const style = active
      ? `border-color:${c};background:${c};color:#fff`
      : `border-color:${c};background:${c}4d`;
    return `<button class="dept-chip ${active ? 'active' : ''}" style="${style}" data-team="${team}" type="button">${TEAM_NAMES[team]}</button>`;
  }).join('');
}
document.getElementById('deptChips').addEventListener('click', e => {
  const chip = e.target.closest('[data-team]');
  if (!chip) return;
  const team = chip.dataset.team;
  deptFilter = deptFilter === team ? null : team;
  const zone = ZONES.find(z => z.team === team);
  if (deptFilter && zone) {
    orbitTarget.set(zone.x, 0, 0.75);
    if (sceneMode === '3d') sph.r = Math.min(sph.r, 26);
  } else {
    orbitTarget.set(0, 0, 1);
  }
  renderDeptChips();
  renderMembers();
});

function selectMember(id, scroll) {
  if (!db.members.some(m => m.id === id)) return;
  selectedMemberId = id;
  syncAvatars();
  renderMembers();
  if (scroll) document.getElementById('personCard').scrollIntoView({ behavior: 'smooth', block: 'nearest' });
}

function renderMembers() {
  const hint = document.getElementById('memberFormHint');
  hint.textContent = canAddMember() ? '' : denyMsg('مدير عشان تضيف عضو يدوي');
  document.getElementById('memberFormBtn').disabled = !canAddMember();
  document.getElementById('inviteCard').style.display = canAssign() ? '' : 'none';

  fillDeskOptions(document.getElementById('memberDesk'));
  fillDeskOptions(document.getElementById('inviteDesk'));

  const q = (document.getElementById('memberSearch').value || '').trim();
  const list = db.members.filter(m => {
    if (deptFilter && m.team !== deptFilter) return false;
    if (q && !(m.name.includes(q) || (TEAM_NAMES[m.team] || '').includes(q))) return false;
    return true;
  });
  document.getElementById('membersGrid').innerHTML = list.map(m => {
    const av = AVAIL[memberAvail(m.id)] || AVAIL.available;
    const d = DESKS.find(x => x.id === m.desk);
    return `<button class="member-card ${selectedMemberId === m.id ? 'selected' : ''}" data-person="${m.id}" type="button">
      <span class="avatar" style="background:${TEAM_CSS[m.team]}">${(m.name || '؟').trim().charAt(0)}<span class="avail-dot" style="background:${av.color}"></span></span>
      <span style="min-width:0">
        <span class="m-name">${m.name}</span><br>
        <span class="m-sub">${ROLE_NAMES[m.role] || m.role} — ${TEAM_NAMES[m.team] || m.team} — ${av.label} — ${openCount(m.id)} مهام مفتوحة${d ? ' — ' + d.label : ''}</span>
      </span>
    </button>`;
  }).join('') || '<div class="empty">مفيش أعضاء مطابقين.</div>';

  renderPersonCard();
}

function fillDeskOptions(sel) {
  const prev = sel.value;
  sel.innerHTML = '<option value="">من غير مكتب</option>' +
    DESKS.filter(d => d.team !== 'manager').map(d => {
      const taken = db.members.find(m => m.desk === d.id);
      return `<option value="${d.id}">${TEAM_NAMES[d.team]} — ${d.label}${taken ? ' (فيه حد عليه)' : ''}</option>`;
    }).join('');
  if (prev && [...sel.options].some(o => o.value === prev)) sel.value = prev;
}

document.getElementById('membersGrid').addEventListener('click', e => {
  const row = e.target.closest('[data-person]');
  if (row) selectMember(row.dataset.person, false);
});
document.getElementById('memberSearch').addEventListener('input', renderMembers);

function renderPersonCard() {
  const el = document.getElementById('personCard');
  const m = db.members.find(x => x.id === selectedMemberId);
  if (!m) {
    el.innerHTML = `<div style="border:1.5px dashed var(--border);border-radius:12px;padding:20px;text-align:center;color:var(--dim);font-size:14px">اضغط على أي عضو عشان تفتح كارتته 👆</div>`;
    return;
  }
  const d = DESKS.find(x => x.id === m.desk);
  const av = AVAIL[memberAvail(m.id)] || AVAIL.available;
  const current = db.tasks.filter(t => t.memberId === m.id && t.status !== 'done');
  const counts = { new: 0, doing: 0, review: 0, done: 0 };
  db.tasks.filter(t => t.memberId === m.id).forEach(t => { if (counts[t.status] !== undefined) counts[t.status]++; });
  el.innerHTML = `
    <div class="pc-top">
      <span class="pc-avatar" style="background:${TEAM_CSS[m.team]}">${(m.name || '؟').trim().charAt(0)}</span>
      <div>
        <div class="pc-name">${m.name}</div>
        <div><span class="role-badge">${ROLE_NAMES[m.role] || m.role}</span> <span class="role-badge">${TEAM_NAMES[m.team] || m.team}</span></div>
      </div>
    </div>
    <div class="pc-line"><span class="dot" style="background:${av.color}"></span> ${av.label}
      <select id="availSel" style="width:auto;padding:4px 8px;font-size:12px">
        ${Object.entries(AVAIL).map(([k, v]) => `<option value="${k}" ${k === memberAvail(m.id) ? 'selected' : ''}>${v.label}</option>`).join('')}
      </select>
    </div>
    <div class="pc-line">🪑 ${d ? d.label : 'من غير مكتب'}</div>
    <div class="pc-line">📊 جديدة: ${counts.new} • شغالة: ${counts.doing} • في المراجعة: ${counts.review} • خلصت: ${counts.done}</div>
    <div class="pc-actions row-flex" style="margin-top:10px">
      <button class="btn small" id="btnTaskFor" type="button">➕ مهمة جديدة له</button>
      <button class="btn small gray" id="btnEditMember" type="button">تعديل العضو ✏️</button>
    </div>
    <h3 class="pc-tasks-title">المهام الحالية (${current.length})</h3>
    ${current.length ? current.map(t => `
      <div class="pc-task" data-ptask="${t.id}">
        <span>${t.title}</span>
        <span class="status-text">${STATUS_SHORT[t.status]}${t.due ? ' — ' + t.due : ''}</span>
      </div>`).join('') : '<div class="hint">مفيش مهام حالية 🎉</div>'}
  `;
  document.getElementById('availSel').addEventListener('change', e => {
    availMap[m.id] = e.target.value;
    saveAvail();
    syncAvatars();
    renderMembers();
  });
  document.getElementById('btnTaskFor').addEventListener('click', () => {
    showView('board');
    document.getElementById('taskFormCard').style.display = '';
    resetTaskForm();
    document.getElementById('taskMember').value = m.id;
    document.getElementById('taskTitle').focus();
  });
  document.getElementById('btnEditMember').addEventListener('click', () => openMemberEdit(m.id));
}

document.getElementById('personCard').addEventListener('click', e => {
  const row = e.target.closest('[data-ptask]');
  if (row) openTaskModal(row.dataset.ptask, false);
});

/* ---------------- الليدز ---------------- */
function renderLeads() {
  const hint = document.getElementById('leadFormHint');
  hint.textContent = canLead() ? '' : denyMsg('مشرف أو مدير عشان تضيف ليد');
  document.querySelector('#leadForm .btn').disabled = !canLead();
  document.getElementById('leadsList').innerHTML = db.leads.map(l => `
    <div class="card lead-row">
      <div class="info"><b>${l.name}</b>
        <div class="sub">المصدر: ${l.source}${l.notes ? ' — ' + l.notes : ''}</div>
      </div>
      <button class="btn small gray" data-lead="${l.id}" type="button">${l.stage} ⬅</button>
    </div>`).join('') || '<div class="empty">مفيش ليدز لسه</div>';
}

document.getElementById('leadForm').addEventListener('submit', async e => {
  e.preventDefault();
  if (!canLead()) { toast(denyMsg('مشرف أو مدير')); return; }
  const name = document.getElementById('leadName').value.trim();
  if (!name) return;
  const lead = { name, channel: document.getElementById('leadSource').value, note: document.getElementById('leadNotes').value.trim(), stage: 'جديد' };
  if (remote.ok) {
    const { error } = await sb.from('office_leads').insert(lead);
    if (error) { toast('الليد متسجلش على السيرفر ❌'); return; }
    await refresh();
  } else {
    db.leads.push({ id: uid('l'), name: lead.name, source: lead.channel, notes: lead.note, stage: lead.stage });
    save();
  }
  document.getElementById('leadName').value = '';
  document.getElementById('leadNotes').value = '';
  renderLeads();
  toast('اتضاف الليد ✅');
});

document.getElementById('leadsList').addEventListener('click', async e => {
  const b = e.target.closest('button[data-lead]');
  if (!b) return;
  if (!canLead()) { toast(denyMsg('مشرف أو مدير')); return; }
  const l = db.leads.find(x => x.id === b.dataset.lead);
  if (!l) return;
  const next = LEAD_STAGES[(LEAD_STAGES.indexOf(l.stage) + 1) % LEAD_STAGES.length];
  if (remote.ok) {
    const { error } = await sb.from('office_leads').update({ stage: next }).eq('id', l.id);
    if (error) { toast('التعديل متمش ❌'); return; }
    await refresh();
  } else {
    l.stage = next; save();
  }
  renderLeads();
});

/* ---------------- الاجتماعات + كارت آخر اجتماع تحت المشهد ---------------- */
function renderMeetings() {
  const hint = document.getElementById('meetingFormHint');
  hint.textContent = canLead() ? '' : denyMsg('مشرف أو مدير عشان تسجل اجتماع');
  document.querySelector('#meetingForm .btn').disabled = !canLead();
  document.getElementById('meetingsList').innerHTML = db.meetings.slice().reverse().map(g => `
    <div class="card meeting-item">
      <b>${g.title}</b> <span class="role-badge">${g.date || ''}</span>
      <div class="sub">${g.notes || ''}</div>
    </div>`).join('') || '<div class="empty">مفيش اجتماعات متسجلة</div>';
  renderMeetingCard();
}

function renderMeetingCard() {
  const latest = db.meetings.slice().reverse()[0];
  document.getElementById('meetingCard').innerHTML = latest ? `
    <div class="card" style="margin-top:12px">
      <b>🤝 ${latest.title}</b> <span class="role-badge">${latest.date || ''}</span>
      <div class="sub" style="margin-top:5px;font-size:13px;color:var(--dim)">${latest.notes || ''}</div>
    </div>` : '';
}

document.getElementById('meetingForm').addEventListener('submit', async e => {
  e.preventDefault();
  if (!canLead()) { toast(denyMsg('مشرف أو مدير')); return; }
  const title = document.getElementById('meetingTitle').value.trim();
  if (!title) return;
  const notes = document.getElementById('meetingNotes').value.trim();
  if (remote.ok) {
    const { error } = await sb.from('office_meetings').insert({ title, notes, when_text: new Date().toISOString().slice(0, 10) });
    if (error) { toast('الاجتماع متسجلش على السيرفر ❌'); return; }
    await refresh();
  } else {
    db.meetings.push({ id: uid('g'), title, date: new Date().toISOString().slice(0, 10), notes });
    save();
  }
  document.getElementById('meetingTitle').value = '';
  document.getElementById('meetingNotes').value = '';
  renderMeetings();
  toast('اتسجل الاجتماع ✅');
});

/* ---------------- عمليات المهام ---------------- */
async function addTask(data) {
  if (remote.ok) {
    // الحفظ البعيد على الأعمدة الحالية بس (المشروع والمخرج محلي بس — شوف ملاحظة الـ migration)
    const { error } = await sb.from('office_tasks').insert({ title: data.title, member_id: data.memberId || null, mine: !!data.mine, priority: data.priority || 'متوسطة', due_date: data.due || null, notes: data.notes || '' });
    if (error) { toast('المهمة متسجلتش على السيرفر ❌'); return false; }
    await refresh();
    return true;
  }
  db.tasks.push({ id: uid('t'), title: data.title, memberId: data.memberId, status: 'new', mine: !!data.mine, priority: data.priority || 'متوسطة', due: data.due || '', notes: data.notes || '', project: data.project || '', output: data.output || '' });
  save();
  return true;
}

async function setTaskStatus(id, status) {
  if (remote.ok) {
    const { error } = await sb.from('office_tasks').update({ status }).eq('id', id);
    if (error) { toast('التعديل متمش — السيرفر رفضه ❌'); return false; }
    await refresh();
    return true;
  }
  const t = db.tasks.find(x => x.id === id);
  if (t) { t.status = status; save(); }
  return true;
}

async function updateTask(id, data) {
  if (remote.ok) {
    const { error } = await sb.from('office_tasks').update({ title: data.title, member_id: data.memberId || null, mine: !!data.mine, priority: data.priority || 'متوسطة', due_date: data.due || null, notes: data.notes || '' }).eq('id', id);
    if (error) { toast('التعديل متمش — السيرفر رفضه ❌'); return false; }
    await refresh();
    return true;
  }
  const t = db.tasks.find(x => x.id === id);
  if (!t) return false;
  Object.assign(t, { title: data.title, memberId: data.memberId, mine: !!data.mine, priority: data.priority || 'متوسطة', due: data.due || '', notes: data.notes || '', project: data.project || '', output: data.output || '' });
  save();
  return true;
}

async function handoverTask(taskId, toMemberId) {
  const t = db.tasks.find(x => x.id === taskId);
  if (!t) return false;
  const fromId = t.memberId;
  if (remote.ok) {
    const { error } = await sb.from('office_tasks').update({ member_id: toMemberId }).eq('id', taskId);
    if (error) { toast('التسليم متمش — السيرفر رفضه ❌'); return false; }
  } else {
    t.memberId = toMemberId;
    save();
  }
  handovers.push({ id: uid('h'), taskId, taskTitle: t.title, fromMemberId: fromId, toMemberId, at: new Date().toISOString().slice(0, 16).replace('T', ' ') });
  saveHandovers();
  if (remote.ok) await refresh();
  return true;
}

/* ---------------- نافذة تفاصيل المهمة (عرض + تعديل + تسليم) ---------------- */
function openTaskModal(taskId, showHandover) {
  const t = db.tasks.find(x => x.id === taskId);
  if (!t) return;
  const body = document.getElementById('taskModalBody');
  const hos = handovers.filter(h => h.taskId === t.id);
  const others = db.members.filter(m => m.team !== memberTeam(t.memberId));
  body.innerHTML = `
    <div class="task" style="cursor:default">
      <div class="t-title" style="font-size:17px">${t.title}${t.mine ? ' 📌' : ''}</div>
      <div class="t-rows">${taskRows(t)}
        <div><span class="k">الحالة: </span><span class="v">${STATUS_LABEL[t.status]}</span></div>
      </div>
      ${t.status === 'review' ? '<div class="decision-banner">⏳ مستنية قرار المالك</div>' : ''}
      ${t.notes ? `<div class="t-notes">${t.notes}</div>` : '<div class="hint">مفيش ملاحظات</div>'}
      <div class="t-actions">
        ${t.status === 'new' ? `<button class="btn small" data-mact="start" type="button">ابدأ الشغل ▶️</button>` : ''}
        ${t.status === 'doing' ? `<button class="btn small" data-mact="toReview" type="button">خلصتها، للمراجعة 📮</button>` : ''}
        ${t.status === 'review' ? `<button class="btn small" data-mact="approve" type="button">اعتماد ✅</button><button class="btn small gray" data-mact="backToDoing" type="button">ترجع تاني 🔁</button>` : ''}
        ${t.status === 'done' ? `<button class="btn small gray" data-mact="reopen" type="button">افتحها تاني 🔁</button>` : ''}
        <button class="btn small gray" data-mact="edit" type="button">تعديل ✏️</button>
      </div>
    </div>
    <div class="card" style="margin-top:12px">
      <b>🔁 تسليم لقسم آخر</b>
      <label>المسؤول الجديد (من فريق تاني)</label>
      <select id="handoverTo">${others.map(m => `<option value="${m.id}">${m.name} (${TEAM_NAMES[m.team]})</option>`).join('')}</select>
      <button class="btn" id="btnDoHandover" type="button">أكّد التسليم</button>
      ${hos.length ? `<div class="handover-list" style="margin-top:10px">${hos.map(h => `<div>🔁 ${memberName(h.fromMemberId)} ← ${memberName(h.toMemberId)} — ${h.at}</div>`).join('')}</div>` : '<div class="hint">مفيش تسليمات مسجلة للمهمة دي.</div>'}
      <div class="hint">سجل التسليم بيتحفظ محليًا بس لحد ما يتعمل جدول office_handovers في Supabase.</div>
    </div>`;
  body.onclick = async e => {
    const b = e.target.closest('button[data-mact]');
    if (b) {
      const act = b.dataset.mact;
      if (act === 'edit') { closeModal('taskModal'); openTaskEdit(t.id); return; }
      if (act === 'approve' && !canApprove()) { toast(denyMsg('مشرف أو مدير')); return; }
      const map = { start: 'doing', toReview: 'review', approve: 'done', backToDoing: 'doing', reopen: 'new' };
      const ok = await setTaskStatus(t.id, map[act]);
      if (!ok) return;
      renderAll();
      openTaskModal(t.id, false);
      toast(`المهمة بقت: ${STATUS_LABEL[map[act]]}`);
      return;
    }
    if (e.target.closest('#btnDoHandover')) {
      if (!canAssign()) { toast(denyMsg('مشرف أو مدير')); return; }
      const toId = document.getElementById('handoverTo').value;
      if (!toId) return;
      const ok = await handoverTask(t.id, toId);
      if (!ok) return;
      renderAll();
      openTaskModal(t.id, false);
      toast(`اتسلمت المهمة لـ ${memberName(toId)} ✅`);
    }
  };
  if (showHandover) document.getElementById('handoverTo')?.focus();
  openModal('taskModal');
}

/* ---------------- تعديل مهمة / عضو (فورم اللوحة) ---------------- */
function resetTaskForm() {
  document.getElementById('taskEditId').value = '';
  document.getElementById('taskFormTitle').textContent = '➕ كلف مهمة جديدة';
  document.getElementById('taskFormBtn').textContent = 'كلف المهمة';
  document.getElementById('taskFormCancel').style.display = 'none';
  ['taskTitle', 'taskProject', 'taskOutput', 'taskDue', 'taskNotes'].forEach(id => { document.getElementById(id).value = ''; });
  document.getElementById('taskMine').checked = false;
  document.getElementById('taskPriority').value = 'متوسطة';
}

function openTaskEdit(taskId) {
  const t = db.tasks.find(x => x.id === taskId);
  if (!t) return;
  showView('board');
  document.getElementById('taskFormCard').style.display = '';
  document.getElementById('taskEditId').value = t.id;
  document.getElementById('taskFormTitle').textContent = '✏️ تعديل المهمة';
  document.getElementById('taskFormBtn').textContent = 'حفظ التعديل';
  document.getElementById('taskFormCancel').style.display = '';
  document.getElementById('taskTitle').value = t.title;
  document.getElementById('taskProject').value = t.project || '';
  document.getElementById('taskOutput').value = t.output || '';
  document.getElementById('taskMember').value = t.memberId;
  document.getElementById('taskPriority').value = t.priority || 'متوسطة';
  document.getElementById('taskDue').value = t.due || '';
  document.getElementById('taskNotes').value = t.notes || '';
  document.getElementById('taskMine').checked = !!t.mine;
  document.getElementById('taskTitle').focus();
}

document.getElementById('btnNewTask').addEventListener('click', () => {
  const card = document.getElementById('taskFormCard');
  const show = card.style.display === 'none';
  card.style.display = show ? '' : 'none';
  if (show) { resetTaskForm(); document.getElementById('taskTitle').focus(); }
});
document.getElementById('taskFormCancel').addEventListener('click', () => {
  resetTaskForm();
  document.getElementById('taskFormCard').style.display = 'none';
});

document.getElementById('taskForm').addEventListener('submit', async e => {
  e.preventDefault();
  if (!canAssign()) { toast(denyMsg('مشرف أو مدير')); return; }
  const data = {
    title: document.getElementById('taskTitle').value.trim(),
    project: document.getElementById('taskProject').value.trim(),
    output: document.getElementById('taskOutput').value.trim(),
    memberId: document.getElementById('taskMember').value,
    priority: document.getElementById('taskPriority').value,
    due: document.getElementById('taskDue').value,
    notes: document.getElementById('taskNotes').value.trim(),
    mine: document.getElementById('taskMine').checked,
  };
  if (!data.title) return;
  const editId = document.getElementById('taskEditId').value;
  const ok = editId ? await updateTask(editId, data) : await addTask(data);
  if (!ok) return;
  resetTaskForm();
  document.getElementById('taskFormCard').style.display = 'none';
  renderAll();
  toast(editId ? 'اتعدلت المهمة ✅' : `اتكلفت المهمة لـ ${memberName(data.memberId)} ✅`);
});

function openMemberEdit(memberId) {
  const m = db.members.find(x => x.id === memberId);
  if (!m) return;
  document.getElementById('memberEditId').value = m.id;
  document.getElementById('memberFormTitle').textContent = '✏️ تعديل العضو';
  document.getElementById('memberFormBtn').textContent = 'حفظ التعديل';
  document.getElementById('memberFormCancel').style.display = '';
  document.getElementById('memberName').value = m.name;
  document.getElementById('memberTeam').value = m.team;
  document.getElementById('memberRole').value = m.role;
  fillDeskOptions(document.getElementById('memberDesk'));
  document.getElementById('memberDesk').value = m.desk || '';
  document.getElementById('memberFormCard').scrollIntoView({ behavior: 'smooth', block: 'center' });
  document.getElementById('memberName').focus();
}
document.getElementById('memberFormCancel').addEventListener('click', () => {
  document.getElementById('memberEditId').value = '';
  document.getElementById('memberFormTitle').textContent = '➕ ضيف عضو جديد';
  document.getElementById('memberFormBtn').textContent = 'ضيف العضو';
  document.getElementById('memberFormCancel').style.display = 'none';
  document.getElementById('memberName').value = '';
});

document.getElementById('memberForm').addEventListener('submit', async e => {
  e.preventDefault();
  if (!canAddMember()) { toast(denyMsg('مدير')); return; }
  const name = document.getElementById('memberName').value.trim();
  if (!name) return;
  const member = {
    name,
    team: document.getElementById('memberTeam').value,
    role: document.getElementById('memberRole').value,
    desk: document.getElementById('memberDesk').value || null,
  };
  const editId = document.getElementById('memberEditId').value;
  if (remote.ok) {
    const { error } = editId
      ? await sb.from('office_members').update(member).eq('id', editId)
      : await sb.from('office_members').insert(member);
    if (error) { toast(editId ? 'التعديل متمش ❌' : 'العضو متسجلش على السيرفر ❌'); return; }
    await refresh();
  } else if (editId) {
    const m = db.members.find(x => x.id === editId);
    if (m) Object.assign(m, member);
    save();
    syncAvatars();
  } else {
    db.members.push({ id: uid('u'), ...member });
    save();
    syncAvatars();
  }
  document.getElementById('memberEditId').value = '';
  document.getElementById('memberFormTitle').textContent = '➕ ضيف عضو جديد';
  document.getElementById('memberFormBtn').textContent = 'ضيف العضو';
  document.getElementById('memberFormCancel').style.display = 'none';
  document.getElementById('memberName').value = '';
  renderMembers();
  toast(editId ? 'اتعدل العضو ✅' : `اتضاف ${name} لـ ${TEAM_NAMES[member.team]} ✅`);
});

document.getElementById('btnInvite').addEventListener('click', async () => {
  if (!canAssign()) { toast(denyMsg('مشرف أو مدير')); return; }
  if (!remote.ok || !session) { toast('لينكات الدعوة شغالة بس والسيرفر متاح وإنت داخل بحسابك'); return; }
  const team = document.getElementById('inviteTeam').value;
  const role = document.getElementById('inviteRole').value;
  const desk = document.getElementById('inviteDesk').value || null;
  const { data, error } = await sb.from('office_invites')
    .insert({ team, role, desk, created_by: session.user.id })
    .select('token').single();
  if (error) { toast('اللينك معملتش ❌'); return; }
  const link = SITE_URL + '?invite=' + data.token;
  const out = document.getElementById('inviteOut');
  out.innerHTML = `ابعت اللينك ده للعضو الجديد (يستخدم مرة واحدة):<br><b dir="ltr" style="font-size:12px;word-break:break-all">${link}</b>`;
  try { await navigator.clipboard.writeText(link); toast('اللينك اتنسخ 📋'); }
  catch (err) { toast('اللينك جاهز تحت — انسخه وابعته'); }
});

/* ---------------- لوحة المكتب من المشهد ---------------- */
function openDeskModal(deskId) {
  const d = DESKS.find(x => x.id === deskId);
  if (!d) return;
  const member = db.members.find(m => m.desk === deskId);
  document.getElementById('deskModalTitle').textContent = `${TEAM_NAMES[d.team]} — ${d.label}`;
  const body = document.getElementById('deskModalBody');
  let html = '';
  if (member) {
    html += `<div class="card"><b>${member.name}</b> <span class="role-badge">${ROLE_NAMES[member.role]}</span></div>`;
    const tasks = db.tasks.filter(t => t.memberId === member.id && t.status !== 'done');
    html += tasks.length ? tasks.map(t => taskCard(t)).join('') : '<div class="empty">مفيش مهام مفتوحة</div>';
  } else {
    html += '<div class="empty">المكتب ده فاضي — ضيف عضو من تبويب المكتب واختارله المكتب ده.</div>';
  }
  body.innerHTML = html;
  body.onclick = e => handleTaskClick(e);
  openModal('deskModal');
}

/* ---------------- شريط الحالة السفلي + شارة LIVE 3D — يعكسوا الحالة الحقيقية (remote.ok) مش وهمي ---------------- */
function renderStatusBar() {
  const dot = document.getElementById('connDot');
  const txt = document.getElementById('connText');
  const counts = document.getElementById('taskCounts');
  const liveDot = document.getElementById('liveDot');
  const open = db.tasks.filter(t => t.status !== 'done').length;
  const late = db.tasks.filter(isLate).length;
  if (remote.ok) {
    dot.classList.remove('local');
    txt.innerHTML = 'متصل بغرفة القيادة • <b>LIVE</b>';
  } else {
    dot.classList.add('local');
    txt.innerHTML = 'وضع محلي — البيانات على جهازك';
  }
  counts.innerHTML = `مهام مفتوحة: <b>${open}</b> • متأخرة: <b>${late}</b>`;
  if (liveDot) liveDot.classList.toggle('local', !remote.ok);
}

/* ---------------- التجميع والتشغيل ---------------- */
function renderAll() {
  renderDeptChips();
  renderToday();
  renderBoard();
  renderMembers();
  renderLeads();
  renderMeetings();
  renderStatusBar();
}

document.addEventListener('visibilitychange', () => {
  if (!document.hidden && remote.ok) refresh();
});

(async function boot() {
  loadHandovers();
  loadAvail();
  if (inviteToken) document.getElementById('inviteNote').style.display = '';
  try {
    sb = createClient(SUPABASE_URL, SUPABASE_KEY);
    const { data } = await sb.auth.getSession();
    session = data.session;
    remote.ok = true;
  } catch (e) {
    remote.ok = false;
  }
  if (!remote.ok) {
    fallbackLoad();
    if (!selectedMemberId && db.members.length) selectedMemberId = db.members.find(m => m.desk === 'm')?.id || db.members[0].id;
    renderAll();
    syncAvatars();
    updateMeUI();
    resizeRenderer();
    return;
  }
  if (session) {
    try { await ensureMembership(); } catch (e) { /* الشبكة */ }
  } else if (inviteToken) {
    openModal('authModal');
  }
  await refresh();
  if (!selectedMemberId && db.members.length) {
    selectedMemberId = db.members.find(m => m.desk === 'm')?.id || db.members[0].id;
    renderMembers();
    syncAvatars();
  }
  updateMeUI();
  resizeRenderer();
})();
