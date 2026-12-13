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

// 把常見錯誤翻成看得懂的中文
export function errText(e) {
  const code = (e && e.code) || '';
  const map = {
    'permission-denied': '雲端沒有權限（Firestore 的「規則」可能還沒發布）',
    'unavailable': '連不上雲端，請檢查網路後再試',
    'auth/network-request-failed': '網路連線失敗，請檢查網路後再試',
    'auth/unauthorized-domain': '這個網址還沒被允許登入（Firebase → Authentication → 設定 → 已授權網域）',
    'auth/operation-not-allowed': 'Google 登入還沒在 Firebase 啟用',
    'auth/web-storage-unsupported': '瀏覽器擋住了登入資料（請關閉「無痕瀏覽」或允許 Cookie）',
  };
  const key = Object.keys(map).find(k => code === k || code.endsWith('/' + k));
  return (key ? map[key] : (e && e.message) || String(e)) + (code ? `〔${code}〕` : '');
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
    catch (e) { cache = []; $('openCount').textContent = '讀取存檔清單失敗：' + errText(e); }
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
    try { history.pushState({ overlay: 'open' }, ''); } catch (e) {}
    refresh();
  }
  function hideOpenPage(fromHistory) {
    if ($('openPage').hidden) return;
    $('openPage').hidden = true;
    document.body.style.overflow = '';
    if (!fromHistory && history.state && history.state.overlay) history.back();
  }
  $('openBtn').onclick = showOpenPage;
  $('openBack').onclick = () => hideOpenPage(false);
  $('openSearch').oninput = renderList;
  window.addEventListener('popstate', () => { hideOpenPage(true); hideSavePage(true); }); // 手機的「返回」鍵也能關掉

  let currentName = '';
  function setCurrent(id, name) {
    currentId = id; currentName = id ? name : '';
    $('curName').textContent = id ? `目前開著：「${name}」` : '目前是新的一份（還沒存檔）';
  }

  function defaultName(snap) {
    return snap.settings.title.trim() || [...snap.text.replace(/\s/g, '')].slice(0, 12).join('') || '未命名字帖';
  }

  // ---------- 儲存檔案頁面 ----------
  function pageMsg(t, warn) { $('savePageMsg').textContent = t; $('savePageMsg').classList.toggle('warn', !!warn); }
  function showSavePage() {
    const snap = getSnapshot();
    $('saveName').value = currentId ? currentName : defaultName(snap);
    $('saveOverwrite').hidden = !currentId;
    $('saveOverwrite').textContent = `💾 儲存（覆蓋「${currentName}」）`;
    $('saveNew').textContent = currentId ? '💾 另存成新檔' : '💾 儲存';
    $('saveWhere').textContent = store.kind === 'cloud' ? '存到雲端（任何裝置登入都看得到）' : '存在這台裝置（登入 Google 可存雲端）';
    const chars = [...snap.text.replace(/\s/g, '')].length;
    $('saveInfo').textContent = `內容 ${chars} 字，連同目前所有版面設定一起存。`;
    pageMsg('');
    $('savePage').hidden = false;
    document.body.style.overflow = 'hidden';
    try { history.pushState({ overlay: 'save' }, ''); } catch (e) {}
    setTimeout(() => { $('saveName').focus(); $('saveName').select(); }, 50);
  }
  function hideSavePage(fromHistory) {
    if ($('savePage').hidden) return;
    $('savePage').hidden = true;
    document.body.style.overflow = '';
    if (!fromHistory && history.state && history.state.overlay) history.back();
  }

  async function doSave(asNew) {
    const snap = getSnapshot();
    const name = $('saveName').value.trim();
    if (!name) { pageMsg('請輸入檔案名稱', true); $('saveName').focus(); return; }
    const chars = [...snap.text.replace(/\s/g, '')].length;
    if ([...snap.text].length > MAX_CHARS) { pageMsg(`文章太長（超過 ${MAX_CHARS} 字），無法存檔，請分成幾份。`, true); return; }
    let targetId = asNew ? null : currentId;
    // 名稱和別的存檔一樣：問要不要覆蓋那一份
    try {
      const all = await store.list();
      const same = all.find(x => x.name === name && x.id !== targetId);
      if (same) {
        if (!confirm(`已經有一個叫「${name}」的存檔，要覆蓋它嗎？\n（按「取消」可以回去改名稱）`)) return;
        targetId = same.id;
      }
    } catch (e) { /* 讀不到清單就照常存 */ }
    pageMsg('儲存中…');
    try {
      const id = await store.save(targetId, { name, text: snap.text, settings: snap.settings, chars });
      setCurrent(id, name);
      msg(`✅ 已儲存「${name}」${store.kind === 'cloud' ? '到雲端' : '在這台裝置'}。`);
      hideSavePage(false);
      refresh();
    } catch (e) {
      pageMsg('儲存失敗：' + errText(e) + (store.kind === 'local' ? '（瀏覽器空間可能不夠，建議登入存雲端）' : ''), true);
    }
  }

  async function openSave(id) {
    msg('開啟中…');
    try {
      const rec = await store.get(id);
      if (!rec) { msg('找不到這個存檔', true); return refresh(); }
      setCurrent(id, rec.name || '（未命名）');
      const warn = applySnapshot({ text: rec.text || '', settings: rec.settings || {} });
      msg(warn || `已開啟「${rec.name}」，文章、字型和設定都還原了。`, !!warn);
      hideOpenPage(false);
      refresh();
    } catch (e) { msg('開啟失敗：' + errText(e), true); }
  }

  async function removeSave(it) {
    if (!confirm(`確定要刪除「${it.name}」嗎？刪除後無法復原。`)) return;
    try {
      await store.remove(it.id);
      if (currentId === it.id) setCurrent(null);
      msg(`已刪除「${it.name}」。`);
      refresh();
    } catch (e) { msg('刪除失敗：' + errText(e), true); }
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

  $('saveBtn').onclick = showSavePage;
  $('saveOverwrite').onclick = () => doSave(false);
  $('saveNew').onclick = () => doSave(true);
  $('saveCancel').onclick = () => hideSavePage(false);
  $('saveBack').onclick = () => hideSavePage(false);
  $('saveName').addEventListener('keydown', e => { if (e.key === 'Enter') doSave(!currentId); });
  $('uploadLocal').onclick = uploadLocal;
  $('newDoc').onclick = () => {
    if (!confirm('要開新的一份嗎？目前的文章會清空（已存檔的不受影響）。')) return;
    setCurrent(null);
    applySnapshot({ text: '', settings: getSnapshot().settings });
    msg('已開新的一份，貼上文章後按「儲存檔案」。');
  };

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

  // Safari（含 iPhone/iPad 上所有瀏覽器）會擋跨網站的登入資料，改用整頁跳轉登入
  const isSafari = /iP(hone|ad|od)/.test(navigator.userAgent) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1) ||
    (/Safari/.test(navigator.userAgent) && !/Chrome|Chromium|CriOS|Edg|Android/.test(navigator.userAgent));

  $('login').onclick = async () => {
    const provider = new firebase.auth.GoogleAuthProvider();
    provider.setCustomParameters({ prompt: 'select_account' });
    if (isSafari) {
      msg('正在前往 Google 登入…');
      try { await auth.signInWithRedirect(provider); } catch (e) { msg('登入失敗：' + errText(e), true); }
      return;
    }
    try { await auth.signInWithPopup(provider); }
    catch (e) {
      if (/popup|operation-not-supported|web-storage/.test(e.code || '')) {
        try { await auth.signInWithRedirect(provider); } catch (e2) { msg('登入失敗：' + errText(e2), true); }
      } else if (e.code !== 'auth/cancelled-popup-request' && e.code !== 'auth/popup-closed-by-user') {
        msg('登入失敗：' + errText(e), true);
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
    // 登入改在本網站網址處理（Safari 才不會擋），需要在 Google Cloud 加入
    // https://<網站>/__/auth/handler 為已授權的重新導向 URI
    if (isSafari && /\.(web\.app|firebaseapp\.com)$/.test(location.hostname)) cfg.authDomain = location.hostname;
    firebase.initializeApp(cfg);
    auth = firebase.auth();
    db = firebase.firestore();
    auth.getRedirectResult().catch(e => msg('登入失敗：' + errText(e), true));
    auth.onAuthStateChanged(user => {
      store = user ? cloudStore(db, user.uid) : local;
      setCurrent(null);
      setWho(user);
      refresh();
    });
    return true;
  }

  setWho(null);
  setCurrent(null);
  refresh();
  startFirebase().then(ok => { if (!ok) setWho(null); });
}
