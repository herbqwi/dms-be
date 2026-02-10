# Naab - Dental Management System.

## Getting Started

### Prerequisites

- [Bun](https://bun.sh/) runtime
- PostgreSQL database
- Stripe account (for subscription features)

### Installation

```bash
bun install
```

### Environment Variables

Copy `.env.example` to `.env` and configure the required variables.

## Sentry Monitoring

Sentry is integrated for backend request journey tracking, user-context tagging, and server error capture.

- Request journey breadcrumbs are recorded for each API call (method, path, status, and duration).
- Authenticated user and active organization are attached to Sentry scope.
- Health-check routes are excluded from tracing noise.
- Sentry is disabled automatically when `SENTRY_DSN` is empty.

```env
SENTRY_DSN=
SENTRY_ENVIRONMENT=
SENTRY_RELEASE=
SENTRY_TRACES_SAMPLE_RATE=
SENTRY_MAX_BREADCRUMBS=
SENTRY_DEBUG=
SENTRY_SEND_DEFAULT_PII=
```

## Stripe Configuration

The subscription system uses Stripe for payment processing. Proper webhook configuration is **critical** for subscription status updates.

### Environment Variables for Stripe

```env
STRIPE_SECRET_KEY=sk_test_...          # Your Stripe secret key
STRIPE_WEBHOOK_SECRET=whsec_...        # Webhook signing secret
STRIPE_PUBLISHABLE_KEY=pk_test_...     # Public key (optional, for client)

# Price IDs for each plan (create these in Stripe Dashboard)
STRIPE_STARTER_PRICE_ID=price_...
STRIPE_STARTER_ANNUAL_PRICE_ID=price_...
STRIPE_PROFESSIONAL_PRICE_ID=price_...
STRIPE_PROFESSIONAL_ANNUAL_PRICE_ID=price_...
STRIPE_ENTERPRISE_PRICE_ID=price_...
STRIPE_ENTERPRISE_ANNUAL_PRICE_ID=price_...
```

### Webhook URL

Better Auth's Stripe plugin automatically handles webhooks at:

```
https://your-domain.com/api/auth/stripe/webhook
```

### Local Development Setup

For local development, you must forward Stripe webhooks to your local server using the Stripe CLI:

1. Install the [Stripe CLI](https://stripe.com/docs/stripe-cli)

2. Login to Stripe:

   ```bash
   stripe login
   ```

3. Start webhook forwarding:

   ```bash
   stripe listen --forward-to localhost:3000/api/auth/stripe/webhook
   ```

4. Copy the webhook signing secret (starts with `whsec_`) from the CLI output and set it as `STRIPE_WEBHOOK_SECRET` in your `.env` file.

5. Keep the CLI running while testing subscription flows.

### Production Setup

1. Go to [Stripe Dashboard > Developers > Webhooks](https://dashboard.stripe.com/webhooks)

2. Click "Add endpoint"

3. Enter your webhook URL:

   ```
   https://your-production-domain.com/api/auth/stripe/webhook
   ```

4. Select the following events to listen for:
   - `checkout.session.completed`
   - `customer.subscription.created`
   - `customer.subscription.updated`
   - `customer.subscription.deleted`
   - `invoice.paid`
   - `invoice.payment_failed`
   - `customer.subscription.trial_will_end`

5. Copy the webhook signing secret and set it as `STRIPE_WEBHOOK_SECRET` in your production environment.

### Troubleshooting Subscription Issues

If subscriptions are not updating after payment:

1. **Check webhook logs**: Go to Stripe Dashboard > Developers > Webhooks and check for failed deliveries.

2. **Verify webhook secret**: Ensure `STRIPE_WEBHOOK_SECRET` matches the secret shown in Stripe Dashboard.

3. **Check server logs**: Look for `stripe_webhook_received` log entries to confirm webhooks are being received.

4. **Local development**: Make sure `stripe listen` CLI is running and forwarding to the correct port.

5. **Firewall/proxy**: Ensure your server is accessible from Stripe's webhook IPs.

## Running the Server

```bash
# Development
bun run dev

# Production
bun run start
```

## Database

```bash
# Run migrations
bun run db:migrate

# Generate migrations
bun run db:generate
```

## Testing

```bash
# Run all tests
bun test

# Run specific test file
bun test tests/integration/subscription-limits.test.ts
```
