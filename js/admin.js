/* Owner admin page */
(function () {
  var $ = function (id) { return document.getElementById(id); };
  var esc = Store.esc, money = Store.money;
  var pw = sessionStorage.getItem('adminPw') || '';
  var D = null;                       // all data from the server
  var S = Store.mergeSettings({});    // settings
  var ui = { tab: 'orders', q: '', poc: '', status: '' };

  function call(action, data) { return Store.api(action, Object.assign({ password: pw }, data || {})); }
  function low() { var n = parseInt(S.lowStockLevel, 10); return isNaN(n) ? 5 : n; }
  function qtyOf(pocId, pid) {
    var r = D.stock.filter(function (s) { return s.pocId === pocId && s.productId === pid; })[0];
    return r ? r.qty : 0;
  }
  function productName(id) { var p = D.products.filter(function (x) { return x.id === id; })[0]; return p ? p.name : id; }

  // ---------- login ----------
  if (Store.isDemo()) $('demoBar').classList.remove('hidden');
  Store.applyTheme(S);
  $('storeName').textContent = S.storeName || 'Shop';

  $('loginForm').onsubmit = async function (e) {
    e.preventDefault();
    pw = $('pw').value;
    $('loginBtn').disabled = true; $('loginBtn').textContent = 'Checking…';
    try { await call('login'); sessionStorage.setItem('adminPw', pw); await loadAll(); }
    catch (err) { $('loginErr').textContent = err.message; $('loginErr').classList.remove('hidden'); }
    $('loginBtn').disabled = false; $('loginBtn').textContent = 'Log in';
  };
  $('logoutBtn').onclick = function () { sessionStorage.removeItem('adminPw'); location.reload(); };
  $('refreshBtn').onclick = function () { loadAll().then(function () { Store.toast('Up to date ✓'); }); };

  async function loadAll() {
    try {
      D = await call('adminData');
    } catch (err) {
      Store.toast(err.message, true);
      if (/password/i.test(err.message)) { sessionStorage.removeItem('adminPw'); $('panel').classList.add('hidden'); $('loginForm').classList.remove('hidden'); }
      throw err;
    }
    S = Store.mergeSettings(D.settings);
    Store.applyTheme(S);
    $('storeName').textContent = S.storeName || 'Shop';
    document.title = (S.storeName || 'Shop') + ' – Admin';
    $('loginForm').classList.add('hidden');
    $('panel').classList.remove('hidden');
    $('refreshBtn').classList.remove('hidden');
    $('logoutBtn').classList.remove('hidden');
    renderAll();
  }

  function renderAll() {
    renderDashboard();
    ({ orders: renderOrders, stock: renderStock, products: renderProducts, pocs: renderPocs, settings: renderSettings })[ui.tab]();
  }

  $('tabs').onclick = function (e) {
    var b = e.target.closest('button[data-tab]'); if (!b) return;
    ui.tab = b.getAttribute('data-tab');
    Array.prototype.forEach.call($('tabs').children, function (x) { x.classList.toggle('on', x === b); });
    document.querySelectorAll('.tab').forEach(function (t) { t.classList.toggle('hidden', t.id !== 'tab-' + ui.tab); });
    renderAll();
  };

  // ---------- Dashboard ----------
  function renderDashboard() {
    var live = D.orders.filter(function (o) { return o.status !== 'Cancelled'; });
    var today = live.filter(function (o) { return o.day === D.today; });
    var month = live.filter(function (o) { return o.month === D.thisMonth; });
    var pending = D.orders.filter(function (o) { return o.status === 'Pending' && o.paymentMethod !== 'Cash'; });
    var cashDue = D.orders.filter(function (o) { return o.paymentMethod === 'Cash' && (o.status === 'Pending' || o.status === 'Confirmed'); });
    var activeP = D.products.filter(function (p) { return p.active; });
    var activePoc = D.pocs.filter(function (p) { return p.active; });
    var lowCount = 0;
    activeP.forEach(function (p) { activePoc.forEach(function (c) { if (qtyOf(c.id, p.id) <= low()) lowCount++; }); });

    var sold = {};
    live.forEach(function (o) { (o.lines || []).forEach(function (l) {
      var s = sold[l.id] = sold[l.id] || { units: 0, revenue: 0 };
      s.units += l.qty; s.revenue += l.qty * l.price;
    }); });
    var rows = D.products.map(function (p) {
      var left = activePoc.reduce(function (sum, c) { return sum + qtyOf(c.id, p.id); }, 0);
      var s = sold[p.id] || { units: 0, revenue: 0 };
      return '<tr class="' + (left <= low() ? 'low' : '') + '"><td>' + esc(p.name) + (p.active ? '' : ' <span class="pill hiddenP">hidden</span>') + '</td>' +
        '<td class="num">' + s.units + '</td><td class="num">' + money(s.revenue) + '</td><td class="num">' + left + '</td></tr>';
    }).join('');

    $('dashboard').innerHTML =
      '<div class="stats">' +
        stat("Today's orders", today.length, money(sum(today)), '') +
        stat("This month's sales", money(sum(month)), month.length + ' orders', '') +
        stat('Pending payments', pending.length + cashDue.length, money(sum(pending)) + ' UPI to verify · ' + money(sum(cashDue)) + ' due at pickup', pending.length + cashDue.length ? 'warn' : '') +
        stat('Low-stock items', lowCount, 'at ' + low() + ' or fewer', lowCount ? 'bad' : '') +
      '</div>' +
      '<details class="sales"><summary>Item sales and stock left</summary><div class="table-wrap"><table class="t">' +
      '<thead><tr><th>Item</th><th class="num">Units sold</th><th class="num">Revenue</th><th class="num">Stock left</th></tr></thead>' +
      '<tbody>' + rows + '</tbody></table></div><p class="muted small">Cancelled orders are not counted. Stock left adds up all active pickup points.</p></details>';
  }
  function stat(label, value, sub, cls) {
    return '<div class="stat ' + cls + '"><div class="label">' + label + '</div><div class="value">' + esc(value) + '</div><div class="sub">' + esc(sub) + '</div></div>';
  }
  function sum(list) { return list.reduce(function (s, o) { return s + Number(o.total || 0); }, 0); }

  // ---------- Orders ----------
  function renderOrders() {
    var el = $('tab-orders');
    var counts = { '': D.orders.length };
    D.orders.forEach(function (o) { counts[o.status] = (counts[o.status] || 0) + 1; });
    el.innerHTML =
      '<div class="toolbar">' +
        '<div class="search"><input type="search" id="oq" placeholder="Search name, phone, order no. or UTR" value="' + esc(ui.q) + '"></div>' +
        '<select id="opoc"><option value="">All pickup points</option>' + D.pocs.map(function (p) {
          return '<option value="' + esc(p.id) + '"' + (ui.poc === p.id ? ' selected' : '') + '>' + esc(p.name) + '</option>';
        }).join('') + '</select>' +
        '<select id="ost">' + ['', 'Pending', 'Confirmed', 'Collected', 'Cancelled'].map(function (s) {
          return '<option value="' + s + '"' + (ui.status === s ? ' selected' : '') + '>' + (s || 'All statuses') + ' (' + (counts[s] || 0) + ')</option>';
        }).join('') + '</select>' +
        '<button class="btn ghost small" id="oexport" title="Download the orders below as a spreadsheet">⬇ Export to Excel</button>' +
      '</div><div id="olist"></div>';
    $('oq').addEventListener('input', function (e) { ui.q = e.target.value; drawOrders(); });
    $('opoc').onchange = function (e) { ui.poc = e.target.value; drawOrders(); };
    $('ost').onchange = function (e) { ui.status = e.target.value; drawOrders(); };
    $('oexport').onclick = exportOrders;
    drawOrders();
  }

  /* Orders matching the search box and filters (all orders when those are empty) */
  function filteredOrders() {
    var q = ui.q.trim().toLowerCase();
    var pocName = ui.poc ? (D.pocs.filter(function (p) { return p.id === ui.poc; })[0] || {}).name : '';
    return D.orders.filter(function (o) {
      if (ui.poc && o.pocId !== ui.poc && o.pocName !== pocName) return false;
      if (ui.status && o.status !== ui.status) return false;
      return !q || [o.id, o.name, o.phone, o.email, o.utr, o.items, o.paymentMethod === 'Cash' ? 'cash pickup' : 'upi'].join(' ').toLowerCase().indexOf(q) >= 0;
    });
  }

  /* Download one row per order as a CSV file that opens in Excel or Google Sheets */
  function exportOrders() {
    var list = filteredOrders().slice().reverse();   // oldest first
    if (!list.length) return Store.toast('No orders to export.', true);
    function cell(v) {
      v = String(v == null ? '' : v);
      if (/^[=+\-@]/.test(v)) v = "'" + v;           // never let a cell turn into a formula
      return '"' + v.replace(/"/g, '""') + '"';
    }
    function digits(v) {                              // keeps phone numbers and 12-digit UTRs exact in Excel
      v = String(v || '').replace(/\D/g, '');
      return v ? '"=""' + v + '"""' : '""';
    }
    var head = ['Order ID', 'Date', 'Name', 'Phone', 'Email', 'Pickup point', 'Order placed', 'Total (₹)', 'Payment', 'UPI transaction ID', 'Status'];
    var rows = list.map(function (o) {
      return [cell(o.id), cell(o.dateText), cell(o.name), digits(o.phone), cell(o.email), cell(o.pocName),
        cell(o.items), cell(o.total), cell(o.paymentMethod === 'Cash' ? 'Pay at pickup' : 'UPI'), digits(o.utr), cell(o.status)].join(',');
    });
    var csv = '\ufeff' + head.map(cell).join(',') + '\r\n' + rows.join('\r\n') + '\r\n';
    var a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    a.download = 'orders-' + (D.today || 'export') + '.csv';
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 2000);
    Store.toast('Exported ' + list.length + ' order' + (list.length > 1 ? 's' : '') + ' ✓');
  }

  function drawOrders() {
    var list = filteredOrders();
    var el = $('olist');
    if (!list.length) { el.innerHTML = '<div class="empty">No orders here yet.</div>'; return; }
    el.innerHTML = list.slice(0, 300).map(function (o) {
      var btns = '', cash = o.paymentMethod === 'Cash';
      if (cash) {
        if (o.status === 'Pending') btns += '<button class="btn ghost small" data-act="Confirmed">📣 Mark ready (emails buyer)</button>';
        if (o.status === 'Pending' || o.status === 'Confirmed') btns += '<button class="btn ok small" data-act="Collected">💵 Paid &amp; collected</button>';
      } else {
        if (o.status === 'Pending') btns += '<button class="btn ok small" data-act="Confirmed">✓ Confirm payment</button>';
        if (o.status === 'Confirmed') btns += '<button class="btn small" data-act="Collected">📦 Mark collected</button>';
      }
      if (o.status === 'Pending' || o.status === 'Confirmed') btns += '<button class="btn danger small" data-act="Cancelled">Cancel</button>';
      return '<div class="order ' + esc(o.status) + '" data-id="' + esc(o.id) + '">' +
        '<div class="head"><span class="oid">#' + esc(o.id) + '</span><span class="pill ' + esc(o.status) + '">' + esc(o.status) + '</span></div>' +
        '<div class="muted small">' + esc(o.dateText) + '</div>' +
        '<div class="grid2">' +
          '<div><b>' + esc(o.name) + '</b> · <a href="' + Store.telLink(o.phone) + '">' + esc(o.phone) + '</a></div>' +
          '<div class="muted">' + esc(o.email) + '</div>' +
          '<div>📍 ' + esc(o.pocName) + '</div>' +
          (cash ? '<div>💵 <b>Pay at pickup</b></div>' : '<div>UTR: <span class="utr">' + esc(o.utr) + '</span></div>') +
          '<div style="grid-column:1/-1">' + esc(o.items) + '</div>' +
        '</div>' +
        '<div class="price">' + money(o.total) + '</div>' +
        (btns ? '<div class="btn-row">' + btns + '</div>' : '') +
        '</div>';
    }).join('') + (list.length > 300 ? '<p class="muted center">Showing the newest 300. Use search to find older orders.</p>' : '');
    el.onclick = function (e) {
      var b = e.target.closest('button[data-act]'); if (!b) return;
      var id = b.closest('.order').getAttribute('data-id'), status = b.getAttribute('data-act');
      if (status === 'Cancelled') {
        confirmBox('Cancel order #' + id + '?', 'The items go back into stock at the pickup point. This cannot be undone.', 'Yes, cancel order', function () { setStatus(id, status, b); });
      } else setStatus(id, status, b);
    };
  }

  async function setStatus(id, status, btn) {
    btn.disabled = true; var old = btn.textContent; btn.textContent = 'Saving…';
    try {
      await call('setOrderStatus', { orderId: id, status: status });
      Store.toast(status === 'Confirmed' ? 'Done. Buyer emailed ✓' : status === 'Collected' ? 'Marked collected ✓' : 'Order cancelled, stock returned ✓');
      await loadAll();
    } catch (err) { Store.toast(err.message, true); btn.disabled = false; btn.textContent = old; }
  }

  // ---------- Stock ----------
  function renderStock() {
    var pocs = D.pocs.filter(function (p) { return p.active; });
    var prods = D.products;
    var el = $('tab-stock');
    if (!pocs.length || !prods.length) { el.innerHTML = '<div class="empty">Add products and pickup points first.</div>'; return; }
    el.innerHTML = '<p class="muted">Type a number and press Enter or tap outside the box. It saves by itself. Red means ' + low() + ' or fewer left.</p>' +
      '<div class="table-wrap"><table class="t"><thead><tr><th class="sticky">Product</th>' +
      pocs.map(function (c) { return '<th class="num">' + esc(c.name) + '</th>'; }).join('') + '<th class="num">Total</th></tr></thead><tbody>' +
      prods.map(function (p) {
        var total = 0;
        return '<tr><td class="sticky">' + esc(p.name) + (p.active ? '' : ' <span class="pill hiddenP">hidden</span>') + '</td>' +
          pocs.map(function (c) {
            var q = qtyOf(c.id, p.id); total += q;
            return '<td class="num"><input class="stock-input' + (q <= low() ? ' low' : '') + '" type="number" min="0" inputmode="numeric" value="' + q +
              '" data-poc="' + esc(c.id) + '" data-pid="' + esc(p.id) + '" aria-label="' + esc(p.name + ' at ' + c.name) + '"></td>';
          }).join('') + '<td class="num"><b>' + total + '</b></td></tr>';
      }).join('') + '</tbody></table></div>';
    el.querySelectorAll('.stock-input').forEach(function (inp) {
      inp.addEventListener('keydown', function (e) { if (e.key === 'Enter') inp.blur(); });
      inp.addEventListener('change', async function () {
        var q = parseInt(inp.value, 10);
        if (isNaN(q) || q < 0) { Store.toast('Please type a number from 0 upwards.', true); return; }
        inp.disabled = true;
        try {
          await call('setStock', { pocId: inp.dataset.poc, productId: inp.dataset.pid, qty: q });
          var r = D.stock.filter(function (s) { return s.pocId === inp.dataset.poc && s.productId === inp.dataset.pid; })[0];
          if (r) r.qty = q; else D.stock.push({ pocId: inp.dataset.poc, productId: inp.dataset.pid, qty: q });
          inp.classList.toggle('low', q <= low());
          inp.classList.add('saved'); setTimeout(function () { inp.classList.remove('saved'); }, 1200);
          renderDashboard();
          Store.toast('Stock saved ✓');
        } catch (err) { Store.toast(err.message, true); }
        inp.disabled = false;
      });
    });
  }

  // ---------- Products ----------
  function renderProducts() {
    var el = $('tab-products');
    el.innerHTML = '<div class="toolbar"><button class="btn" id="addProd">+ Add product</button></div>' +
      (D.products.length ? D.products.map(function (p) {
        var img = Store.imgUrl(p.images[0], 200);
        return '<div class="row-item" data-id="' + esc(p.id) + '">' + (img ? '<img src="' + esc(img) + '" alt="">' : '<img alt="">') +
          '<div class="grow"><div class="title">' + esc(p.name) + '</div><div class="muted small">' + esc(p.category || 'No category') + ' · ' + esc(p.id) + '</div>' +
          '<div class="price">' + money(p.price) + ' ' + (p.active ? '' : '<span class="pill hiddenP">Hidden from shop</span>') + '</div></div>' +
          '<button class="btn ghost small" data-act="edit">Edit</button></div>';
      }).join('') : '<div class="empty">No products yet.</div>');
    $('addProd').onclick = function () { editProduct(null); };
    el.onclick = function (e) {
      var b = e.target.closest('button[data-act=edit]'); if (!b) return;
      editProduct(D.products.filter(function (p) { return p.id === b.closest('.row-item').dataset.id; })[0]);
    };
  }

  function editProduct(p) {
    p = p ? JSON.parse(JSON.stringify(p)) : { id: '', name: '', description: '', category: '', price: '', images: [], active: true };
    var cats = []; D.products.forEach(function (x) { if (x.category && cats.indexOf(x.category) < 0) cats.push(x.category); });
    openModal(
      '<h2>' + (p.id ? 'Edit product' : 'Add product') + '</h2>' +
      '<form id="pf" novalidate>' +
      '<label class="field"><span>Name</span><input type="text" id="p_name" value="' + esc(p.name) + '"></label>' +
      '<div class="two"><label class="field"><span>Price (₹)</span><input type="number" min="0" step="0.01" inputmode="decimal" id="p_price" value="' + esc(p.price) + '"></label>' +
      '<label class="field"><span>Category</span><input type="text" id="p_cat" list="catList" value="' + esc(p.category) + '"><datalist id="catList">' +
        cats.map(function (c) { return '<option value="' + esc(c) + '">'; }).join('') + '</datalist></label></div>' +
      '<label class="field"><span>Description</span><textarea id="p_desc">' + esc(p.description) + '</textarea></label>' +
      '<div class="field"><span style="font-weight:600">Photos</span> <span class="hint">(the first photo shows in the shop grid)</span>' +
        '<div class="photos" id="photos"></div>' +
        '<label class="btn ghost small" style="margin-right:8px">📷 Upload photos<input type="file" id="p_files" accept="image/*" multiple hidden></label>' +
        '<span id="upStatus" class="muted small"></span>' +
        '<div style="display:flex;gap:8px;margin-top:10px"><input type="url" id="p_url" placeholder="…or paste a photo link (https://…)"><button type="button" class="btn ghost small" id="addUrl">Add</button></div>' +
      '</div>' +
      '<label class="check"><input type="checkbox" id="p_active"' + (p.active ? ' checked' : '') + '> Show in shop</label>' +
      '<div id="perr" class="notice error hidden"></div>' +
      '<div class="btn-row"><button type="button" class="btn ghost" data-close>Cancel</button><button class="btn" id="psave" type="submit">Save product</button></div>' +
      '</form>');

    function drawPhotos() {
      $('photos').innerHTML = p.images.map(function (u, i) {
        return '<div class="photo">' + (i === 0 ? '<span class="first">Main</span>' : '') + '<img src="' + esc(Store.imgUrl(u, 300)) + '" alt="">' +
          '<div class="acts"><button type="button" data-mv="-1" data-i="' + i + '" title="Move left">‹</button>' +
          '<button type="button" data-rm="' + i + '" title="Remove">✕</button>' +
          '<button type="button" data-mv="1" data-i="' + i + '" title="Move right">›</button></div></div>';
      }).join('') || '<span class="muted small">No photos yet.</span>';
    }
    drawPhotos();
    $('photos').onclick = function (e) {
      var b = e.target.closest('button'); if (!b) return;
      if (b.dataset.rm != null) p.images.splice(+b.dataset.rm, 1);
      if (b.dataset.mv != null) {
        var i = +b.dataset.i, j = i + +b.dataset.mv;
        if (j >= 0 && j < p.images.length) { var t = p.images[i]; p.images[i] = p.images[j]; p.images[j] = t; }
      }
      drawPhotos();
    };
    $('addUrl').onclick = function () {
      var u = $('p_url').value.trim();
      if (!/^https:\/\//.test(u)) return Store.toast('Please paste a link that starts with https://', true);
      p.images.push(u); $('p_url').value = ''; drawPhotos();
    };
    $('p_files').onchange = async function (e) {
      var files = Array.prototype.slice.call(e.target.files);
      for (var i = 0; i < files.length; i++) {
        $('upStatus').textContent = 'Uploading ' + (i + 1) + ' of ' + files.length + '…';
        try {
          var img = await shrink(files[i]);
          var res = await call('uploadImage', { fileName: files[i].name, mimeType: img.mime, data: img.data });
          p.images.push(res.url); drawPhotos();
        } catch (err) { Store.toast(err.message, true); }
      }
      $('upStatus').textContent = files.length ? 'Done ✓' : '';
      e.target.value = '';
    };
    $('pf').onsubmit = async function (e) {
      e.preventDefault();
      p.name = $('p_name').value.trim(); p.price = $('p_price').value; p.category = $('p_cat').value.trim();
      p.description = $('p_desc').value.trim(); p.active = $('p_active').checked;
      var err = !p.name ? 'Please enter a name.' : (p.price === '' || Number(p.price) < 0) ? 'Please enter a price.' : '';
      if (err) { $('perr').textContent = err; $('perr').classList.remove('hidden'); return; }
      $('psave').disabled = true; $('psave').textContent = 'Saving…';
      try { await call('saveProduct', { product: p }); closeModal(); Store.toast('Product saved ✓'); await loadAll(); }
      catch (ex) { $('perr').textContent = ex.message; $('perr').classList.remove('hidden'); $('psave').disabled = false; $('psave').textContent = 'Save product'; }
    };
  }

  /* Resize big photos to max 2000px (still HD) so uploads are quick */
  function shrink(file) {
    return new Promise(function (resolve, reject) {
      var reader = new FileReader();
      reader.onerror = function () { reject(new Error('Could not read ' + file.name)); };
      reader.onload = function () {
        var dataUrl = reader.result;
        if (!/^image\/(jpeg|png|webp)$/.test(file.type)) return resolve({ mime: file.type, data: dataUrl.split(',')[1] });
        var img = new Image();
        img.onload = function () {
          var max = 2000, w = img.width, h = img.height, k = Math.min(1, max / Math.max(w, h));
          var c = document.createElement('canvas'); c.width = Math.round(w * k); c.height = Math.round(h * k);
          var ctx = c.getContext('2d'); ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height); ctx.drawImage(img, 0, 0, c.width, c.height);
          var out = c.toDataURL('image/jpeg', 0.88);
          resolve({ mime: 'image/jpeg', data: out.split(',')[1] });
        };
        img.onerror = function () { reject(new Error('Could not open ' + file.name)); };
        img.src = dataUrl;
      };
      reader.readAsDataURL(file);
    });
  }

  // ---------- Pickup points ----------
  var POC_FIELDS = [
    ['name', 'Name', 'text'], ['contact', 'Contact person', 'text'], ['phone1', 'Phone 1', 'tel'], ['phone2', 'Phone 2 (optional)', 'tel'],
    ['address', 'Address', 'text'], ['area', 'Area', 'text'], ['city', 'City', 'text'], ['pincode', 'Pincode', 'text'],
    ['hours', 'Pickup hours (e.g. Sat & Sun, 10 am – 1 pm)', 'text'], ['mapsLink', 'Google Maps link (optional)', 'url']
  ];
  function renderPocs() {
    var el = $('tab-pocs');
    el.innerHTML = '<div class="toolbar"><button class="btn" id="addPoc">+ Add pickup point</button></div>' +
      (D.pocs.length ? D.pocs.map(function (p) {
        return '<div class="row-item" data-id="' + esc(p.id) + '"><div class="grow"><div class="title">' + esc(p.name) +
          (p.active ? '' : ' <span class="pill hiddenP">Hidden</span>') + '</div>' +
          '<div class="muted small">' + esc([p.address, p.area, p.city, p.pincode].filter(Boolean).join(', ')) + '</div>' +
          '<div class="small">' + esc(p.contact) + ' · ' + esc([p.phone1, p.phone2].filter(Boolean).join(' / ')) + ' · ' + esc(p.hours) + '</div></div>' +
          '<button class="btn ghost small" data-act="edit">Edit</button></div>';
      }).join('') : '<div class="empty">No pickup points yet.</div>');
    $('addPoc').onclick = function () { editPoc(null); };
    el.onclick = function (e) {
      var b = e.target.closest('button[data-act=edit]'); if (!b) return;
      editPoc(D.pocs.filter(function (p) { return p.id === b.closest('.row-item').dataset.id; })[0]);
    };
  }

  function editPoc(p) {
    p = p ? Object.assign({}, p) : { id: '', active: true };
    openModal('<h2>' + (p.id ? 'Edit pickup point' : 'Add pickup point') + '</h2><form id="cf" novalidate><div class="two">' +
      POC_FIELDS.map(function (f) {
        return '<label class="field"' + (f[0] === 'address' || f[0] === 'mapsLink' ? ' style="grid-column:1/-1"' : '') + '><span>' + esc(f[1]) + '</span>' +
          '<input type="' + f[2] + '" id="c_' + f[0] + '" value="' + esc(p[f[0]] || '') + '"></label>';
      }).join('') + '</div>' +
      '<label class="check"><input type="checkbox" id="c_active"' + (p.active ? ' checked' : '') + '> Show to buyers</label>' +
      '<div id="cerr" class="notice error hidden"></div>' +
      '<div class="btn-row"><button type="button" class="btn ghost" data-close>Cancel</button><button class="btn" id="csave" type="submit">Save pickup point</button></div></form>');
    $('cf').onsubmit = async function (e) {
      e.preventDefault();
      POC_FIELDS.forEach(function (f) { p[f[0]] = $('c_' + f[0]).value.trim(); });
      p.active = $('c_active').checked;
      if (!p.name) { $('cerr').textContent = 'Please enter a name.'; $('cerr').classList.remove('hidden'); return; }
      if (p.mapsLink && !/^https:\/\//.test(p.mapsLink)) { $('cerr').textContent = 'The Google Maps link must start with https://'; $('cerr').classList.remove('hidden'); return; }
      $('csave').disabled = true; $('csave').textContent = 'Saving…';
      try { await call('savePoc', { poc: p }); closeModal(); Store.toast('Pickup point saved ✓'); await loadAll(); }
      catch (ex) { $('cerr').textContent = ex.message; $('cerr').classList.remove('hidden'); $('csave').disabled = false; $('csave').textContent = 'Save pickup point'; }
    };
  }

  // ---------- Settings ----------
  var SETTING_LABELS = {
    storeName: 'Store name', tagline: 'Tagline', aboutText: 'About text', businessName: 'Business name (UPI payee name)',
    upiId: 'UPI ID', upiQrImage: 'UPI QR code picture (path or https link)', cashOnPickup: 'Allow paying at the pickup point (Yes or No)', upiPayment: 'Allow online UPI payment (Yes or No)', ownerEmail: 'Owner email (new-order alerts)',
    contactPhone: 'Help phone number (optional)', logoUrl: 'Logo link (optional)', primaryColor: 'Main colour',
    accentColor: 'Accent colour', darkColor: 'Text colour', backgroundColor: 'Background colour',
    lowStockLevel: 'Low stock level', orderPrefix: 'Order number prefix', footerText: 'Footer text'
  };
  function renderSettings() {
    var info = {}; (D.settingsInfo || []).forEach(function (i) { info[i.key] = i.notes; });
    var keys = Object.keys(SETTING_LABELS);
    Object.keys(D.settings).forEach(function (k) { if (keys.indexOf(k) < 0) keys.push(k); });
    $('tab-settings').innerHTML = '<form class="card" id="sf" novalidate><p class="muted">Changes show in the shop as soon as you save (buyers may need to refresh).</p>' +
      keys.map(function (k) {
        var v = D.settings[k] == null ? '' : D.settings[k];
        var label = '<span>' + esc(SETTING_LABELS[k] || k) + (info[k] ? ' <span class="hint">– ' + esc(info[k]) + '</span>' : '') + '</span>';
        if (/Color$/.test(k)) return '<label class="field">' + label + '<div class="color-field"><input type="color" data-for="' + k + '" value="' + esc(/^#[0-9a-f]{6}$/i.test(v) ? v : '#000000') + '">' +
          '<input type="text" data-key="' + k + '" value="' + esc(v) + '"></div></label>';
        if (k === 'aboutText') return '<label class="field">' + label + '<textarea data-key="' + k + '">' + esc(v) + '</textarea></label>';
        return '<label class="field">' + label + '<input type="' + (k === 'ownerEmail' ? 'email' : k === 'lowStockLevel' ? 'number' : 'text') + '" data-key="' + k + '" value="' + esc(v) + '"></label>';
      }).join('') +
      '<button class="btn block" id="ssave" type="submit">Save settings</button></form>';
    var f = $('sf');
    f.querySelectorAll('input[type=color]').forEach(function (c) {
      c.addEventListener('input', function () {
        f.querySelector('[data-key=' + c.dataset.for + ']').value = c.value.toUpperCase();
        var tmp = {}; tmp[c.dataset.for] = c.value; Store.applyTheme(tmp);
      });
    });
    f.onsubmit = async function (e) {
      e.preventDefault();
      var out = {};
      f.querySelectorAll('[data-key]').forEach(function (i) { out[i.dataset.key] = i.value.trim(); });
      $('ssave').disabled = true; $('ssave').textContent = 'Saving…';
      try { await call('saveSettings', { settings: out }); Store.toast('Settings saved ✓'); await loadAll(); }
      catch (ex) { Store.toast(ex.message, true); }
      $('ssave').disabled = false; $('ssave').textContent = 'Save settings';
    };
  }

  // ---------- modal helpers ----------
  function openModal(html) {
    var m = $('modal');
    m.innerHTML = '<div class="sheet"><button class="close-x" data-close aria-label="Close">×</button><div class="body">' + html + '</div></div>';
    m.classList.remove('hidden'); document.body.style.overflow = 'hidden';
    m.onclick = function (e) { if (e.target === m || e.target.closest('[data-close]')) closeModal(); };
  }
  function closeModal() { $('modal').classList.add('hidden'); $('modal').innerHTML = ''; document.body.style.overflow = ''; }
  function confirmBox(title, text, yesLabel, onYes) {
    openModal('<h2>' + esc(title) + '</h2><p>' + esc(text) + '</p><div class="btn-row"><button class="btn ghost" data-close>No, go back</button><button class="btn danger" id="yesBtn">' + esc(yesLabel) + '</button></div>');
    $('yesBtn').onclick = function () { closeModal(); onYes(); };
  }

  // auto login if the password is remembered for this browser tab
  if (pw) loadAll().catch(function () {});
})();
