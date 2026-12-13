// 存檔：登入 Google 就存到 Firebase（Firestore），換裝置也看得到；
// 沒登入就存在這台裝置的瀏覽器裡。每份存檔 = 文章 + 當時所有設定。

const LOCAL_KEY = 'chenyu-copybook-saves';
export const MAX_CHARS = 300000; // Firestore 一筆資料上限 1MB，中文一字約 3 bytes

const $ = (id) => document.getElementById(id);

// ---------- 本機存檔 ----------
const local = {
  kind: 'local',
  readAll() {
    try { return JSON.parse(localStorage.getItem(LOCAL_KEY) || '[]'); } catch (e) { return []; }
  },
  writeAll(list) {
    localStorage.setItem(LOCAL_KEY, JSON.stringify(list)); // 空間不夠會丟出錯誤
  },
  async list() {
    return this.readAll().map(({ id, name, updatedAt, chars }) => ({ id, name, updatedAt, chars }))
      .sort((a, b) => b.updatedAt - a.updatedAt);
  },
  async get(id) { return this.readAll().find(x => x.id === id) || null; },
  async save(id, data) {
    const list = this.readAll();
    const rec = { ...data, id: id || 'L' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), updatedAt: Date.now() };
    const i = list.findIndex(x => x.id === rec.id);
    if (i >= 0) list[i] = rec; else list.push(rec);
    this.writeAll(list);
    return rec.id;
  },
  async remove(id) { this.writeAll(this.readAll().filter(x => x.id !== id)); },
};

// ---------- 雲端存檔（Firebase） ----------
function cloudStore(db, uid) {
  const col = db.collection('users').doc(uid).collection('saves');
  return {
    kind: 'cloud',
    async list() {
      const snap = await col.orderBy('updatedAt', 'desc').get();
      return snap.docs.map(d => {
        const v = d.data();
        return { id: d.id, name: v.name, chars: v.chars, updatedAt: v.updatedAt ? v.updatedAt.toMillis() : Date.now() };
      });
    },
    async get(id) {
      const d = await col.doc(id).get();
      return d.exists ? { id: d.id, ...d.data() } : null;
    },
    async save(id, data) {
      const ref = id ? col.doc(id) : col.doc();
      await ref.set({ ...data, updatedAt: firebase.firestore.FieldValue.serverTimestamp() });
      return ref.id;
    },
    async remove(id) { await col.doc(id).delete(); },
  };
}

function fmtTime(ms) {
  const d = new Date(ms);
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}/${p(d.getMonth() + 1)}/${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

export function initSaves({ getSnapshot, applySnapshot }) {
  let store = local;
  let currentId = null;      // 目前開著的存檔
  let auth = null, db = null;

  const msg = (t, warn) => {
    for (const id of ['saveMsg', 'openMsg']) { $(id).textContent = t; $(id).classList.toggle('warn', !!warn); }
  };

  let cache = [];
  async function refresh() {
    try { cache = await store.list(); }
    catch (e) { cache = []; $('openCount').textContent = '讀取存檔清單失敗：' + (e.message || e); }
    renderList();
    const n = local.readAll().length;
    const up = $('uploadLocal');
    up.hidden = !(store.kind === 'cloud' && n > 0);
    up.textContent = `⬆ 把這台裝置的 ${n} 個存檔搬到雲端`;
    $('openWhere').textContent = store.kind === 'cloud' ? '雲端存檔（任何裝置登入都看得到）' : '這台裝置的存檔';
  }

  function renderList() {
    const ul = $('saveList');
    const q = $('openSearch').value.trim().toLowerCase();
    const items = q ? cache.filter(it => (it.name || '').toLowerCase().includes(q)) : cache;
    $('openCount').textContent = cache.length
      ? (q ? `找到 ${items.length} 個（共 ${cache.length} 個存檔）` : `共 ${cache.length} 個存檔，最新的在最上面`)
      : '';
    ul.innerHTML = '';
    if (!items.length) ul.innerHTML = `<li class="empty">${cache.length ? '找不到符合的存檔' : '還沒有存檔'}</li>`;
    for (const it of items) {
      const li = document.createElement('li');
      if (it.id === currentId) li.classList.add('cur');
      li.innerHTML = `<div class="info"><b></b><small>${fmtTime(it.updatedAt)}・${it.chars ?? 0} 字${it.id === currentId ? '・目前開著' : ''}</small></div>
        <button type="button" class="open">開啟</button><button type="button" class="del" title="刪除">✕</button>`;
      li.querySelector('b').textContent = it.name || '（未命名）';
      li.querySelector('.open').onclick = () => openSave(it.id);
      li.querySelector('.del').onclick = () => removeSave(it);
      ul.appendChild(li);
    }
  }

  // ---------- 開啟舊檔頁面 ----------
  function showOpenPage() {
    $('openPage').hidden = false;
    $('openSearch').value = ''; $('openMsg').textContent = '';
    document.body.style.overflow = 'hidden';
    try { history.pushState({ openPage: 1 }, ''); } catch (e) {}
    refresh();
  }
  function hideOpenPage(fromHistory) {
    if ($('openPage').hidden) return;
    $('openPage').hidden = true;
    document.body.style.overflow = '';
    if (!fromHistory && history.state && history.state.openPage) history.back();
  }
  $('openBtn').onclick = showOpenPage;
  $('openBack').onclick = () => hideOpenPage(false);
  $('openSearch').oninput = renderList;
  window.addEventListener('popstate', () => hideOpenPage(true)); // 手機的「返回」鍵也能關掉

  async function doSave(asNew) {
    const snap = getSnapshot();
    const name = $('saveName').value.trim() || snap.settings.title.trim() || [...snap.text.replace(/\s/g, '')].slice(0, 12).join('') || '未命名字帖';
    const chars = [...snap.text.replace(/\s/g, '')].length;
    if ([...snap.text].length > MAX_CHARS) { msg(`文章太長（超過 ${MAX_CHARS} 字），無法存檔，請分成幾份。`, true); return; }
    msg('儲存中…');
    try {
      currentId = await store.save(asNew ? null : currentId, { name, text: snap.text, settings: snap.settings, chars });
      $('saveName').value = name;
      msg(`已儲存「${name}」${store.kind === 'cloud' ? '到雲端' : '在這台裝置'}。`);
      refresh();
    } catch (e) {
      msg('儲存失敗：' + (e.message || e) + (store.kind === 'local' ? '（瀏覽器空間可能不夠，建議登入存雲端）' : ''), true);
    }
  }

  async function openSave(id) {
    msg('開啟中…');
    try {
      const rec = await store.get(id);
      if (!rec) { msg('找不到這個存檔', true); return refresh(); }
      currentId = id;
      $('saveName').value = rec.name || '';
      applySnapshot({ text: rec.text || '', settings: rec.settings || {} });
      msg(`已開啟「${rec.name}」，文章和設定都還原了。`);
      hideOpenPage(false);
      refresh();
    } catch (e) { msg('開啟失敗：' + (e.message || e), true); }
  }

  async function removeSave(it) {
    if (!confirm(`確定要刪除「${it.name}」嗎？刪除後無法復原。`)) return;
    try {
      await store.remove(it.id);
      if (currentId === it.id) { currentId = null; $('saveName').value = ''; }
      msg(`已刪除「${it.name}」。`);
      refresh();
    } catch (e) { msg('刪除失敗：' + (e.message || e), true); }
  }

  async function uploadLocal() {
    const all = local.readAll();
    if (!all.length || store.kind !== 'cloud') return;
    msg(`搬移中… 0 / ${all.length}`);
    let ok = 0;
    for (const r of all) {
      try {
        await store.save(null, { name: r.name, text: r.text, settings: r.settings, chars: r.chars });
        await local.remove(r.id); ok++;
        msg(`搬移中… ${ok} / ${all.length}`);
      } catch (e) { msg(`「${r.name}」搬移失敗：` + (e.message || e), true); break; }
    }
    if (ok === all.length) msg(`已把 ${ok} 個存檔搬到雲端。`);
    refresh();
  }

  $('saveBtn').onclick = () => doSave(false);
  $('saveAsBtn').onclick = () => doSave(true);
  $('uploadLocal').onclick = uploadLocal;
  $('newDoc').onclick = () => { currentId = null; $('saveName').value = ''; msg('之後按「儲存」會存成新的一份。'); refresh(); };

  // ---------- 登入 ----------
  function setWho(user) {
    if (user) {
      $('who').textContent = `☁ ${user.displayName || user.email}（雲端存檔）`;
      $('login').hidden = true; $('logout').hidden = false;
    } else {
      $('who').textContent = auth ? '未登入：存檔只在這台裝置' : '存檔只在這台裝置';
      $('login').hidden = !auth; $('logout').hidden = true;
    }
  }

  $('login').onclick = async () => {
    const provider = new firebase.auth.GoogleAuthProvider();
    try { await auth.signInWithPopup(provider); }
    catch (e) {
      if (/popup|operation-not-supported|web-storage/.test(e.code || '')) {
        try { await auth.signInWithRedirect(provider); } catch (e2) { msg('登入失敗：' + (e2.message || e2), true); }
      } else if (e.code !== 'auth/cancelled-popup-request' && e.code !== 'auth/popup-closed-by-user') {
        msg('登入失敗：' + (e.message || e), true);
      }
    }
  };
  $('logout').onclick = () => auth && auth.signOut();

  async function startFirebase() {
    if (!window.firebase) return false;
    let cfg;
    try {
      // Firebase Hosting 會自動提供這個設定檔，不用把金鑰寫在程式裡
      const r = await fetch('/__/firebase/init.json', { cache: 'no-store' });
      if (!r.ok) return false;
      cfg = await r.json();
    } catch (e) { return false; }
    if (!cfg || !cfg.apiKey) return false;
    firebase.initializeApp(cfg);
    auth = firebase.auth();
    db = firebase.firestore();
    auth.getRedirectResult().catch(e => msg('登入失敗：' + (e.message || e), true));
    auth.onAuthStateChanged(user => {
      store = user ? cloudStore(db, user.uid) : local;
      currentId = null;
      setWho(user);
      refresh();
    });
    return true;
  }

  setWho(null);
  refresh();
  startFirebase().then(ok => { if (!ok) setWho(null); });
}
