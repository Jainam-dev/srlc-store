# SRLC Education Drive – online store

A simple, free online shop. Buyers order online, pay by UPI and **collect from a pickup point**. There's no delivery.

- **Shop pages**: plain HTML, CSS and JavaScript. Host them free on GitHub Pages or Vercel.
- **Backend**: a free Google Apps Script attached to a Google Sheet. The Sheet is your database, and the script sends the emails.
- **Admin page**: `admin.html`, protected by a password.

You don't need to know how to code. Follow the steps in order. Setup takes about 30 minutes.

---

## What's in the folder

| File / folder | What it is |
|---|---|
| `index.html` | The shop (product grid → cart → pickup point → your details → pay → done) |
| `admin.html` | The owner's admin page |
| `config.js` | **The one file you edit**: paste your Apps Script link here |
| `apps-script/Code.gs` | The backend code you paste into Google Apps Script |
| `images/upi-qr.png` | Your UPI QR code (replace it with your own, see Step 4) |
| `images/sample/` | Pictures for the 4 sample products |
| `css/`, `js/` | Styling and shop logic (no need to touch) |

### Try it first in demo mode
While `apiUrl` in `config.js` is empty, the shop runs in **demo mode**. It shows sample products and 2 sample pickup points, and saves everything only in your own browser. Open the site, place a test order and open `admin.html` (the demo password is `demo`). A yellow bar at the top tells you that you're in demo mode.

---

## Step 1: Create the Google Sheet

1. Go to **sheets.google.com** and sign in with the Google account that should send the order emails (for example the drive's Gmail).
2. Click **Blank spreadsheet**. Name it something like `SRLC Store`.
   *You'll see an empty sheet called "Sheet1". That's fine: the script creates the real sheets for you.*

## Step 2: Add the Apps Script

1. In the Sheet, open the menu **Extensions → Apps Script**. A new tab opens with a code editor and a file called `Code.gs`.
2. Delete everything in `Code.gs`. Open `apps-script/Code.gs` from this folder, copy **all** of it and paste it in.
3. Click the **💾 Save** icon.
4. Click the **⚙️ Project Settings** (gear) icon on the left:
   - Set **Time zone** to `(GMT+05:30) India Standard Time`.
   - Scroll to **Script Properties** → **Add script property**.
     **Property:** `ADMIN_PASSWORD` **Value:** a password only you know (this is your admin page password).
   - Click **Save script properties**.
5. Go back to the **< > Editor**. In the toolbar's function dropdown (next to "Debug"), choose **setup** and press **▶ Run**.
6. Google asks for permission the first time:
   **Review permissions** → choose your account → *"Google hasn't verified this app"* → **Advanced** → **Go to (project name) (unsafe)** → **Allow**.
   *This is normal for your own scripts. It asks to manage your Sheet, send email as you and save photos in your Drive.*
7. Go back to your Sheet. You'll now see 5 tabs: **Products, POCs, Stock, Orders, Settings**, filled with 4 sample products, 2 sample pickup points and stock.

## Step 3: Publish the script as a Web App

1. In Apps Script, click the blue **Deploy → New deployment**.
2. Click the ⚙️ next to "Select type" → **Web app**.
3. Fill in:
   - **Description:** `Store`
   - **Execute as:** `Me`
   - **Who has access:** `Anyone`
4. Click **Deploy**. Copy the **Web app URL**. It looks like `https://script.google.com/macros/s/AKfy…/exec`.
5. Open `config.js` in this folder and paste the link between the quotes:
   ```js
   apiUrl: 'https://script.google.com/macros/s/AKfy…/exec',
   ```

> **Changed `Code.gs` later?** Go to **Deploy → Manage deployments → ✏️ Edit → Version: New version → Deploy**. The link stays the same.

## Step 4: Add your UPI QR code and UPI ID

1. Open your UPI business app (Google Pay for Business, PhonePe Business, Paytm for Business or your bank app). Find **"My QR code"** and download or screenshot it.
2. Crop it so only the QR shows, name it `upi-qr.png` and replace `images/upi-qr.png` in this folder.
   *The `upi-qr.png` included now is a QR made from `jainam0701@okhdfcbank`. It works, but your bank's official QR is better because it shows your verified name.*
3. Check the **UPI ID** and **Business name** on the admin page under **Settings** (see Step 6).

## Step 5: Put the shop online (pick one)

### Option A: GitHub Pages (free)
1. Create a free account at **github.com**.
2. Click **+ → New repository**. Name it `srlc-store`, choose **Public** and click **Create repository**.
3. Click **uploading an existing file**. Drag **everything inside this folder** in (including the `css`, `js`, `images` folders and the hidden `.nojekyll` file). Click **Commit changes**.
4. Open **Settings → Pages**. Under "Branch" choose **main** and **/ (root)**, then **Save**.
5. After about a minute your shop is live at `https://YOUR-USERNAME.github.io/srlc-store/`.
   The admin page is at `…/srlc-store/admin.html`.

### Option B: Vercel (free)
1. Put the folder on GitHub (steps 1–3 above).
2. Go to **vercel.com** → sign up with GitHub → **Add New… → Project** → choose `srlc-store` → **Deploy**.
   *No build settings are needed. Leave everything as it is.*
3. Your shop is live at `https://srlc-store.vercel.app` (or similar).

## Step 6: First-time admin setup

Open `admin.html` on your site and log in with your `ADMIN_PASSWORD`.

1. **Settings tab**: check the store name, tagline, about text, business name, UPI ID, owner email (where new-order alerts go), colours, low-stock level and order-number prefix. Click **Save settings**.
   *The settings live in the "Settings" sheet, so the same code can be reused for any other drive or store. Just change these values.*
2. **Pickup points tab**: edit the two sample points (they say "(sample)") with real names, addresses, contact people, phones, hours and Google Maps links. Add more with **+ Add pickup point**. Untick **Show to buyers** to hide one.
   *To get a Maps link: open Google Maps, find the place, tap **Share → Copy link**.*
3. **Products tab**: edit the samples or add your own. Tap **📷 Upload photos** to add HD photos from your phone or computer. They're saved to a Google Drive folder called **"Store product photos"**. The first photo is the one shown in the shop grid. Use ‹ › to reorder. Untick **Show in shop** to hide a product.
4. **Stock tab**: type how many of each item every pickup point has.
5. Place one small test order on the shop yourself to check that the emails arrive. Then cancel it on the **Orders** tab.

---

## Daily use (admin page)

**Dashboard** (top of the page): today's orders, this month's sales, pending payments to check, low-stock items. Tap **"Item sales and stock left"** for units sold, revenue and stock per item.

**Orders tab**: newest orders first. Search by name, phone, order number or UTR, and filter by pickup point or status.
1. A new order arrives. You get an email, and the order shows as **Pending**.
2. Open your UPI app and check that a payment with that **UTR** (12-digit transaction ID) and amount arrived.
3. Tap **✓ Confirm payment**. The buyer gets an email: *"Payment verified – your order is ready at (pickup point)."*
4. When the buyer collects it, tap **📦 Mark collected**.
   **Pay-at-pickup orders** show 💵. Tap **📣 Mark ready** to email the buyer that it's ready, then **💵 Paid & collected** when they pay and pick it up.
   *Payment options (Settings tab):* by default buyers just review their order and tap **Submit order**, then pay at the pickup point. To also take online UPI payments before pickup, set **Allow online UPI payment** to `Yes`.
5. Wrong or missing payment? Tap **Cancel**. The items go back into stock automatically. A cancelled order can't be reopened.
6. **⬇ Export to Excel** downloads one row per order (order ID, date, name, phone, email, pickup point, items, total, UTR, status) as a file that opens in Excel or Google Sheets. It exports the orders currently shown, so clear the search and filters to export all of them.

**Stock tab**: type a new number and press Enter. It saves by itself. Red boxes have stock at or below your low-stock level.

---

## How the shop protects you
- **Prices and stock are checked again on the server** when an order is placed, so nobody can change a price in their browser.
- **One UTR, one order.** A UPI transaction ID that was already used is rejected.
- **No overselling.** Orders are handled one at a time (Google LockService), and stock is reduced at the chosen pickup point straight away.
- Buyers only see pickup points that have **every item in their cart**. If none does, they're told which item is short.
- The owner email and admin password are never sent to buyers' browsers.

## Good to know
- **Free limits:** a normal Gmail account can send about **100 emails a day** from Apps Script (each order sends 2, and each confirmation sends 1). A Google Workspace account allows 1,500. For a bigger drive, use a Workspace account.
- **"Pay with UPI app" button** (phones only) opens the buyer's UPI app with the amount filled in. Some apps block this for personal UPI IDs. The buyer can always scan the QR or copy the UPI ID instead.
- **Editing the Sheet directly** is fine (for example bulk-adding stock). Don't rename the column headers or the tabs.
- **Order numbers** look like `SRLC-1001` and count up.
- **Buyers don't get the email?** Ask them to check Spam or Promotions. You can see every order in the Orders sheet.
- **Admin page says "Could not reach the shop"?** Check that `apiUrl` in `config.js` ends with `/exec` and that the deployment's access is set to **Anyone**.
