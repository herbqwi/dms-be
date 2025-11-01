# Email Verification & Google OAuth Setup Guide

This guide will help you set up AWS SES for email verification and Google OAuth for social login in your DMS application.

## 📧 AWS SES Setup (Email Verification)

### Step 1: Create AWS Account

1. Go to [AWS Console](https://aws.amazon.com/console/)
2. Sign up or log in to your AWS account

### Step 2: Set Up SES

1. Navigate to **Amazon SES** service (search "SES" in the AWS console)
2. Choose your preferred region (e.g., `us-east-1`)
3. Click **Verified identities** in the left sidebar

### Step 3: Verify Your Email Domain or Address

**Option A: Verify a Single Email (Quick Start for Testing)**

1. Click **Create identity**
2. Select **Email address**
3. Enter your email (e.g., `noreply@yourdomain.com`)
4. Click **Create identity**
5. Check your email inbox and click the verification link
6. Wait for status to show "Verified"

**Option B: Verify Your Domain (Recommended for Production)**

1. Click **Create identity**
2. Select **Domain**
3. Enter your domain (e.g., `yourdomain.com`)
4. Enable **DKIM** signing
5. Copy the provided DNS records (CNAME records)
6. Add these records to your domain's DNS settings (via your domain registrar)
7. Wait for verification (can take up to 72 hours)

### Step 4: Request Production Access

⚠️ **Important**: New AWS SES accounts start in **Sandbox Mode** (can only send to verified emails)

To send to any email address:

1. In SES console, click **Account dashboard**
2. Under **Sending statistics**, click **Request production access**
3. Fill out the form:
   - **Mail Type**: Transactional
   - **Website URL**: Your app URL
   - **Use Case Description**: "Email verification for user registration in dental clinic management system"
   - **Expected volume**: Start with low estimate (e.g., 100-500/day)
4. Submit and wait for approval (usually 24-48 hours)

### Step 5: Create IAM User for API Access

1. Go to **IAM** service in AWS Console
2. Click **Users** → **Create user**
3. User name: `dms-ses-user`
4. Click **Next**
5. Select **Attach policies directly**
6. Search and select: `AmazonSESFullAccess` (or create custom policy with minimal permissions)
7. Click **Next** → **Create user**

### Step 6: Generate Access Keys

1. Click on your newly created user
2. Go to **Security credentials** tab
3. Scroll to **Access keys**
4. Click **Create access key**
5. Select **Application running outside AWS**
6. Click **Next** → **Create access key**
7. **Important**: Copy both:
   - Access Key ID
   - Secret Access Key
     (You won't be able to see the secret again!)

### Step 7: Add to Your .env File

```bash
AWS_SES_REGION=us-east-1
AWS_SES_ACCESS_KEY_ID=AKIA...your-key-id
AWS_SES_SECRET_ACCESS_KEY=your-secret-access-key
AWS_SES_FROM_EMAIL=noreply@yourdomain.com
```

### Testing SES

In sandbox mode, you can test by:

1. Verifying the recipient email address in SES
2. Trying to sign up with that email
3. Check if verification email arrives

---

## 🔐 Google OAuth Setup

### Step 1: Create Google Cloud Project

1. Go to [Google Cloud Console](https://console.cloud.google.com/)
2. Sign in with your Google account
3. Click **Select a project** → **New Project**
4. Project name: `DMS Auth` (or any name)
5. Click **Create**

### Step 2: Enable Google+ API (if required)

1. In left sidebar, go to **APIs & Services** → **Library**
2. Search for "Google+ API"
3. Click on it and click **Enable** (if not already enabled)

### Step 3: Configure OAuth Consent Screen

1. Go to **APIs & Services** → **OAuth consent screen**
2. Select **External** (unless you have Google Workspace)
3. Click **Create**
4. Fill in required fields:
   - **App name**: DMS - Dental Management System
   - **User support email**: Your email
   - **Developer contact email**: Your email
5. Click **Save and Continue**
6. **Scopes**: Click **Add or Remove Scopes**
   - Add: `./auth/userinfo.email`
   - Add: `./auth/userinfo.profile`
7. Click **Save and Continue**
8. **Test users** (if in testing mode): Add your email
9. Click **Save and Continue**

### Step 4: Create OAuth Credentials

1. Go to **APIs & Services** → **Credentials**
2. Click **Create Credentials** → **OAuth client ID**
3. Application type: **Web application**
4. Name: `DMS Web Client`
5. **Authorized JavaScript origins**:
   - Add: `http://localhost:3000` (for development)
   - Add: `https://yourdomain.com` (for production)
6. **Authorized redirect URIs**:
   - Add: `http://localhost:3000/api/auth/callback/google` (development)
   - Add: `https://yourdomain.com/api/auth/callback/google` (production)
7. Click **Create**
8. **Copy the credentials**:
   - Client ID
   - Client Secret

### Step 5: Add to Your .env File

```bash
GOOGLE_CLIENT_ID=your-client-id-here.apps.googleusercontent.com
GOOGLE_CLIENT_SECRET=GOCSPX-your-secret-here
```

### Step 6: Publish Your App (When Ready for Production)

1. Go back to **OAuth consent screen**
2. Click **Publish App**
3. Submit for verification if needed (required for >100 users)

---

## 🧪 Testing the Integration

### Test Email Verification

1. Start your server: `bun run dev`
2. Make a POST request to sign up:

```bash
POST http://localhost:3000/api/auth/sign-up/email
Content-Type: application/json

{
  "email": "test@example.com",
  "password": "SecurePass123!",
  "name": "Test User"
}
```

3. Check your email for the verification link
4. Click the link to verify your email

### Test Google Login

1. Start your server: `bun run dev`
2. Open your browser to: `http://localhost:3000/api/auth/sign-in/google`
3. Follow the Google OAuth flow
4. After successful login, you'll be redirected back to your app

---

## 📋 Environment Variables Checklist

Make sure your `.env` file has all these variables:

```bash
# Required
NODE_ENV=development
PORT=3000
HOST=localhost
CORS_ORIGIN=http://localhost:3000
DATABASE_URL=postgresql://user:password@localhost:5432/dms_db
BETTER_AUTH_SECRET=your-32-character-secret-key-here
BETTER_AUTH_URL=http://localhost:3000

# AWS SES (Required for email verification)
AWS_SES_REGION=us-east-1
AWS_SES_ACCESS_KEY_ID=AKIA...
AWS_SES_SECRET_ACCESS_KEY=...
AWS_SES_FROM_EMAIL=noreply@yourdomain.com

# Google OAuth (Required for Google login)
GOOGLE_CLIENT_ID=...apps.googleusercontent.com
GOOGLE_CLIENT_SECRET=GOCSPX-...
```

---

## 🚨 Common Issues & Solutions

### AWS SES Issues

**Problem**: "Email address not verified"

- **Solution**: Make sure you verified the sender email in SES console

**Problem**: "Daily sending quota exceeded"

- **Solution**: Request production access or wait 24 hours

**Problem**: "Invalid AWS credentials"

- **Solution**: Double-check your Access Key ID and Secret Access Key

### Google OAuth Issues

**Problem**: "Redirect URI mismatch"

- **Solution**: Ensure the redirect URI in Google Console exactly matches `http://localhost:3000/api/auth/callback/google`

**Problem**: "Access blocked: This app's request is invalid"

- **Solution**: Make sure you configured the OAuth consent screen

**Problem**: "Invalid client"

- **Solution**: Verify your Client ID and Secret are correct in `.env`

---

## 📚 Additional Resources

- [AWS SES Documentation](https://docs.aws.amazon.com/ses/)
- [Google OAuth 2.0 Guide](https://developers.google.com/identity/protocols/oauth2)
- [Better Auth Documentation](https://www.better-auth.com/docs)

---

## 🔒 Security Best Practices

1. **Never commit** `.env` file to git
2. **Rotate keys** regularly in production
3. **Use different credentials** for development and production
4. **Enable MFA** on your AWS and Google accounts
5. **Monitor usage** in AWS CloudWatch and Google Cloud Console
6. **Request minimum permissions** for IAM users
7. **Verify domain** ownership before production use
