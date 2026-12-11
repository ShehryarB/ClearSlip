require('dotenv').config();
const crypto = require('crypto');
const path = require('path');
const express = require('express');
const archiver = require('archiver');
const { getShop, saveShop, deleteShop } = require('./db');
const { generateInvoicePdf } = require('./pdfGenerator');
const { sendInvoiceEmail } = require('./emailService');
const { PLANS, createSubscription } = require('./shopifyBilling');

const app = express();
const PORT = process.env.PORT || 3000;

const PLAN_LIMITS = {
  free: 25,
  growth: 500,
  pro: Infinity
};

function verifyShopifyWebhook(rawBody, hmacHeader) {
  if (!process.env.SHOPIFY_API_SECRET || !hmacHeader) return false;
  const generated = crypto
    .createHmac('sha256', process.env.SHOPIFY_API_SECRET)
    .update(rawBody)
    .digest('base64');
  const a = Buffer.from(generated);
  const b = Buffer.from(hmacHeader);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

// Raw body for Shopify webhooks
app.post('/webhooks/orders-paid', express.raw({ type: 'application/json' }), async (req, res) => {
  const hmac = req.get('X-Shopify-Hmac-Sha256');
  const shopDomain = req.get('X-Shopify-Shop-Domain');

  if (!verifyShopifyWebhook(req.body, hmac)) {
    return res.status(401).send('Invalid HMAC');
  }

  try {
    const order = JSON.parse(req.body.toString('utf8'));
    const shop = getShop(shopDomain);
    const limit = PLAN_LIMITS[shop.plan] || 25;

    if (shop.monthlyCount >= limit) {
      console.log(`[Limit Reached] ${shopDomain} on ${shop.plan} plan`);
      return res.status(200).send('Monthly plan limit reached');
    }

    const pdfBuffer = await generateInvoicePdf(order, shop.settings);
    const invoiceNumber = `INV-${order.order_number || order.id}`;

    if (shop.settings.autoEmail && order.email) {
      await sendInvoiceEmail({
        to: order.email,
        shopName: shop.settings.businessName,
        invoiceNumber,
        pdfBuffer
      });
    }

    saveShop(shopDomain, (s) => {
      s.monthlyCount += 1;
      s.invoices.unshift({
        id: String(order.id),
        invoiceNumber,
        createdAt: order.created_at || new Date().toISOString(),
        customerEmail: order.email || '',
        totalPrice: order.total_price || '0.00',
        currency: order.currency || 'USD',
        orderSnapshot: order
      });
      s.invoices = s.invoices.slice(0, 500);
      return s;
    });

    res.status(200).send('OK');
  } catch (err) {
    console.error('Webhook error:', err);
    res.status(500).send('Error processing order');
  }
});

app.post('/webhooks/app-uninstalled', express.raw({ type: 'application/json' }), (req, res) => {
  const hmac = req.get('X-Shopify-Hmac-Sha256');
  const shopDomain = req.get('X-Shopify-Shop-Domain');
  if (!verifyShopifyWebhook(req.body, hmac)) return res.status(401).send('Invalid HMAC');
  if (shopDomain) deleteShop(shopDomain);
  res.status(200).send('OK');
});

app.post('/webhooks/gdpr', express.raw({ type: 'application/json' }), (req, res) => {
  const hmac = req.get('X-Shopify-Hmac-Sha256');
  if (!verifyShopifyWebhook(req.body, hmac)) return res.status(401).send('Invalid HMAC');
  res.status(200).send('OK');
});

app.use(express.json());
app.use(express.static(path.join(__dirname, '..', 'public')));

// OAuth start
app.get('/auth', (req, res) => {
  const shop = req.query.shop;
  if (!shop) return res.status(400).send('Missing ?shop= parameter');
  const state = crypto.randomBytes(16).toString('hex');
  const redirectUri = `${process.env.HOST}/auth/callback`;
  const scopes = process.env.SCOPES || 'read_orders';
  const installUrl = `https://${shop}/admin/oauth/authorize?client_id=${process.env.SHOPIFY_API_KEY}&scope=${scopes}&state=${state}&redirect_uri=${encodeURIComponent(redirectUri)}`;
  res.redirect(installUrl);
});

// OAuth callback
app.get('/auth/callback', async (req, res) => {
  const { shop, code } = req.query;
  if (!shop || !code) return res.status(400).send('Missing shop or code');

  const tokenRes = await fetch(`https://${shop}/admin/oauth/access_token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      client_id: process.env.SHOPIFY_API_KEY,
      client_secret: process.env.SHOPIFY_API_SECRET,
      code
    })
  });
  const tokenData = await tokenRes.json();

  saveShop(shop, (s) => {
    s.accessToken = tokenData.access_token;
    return s;
  });

  res.redirect(`/?shop=${encodeURIComponent(shop)}`);
});

// Settings & Dashboard API
app.get('/api/shop', (req, res) => {
  const shopDomain = req.query.shop || 'demo-store.myshopify.com';
  const shop = getShop(shopDomain);
  res.json({
    shop: shop.shop,
    plan: shop.plan,
    monthlyCount: shop.monthlyCount,
    monthlyLimit: PLAN_LIMITS[shop.plan] === Infinity ? 'Unlimited' : PLAN_LIMITS[shop.plan],
    settings: shop.settings,
    invoices: shop.invoices.map(({ orderSnapshot, ...meta }) => meta)
  });
});

app.post('/api/settings', (req, res) => {
  const shopDomain = req.query.shop || 'demo-store.myshopify.com';
  const updated = saveShop(shopDomain, (s) => {
    s.settings = { ...s.settings, ...req.body };
    return s;
  });
  res.json({ ok: true, settings: updated.settings });
});

app.get('/api/invoices/:id/pdf', async (req, res) => {
  const shopDomain = req.query.shop || 'demo-store.myshopify.com';
  const shop = getShop(shopDomain);

  let order;
  if (req.params.id === 'sample') {
    order = {
      id: 1001,
      order_number: 1001,
      created_at: new Date().toISOString(),
      financial_status: 'paid',
      currency: 'USD',
      email: 'buyer@example.com',
      subtotal_price: '120.00',
      total_tax: '15.60',
      total_price: '135.60',
      billing_address: {
        name: 'Jordan Lee',
        address1: '240 King Street West',
        city: 'Toronto',
        province_code: 'ON',
        zip: 'M5H 3T7',
        country: 'Canada'
      },
      line_items: [
        { title: 'Minimalist Leather Backpack', quantity: 1, price: '95.00' },
        { title: 'Travel Cable Organizer', quantity: 1, price: '25.00' }
      ]
    };
  } else {
    const found = shop.invoices.find((i) => i.id === req.params.id);
    if (!found) return res.status(404).send('Invoice not found');
    order = found.orderSnapshot;
  }

  const pdfBuffer = await generateInvoicePdf(order, shop.settings);
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `attachment; filename="INV-${order.order_number || order.id}.pdf"`);
  res.send(pdfBuffer);
});

app.get('/api/invoices/export-zip', async (req, res) => {
  const shopDomain = req.query.shop || 'demo-store.myshopify.com';
  const shop = getShop(shopDomain);

  res.setHeader('Content-Type', 'application/zip');
  res.setHeader('Content-Disposition', `attachment; filename="clearslip-export-${shop.billingMonth}.zip"`);

  const archive = archiver('zip', { zlib: { level: 9 } });
  archive.pipe(res);

  const csvRows = ['InvoiceNumber,Date,CustomerEmail,Total,Currency'];
  for (const inv of shop.invoices) {
    const pdfBuffer = await generateInvoicePdf(inv.orderSnapshot, shop.settings);
    archive.append(pdfBuffer, { name: `${inv.invoiceNumber}.pdf` });
    csvRows.push(`${inv.invoiceNumber},${inv.createdAt.slice(0, 10)},${inv.customerEmail},${inv.totalPrice},${inv.currency}`);
  }
  archive.append(csvRows.join('\n'), { name: 'summary.csv' });
  await archive.finalize();
});

app.post('/api/billing/subscribe', async (req, res) => {
  const shopDomain = req.query.shop;
  const { planKey } = req.body;
  const shop = getShop(shopDomain);

  if (!shop.accessToken) {
    return res.status(400).json({ error: 'Shop not authenticated via Shopify OAuth yet.' });
  }

  try {
    const returnUrl = `${process.env.HOST}/api/billing/confirm?shop=${encodeURIComponent(shopDomain)}&plan=${planKey}`;
    const confirmationUrl = await createSubscription({
      shop: shopDomain,
      accessToken: shop.accessToken,
      planKey,
      returnUrl
    });
    res.json({ confirmationUrl });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/billing/confirm', (req, res) => {
  const { shop, plan } = req.query;
  if (shop && PLANS[plan]) {
    saveShop(shop, (s) => {
      s.plan = plan;
      return s;
    });
  }
  res.redirect(`/?shop=${encodeURIComponent(shop || '')}`);
});

app.listen(PORT, () => {
  console.log(`ClearSlip running on port ${PORT}`);
});
