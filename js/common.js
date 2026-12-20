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

  window.Store = { CFG: CFG, isDemo: isDemo, api: api, mergeSettings: mergeSettings, applyTheme: applyTheme,
    money: money, esc: esc, safeUrl: safeUrl, imgUrl: imgUrl, mapsUrl: mapsUrl, telLink: telLink,
    toast: toast, copyText: copyText };
})();
