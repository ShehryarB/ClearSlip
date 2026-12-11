const PLANS = {
  growth: {
    name: 'ClearSlip Growth',
    price: 19.0,
    monthlyLimit: 500
  },
  pro: {
    name: 'ClearSlip Pro',
    price: 39.0,
    monthlyLimit: Infinity
  }
};

async function createSubscription({ shop, accessToken, planKey, returnUrl }) {
  const plan = PLANS[planKey];
  if (!plan) throw new Error('Invalid plan selected');

  const query = `
    mutation AppSubscriptionCreate($name: String!, $lineItems: [AppSubscriptionLineItemInput!]!, $returnUrl: URL!, $test: Boolean) {
      appSubscriptionCreate(name: $name, returnUrl: $returnUrl, test: $test, lineItems: $lineItems) {
        userErrors { field message }
        confirmationUrl
        appSubscription { id status }
      }
    }
  `;

  const variables = {
    name: plan.name,
    returnUrl,
    test: process.env.NODE_ENV !== 'production',
    lineItems: [
      {
        plan: {
          appRecurringPricingDetails: {
            price: { amount: plan.price, currencyCode: 'USD' },
            interval: 'EVERY_30_DAYS'
          }
        }
      }
    ]
  };

  const response = await fetch(`https://${shop}/admin/api/2025-01/graphql.json`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Shopify-Access-Token': accessToken
    },
    body: JSON.stringify({ query, variables })
  });

  const json = await response.json();
  const payload = json?.data?.appSubscriptionCreate;
  if (!payload || (payload.userErrors && payload.userErrors.length > 0)) {
    throw new Error(payload?.userErrors?.[0]?.message || 'Failed to create Shopify subscription');
  }

  return payload.confirmationUrl;
}

module.exports = { PLANS, createSubscription };
