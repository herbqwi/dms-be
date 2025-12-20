# Subscription System Documentation

This document describes the subscription system implementation using Better Auth with Stripe.

## Trial Abuse Prevention

Better Auth Stripe plugin automatically prevents trial abuse:

1. System tracks trial usage via `trialStart`/`trialEnd` fields
2. Once a user has had ANY trial, no new trials are offered
3. This applies across ALL plans - not just per-plan
4. Users who cancel and resubscribe pay immediately

This is handled automatically - no custom code needed!

## Subscription Status Lifecycle

```
1. USER SIGNS UP
   └── Stripe customer created (createCustomerOnSignUp: true)

2. USER STARTS TRIAL
   └── status: 'trialing'
   └── trialStart/trialEnd set
   └── onTrialStart callback fired

3. TRIAL ENDS (user converts)
   └── status: 'active'
   └── onTrialEnd callback fired
   └── onSubscriptionComplete callback fired

4. TRIAL EXPIRES (user doesn't convert)
   └── status remains 'trialing' but trialEnd is past
   └── onTrialExpired callback fired
   └── hasAccess = false

5. SUBSCRIPTION ACTIVE
   └── status: 'active'
   └── periodStart/periodEnd set for billing cycle

6. PAYMENT FAILS
   └── status: 'past_due'
   └── hasAccess = false

7. USER CANCELS
   └── cancelAtPeriodEnd: true (still active until period end)
   └── OR status: 'canceled' (immediate cancellation)
   └── onSubscriptionCancel callback fired

8. USER RESTORES (before period ends)
   └── cancelAtPeriodEnd: false
   └── status remains 'active'

9. SUBSCRIPTION DELETED
   └── onSubscriptionDeleted callback fired
```

## Stripe Webhook Events

Better Auth handles these automatically:

- `checkout.session.completed`
- `customer.subscription.created`
- `customer.subscription.updated`
- `customer.subscription.deleted`

Custom handlers in `onEvent`:

- `invoice.paid`
- `invoice.payment_failed`
- `customer.subscription.trial_will_end`

**Webhook URL:** `/api/auth/stripe/webhook`

**Test with Stripe CLI:**

```bash
stripe listen --forward-to localhost:3000/api/auth/stripe/webhook
```

## Better Auth Subscription API Endpoints

### POST /api/auth/subscription/upgrade

Creates a checkout session for subscription upgrade.

**Body:**

```json
{
  "plan": "starter" | "professional" | "enterprise",
  "referenceId": "organization-id",
  "successUrl": "http://localhost:3000/success",
  "cancelUrl": "http://localhost:3000/cancel",
  "annual": false
}
```

**Returns:** `{ url: string }` - Stripe checkout URL

### GET /api/auth/subscription/list

Returns active subscriptions.

**Query:** `{ referenceId?: string }`

### POST /api/auth/subscription/cancel

Redirects to Stripe billing portal for cancellation.

**Body:**

```json
{
  "referenceId": "organization-id",
  "subscriptionId": "sub_xxx",
  "returnUrl": "http://localhost:3000/settings"
}
```

### POST /api/auth/subscription/restore

Restores a subscription marked for cancellation.

**Body:**

```json
{
  "referenceId": "organization-id",
  "subscriptionId": "sub_xxx"
}
```

### POST /api/auth/billing-portal

Creates a billing portal session for self-service management.

**Body:**

```json
{
  "referenceId": "organization-id",
  "returnUrl": "http://localhost:3000/settings"
}
```

### POST /api/auth/stripe/webhook

Stripe webhook handler (automatic, no direct calls needed).

## Plan Limits

| Feature  | Starter | Professional | Enterprise |
| -------- | ------- | ------------ | ---------- |
| Branches | 1       | 3            | Unlimited  |
| Dentists | 3       | 10           | Unlimited  |
| Patients | 100     | 1000         | Unlimited  |

## Required Environment Variables

```env
STRIPE_SECRET_KEY=sk_test_xxx
STRIPE_WEBHOOK_SECRET=whsec_xxx
STRIPE_STARTER_PRICE_ID=price_xxx
STRIPE_PROFESSIONAL_PRICE_ID=price_xxx
STRIPE_ENTERPRISE_PRICE_ID=price_xxx
```
