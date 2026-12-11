const fs = require('fs');
const path = require('path');

const DATA_FILE = path.join(__dirname, '..', 'data', 'store.json');

function ensureStore() {
  const dir = path.dirname(DATA_FILE);
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  if (!fs.existsSync(DATA_FILE)) {
    fs.writeFileSync(DATA_FILE, JSON.stringify({ shops: {} }, null, 2));
  }
}

function readStore() {
  ensureStore();
  return JSON.parse(fs.readFileSync(DATA_FILE, 'utf8'));
}

function writeStore(data) {
  ensureStore();
  fs.writeFileSync(DATA_FILE, JSON.stringify(data, null, 2));
}

function getShop(shopDomain) {
  const db = readStore();
  if (!db.shops[shopDomain]) {
    db.shops[shopDomain] = {
      shop: shopDomain,
      accessToken: null,
      plan: 'free',
      monthlyCount: 0,
      billingMonth: new Date().toISOString().slice(0, 7),
      settings: {
        businessName: shopDomain.replace('.myshopify.com', ''),
        taxId: '',
        address: '',
        accentColor: '#10b981',
        footerNote: 'Thank you for your business!',
        autoEmail: true
      },
      invoices: []
    };
    writeStore(db);
  }
  const shop = db.shops[shopDomain];
  const currentMonth = new Date().toISOString().slice(0, 7);
  if (shop.billingMonth !== currentMonth) {
    shop.billingMonth = currentMonth;
    shop.monthlyCount = 0;
    writeStore(db);
  }
  return shop;
}

function saveShop(shopDomain, updater) {
  const db = readStore();
  const current = getShop(shopDomain);
  db.shops[shopDomain] = updater(current);
  writeStore(db);
  return db.shops[shopDomain];
}

function deleteShop(shopDomain) {
  const db = readStore();
  delete db.shops[shopDomain];
  writeStore(db);
}

module.exports = { getShop, saveShop, deleteShop };
