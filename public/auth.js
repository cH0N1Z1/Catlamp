/* ------------------------------------------------------------------ */
/*  Account UI: register / login / logout, token kept in localStorage. */
/*  Guests can still enter rooms without an account.                    */
/* ------------------------------------------------------------------ */

const el = (id) => document.getElementById(id);
const TOKEN_KEY = 'catlamp.token';

export function createAuth({ onUser }) {
  let token = '';
  let user = null;
  let mode = 'login';
  let busy = false;
  try { token = localStorage.getItem(TOKEN_KEY) || ''; } catch (_) { /* storage blocked */ }

  const feedback = (text, isError = true) => {
    const box = el('auth-feedback');
    if (!box) return;
    box.textContent = text || '';
    box.classList.toggle('err', !!text && isError);
  };

  function render() {
    const logged = !!user;
    el('account-out').hidden = logged;
    el('account-in').hidden = !logged;
    el('account-name').textContent = logged ? user.nickname : '';
    el('account-name').title = logged ? `账号：${user.username}` : '';
    const login = mode === 'login';
    el('auth-tab-login').setAttribute('aria-pressed', String(login));
    el('auth-tab-register').setAttribute('aria-pressed', String(!login));
    el('auth-nickname-row').hidden = login;
    el('auth-submit').textContent = login ? '登录' : '注册并登录';
    el('auth-password').setAttribute('autocomplete', login ? 'current-password' : 'new-password');
    onUser?.(user);
  }

  async function request(url, data) {
    const res = await fetch('/api/' + url, data ? {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data),
    } : { cache: 'no-store' });
    const out = await res.json();
    if (!res.ok) throw new Error(out.message || '操作失败');
    return out;
  }

  function setUser(next, nextToken) {
    user = next || null;
    if (nextToken !== undefined) token = nextToken || '';
    try {
      if (token) localStorage.setItem(TOKEN_KEY, token);
      else localStorage.removeItem(TOKEN_KEY);
    } catch (_) { /* storage blocked */ }
    render();
  }

  el('auth-tab-login').onclick = () => { mode = 'login'; feedback(''); render(); };
  el('auth-tab-register').onclick = () => { mode = 'register'; feedback(''); render(); };

  el('auth-form').onsubmit = async (event) => {
    event.preventDefault();
    if (busy) return;
    const username = el('auth-username').value.trim();
    const password = el('auth-password').value;
    if (!username) { feedback('先填用户名'); el('auth-username').focus(); return; }
    if (!password) { feedback('先填密码'); el('auth-password').focus(); return; }
    busy = true;
    feedback(mode === 'login' ? '正在登录…' : '正在注册…', false);
    try {
      const data = await request(mode, {
        username, password, nickname: el('auth-nickname').value.trim(),
      });
      el('auth-password').value = '';
      el('auth-nickname').value = '';
      setUser(data.user, data.token);
      feedback(`欢迎回来，${data.user.nickname}！`, false);
    } catch (err) {
      feedback((err && err.message) || '操作失败，稍后再试');
    } finally { busy = false; }
  };

  el('account-logout').onclick = async () => {
    const current = token;
    feedback('');
    setUser(null, '');
    try { await request('logout', { token: current }); } catch (_) { /* already gone */ }
  };

  async function restore() {
    if (!token) { render(); return; }
    try {
      const data = await request('me?token=' + encodeURIComponent(token));
      setUser(data.user, token);
    } catch (_) { setUser(null, ''); }
  }

  render();
  restore();

  return {
    get token() { return token || ''; },
    get user() { return user; },
  };
}
