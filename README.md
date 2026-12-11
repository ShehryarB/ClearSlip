# ClearSlip — Shopify Automated PDF Invoice App

A lean, $0-infrastructure Shopify app that automatically generates tax-compliant PDF invoices on `orders/paid`, emails them to customers via Resend, and provides 1-click monthly accountant ZIP exports.

## $0 Deployment Steps

1. **Create Free Accounts**
   - [Shopify Partners](https://partners.shopify.com/) ($0)
   - [Render](https://render.com/) or [Fly.io](https://fly.io/) (Free tier web service)
   - [Resend](https://resend.com/) (Free tier: 3,000 emails/month)

2. **Deploy the Backend**
   - Push this folder to a private GitHub repo and connect it to Render (`npm install` / `npm start`).
   - Copy your Render URL (e.g., `https://clearslip.onrender.com`).

3. **Configure Shopify Partner App**
   - In Shopify Partners → **Apps** → **Create app** (manually).
   - Set **App URL** to `https://clearslip.onrender.com` and **Allowed redirection URL** to `https://clearslip.onrender.com/auth/callback`.
   - Copy your **Client ID** (`SHOPIFY_API_KEY`) and **Client Secret** (`SHOPIFY_API_SECRET`) into Render Environment Variables along with `HOST` and `RESEND_API_KEY`.
   - Update `shopify.app.toml` with your Client ID and URL, then deploy webhooks via `shopify app deploy` (Shopify CLI).

4. **Test & Submit to Shopify App Store**
   - Create a free **Development Store** in Shopify Partners and install the app via `https://your-app.onrender.com/auth?shop=your-dev-store.myshopify.com`.
   - Test a sample PDF, place a test order, and verify the `$19/mo` and `$39/mo` Shopify Billing confirmation screen.
   - Submit for Shopify App Store review (make sure to migrate `src/db.js` to Supabase/Postgres free tier before scaling past your first few stores so data persists across Render restarts).
