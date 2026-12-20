/* The shop: product grid > cart > pickup point > your details > pay > done */
(function () {
  var $ = function (id) { return document.getElementById(id); };
  var esc = Store.esc, money = Store.money;
  var app = $('app');

  var data = { settings: Store.mergeSettings({}), products: [], pocs: [], stock: {} };
  var loaded = false;
  var view = { search: '', category: '', pocSearch: '', imgIndex: 0, qty: 1 };

  // ---------- saved state ----------
  function read(k, d) { try { var v = JSON.parse(localStorage.getItem(k)); return v == null ? d : v; } catch (e) { return d; } }
  function write(k, v) { localStorage.setItem(k, JSON.stringify(v)); }
  var cart = read('cart', {});           // { productId: qty }
  var buyer = read('buyer', { name: '', email: '', phone: '' });
  var pocId = read('pocId', '');

  function saveCart() { write('cart', cart); updateCartCount(); }
  function cartItems() {
    return Object.keys(cart).map(function (id) {
      var p = product(id); return p ? { p: p, qty: cart[id] } : null;
    }).filter(Boolean);
  }
  function cartTotal() { return cartItems().reduce(function (s, it) { return s + it.p.price * it.qty; }, 0); }
  function cartCount() { return cartItems().reduce(function (s, it) { return s + it.qty; }, 0); }
  function updateCartCount() { $('cartCount').textContent = cartCount(); }

  function product(id) { return data.products.filter(function (p) { return p.id === id; })[0]; }
  function pocById(id) { return data.pocs.filter(function (p) { return p.id === id; })[0]; }
  function stockAt(poc, pid) { return (data.stock[poc] && data.stock[poc][pid]) || 0; }
  function maxAtOnePoc(pid) { return data.pocs.reduce(function (m, poc) { return Math.max(m, stockAt(poc.id, pid)); }, 0); }

  // ---------- loading ----------
  function applySettings() {
    var s = data.settings;
    Store.applyTheme(s);
    document.title = s.storeName || 'Shop';
    $('storeName').textContent = s.storeName || 'Shop';
    var logo = Store.safeUrl(s.logoUrl);
    if (logo) { $('logo').src = logo; $('logo').classList.remove('hidden'); } else $('logo').classList.add('hidden');
    $('footerText').textContent = s.footerText || '';
    $('helpLine').innerHTML = s.contactPhone ? 'Need help? Call <a href="' + Store.telLink(s.contactPhone) + '">' + esc(s.contactPhone) + '</a>' : '';
  }

  function useData(d) {
    data.settings = Store.mergeSettings(d.settings);
    data.products = d.products || [];
    data.pocs = d.pocs || [];
    data.stock = d.stock || {};
    // drop cart items that are no longer sold
    Object.keys(cart).forEach(function (id) { if (!product(id)) delete cart[id]; });
    saveCart();
    applySettings();
  }

  async function refresh() {
    var d = await Store.api('init');
    useData(d);
    write('shopCache', { settings: d.settings, products: d.products, pocs: d.pocs, stock: d.stock });
    loaded = true;
  }

  async function start() {
    if (Store.isDemo()) $('demoBar').classList.remove('hidden');
    applySettings();
    updateCartCount();
    var cached = read('shopCache', null);
    if (cached) { useData(cached); loaded = true; render(); }
    try { await refresh(); render(); }
    catch (e) {
      if (!cached) app.innerHTML = '<div class="card center" style="margin-top:20px"><p>' + esc(e.message) + '</p><button class="btn" onclick="location.reload()">Try again</button></div>';
      else Store.toast('Showing saved shop data. ' + e.message, true);
    }
  }

  // ---------- routing ----------
  function route() { return (location.hash || '#').slice(1); }
  function go(r) { if (location.hash === '#' + r) render(); else location.hash = r; }
  var fromGrid = false;
  window.addEventListener('hashchange', function (e) {
    var keepScroll = /#item=/.test(e.oldURL || '') || /^item=/.test(route());
    if (!/^item=/.test(route())) document.body.style.overflow = '';
    if (keepScroll && route() === '' && loaded) { fromGrid = false; closeModal(); renderShop(); return; }
    render();
    if (!keepScroll) window.scrollTo(0, 0);
  });
  $('cartBtn').addEventListener('click', function () { go('cart'); });

  function render() {
    if (!loaded) return;
    var r = route();
    closeModal();
    var items = cartItems();
    if (/^(pickup|details|pay)$/.test(r) && !items.length) return go('cart');
    if (/^(details|pay)$/.test(r) && !okPocs().some(function (p) { return p.id === pocId; })) return go('pickup');
    if (r === 'pay' && !buyerValid()) return go('details');

    if (r === 'cart') return renderCart();
    if (r === 'pickup') return renderPickup();
    if (r === 'details') return renderDetails();
    if (r === 'pay') return renderPay();
    if (r === 'done') return renderDone();
    renderShop();
    var m = r.match(/^item=(.+)$/);
    if (m && product(decodeURIComponent(m[1]))) openProduct(decodeURIComponent(m[1]));
  }

  function steps(on) {
    var names = ['Cart', 'Pickup point', 'Your details', upiAllowed() ? 'Pay' : 'Review'];
    return '<div class="steps">' + names.map(function (n, i) {
      return '<div class="' + (i === on ? 'on' : i < on ? 'done' : '') + '">' + (i + 1) + '. ' + n + '</div>';
    }).join('') + '</div>';
  }

  // ---------- 1. Shop ----------
  function renderShop() {
    var s = data.settings;
    var cats = [];
    data.products.forEach(function (p) { if (p.category && cats.indexOf(p.category) < 0) cats.push(p.category); });
    app.innerHTML =
      '<section class="hero"><h1>' + esc(s.storeName) + '</h1>' +
      (s.tagline ? '<p class="muted">' + esc(s.tagline) + '</p>' : '') +
      (s.aboutText ? '<details class="about"><summary>About this drive</summary><p>' + esc(s.aboutText) + '</p></details>' : '') +
      '</section>' +
      '<div class="search"><input type="search" id="q" placeholder="Search products" aria-label="Search products" value="' + esc(view.search) + '"></div>' +
      (cats.length > 1 ? '<div class="chips" id="chips"><button class="chip' + (view.category ? '' : ' on') + '" data-cat="">All</button>' +
        cats.map(function (c) { return '<button class="chip' + (view.category === c ? ' on' : '') + '" data-cat="' + esc(c) + '">' + esc(c) + '</button>'; }).join('') + '</div>' : '') +
      '<div class="grid" id="grid"></div>' +
      (cartCount() ? '<div class="bottom-bar"><button class="btn block" id="toCart">View cart (' + cartCount() + ') · ' + money(cartTotal()) + '</button></div>' : '');
    $('q').addEventListener('input', function (e) { view.search = e.target.value; drawGrid(); });
    if ($('chips')) $('chips').addEventListener('click', function (e) {
      var b = e.target.closest('.chip'); if (!b) return;
      view.category = b.getAttribute('data-cat');
      Array.prototype.forEach.call($('chips').children, function (c) { c.classList.toggle('on', c === b); });
      drawGrid();
    });
    if ($('toCart')) $('toCart').addEventListener('click', function () { go('cart'); });
    drawGrid();
  }

  function drawGrid() {
    var q = view.search.trim().toLowerCase();
    var list = data.products.filter(function (p) {
      if (view.category && p.category !== view.category) return false;
      return !q || (p.name + ' ' + p.description + ' ' + p.category).toLowerCase().indexOf(q) >= 0;
    });
    var grid = $('grid');
    if (!list.length) { grid.innerHTML = '<p class="muted">No products found.</p>'; return; }
    grid.innerHTML = list.map(function (p) {
      var img = Store.imgUrl(p.images[0], 600);
      var avail = maxAtOnePoc(p.id);
      return '<button class="product" data-id="' + esc(p.id) + '">' +
        '<div class="ph">' + (img ? '<img loading="lazy" src="' + esc(img) + '" alt="' + esc(p.name) + '">' : '📦') + '</div>' +
        '<div class="info"><div class="name">' + esc(p.name) + '</div><div class="price">' + money(p.price) + '</div>' +
        (avail <= 0 ? '<div class="oos">Out of stock</div>' : cart[p.id] ? '<div class="in-cart">✓ ' + cart[p.id] + ' in cart</div>' : '') +
        '</div></button>';
    }).join('');
    grid.onclick = function (e) {
      var b = e.target.closest('.product'); if (!b) return;
      fromGrid = true;
      var id = b.getAttribute('data-id');
      location.hash = 'item=' + encodeURIComponent(id);
    };
  }

  // ---------- Product gallery ----------
  function openProduct(id) {
    var p = product(id);
    view.imgIndex = 0;
    var avail = maxAtOnePoc(id);
    var inCart = cart[id] || 0;
    view.qty = 1;
    var m = $('modal');
    m.innerHTML =
      '<div class="sheet">' +
      '<button class="close-x" id="closeP" aria-label="Close">×</button>' +
      '<div class="gallery">' +
        '<img class="main" id="mainImg" alt="' + esc(p.name) + '">' +
        (p.images.length > 1 ? '<button class="nav prev" id="prevImg" aria-label="Previous photo">‹</button><button class="nav next" id="nextImg" aria-label="Next photo">›</button>' : '') +
      '</div>' +
      (p.images.length > 1 ? '<div class="thumbs" id="thumbs">' + p.images.map(function (u, i) {
        return '<img src="' + esc(Store.imgUrl(u, 200)) + '" data-i="' + i + '" alt="Photo ' + (i + 1) + '">';
      }).join('') + '</div>' : '') +
      '<div class="body">' +
        '<h2>' + esc(p.name) + '</h2>' +
        '<div class="price" style="font-size:1.5rem">' + money(p.price) + '</div>' +
        (p.description ? '<p>' + esc(p.description) + '</p>' : '') +
        (avail <= 0 ? '<div class="notice error">Sorry, this item is out of stock right now.</div>' :
          '<div style="display:flex;gap:12px;align-items:center;flex-wrap:wrap;margin:14px 0">' +
            '<div class="qty"><button id="qMinus" aria-label="Less">−</button><span id="qVal">1</span><button id="qPlus" aria-label="More">+</button></div>' +
            (inCart ? '<span class="in-cart">' + inCart + ' already in cart</span>' : '') +
          '</div>' +
          '<button class="btn block" id="addBtn">Add to cart</button>') +
      '</div></div>';
    m.classList.remove('hidden');
    document.body.style.overflow = 'hidden';
    showImg(p);

    $('closeP').onclick = closeProductRoute;
    m.onclick = function (e) { if (e.target === m) closeProductRoute(); };
    if ($('prevImg')) {
      $('prevImg').onclick = function () { view.imgIndex = (view.imgIndex - 1 + p.images.length) % p.images.length; showImg(p); };
      $('nextImg').onclick = function () { view.imgIndex = (view.imgIndex + 1) % p.images.length; showImg(p); };
      $('thumbs').onclick = function (e) { var i = e.target.getAttribute('data-i'); if (i != null) { view.imgIndex = +i; showImg(p); } };
      swipe($('mainImg'), function (dir) { view.imgIndex = (view.imgIndex + dir + p.images.length) % p.images.length; showImg(p); });
    }
    if ($('addBtn')) {
      var room = Math.max(0, avail - inCart);
      $('qMinus').onclick = function () { view.qty = Math.max(1, view.qty - 1); $('qVal').textContent = view.qty; };
      $('qPlus').onclick = function () {
        if (view.qty >= room) return Store.toast('Only ' + avail + ' available at one pickup point.');
        view.qty++; $('qVal').textContent = view.qty;
      };
      $('addBtn').onclick = function () {
        if (room <= 0) return Store.toast('You already have all available stock in your cart.');
        cart[id] = (cart[id] || 0) + Math.min(view.qty, room);
        saveCart();
        Store.toast('Added to cart ✓');
        closeProductRoute();
      };
    }
  }
  function showImg(p) {
    var img = $('mainImg'); if (!img) return;
    var u = Store.imgUrl(p.images[view.imgIndex], 2000);
    if (u) img.src = u; else img.removeAttribute('src');
    var th = $('thumbs');
    if (th) Array.prototype.forEach.call(th.children, function (t, i) { t.classList.toggle('on', i === view.imgIndex); });
  }
  function swipe(el, cb) {
    var x0 = null;
    el.addEventListener('touchstart', function (e) { x0 = e.touches[0].clientX; }, { passive: true });
    el.addEventListener('touchend', function (e) {
      if (x0 === null) return; var dx = e.changedTouches[0].clientX - x0; x0 = null;
      if (Math.abs(dx) > 40) cb(dx < 0 ? 1 : -1);
    });
  }
  function closeModal() { $('modal').classList.add('hidden'); $('modal').innerHTML = ''; document.body.style.overflow = ''; }
  function closeProductRoute() {
    if (/^item=/.test(route())) { if (fromGrid) history.back(); else location.hash = ''; }
    else { closeModal(); render(); }
  }

  // ---------- 2. Cart ----------
  function renderCart() {
    var items = cartItems();
    if (!items.length) {
      app.innerHTML = steps(0) + '<div class="card center"><h2>Your cart is empty</h2><p class="muted">Add something from the shop.</p><a class="btn" href="#">Go to shop</a></div>';
      return;
    }
    app.innerHTML = steps(0) + '<h2>Your cart</h2><div class="card" id="lines">' + items.map(function (it) {
      var img = Store.imgUrl(it.p.images[0], 200);
      return '<div class="line" data-id="' + esc(it.p.id) + '">' +
        (img ? '<img src="' + esc(img) + '" alt="">' : '') +
        '<div class="grow"><div style="font-weight:600">' + esc(it.p.name) + '</div>' +
        '<div class="muted small">' + money(it.p.price) + ' each</div>' +
        '<div class="controls"><div class="qty"><button data-act="minus" aria-label="Less">−</button><span>' + it.qty + '</span><button data-act="plus" aria-label="More">+</button></div>' +
        '<button class="link-btn" data-act="remove">Remove</button></div></div>' +
        '<div class="price">' + money(it.p.price * it.qty) + '</div></div>';
    }).join('') +
      '<div class="total-row"><span>Total</span><span class="price">' + money(cartTotal()) + '</span></div></div>' +
      '<div class="bottom-bar"><div class="btn-row"><a class="btn ghost" href="#">Add more</a><button class="btn" id="next">Choose pickup point →</button></div></div>';
    $('lines').onclick = function (e) {
      var b = e.target.closest('button[data-act]'); if (!b) return;
      var id = b.closest('.line').getAttribute('data-id'), act = b.getAttribute('data-act');
      if (act === 'remove') delete cart[id];
      if (act === 'minus') { cart[id]--; if (cart[id] <= 0) delete cart[id]; }
      if (act === 'plus') {
        var max = maxAtOnePoc(id);
        if (cart[id] >= max) return Store.toast('Only ' + max + ' available at one pickup point.');
        cart[id]++;
      }
      saveCart(); renderCart();
    };
    $('next').onclick = function () { go('pickup'); };
  }

  // ---------- 3. Pickup point ----------
  function okPocs() {
    var items = cartItems();
    return data.pocs.filter(function (poc) {
      return items.every(function (it) { return stockAt(poc.id, it.p.id) >= it.qty; });
    });
  }

  function shortageMessage() {
    var items = cartItems();
    var lines = items.map(function (it) {
      var best = maxAtOnePoc(it.p.id);
      return best < it.qty ? '<li><b>' + esc(it.p.name) + '</b>: you want ' + it.qty + ', but ' +
        (best ? 'the most at any pickup point is ' + best : 'it is out of stock everywhere') + '.</li>' : '';
    }).join('');
    if (lines) return '<div class="notice error"><b>Not enough stock for:</b><ul>' + lines + '</ul>Please lower the quantity in your cart.</div>';
    // every item exists somewhere, just not all at one place
    var per = data.pocs.map(function (poc) {
      var miss = items.filter(function (it) { return stockAt(poc.id, it.p.id) < it.qty; })
        .map(function (it) { return esc(it.p.name) + ' (has ' + stockAt(poc.id, it.p.id) + ')'; });
      return '<li><b>' + esc(poc.name) + '</b> is short of: ' + miss.join(', ') + '</li>';
    }).join('');
    return '<div class="notice error"><b>No single pickup point has everything in your cart.</b><ul>' + per + '</ul>Please remove or reduce an item, or place two separate orders.</div>';
  }

  function renderPickup() {
    var ok = okPocs();
    app.innerHTML = steps(1) + '<h2>Choose a pickup point</h2>' +
      (ok.length ? '<p class="muted">Showing all ' + data.pocs.length + ' pickup points. The ones at the top have everything in your cart.</p>' :
        shortageMessage()) +
      '<div class="search"><input type="search" id="pq" placeholder="Search by name, area or pincode" value="' + esc(view.pocSearch) + '"></div><div id="pocList"></div>' +
      '<div class="bottom-bar"><a class="btn ghost block" href="#cart">← Back to cart</a></div>';
    $('pq').addEventListener('input', function (e) { view.pocSearch = e.target.value; drawPocs(); });
    drawPocs();
  }

  /* What a pickup point is short of for this cart (empty list = it has everything) */
  function missingAt(poc) {
    return cartItems().filter(function (it) { return stockAt(poc.id, it.p.id) < it.qty; }).map(function (it) {
      var have = stockAt(poc.id, it.p.id);
      return esc(it.p.name) + (have ? ' (only ' + have + ' here)' : ' (none here)');
    });
  }

  function drawPocs() {
    var q = view.pocSearch.trim().toLowerCase();
    var shown = data.pocs.filter(function (p) {
      return !q || [p.name, p.area, p.city, p.pincode, p.address].join(' ').toLowerCase().indexOf(q) >= 0;
    }).map(function (p) { return { p: p, miss: missingAt(p) }; });
    shown.sort(function (a, b) { return (a.miss.length ? 1 : 0) - (b.miss.length ? 1 : 0); });
    $('pocList').innerHTML = shown.length ? shown.map(function (x) {
      var p = x.p, open = !x.miss.length;
      var phones = [p.phone1, p.phone2].filter(Boolean).map(function (ph) { return '<a href="' + Store.telLink(ph) + '">' + esc(ph) + '</a>'; }).join(' · ');
      return '<div class="poc' + (open && p.id === pocId ? ' on' : '') + (open ? '' : ' off') + '">' +
        '<h3>' + esc(p.name) + '</h3>' +
        '<div class="muted">' + esc([p.area, p.city, p.pincode].filter(Boolean).join(', ')) + '</div>' +
        '<div class="meta">📍 ' + esc(p.address) + '</div>' +
        (p.hours ? '<div class="meta">🕒 ' + esc(p.hours) + '</div>' : '') +
        (p.contact || phones ? '<div class="meta">📞 ' + esc(p.contact) + (phones ? ' · ' + phones : '') + '</div>' : '') +
        (open ? '' : '<div class="short">Not enough stock here for your cart: ' + x.miss.join(', ') + '</div>') +
        '<div class="btn-row"><a class="btn ghost small" target="_blank" rel="noopener" href="' + esc(Store.mapsUrl(p)) + '">Directions</a>' +
        (open ? '<button class="btn small" data-poc="' + esc(p.id) + '">Pick up here</button>' : '<button class="btn small" disabled>Not available</button>') +
        '</div></div>';
    }).join('') : '<p class="muted">No pickup point matches “' + esc(view.pocSearch) + '”.</p>';
    $('pocList').onclick = function (e) {
      var b = e.target.closest('button[data-poc]'); if (!b) return;
      pocId = b.getAttribute('data-poc'); write('pocId', pocId);
      go('details');
    };
  }

  // ---------- 4. Details ----------
  function buyerValid() {
    return buyer.name.trim().length >= 2 && Store.checkEmail(buyer.email).ok && Store.checkPhone(buyer.phone).ok;
  }

  function renderDetails() {
    var poc = pocById(pocId);
    app.innerHTML = steps(2) + '<h2>Your details</h2>' +
      '<p class="muted">Picking up at <b>' + esc(poc.name) + '</b> · <a href="#pickup">change</a></p>' +
      '<form class="card" id="f" novalidate>' +
      '<label class="field"><span>Your name</span><input type="text" id="bn" autocomplete="name" value="' + esc(buyer.name) + '"></label>' +
      '<label class="field"><span>Email (your order summary is sent here)</span><input type="email" id="be" autocomplete="email" inputmode="email" autocapitalize="off" spellcheck="false" value="' + esc(buyer.email) + '">' +
        '<span class="field-err" id="beErr"></span></label>' +
      '<label class="field"><span>Mobile number</span><input type="tel" id="bp" autocomplete="tel" inputmode="tel" maxlength="18" placeholder="10-digit number" value="' + esc(buyer.phone) + '">' +
        '<span class="field-err" id="bpErr"></span></label>' +
      '<div id="err" class="notice error hidden"></div>' +
      '<button class="btn block" type="submit">' + (upiAllowed() ? 'Continue to payment →' : 'Review order →') + '</button></form>';
    function showEmail() {
      var r = Store.checkEmail($('be').value), el = $('beErr');
      el.innerHTML = r.ok ? '' : esc(r.msg) + (r.fix ? ' <button type="button" class="link-btn fix" id="fixEmail">Yes, fix it</button>' : '');
      $('be').classList.toggle('bad', !r.ok);
      if ($('fixEmail')) $('fixEmail').onclick = function () { $('be').value = r.fix; showEmail(); };
      return r;
    }
    function showPhone() {
      var r = Store.checkPhone($('bp').value);
      $('bpErr').textContent = r.ok ? '' : r.msg;
      $('bp').classList.toggle('bad', !r.ok);
      return r;
    }
    // Clear a field's error while the buyer types; check it again on submit
    $('be').addEventListener('input', function () { $('beErr').innerHTML = ''; $('be').classList.remove('bad'); });
    $('bp').addEventListener('input', function () { $('bpErr').textContent = ''; $('bp').classList.remove('bad'); });
    $('f').onsubmit = function (e) {
      e.preventDefault();
      var name = $('bn').value.trim(), em = showEmail(), ph = showPhone();
      $('err').classList.toggle('hidden', name.length >= 2);
      $('err').textContent = name.length >= 2 ? '' : 'Please enter your name.';
      if (name.length < 2 || !em.ok || !ph.ok) return;
      buyer = { name: name, email: em.value, phone: ph.value };
      write('buyer', buyer);
      go('pay');
    };
  }

  // ---------- 5. Pay / Review ----------
  function isMobile() { return /Android|iPhone|iPad|iPod/i.test(navigator.userAgent); }
  function yes(v, d) { return /^(yes|true|y|1)$/i.test(String(v == null || v === '' ? d : v).trim()); }
  function cashAllowed() { return yes(data.settings.cashOnPickup, 'Yes'); }
  function upiAllowed() { return yes(data.settings.upiPayment, 'No') || !cashAllowed(); }

  function renderPay() {
    if (!upiAllowed()) { view.payMethod = 'Cash'; return renderReview(); }
    var s = data.settings, poc = pocById(pocId), total = cartTotal();
    var cash = cashAllowed();
    if (!cash) view.payMethod = 'UPI';
    var method = view.payMethod || '';
    var note = (s.storeName || 'Order') + ' order';
    var upiLink = 'upi://pay?pa=' + encodeURIComponent(s.upiId) + '&pn=' + encodeURIComponent(s.businessName || s.storeName) +
      '&am=' + total.toFixed(2) + '&cu=INR&tn=' + encodeURIComponent(note);
    var qr = Store.safeUrl(s.upiQrImage);
    var choice = function (val, icon, title, sub) {
      return '<button type="button" class="pay-option' + (method === val ? ' on' : '') + '" data-method="' + val + '">' +
        '<span class="pay-icon">' + icon + '</span><span><b>' + title + '</b><br><span class="muted small">' + sub + '</span></span></button>';
    };
    app.innerHTML = steps(3) + '<h2>Pay</h2>' +
      '<div class="card center">' +
        '<div class="muted">Amount to pay</div><div class="pay-total">' + money(total) + '</div>' +
        '<div class="muted small">' + cartCount() + ' item(s) · pick up at ' + esc(poc.name) + '</div>' +
      '</div>' +
      (cash ? '<div class="pay-options" id="payOpts">' +
        choice('UPI', '📱', 'Pay now by UPI', 'Google Pay, PhonePe, Paytm, BHIM') +
        choice('Cash', '💵', 'Pay at pickup', 'Pay when you collect your order') + '</div>' : '') +
      (method === 'UPI' ?
        '<div class="card center">' +
          (isMobile() ? '<a class="btn accent block" href="' + esc(upiLink) + '">Pay with UPI app</a>' +
            '<p class="muted small">Opens your UPI app with the amount filled in. If it does not work, scan the QR or use the UPI ID below.</p>' : '') +
          (qr ? '<img class="qr" src="' + esc(qr) + '" alt="UPI QR code">' : '') +
          '<div class="muted small">Pay to <b>' + esc(s.businessName) + '</b></div>' +
          '<div class="upi-id"><code id="upi">' + esc(s.upiId) + '</code><button class="btn ghost small" id="copyUpi">Copy</button></div>' +
          '<ol class="howto" style="text-align:left"><li>Pay exactly <b>' + money(total) + '</b> using any UPI app.</li>' +
          '<li>Open the payment in your UPI app and find the 12-digit <b>UPI transaction ID</b> (also called UTR or reference number).</li>' +
          '<li>Type it below and tap <b>Place order</b>.</li></ol>' +
        '</div>' +
        '<form class="card" id="pf" novalidate>' +
          '<label class="field"><span>12-digit UPI transaction ID</span>' +
          '<input type="text" class="utr-input" id="utr" inputmode="numeric" autocomplete="off" maxlength="14" placeholder="000000000000"></label>' +
          '<div id="perr" class="notice error hidden"></div>' +
          '<button class="btn block" id="placeBtn" type="submit">Place order</button>' +
          '<p class="muted small center">By placing the order you confirm you have paid ' + money(total) + '. We check every payment before handing over the order.</p>' +
        '</form>' : '') +
      (method === 'Cash' ?
        '<form class="card" id="pf" novalidate>' +
          '<div class="notice">Please pay <b>' + money(total) + '</b> at <b>' + esc(poc.name) + '</b> when you collect your order.</div>' +
          '<div id="perr" class="notice error hidden"></div>' +
          '<button class="btn block" id="placeBtn" type="submit">Place order</button>' +
        '</form>' : '') +
      '<a class="btn ghost block" href="#details">← Back</a>';
    if ($('payOpts')) $('payOpts').onclick = function (e) {
      var b = e.target.closest('[data-method]'); if (!b) return;
      view.payMethod = b.getAttribute('data-method'); renderPay();
    };
    if ($('copyUpi')) $('copyUpi').onclick = async function () { Store.toast((await Store.copyText(s.upiId)) ? 'UPI ID copied ✓' : 'Could not copy. Please copy it by hand.'); };
    if ($('utr')) $('utr').addEventListener('input', function (e) { e.target.value = e.target.value.replace(/\D/g, '').slice(0, 12); });
    if ($('pf')) $('pf').onsubmit = placeOrder;
  }

  /* Pay-at-pickup only: one simple order summary and a Submit button */
  function renderReview() {
    var poc = pocById(pocId), total = cartTotal();
    var phones = [poc.phone1, poc.phone2].filter(Boolean).map(function (ph) { return '<a href="' + Store.telLink(ph) + '">' + esc(ph) + '</a>'; }).join(' · ');
    app.innerHTML = steps(3) + '<h2>Review your order</h2>' +
      '<div class="card">' +
        cartItems().map(function (it) {
          return '<div class="sum-line"><span>' + esc(it.p.name) + ' <span class="muted">× ' + it.qty + '</span></span><b>' + money(it.p.price * it.qty) + '</b></div>';
        }).join('') +
        '<div class="total-row"><span>Total</span><span class="price">' + money(total) + '</span></div>' +
        '<a class="small" href="#cart">Change items</a>' +
      '</div>' +
      '<div class="card">' +
        '<div class="sum-head">Pick up at <a class="small" href="#pickup">change</a></div>' +
        '<div><b>' + esc(poc.name) + '</b></div>' +
        '<div class="muted">' + esc([poc.address, poc.area, poc.city, poc.pincode].filter(Boolean).join(', ')) + '</div>' +
        (poc.hours ? '<div>🕒 ' + esc(poc.hours) + '</div>' : '') +
        (phones ? '<div>📞 ' + phones + '</div>' : '') +
      '</div>' +
      '<div class="card">' +
        '<div class="sum-head">Your details <a class="small" href="#details">change</a></div>' +
        '<div><b>' + esc(buyer.name) + '</b></div><div>' + esc(buyer.phone) + '</div><div>' + esc(buyer.email) + '</div>' +
      '</div>' +
      '<form id="pf" novalidate>' +
        '<div class="notice">💵 <b>Pay ' + money(total) + ' at the pickup point</b> when you collect your order.</div>' +
        '<div id="perr" class="notice error hidden"></div>' +
        '<button class="btn block" id="placeBtn" type="submit">Submit order</button>' +
      '</form>';
    $('pf').onsubmit = placeOrder;
  }

  async function placeOrder(e) {
    e.preventDefault();
    var method = view.payMethod === 'Cash' ? 'Cash' : 'UPI';
    var utr = method === 'UPI' ? $('utr').value.replace(/\D/g, '') : '';
    var err = $('perr');
    if (method === 'UPI' && !/^\d{12}$/.test(utr)) { err.textContent = 'The UPI transaction ID must be exactly 12 digits. You have typed ' + utr.length + '.'; err.classList.remove('hidden'); return; }
    err.classList.add('hidden');
    var btn = $('placeBtn'), label = btn.textContent; btn.disabled = true; btn.textContent = 'Sending order…';
    try {
      var res = await Store.api('placeOrder', {
        items: cartItems().map(function (it) { return { id: it.p.id, qty: it.qty }; }),
        pocId: pocId, name: buyer.name, email: buyer.email, phone: buyer.phone, utr: utr, total: cartTotal(), paymentMethod: method
      });
      sessionStorage.setItem('lastOrder', JSON.stringify({ id: res.orderId, poc: pocById(pocId).name, email: buyer.email, emailed: res.emailed,
        cash: method === 'Cash', total: cartTotal() }));
      cart = {}; saveCart(); view.payMethod = '';
      refresh().catch(function () {});
      go('done');
    } catch (ex) {
      err.textContent = ex.message; err.classList.remove('hidden');
      btn.disabled = false; btn.textContent = label;
      refresh().catch(function () {});
    }
  }

  // ---------- 6. Done ----------
  function renderDone() {
    var o; try { o = JSON.parse(sessionStorage.getItem('lastOrder')); } catch (e) { o = null; }
    if (!o) return go('');
    app.innerHTML = '<div class="card done-box">' +
      '<div class="tick">✅</div><h2>Order placed!</h2>' +
      '<div class="muted">Your order number</div><div class="order-id">#' + esc(o.id) + '</div>' +
      '<p>Check your email for your order summary.<br><b>Show this email at the pickup point.</b></p>' +
      '<p class="muted small">Sent to ' + esc(o.email) + '. If you can’t find it, look in Spam or Promotions.</p>' +
      '<p class="muted small">Pick up at: <b>' + esc(o.poc) + '</b></p>' +
      (o.cash ? '<div class="notice">Please pay <b>' + money(o.total) + '</b> when you collect your order.</div>' : '') +
      '<a class="btn" href="#">Back to shop</a></div>';
  }

  start();
})();
