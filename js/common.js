/* Shared helpers for the shop and the admin page */
(function () {
  var CFG = window.STORE_CONFIG || {};

  function isDemo() { return !CFG.apiUrl || !/^https:\/\//.test(CFG.apiUrl); }

  async function api(action, data) {
    var body = Object.assign({ action: action }, data || {});
    if (isDemo()) return window.DemoAPI.call(body);
    var res;
    try {
      res = await fetch(CFG.apiUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },   // avoids CORS pre-flight
        body: JSON.stringify(body),
        redirect: 'follow'
      });
    } catch (e) {
      throw new Error('Could not reach the shop. Please check your internet and try again.');
    }
    var json;
    try { json = await res.json(); } catch (e) { throw new Error('The shop sent an unexpected reply. Please try again in a minute.'); }
    if (!json.ok) throw new Error(json.error || 'Something went wrong. Please try again.');
    return json;
  }

  /* Merge config.js defaults with live settings from the Settings sheet */
  function mergeSettings(live) {
    var s = Object.assign({}, CFG);
    Object.keys(live || {}).forEach(function (k) { if (live[k] !== '' && live[k] != null) s[k] = live[k]; });
    return s;
  }

  function applyTheme(s) {
    var r = document.documentElement.style;
    if (s.primaryColor) r.setProperty('--primary', s.primaryColor);
    if (s.accentColor) r.setProperty('--accent', s.accentColor);
    if (s.darkColor) r.setProperty('--dark', s.darkColor);
    if (s.backgroundColor) r.setProperty('--bg', s.backgroundColor);
    var meta = document.querySelector('meta[name=theme-color]');
    if (meta && s.primaryColor) meta.setAttribute('content', s.primaryColor);
  }

  function money(n) {
    n = Math.round(Number(n || 0) * 100) / 100;
    return '₹' + n.toLocaleString('en-IN', { maximumFractionDigits: 2 });
  }

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  /* Only allow safe link/image addresses */
  function safeUrl(u) {
    u = String(u || '').trim();
    if (/^https:\/\//i.test(u) || /^data:image\//i.test(u)) return u;
    if (/^[\w\-./]+$/.test(u) && !/^\.\./.test(u)) return u;   // relative path like images/x.png
    return '';
  }

  /* Ask Google Drive for a smaller picture in lists, HD in galleries */
  function imgUrl(u, width) {
    u = safeUrl(u);
    if (/drive\.google\.com\/thumbnail/.test(u)) return u.replace(/sz=w\d+/, 'sz=w' + width);
    return u;
  }

  function mapsUrl(p) {
    var u = safeUrl(p.mapsLink);
    if (/^https:\/\//.test(u)) return u;
    return 'https://www.google.com/maps/search/?api=1&query=' +
      encodeURIComponent([p.name, p.address, p.area, p.city, p.pincode].filter(Boolean).join(' '));
  }

  function telLink(p) { return 'tel:' + String(p || '').replace(/[^\d+]/g, ''); }

  var toastTimer;
  function toast(msg, isError) {
    var t = document.getElementById('toast');
    if (!t) { t = document.createElement('div'); t.id = 'toast'; t.setAttribute('role', 'status'); document.body.appendChild(t); }
    t.textContent = msg;
    t.className = 'show' + (isError ? ' error' : '');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.className = ''; }, isError ? 5000 : 2200);
  }

  async function copyText(text) {
    try { await navigator.clipboard.writeText(text); return true; }
    catch (e) {
      var ta = document.createElement('textarea'); ta.value = text; document.body.appendChild(ta);
      ta.select(); var ok = document.execCommand('copy'); ta.remove(); return ok;
    }
  }

  /* ---- Contact checks (the server repeats the same checks) ---- */
  var EMAIL_TYPOS = {
    'gmial.com': 'gmail.com', 'gmal.com': 'gmail.com', 'gamil.com': 'gmail.com', 'gmai.com': 'gmail.com',
    'gmail.co': 'gmail.com', 'gmail.con': 'gmail.com', 'gmail.cm': 'gmail.com', 'gmaill.com': 'gmail.com', 'gnail.com': 'gmail.com',
    'yaho.com': 'yahoo.com', 'yahooo.com': 'yahoo.com', 'yahoo.con': 'yahoo.com', 'yahoo.co': 'yahoo.co.in',
    'hotmial.com': 'hotmail.com', 'hotmail.con': 'hotmail.com', 'outlok.com': 'outlook.com', 'outlook.con': 'outlook.com',
    'rediffmail.con': 'rediffmail.com', 'redifmail.com': 'rediffmail.com', 'icloud.con': 'icloud.com'
  };
  function checkEmail(e) {
    e = String(e || '').trim().toLowerCase();
    if (!e) return { ok: false, msg: 'Please enter your email address.' };
    if (!/^[a-z0-9._%+'-]+@[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z]{2,}$/.test(e) || /\.\./.test(e) || /^\./.test(e))
      return { ok: false, msg: 'This email address doesn’t look right. Please check it (for example name@gmail.com).' };
    var domain = e.split('@')[1];
    if (EMAIL_TYPOS[domain]) {
      var fix = e.split('@')[0] + '@' + EMAIL_TYPOS[domain];
      return { ok: false, msg: 'Did you mean ' + fix + '?', fix: fix };
    }
    return { ok: true, value: e };
  }
  function cleanPhone(p) { p = String(p || '').replace(/\D/g, ''); if (p.length === 12 && p.indexOf('91') === 0) p = p.slice(2); if (p.length === 11 && p[0] === '0') p = p.slice(1); return p; }
  function checkPhone(p) {
    p = cleanPhone(p);
    if (!p) return { ok: false, msg: 'Please enter your mobile number.' };
    if (p.length !== 10) return { ok: false, msg: 'The mobile number must have 10 digits. You have typed ' + p.length + '.' };
    if (!/^[6-9]/.test(p)) return { ok: false, msg: 'Indian mobile numbers start with 6, 7, 8 or 9. Please check the number.' };
    if (/^(\d)\1{9}$/.test(p) || p === '9876543210' || p === '6789012345')
      return { ok: false, msg: 'Please enter your real mobile number. The pickup point may call you.' };
    return { ok: true, value: p };
  }

  window.Store = { checkEmail: checkEmail, checkPhone: checkPhone, cleanPhone: cleanPhone, CFG: CFG, isDemo: isDemo, api: api, mergeSettings: mergeSettings, applyTheme: applyTheme,
    money: money, esc: esc, safeUrl: safeUrl, imgUrl: imgUrl, mapsUrl: mapsUrl, telLink: telLink,
    toast: toast, copyText: copyText };
})();
