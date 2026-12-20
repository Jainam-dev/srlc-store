/*
 * DEMO MODE: a pretend backend that keeps sample data in this browser only.
 * It is used automatically while apiUrl in config.js is empty.
 * Admin password in demo mode: demo
 */
(function () {
  var KEY = 'storeDemoDB_v1';

  function seed() {
    var c = window.STORE_CONFIG || {};
    return {
      seq: 1000,
      settings: {
        storeName: c.storeName, tagline: c.tagline, businessName: c.businessName, upiId: c.upiId,
        upiQrImage: c.upiQrImage, cashOnPickup: 'Yes', upiPayment: 'No', ownerEmail: 'owner@example.com', contactPhone: c.contactPhone || '',
        logoUrl: c.logoUrl || '', primaryColor: c.primaryColor, accentColor: c.accentColor, darkColor: c.darkColor,
        backgroundColor: c.backgroundColor, lowStockLevel: '5', orderPrefix: 'SRLC', footerText: c.footerText,
        aboutText: 'Shrimad Rajchandra Educational Care has come up with an educational aids distribution drive providing excellent quality books, school bags, writing pads and more of the reputed Classmate brand at highly subsidised rates. The books are eco friendly: no trees or environment were harmed in making them. Ghatkopar Youth Group, a group of motivated spiritual youngsters, conducts this drive to promote high quality education under the banner of Shrimad Rajchandra Educational Care.'
      },
      products: [
        { id: 'P101', name: 'Classmate Long Notebook – 172 pages', description: 'Single-line ruled long book, 172 pages. Smooth, bright paper that is easy on the eyes. Eco friendly.', category: 'Notebooks', price: 45, images: ['images/sample/notebook-1.svg', 'images/sample/notebook-2.svg'], active: true },
        { id: 'P102', name: 'Classmate School Bag', description: 'Sturdy school bag with two big compartments, padded straps and a water bottle pocket.', category: 'Bags', price: 499, images: ['images/sample/bag-1.svg', 'images/sample/bag-2.svg'], active: true },
        { id: 'P103', name: 'Classmate Writing Pad – A4, 100 sheets', description: 'A4 ruled writing pad with tear-off sheets. Great for exams and homework.', category: 'Writing pads', price: 60, images: ['images/sample/pad-1.svg', 'images/sample/pad-2.svg'], active: true },
        { id: 'P104', name: 'Classmate Notebook Combo – pack of 6', description: 'Six long notebooks in one pack. Covers a full term for one subject set.', category: 'Notebooks', price: 249, images: ['images/sample/combo-1.svg', 'images/sample/combo-2.svg'], active: true }
      ],
      pocs: [
        { id: 'POC1', name: 'Ghatkopar East (sample)', contact: 'Sample Contact', phone1: '9800000001', phone2: '9800000002', address: 'Sample address – please replace', area: 'Ghatkopar East', city: 'Mumbai', pincode: '400077', mapsLink: 'https://www.google.com/maps/search/?api=1&query=Ghatkopar+East+Mumbai', hours: 'Sat & Sun, 10 am – 1 pm', active: true },
        { id: 'POC2', name: 'Ghatkopar West (sample)', contact: 'Sample Contact', phone1: '9800000003', phone2: '', address: 'Sample address – please replace', area: 'Ghatkopar West', city: 'Mumbai', pincode: '400086', mapsLink: 'https://www.google.com/maps/search/?api=1&query=Ghatkopar+West+Mumbai', hours: 'Daily, 6 pm – 8 pm', active: true }
      ],
      stock: [
        { pocId: 'POC1', productId: 'P101', qty: 50 }, { pocId: 'POC1', productId: 'P102', qty: 10 },
        { pocId: 'POC1', productId: 'P103', qty: 40 }, { pocId: 'POC1', productId: 'P104', qty: 15 },
        { pocId: 'POC2', productId: 'P101', qty: 30 }, { pocId: 'POC2', productId: 'P102', qty: 3 },
        { pocId: 'POC2', productId: 'P103', qty: 20 }, { pocId: 'POC2', productId: 'P104', qty: 0 }
      ],
      orders: []
    };
  }

  function load() { try { return JSON.parse(localStorage.getItem(KEY)) || seed(); } catch (e) { return seed(); } }
  function save(db) { localStorage.setItem(KEY, JSON.stringify(db)); }
  function fail(m) { throw new Error(m); }
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function dayStr(d) { return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
  function stockRow(db, pocId, pid) { return db.stock.filter(function (s) { return s.pocId === pocId && s.productId === pid; })[0]; }

  var actions = {
    init: function (db) {
      var st = {};
      db.stock.forEach(function (s) { (st[s.pocId] = st[s.pocId] || {})[s.productId] = s.qty; });
      var settings = Object.assign({}, db.settings); delete settings.ownerEmail;
      return { settings: settings, products: db.products.filter(function (p) { return p.active; }),
        pocs: db.pocs.filter(function (p) { return p.active; }), stock: st };
    },
    placeOrder: function (db, r) {
      var cash = r.paymentMethod !== 'UPI';
      if (!cash && !/^\d{12}$/.test(String(r.utr || ''))) fail('The UPI transaction ID must be exactly 12 digits.');
      if (!cash && db.orders.some(function (o) { return o.utr === r.utr; })) fail('This UPI transaction ID has already been used for another order. Please check the 12-digit ID in your UPI app.');
      var poc = db.pocs.filter(function (p) { return p.id === r.pocId; })[0];
      if (!poc) fail('This pickup point is no longer available.');
      var lines = [], total = 0, short = [];
      r.items.forEach(function (it) {
        var p = db.products.filter(function (x) { return x.id === it.id; })[0];
        var row = stockRow(db, r.pocId, it.id);
        if (!row || row.qty < it.qty) short.push(p.name);
        total += p.price * it.qty;
        lines.push({ id: p.id, name: p.name, qty: it.qty, price: p.price });
      });
      if (short.length) fail('Not enough stock at ' + poc.name + ': ' + short.join(', '));
      if (Math.abs(total - r.total) > 0.001) fail('Prices were updated. The correct total is ₹' + total);
      lines.forEach(function (l) { stockRow(db, r.pocId, l.id).qty -= l.qty; });
      db.seq++;
      var now = new Date();
      var o = { id: (db.settings.orderPrefix || 'SRLC') + '-' + db.seq, name: r.name, email: r.email, phone: r.phone,
        pocName: poc.name, pocId: poc.id, items: lines.map(function (l) { return l.name + ' × ' + l.qty; }).join(', '),
        total: total, utr: cash ? '' : r.utr, status: 'Pending', lines: lines, paymentMethod: cash ? 'Cash' : 'UPI',
        dateText: now.toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' }),
        day: dayStr(now), month: dayStr(now).slice(0, 7) };
      db.orders.push(o);
      return { orderId: o.id, total: total, emailed: false };
    },
    login: function () { return {}; },
    adminData: function (db) {
      var now = new Date();
      return { settings: db.settings, products: db.products, pocs: db.pocs, stock: db.stock,
        orders: db.orders.slice().reverse(), today: dayStr(now), thisMonth: dayStr(now).slice(0, 7),
        settingsInfo: Object.keys(db.settings).map(function (k) { return { key: k, notes: '' }; }) };
    },
    saveProduct: function (db, r) {
      var p = Object.assign({}, r.product, { price: Number(r.product.price) });
      if (!p.name) fail('Please enter a product name.');
      if (!p.id) { p.id = 'P' + (101 + db.products.length); db.products.push(p); }
      else db.products = db.products.map(function (x) { return x.id === p.id ? p : x; });
      return { product: p };
    },
    uploadImage: function (db, r) { return { url: 'data:' + r.mimeType + ';base64,' + r.data }; },
    savePoc: function (db, r) {
      var p = Object.assign({}, r.poc);
      if (!p.name) fail('Please enter a name for the pickup point.');
      if (!p.id) { p.id = 'POC' + (db.pocs.length + 1); db.pocs.push(p); }
      else db.pocs = db.pocs.map(function (x) { return x.id === p.id ? p : x; });
      return { poc: p };
    },
    setStock: function (db, r) {
      var row = stockRow(db, r.pocId, r.productId), q = parseInt(r.qty, 10);
      if (isNaN(q) || q < 0) fail('Please enter a number from 0 upwards.');
      if (row) row.qty = q; else db.stock.push({ pocId: r.pocId, productId: r.productId, qty: q });
      return { qty: q };
    },
    setOrderStatus: function (db, r) {
      var o = db.orders.filter(function (x) { return x.id === r.orderId; })[0];
      if (!o) fail('Order not found.');
      if (o.status === 'Cancelled' && r.status !== 'Cancelled') fail('This order was cancelled, so it cannot be changed.');
      if (r.status === 'Cancelled' && o.status !== 'Cancelled') {
        o.lines.forEach(function (l) {
          var row = stockRow(db, o.pocId, l.id);
          if (row) row.qty += l.qty; else db.stock.push({ pocId: o.pocId, productId: l.id, qty: l.qty });
        });
      }
      o.status = r.status;
      return { order: o };
    },
    saveSettings: function (db, r) { Object.assign(db.settings, r.settings); return { settings: db.settings }; }
  };

  window.DemoAPI = {
    call: function (req) {
      return new Promise(function (resolve, reject) {
        setTimeout(function () {
          try {
            var db = load();
            if (req.action !== 'init' && req.action !== 'placeOrder' && req.password !== 'demo') fail('Wrong password. (In demo mode the password is: demo)');
            var fn = actions[req.action]; if (!fn) fail('Unknown action');
            var out = fn(db, req);
            save(db);
            resolve(Object.assign({ ok: true }, JSON.parse(JSON.stringify(out))));
          } catch (e) { reject(e); }
        }, 250);
      });
    },
    reset: function () { localStorage.removeItem(KEY); }
  };
})();
