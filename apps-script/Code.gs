/**
 * SRLC Education Drive – store backend (Google Apps Script)
 * ---------------------------------------------------------
 * The Google Sheet this script is attached to is the database.
 * Sheets: Products, POCs, Stock, Orders, Settings.
 *
 * First time:  choose "setup" in the toolbar and press Run.
 * Then:        Deploy > New deployment > Web app
 *              (Execute as: Me, Who has access: Anyone).
 *
 * Admin password: Project Settings > Script Properties > ADMIN_PASSWORD
 */

// Optional: the ID of your Google Sheet (the long code in its link between /d/ and /edit).
// Leave it empty if this script was opened from the Sheet (Extensions > Apps Script).
var SPREADSHEET_ID = '';
function ss_() { return SPREADSHEET_ID ? SpreadsheetApp.openById(SPREADSHEET_ID) : SpreadsheetApp.getActiveSpreadsheet(); }

// ----- Sheet layout (header names must stay as they are) -----
var SHEETS = {
  Products: ['Product ID', 'Name', 'Description', 'Category', 'Price (₹)', 'Image URLs', 'Active'],
  POCs: ['POC ID', 'Name', 'Contact Person', 'Phone 1', 'Phone 2', 'Address', 'Area', 'City', 'Pincode',
         'Google Maps link', 'Pickup Hours', 'Active'],
  Stock: ['POC ID', 'Product ID', 'Qty'],
  Orders: ['Order ID', 'Date', 'Buyer Name', 'Email', 'Phone', 'POC Name', 'Items', 'Total',
           'UPI Transaction ID', 'Status', 'POC ID', 'Items Data', 'Payment Method'],
  Settings: ['Key', 'Value', 'What it is']
};
var KEYS = {
  Products: ['id', 'name', 'description', 'category', 'price', 'images', 'active'],
  POCs: ['id', 'name', 'contact', 'phone1', 'phone2', 'address', 'area', 'city', 'pincode', 'mapsLink', 'hours', 'active'],
  Stock: ['pocId', 'productId', 'qty'],
  Orders: ['id', 'date', 'name', 'email', 'phone', 'pocName', 'items', 'total', 'utr', 'status', 'pocId', 'itemsData', 'paymentMethod'],
  Settings: ['key', 'value', 'notes']
};
var STATUSES = ['Pending', 'Confirmed', 'Collected', 'Cancelled'];

// ----- Store settings (edit them in admin.html > Settings, or in the Settings sheet) -----
var DEFAULT_SETTINGS = [
  ['storeName', 'SRLC Education Drive', 'Shop name shown at the top of every page and in emails'],
  ['tagline', 'Classmate notebooks, school bags and writing pads at subsidised rates', 'Short line under the shop name'],
  ['aboutText', 'Shrimad Rajchandra Educational Care has come up with an educational aids distribution drive providing excellent quality books, school bags, writing pads and more of the reputed Classmate brand at highly subsidised rates. The books are eco friendly: no trees or environment were harmed in making them. Ghatkopar Youth Group, a group of motivated spiritual youngsters, conducts this drive to promote high quality education under the banner of Shrimad Rajchandra Educational Care.', 'About text on the shop page'],
  ['businessName', 'Shrimad Rajchandra Educational Care', 'Name shown on the payment screen (UPI payee name)'],
  ['upiId', 'jainam0701@okhdfcbank', 'UPI ID buyers pay to'],
  ['upiQrImage', 'images/upi-qr.png', 'Path or link to your UPI QR code picture'],
  ['cashOnPickup', 'Yes', 'Let buyers pay at the pickup point when they collect (Yes or No)'],
  ['upiPayment', 'No', 'Also let buyers pay online by UPI before pickup (Yes or No)'],
  ['ownerEmail', '', 'Gets an email for every new order (never shown to buyers)'],
  ['contactPhone', '', 'Help phone number shown to buyers (optional)'],
  ['logoUrl', '', 'Link to a logo picture (optional)'],
  ['primaryColor', '#8E4D0E', 'Main colour (buttons, header)'],
  ['accentColor', '#C66A10', 'Accent colour (prices, highlights)'],
  ['darkColor', '#443221', 'Text and dark areas'],
  ['backgroundColor', '#EFEDE7', 'Page background'],
  ['lowStockLevel', '5', 'Stock at or below this number shows in red'],
  ['orderPrefix', 'SRLC', 'Start of every order number, e.g. SRLC-1001'],
  ['footerText', 'Organised by Ghatkopar Youth Group under the banner of Shrimad Rajchandra Educational Care', 'Small text at the bottom of the shop']
];
var PRIVATE_SETTINGS = ['ownerEmail'];

// =====================================================================
// Web app entry points
// =====================================================================
function doGet(e) {
  var action = (e && e.parameter && e.parameter.action) || 'init';
  try {
    if (action === 'init') return json_(publicInit_());
    return json_({ ok: true, message: 'Store API is running' });
  } catch (err) {
    return json_({ ok: false, error: err.message || String(err) });
  }
}

function doPost(e) {
  var req;
  try { req = JSON.parse(e.postData.contents); } catch (err) { return json_({ ok: false, error: 'Bad request' }); }
  try {
    var a = req.action;
    if (a === 'init') return json_(publicInit_());
    if (a === 'placeOrder') return json_(placeOrder_(req));
    if (ADMIN_ACTIONS[a]) {
      checkPassword_(req.password);
      return json_(ADMIN_ACTIONS[a](req));
    }
    return json_({ ok: false, error: 'Unknown action' });
  } catch (err) {
    return json_({ ok: false, error: err.message || String(err) });
  }
}

var ADMIN_ACTIONS = {
  login: function () { return { ok: true }; },
  adminData: adminData_,
  saveProduct: saveProduct_,
  uploadImage: uploadImage_,
  savePoc: savePoc_,
  setStock: setStock_,
  setOrderStatus: setOrderStatus_,
  saveSettings: saveSettings_
};

// =====================================================================
// Public: shop data
// =====================================================================
function publicInit_() {
  var settings = getSettings_();
  PRIVATE_SETTINGS.forEach(function (k) { delete settings[k]; });
  var products = readTable_('Products').rows.filter(function (p) { return isTrue_(p.active) && p.id; })
    .map(productOut_);
  var pocs = readTable_('POCs').rows.filter(function (p) { return isTrue_(p.active) && p.id; }).map(pocOut_);
  var stock = {};
  readTable_('Stock').rows.forEach(function (s) {
    var poc = String(s.pocId), pid = String(s.productId);
    if (!poc || !pid) return;
    stock[poc] = stock[poc] || {};
    stock[poc][pid] = toInt_(s.qty);
  });
  return { ok: true, settings: settings, products: products, pocs: pocs, stock: stock };
}

// =====================================================================
// Public: place an order
// =====================================================================
function placeOrder_(req) {
  var name = clean_(req.name, 80);
  var email = clean_(req.email, 120).toLowerCase();
  var phone = String(req.phone || '').replace(/\D/g, '');
  if (phone.length === 12 && phone.indexOf('91') === 0) phone = phone.slice(2);
  if (phone.length === 11 && phone.charAt(0) === '0') phone = phone.slice(1);
  var method = req.paymentMethod === 'UPI' ? 'UPI' : 'Cash';
  var utr = method === 'Cash' ? '' : String(req.utr || '').replace(/\s/g, '');
  var pocId = String(req.pocId || '');

  if (name.length < 2) fail_('Please enter your name.');
  if (!/^[a-z0-9._%+'-]+@[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z]{2,}$/.test(email) || /\.\./.test(email)) fail_('Please enter a valid email address.');
  if (/@(gmial|gmal|gamil|gmai|gnail|gmaill)\.com$|@gmail\.(co|con|cm)$/.test(email)) fail_('Please check your email address. Did you mean @gmail.com?');
  if (!/^[6-9]\d{9}$/.test(phone)) fail_('Please enter a valid 10-digit mobile number.');
  if (/^(\d)\1{9}$/.test(phone) || phone === '9876543210') fail_('Please enter your real mobile number.');
  if (method === 'UPI' && !/^\d{12}$/.test(utr)) fail_('The UPI transaction ID must be exactly 12 digits.');

  // Merge and check items
  var wanted = {};
  (req.items || []).forEach(function (it) {
    var id = String(it.id || ''), q = toInt_(it.qty);
    if (id && q > 0) wanted[id] = (wanted[id] || 0) + q;
  });
  var ids = Object.keys(wanted);
  if (!ids.length) fail_('Your cart is empty.');
  if (ids.length > 50) fail_('Too many different items in one order.');
  ids.forEach(function (id) { if (wanted[id] > 999) fail_('Quantity is too large.'); });

  var lock = LockService.getScriptLock();
  if (!lock.tryLock(30000)) fail_('The shop is busy right now. Please tap "Place order" again.');
  var order;
  try {
    var settings = getSettings_();
    if (method === 'Cash' && !isTrue_(settings.cashOnPickup)) fail_('Paying at the pickup point is not available right now. Please pay by UPI.');
    if (method === 'UPI' && !isTrue_(settings.upiPayment) && isTrue_(settings.cashOnPickup)) fail_('Online payment is switched off. Please pay at the pickup point.');
    var products = indexBy_(readTable_('Products').rows, 'id');
    var poc = indexBy_(readTable_('POCs').rows, 'id')[pocId];
    if (!poc || !isTrue_(poc.active)) fail_('This pickup point is no longer available. Please choose another one.');

    var ordersT = readTable_('Orders');
    var reused = utr && ordersT.rows.some(function (o) { return String(o.utr).replace(/\s/g, '') === utr; });
    if (reused) fail_('This UPI transaction ID has already been used for another order. Please check the 12-digit ID in your UPI app.');

    var stockT = readTable_('Stock');
    var stockRows = {};
    stockT.rows.forEach(function (s) { if (String(s.pocId) === pocId) stockRows[String(s.productId)] = s; });

    var lines = [], total = 0, short = [];
    ids.forEach(function (id) {
      var p = products[id];
      if (!p || !isTrue_(p.active)) fail_('An item in your cart is no longer sold. Please go back to your cart.');
      var have = stockRows[id] ? toInt_(stockRows[id].qty) : 0;
      if (have < wanted[id]) short.push(p.name + ' (only ' + have + ' left here)');
      var price = toNum_(p.price);
      total += price * wanted[id];
      lines.push({ id: id, name: String(p.name), qty: wanted[id], price: price });
    });
    if (short.length) fail_('Not enough stock at ' + poc.name + ': ' + short.join(', ') + '. Please change your cart or choose another pickup point.');
    total = Math.round(total * 100) / 100;
    if (req.total !== undefined && Math.abs(toNum_(req.total) - total) > 0.001) {
      fail_('Prices were updated while you were shopping. The correct total is ₹' + total +
            '. Please go back to your cart. If you have already paid a different amount, please contact the store.');
    }

    // Reduce stock
    lines.forEach(function (l) {
      var row = stockRows[l.id];
      stockT.sheet.getRange(row._row, stockT.col.qty).setValue(toInt_(row.qty) - l.qty);
    });

    var now = new Date();
    order = {
      id: nextOrderId_(settings.orderPrefix || 'ORD'),
      date: now,
      name: safeCell_(name),
      email: safeCell_(email),
      phone: phone,
      pocName: String(poc.name),
      items: lines.map(function (l) { return l.name + ' × ' + l.qty; }).join(', '),
      total: total,
      utr: utr,
      status: 'Pending',
      pocId: pocId,
      itemsData: JSON.stringify(lines),
      paymentMethod: method
    };
    appendRow_(ordersT, order);
    SpreadsheetApp.flush();
  } finally {
    lock.releaseLock();
  }

  var emailed = true;
  try {
    var s = getSettings_();
    sendOrderEmailToBuyer_(order, lines, poc, s);
    sendOrderEmailToOwner_(order, lines, poc, s);
  } catch (err) {
    emailed = false;
    console.error('Email failed: ' + err);
  }
  return { ok: true, orderId: order.id, total: order.total, paymentMethod: method, emailed: emailed };
}

function nextOrderId_(prefix) {
  var props = PropertiesService.getScriptProperties();
  var n = parseInt(props.getProperty('ORDER_SEQ') || '1000', 10) + 1;
  props.setProperty('ORDER_SEQ', String(n));
  return String(prefix).replace(/[^A-Za-z0-9]/g, '') + '-' + n;
}

// =====================================================================
// Admin
// =====================================================================
function checkPassword_(pw) {
  var real = PropertiesService.getScriptProperties().getProperty('ADMIN_PASSWORD');
  if (!real) fail_('The admin password is not set yet. In Apps Script open Project Settings > Script Properties and add ADMIN_PASSWORD.');
  if (String(pw || '') !== real) { Utilities.sleep(1500); fail_('Wrong password.'); }
}

function adminData_() {
  var tz = Session.getScriptTimeZone();
  var now = new Date();
  return {
    ok: true,
    settings: getSettings_(),
    settingsInfo: DEFAULT_SETTINGS.map(function (d) { return { key: d[0], notes: d[2] }; }),
    products: readTable_('Products').rows.filter(function (p) { return p.id; }).map(productOut_),
    pocs: readTable_('POCs').rows.filter(function (p) { return p.id; }).map(pocOut_),
    stock: readTable_('Stock').rows.filter(function (s) { return s.pocId && s.productId; })
      .map(function (s) { return { pocId: String(s.pocId), productId: String(s.productId), qty: toInt_(s.qty) }; }),
    orders: readTable_('Orders').rows.filter(function (o) { return o.id; }).map(orderOut_).reverse(),
    today: Utilities.formatDate(now, tz, 'yyyy-MM-dd'),
    thisMonth: Utilities.formatDate(now, tz, 'yyyy-MM')
  };
}

function saveProduct_(req) {
  var p = req.product || {};
  var name = clean_(p.name, 120);
  if (!name) fail_('Please enter a product name.');
  var price = toNum_(p.price);
  if (!(price >= 0)) fail_('Please enter a valid price.');
  var images = (p.images || []).map(function (u) { return String(u).trim(); }).filter(String);
  var obj = {
    id: p.id ? String(p.id) : '',
    name: safeCell_(name),
    description: safeCell_(clean_(p.description, 2000)),
    category: safeCell_(clean_(p.category, 60)),
    price: price,
    images: images.join('\n'),
    active: p.active !== false
  };
  return withLock_(function () {
    var t = readTable_('Products');
    if (!obj.id) obj.id = nextId_(t.rows, 'P', 101);
    upsert_(t, obj);
    return { ok: true, product: productOut_(obj) };
  });
}

function savePoc_(req) {
  var p = req.poc || {};
  var name = clean_(p.name, 120);
  if (!name) fail_('Please enter a name for the pickup point.');
  var obj = { id: p.id ? String(p.id) : '', active: p.active !== false };
  ['contact', 'phone1', 'phone2', 'address', 'area', 'city', 'pincode', 'mapsLink', 'hours'].forEach(function (k) {
    obj[k] = safeCell_(clean_(p[k], 500));
  });
  obj.name = safeCell_(name);
  return withLock_(function () {
    var t = readTable_('POCs');
    if (!obj.id) obj.id = nextId_(t.rows, 'POC', 1);
    upsert_(t, obj);
    return { ok: true, poc: pocOut_(obj) };
  });
}

function setStock_(req) {
  var pocId = String(req.pocId || ''), productId = String(req.productId || '');
  var qty = toInt_(req.qty);
  if (!pocId || !productId) fail_('Missing pickup point or product.');
  if (qty < 0 || qty > 100000) fail_('Please enter a number from 0 upwards.');
  return withLock_(function () {
    var t = readTable_('Stock');
    var row = t.rows.filter(function (s) { return String(s.pocId) === pocId && String(s.productId) === productId; })[0];
    if (row) t.sheet.getRange(row._row, t.col.qty).setValue(qty);
    else appendRow_(t, { pocId: pocId, productId: productId, qty: qty });
    return { ok: true, qty: qty };
  });
}

function setOrderStatus_(req) {
  var id = String(req.orderId || ''), status = String(req.status || '');
  if (STATUSES.indexOf(status) < 0) fail_('Unknown status.');
  var result = withLock_(function () {
    var t = readTable_('Orders');
    var o = t.rows.filter(function (r) { return String(r.id) === id; })[0];
    if (!o) fail_('Order not found.');
    var old = String(o.status || 'Pending');
    if (old === status) return { order: o, changed: false };
    if (old === 'Cancelled') fail_('This order was cancelled, so it cannot be changed.');
    if (status === 'Cancelled') {
      // Put the stock back at the pickup point
      var items = parseItems_(o.itemsData);
      var st = readTable_('Stock');
      items.forEach(function (l) {
        var row = st.rows.filter(function (s) { return String(s.pocId) === String(o.pocId) && String(s.productId) === l.id; })[0];
        if (row) { row.qty = toInt_(row.qty) + l.qty; st.sheet.getRange(row._row, st.col.qty).setValue(row.qty); }
        else appendRow_(st, { pocId: String(o.pocId), productId: l.id, qty: l.qty });
      });
    }
    t.sheet.getRange(o._row, t.col.status).setValue(status);
    o.status = status;
    return { order: o, changed: true, old: old };
  });

  var o = result.order;
  if (result.changed && status === 'Confirmed') {
    try { sendReadyEmail_(o, getSettings_()); } catch (err) { console.error('Email failed: ' + err); }
  }
  return { ok: true, order: orderOut_(o) };
}

function saveSettings_(req) {
  var incoming = req.settings || {};
  return withLock_(function () {
    var t = readTable_('Settings');
    var known = {};
    DEFAULT_SETTINGS.forEach(function (d) { known[d[0]] = d[2]; });
    t.rows.forEach(function (r) { known[r.key] = known[r.key] || r.notes || ''; });
    Object.keys(incoming).forEach(function (k) {
      if (!(k in known)) return;
      var v = safeCell_(clean_(incoming[k], 3000));
      var row = t.rows.filter(function (r) { return r.key === k; })[0];
      if (row) t.sheet.getRange(row._row, t.col.value).setValue(v);
      else appendRow_(t, { key: k, value: v, notes: known[k] });
    });
    return { ok: true, settings: getSettings_() };
  });
}

function uploadImage_(req) {
  var data = String(req.data || '');
  var mime = String(req.mimeType || 'image/jpeg');
  if (!/^image\//.test(mime)) fail_('Please upload a picture file.');
  var bytes = Utilities.base64Decode(data);
  if (bytes.length > 15 * 1024 * 1024) fail_('That picture is too big. Please use one under 15 MB.');
  var blob = Utilities.newBlob(bytes, mime, clean_(req.fileName, 100) || ('photo-' + Date.now() + '.jpg'));
  var file = getUploadFolder_().createFile(blob);
  file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
  return { ok: true, url: 'https://drive.google.com/thumbnail?id=' + file.getId() + '&sz=w2000' };
}

function getUploadFolder_() {
  var props = PropertiesService.getScriptProperties();
  var id = props.getProperty('PHOTO_FOLDER_ID');
  if (id) { try { return DriveApp.getFolderById(id); } catch (e) { /* recreate below */ } }
  var folder = DriveApp.createFolder('Store product photos');
  props.setProperty('PHOTO_FOLDER_ID', folder.getId());
  return folder;
}

// =====================================================================
// Emails
// =====================================================================
function emailShell_(s, inner) {
  var c = s.primaryColor || '#8E4D0E', dark = s.darkColor || '#443221';
  return '<!DOCTYPE html><html><body style="margin:0;padding:0;background:#f4f2ec;">' +
    '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f4f2ec;"><tr><td align="center" style="padding:16px 8px;">' +
    '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff;border-radius:12px;overflow:hidden;font-family:Arial,Helvetica,sans-serif;color:' + dark + ';">' +
    '<tr><td style="background:' + c + ';color:#ffffff;padding:18px 20px;font-size:20px;font-weight:bold;">' + esc_(s.storeName || 'Our store') + '</td></tr>' +
    '<tr><td style="padding:20px;font-size:15px;line-height:1.5;">' + inner + '</td></tr>' +
    '<tr><td style="padding:14px 20px;background:#faf8f3;font-size:12px;color:#7a6a58;">' + esc_(s.footerText || '') + '</td></tr>' +
    '</table></td></tr></table></body></html>';
}

function itemsTable_(lines, total, s) {
  var rows = lines.map(function (l) {
    return '<tr><td style="padding:8px 0;border-bottom:1px solid #eee;">' + esc_(l.name) + '<br><span style="color:#888;font-size:13px;">' +
      l.qty + ' × ' + money_(l.price) + '</span></td><td align="right" style="padding:8px 0;border-bottom:1px solid #eee;white-space:nowrap;">' +
      money_(l.qty * l.price) + '</td></tr>';
  }).join('');
  return '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="font-size:15px;">' + rows +
    '<tr><td style="padding:10px 0;font-weight:bold;font-size:17px;">Total</td><td align="right" style="padding:10px 0;font-weight:bold;font-size:17px;color:' +
    (s.accentColor || '#C66A10') + ';">' + money_(total) + '</td></tr></table>';
}

function pocBlock_(poc) {
  var phones = [poc.phone1, poc.phone2].filter(String).map(function (p) {
    return '<a href="tel:' + esc_(String(p).replace(/[^\d+]/g, '')) + '" style="color:inherit;">' + esc_(p) + '</a>';
  }).join(' / ');
  var addr = [poc.address, poc.area, poc.city, poc.pincode].filter(String).map(esc_).join(', ');
  var maps = poc.mapsLink && /^https:\/\//.test(String(poc.mapsLink)) ? String(poc.mapsLink) :
    'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent([poc.name, poc.address, poc.city, poc.pincode].join(' '));
  return '<div style="background:#faf8f3;border-radius:10px;padding:14px;margin:8px 0;">' +
    '<div style="font-weight:bold;font-size:16px;">' + esc_(poc.name) + '</div>' +
    '<div>' + addr + '</div>' +
    (poc.contact ? '<div>Contact: ' + esc_(poc.contact) + '</div>' : '') +
    (phones ? '<div>Phone: ' + phones + '</div>' : '') +
    (poc.hours ? '<div>Pickup hours: ' + esc_(poc.hours) + '</div>' : '') +
    '<div style="margin-top:10px;"><a href="' + esc_(maps) + '" style="display:inline-block;background:#ffffff;border:2px solid #8E4D0E;color:#8E4D0E;padding:8px 14px;border-radius:8px;text-decoration:none;font-weight:bold;">Get directions</a></div>' +
    '</div>';
}

function sendOrderEmailToBuyer_(order, lines, poc, s) {
  var tz = Session.getScriptTimeZone();
  var inner =
    '<p style="margin:0 0 4px;color:#7a6a58;">Your order number</p>' +
    '<div style="font-size:32px;font-weight:bold;letter-spacing:1px;color:' + (s.primaryColor || '#8E4D0E') + ';">#' + esc_(order.id) + '</div>' +
    '<p style="margin:4px 0 16px;color:#7a6a58;">' + Utilities.formatDate(order.date, tz, 'd MMM yyyy, h:mm a') + '</p>' +
    '<p>Hi ' + esc_(order.name) + ', thank you for your order!</p>' +
    '<h3 style="margin:18px 0 6px;">Items</h3>' + itemsTable_(lines, order.total, s) +
    '<h3 style="margin:18px 0 6px;">Payment</h3>' +
    (order.paymentMethod === 'Cash' ?
      '<div>Payment: <b>Pay at the pickup point</b></div>' +
      '<div>Please pay <b>' + money_(order.total) + '</b> when you collect your order.</div>' :
      '<div>UPI transaction ID: <b>' + esc_(order.utr) + '</b></div>' +
      '<div>Payment status: <b>Waiting for verification</b> (we will email you once it is verified)</div>') +
    '<h3 style="margin:18px 0 6px;">Pick up your order at</h3>' + pocBlock_(poc) +
    '<p style="margin-top:18px;padding:12px;border:2px dashed ' + (s.accentColor || '#C66A10') + ';border-radius:10px;font-weight:bold;text-align:center;">Please show this email when you collect your order.</p>';
  MailApp.sendEmail({
    to: order.email,
    subject: 'Your order #' + order.id + ' – pick up at ' + poc.name,
    htmlBody: emailShell_(s, inner),
    body: 'Order #' + order.id + '\nTotal: ' + money_(order.total) +
          (order.paymentMethod === 'Cash' ? '\nPayment: pay at the pickup point' : '\nUPI transaction ID: ' + order.utr) +
          '\nPick up at: ' + poc.name + ', ' + poc.address + '\nPlease show this email when you collect your order.',
    name: s.storeName || 'Store',
    replyTo: s.ownerEmail || ''
  });
}

function sendOrderEmailToOwner_(order, lines, poc, s) {
  if (!s.ownerEmail) return;
  var inner =
    '<div style="font-size:22px;font-weight:bold;">New order #' + esc_(order.id) + '</div>' +
    '<p><b>Buyer:</b> ' + esc_(order.name) + '<br><b>Phone:</b> ' + esc_(order.phone) + '<br><b>Email:</b> ' + esc_(order.email) + '</p>' +
    '<p><b>Pickup point:</b> ' + esc_(poc.name) + '</p>' +
    itemsTable_(lines, order.total, s) +
    (order.paymentMethod === 'Cash' ?
      '<p><b>Payment:</b> PAY AT PICKUP – collect ' + money_(order.total) + ' when the buyer comes.</p>' :
      '<p><b>UPI transaction ID (UTR):</b> ' + esc_(order.utr) + '</p>' +
      '<p>Check this UTR in your UPI app, then tap <b>Confirm payment</b> on the admin page.</p>');
  MailApp.sendEmail({
    to: s.ownerEmail,
    subject: 'New order #' + order.id + ' – ' + money_(order.total) + (order.paymentMethod === 'Cash' ? ' (pay at pickup)' : '') + ' – ' + poc.name,
    htmlBody: emailShell_(s, inner),
    name: s.storeName || 'Store',
    replyTo: order.email
  });
}

function sendReadyEmail_(o, s) {
  var poc = indexBy_(readTable_('POCs').rows, 'id')[String(o.pocId)] || { name: o.pocName };
  var cash = String(o.paymentMethod) === 'Cash';
  var title = cash ? 'Your order is ready at ' + poc.name : 'Payment verified – your order is ready at ' + poc.name;
  var inner =
    '<div style="font-size:20px;font-weight:bold;">' + esc_(title) + '.</div>' +
    (cash ? '<p>Please pay <b>' + money_(toNum_(o.total)) + '</b> when you collect it.</p>' : '') +
    '<p>Order number: <b style="font-size:18px;">#' + esc_(o.id) + '</b></p>' +
    (poc.address ? pocBlock_(poc) : '') +
    '<p>Please show your order email when you collect your order.</p>';
  MailApp.sendEmail({
    to: String(o.email),
    subject: (cash ? 'Your order #' + o.id + ' is ready at ' : 'Payment verified – your order #' + o.id + ' is ready at ') + poc.name,
    htmlBody: emailShell_(s, inner),
    body: title + '. Order #' + o.id + '.',
    name: s.storeName || 'Store',
    replyTo: s.ownerEmail || ''
  });
}

// =====================================================================
// First-time setup (run once from the Apps Script editor)
// =====================================================================
function setup() {
  var ss = ss_();
  Object.keys(SHEETS).forEach(function (name) {
    var sh = ss.getSheetByName(name) || ss.insertSheet(name);
    if (sh.getLastRow() === 0) {
      sh.getRange(1, 1, 1, SHEETS[name].length).setValues([SHEETS[name]])
        .setFontWeight('bold').setBackground('#8E4D0E').setFontColor('#ffffff');
      sh.setFrozenRows(1);
    }
  });
  // Keep phone numbers, pincodes and UTRs as plain text
  ss.getSheetByName('POCs').getRange('D:E').setNumberFormat('@');
  ss.getSheetByName('POCs').getRange('I:I').setNumberFormat('@');
  ss.getSheetByName('Orders').getRange('E:E').setNumberFormat('@');
  ss.getSheetByName('Orders').getRange('I:I').setNumberFormat('@');
  ss.getSheetByName('Orders').getRange('J2:J').setDataValidation(
    SpreadsheetApp.newDataValidation().requireValueInList(STATUSES, true).build());

  // Settings
  var st = readTable_('Settings');
  var have = {};
  st.rows.forEach(function (r) { have[r.key] = true; });
  DEFAULT_SETTINGS.forEach(function (d) {
    if (!have[d[0]]) appendRow_(st, { key: d[0], value: d[1], notes: d[2] });
  });

  // Sample data (only when the sheets are empty)
  var pt = readTable_('Products');
  if (!pt.rows.length) {
    [
      ['P101', 'Classmate Long Notebook – 172 pages', 'Single-line ruled long book, 172 pages. Smooth, bright paper that is easy on the eyes. Eco friendly.', 'Notebooks', 45, 'images/sample/notebook-1.svg\nimages/sample/notebook-2.svg'],
      ['P102', 'Classmate School Bag', 'Sturdy school bag with two big compartments, padded straps and a water bottle pocket.', 'Bags', 499, 'images/sample/bag-1.svg\nimages/sample/bag-2.svg'],
      ['P103', 'Classmate Writing Pad – A4, 100 sheets', 'A4 ruled writing pad with tear-off sheets. Great for exams and homework.', 'Writing pads', 60, 'images/sample/pad-1.svg\nimages/sample/pad-2.svg'],
      ['P104', 'Classmate Notebook Combo – pack of 6', 'Six long notebooks in one pack. Covers a full term for one subject set.', 'Notebooks', 249, 'images/sample/combo-1.svg\nimages/sample/combo-2.svg']
    ].forEach(function (r) {
      appendRow_(pt, { id: r[0], name: r[1], description: r[2], category: r[3], price: r[4], images: r[5], active: true });
    });
  }
  var ct = readTable_('POCs');
  if (!ct.rows.length) {
    appendRow_(ct, { id: 'POC1', name: 'Ghatkopar East (sample)', contact: 'Sample Contact', phone1: '9800000001', phone2: '9800000002',
      address: 'Sample address – please replace', area: 'Ghatkopar East', city: 'Mumbai', pincode: '400077',
      mapsLink: 'https://www.google.com/maps/search/?api=1&query=Ghatkopar+East+Mumbai', hours: 'Sat & Sun, 10 am – 1 pm', active: true });
    appendRow_(ct, { id: 'POC2', name: 'Ghatkopar West (sample)', contact: 'Sample Contact', phone1: '9800000003', phone2: '',
      address: 'Sample address – please replace', area: 'Ghatkopar West', city: 'Mumbai', pincode: '400086',
      mapsLink: 'https://www.google.com/maps/search/?api=1&query=Ghatkopar+West+Mumbai', hours: 'Daily, 6 pm – 8 pm', active: true });
  }
  var sk = readTable_('Stock');
  if (!sk.rows.length) {
    [['POC1', 'P101', 50], ['POC1', 'P102', 10], ['POC1', 'P103', 40], ['POC1', 'P104', 15],
     ['POC2', 'P101', 30], ['POC2', 'P102', 3], ['POC2', 'P103', 20], ['POC2', 'P104', 0]].forEach(function (r) {
      appendRow_(sk, { pocId: r[0], productId: r[1], qty: r[2] });
    });
  }
  ['Products', 'POCs'].forEach(function (name) {
    var t = readTable_(name);
    var last = t.sheet.getLastRow();
    if (last > 1) t.sheet.getRange(2, t.col.active, last - 1, 1).insertCheckboxes();
  });
  ss.getSheets().forEach(function (sh) { if (sh.getName() === 'Sheet1' && sh.getLastRow() === 0) ss.deleteSheet(sh); });

  getUploadFolder_();
  var pw = PropertiesService.getScriptProperties().getProperty('ADMIN_PASSWORD');
  Logger.log('Setup finished. ' + (pw ? 'Admin password is set.' :
    'NEXT: open Project Settings (gear icon) > Script Properties and add ADMIN_PASSWORD.'));
}

// =====================================================================
// Helpers
// =====================================================================
function readTable_(name) {
  var sh = ss_().getSheetByName(name);
  if (!sh) fail_('The "' + name + '" sheet is missing. Run setup() in Apps Script.');
  var values = sh.getDataRange().getValues();
  var header = values[0] || [];
  var col = {};
  SHEETS[name].forEach(function (h, i) {
    var idx = header.map(function (x) { return String(x).trim(); }).indexOf(h);
    col[KEYS[name][i]] = idx >= 0 ? idx + 1 : 0;
  });
  // Add any column that a newer version of this script needs (e.g. "Payment Method")
  KEYS[name].forEach(function (k, i) {
    if (col[k]) return;
    if (!header.length || !String(header[0]).trim()) fail_('The ' + name + ' sheet has no header row. Run setup() in Apps Script.');
    var c = Math.max(sh.getLastColumn(), header.length) + 1;
    sh.getRange(1, c).setValue(SHEETS[name][i]).setFontWeight('bold').setBackground('#8E4D0E').setFontColor('#ffffff');
    header.push(SHEETS[name][i]);
    col[k] = c;
  });
  var rows = [];
  for (var r = 1; r < values.length; r++) {
    var o = { _row: r + 1 };
    KEYS[name].forEach(function (k) { o[k] = values[r][col[k] - 1]; });
    if (KEYS[name].some(function (k) { return o[k] !== '' && o[k] !== null; })) rows.push(o);
  }
  return { sheet: sh, col: col, rows: rows, name: name };
}

function rowValues_(t, obj, existing) {
  var width = t.sheet.getLastColumn();
  var arr = existing || new Array(width).fill('');
  KEYS[t.name].forEach(function (k) { if (k in obj) arr[t.col[k] - 1] = obj[k]; });
  return arr;
}

function appendRow_(t, obj) {
  var arr = rowValues_(t, obj);
  t.sheet.appendRow(arr);
  var o = {}; Object.keys(obj).forEach(function (k) { o[k] = obj[k]; });
  o._row = t.sheet.getLastRow();
  t.rows.push(o);
  if ('active' in obj) t.sheet.getRange(o._row, t.col.active).insertCheckboxes().setValue(!!obj.active);
}

function upsert_(t, obj) {
  var row = t.rows.filter(function (r) { return String(r.id) === String(obj.id); })[0];
  if (!row) return appendRow_(t, obj);
  var range = t.sheet.getRange(row._row, 1, 1, t.sheet.getLastColumn());
  range.setValues([rowValues_(t, obj, range.getValues()[0])]);
}

function nextId_(rows, prefix, start) {
  var max = start - 1;
  rows.forEach(function (r) {
    var m = String(r.id).match(new RegExp('^' + prefix + '(\\d+)$'));
    if (m) max = Math.max(max, parseInt(m[1], 10));
  });
  return prefix + (max + 1);
}

function withLock_(fn) {
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(30000)) fail_('Busy, please try again.');
  try { var r = fn(); SpreadsheetApp.flush(); return r; } finally { lock.releaseLock(); }
}

function getSettings_() {
  var out = {};
  DEFAULT_SETTINGS.forEach(function (d) { out[d[0]] = d[1]; });
  var sh = ss_().getSheetByName('Settings');
  if (sh) readTable_('Settings').rows.forEach(function (r) { if (r.key) out[String(r.key)] = String(r.value); });
  return out;
}

function productOut_(p) {
  return {
    id: String(p.id), name: String(p.name), description: String(p.description || ''), category: String(p.category || ''),
    price: toNum_(p.price), images: String(p.images || '').split(/[\n,]+/).map(function (s) { return s.trim(); }).filter(String),
    active: isTrue_(p.active)
  };
}

function pocOut_(p) {
  var o = { id: String(p.id), active: isTrue_(p.active) };
  ['name', 'contact', 'phone1', 'phone2', 'address', 'area', 'city', 'pincode', 'mapsLink', 'hours'].forEach(function (k) {
    o[k] = String(p[k] === undefined || p[k] === null ? '' : p[k]);
  });
  return o;
}

function orderOut_(o) {
  var tz = Session.getScriptTimeZone();
  var d = o.date instanceof Date ? o.date : new Date(o.date);
  var valid = !isNaN(d.getTime());
  return {
    id: String(o.id), name: String(o.name), email: String(o.email), phone: String(o.phone), pocName: String(o.pocName),
    pocId: String(o.pocId || ''), items: String(o.items), total: toNum_(o.total), utr: String(o.utr),
    status: String(o.status || 'Pending'), lines: parseItems_(o.itemsData),
    paymentMethod: String(o.paymentMethod || 'UPI'),
    dateText: valid ? Utilities.formatDate(d, tz, 'd MMM yyyy, h:mm a') : String(o.date),
    day: valid ? Utilities.formatDate(d, tz, 'yyyy-MM-dd') : '',
    month: valid ? Utilities.formatDate(d, tz, 'yyyy-MM') : ''
  };
}

function parseItems_(s) {
  try { var a = JSON.parse(String(s || '[]')); return Array.isArray(a) ? a : []; } catch (e) { return []; }
}

function indexBy_(rows, key) { var m = {}; rows.forEach(function (r) { m[String(r[key])] = r; }); return m; }
function isTrue_(v) { return v === true || /^(true|yes|y|1)$/i.test(String(v).trim()); }
function toInt_(v) { var n = parseInt(v, 10); return isNaN(n) ? 0 : n; }
function toNum_(v) { var n = parseFloat(String(v).replace(/[^\d.\-]/g, '')); return isNaN(n) ? 0 : n; }
function clean_(v, max) { return String(v === undefined || v === null ? '' : v).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '').trim().slice(0, max || 500); }
function safeCell_(v) { v = String(v); return /^[=+\-@]/.test(v) ? "'" + v : v; }
function money_(n) { return '₹' + (Math.round(n * 100) / 100).toLocaleString('en-IN'); }
function esc_(s) {
  return String(s === undefined || s === null ? '' : s).replace(/[&<>"']/g, function (c) {
    return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
  });
}
function fail_(msg) { throw new Error(msg); }
function json_(obj) { return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON); }
