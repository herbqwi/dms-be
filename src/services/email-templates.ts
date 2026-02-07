const COLORS = {
  primary: '#2e6acd',
  primaryLight: '#eaf0fa',
  purple: '#9333ea',
  purpleBg: '#f3e8ff',
  textPrimary: '#0a0a0a',
  textSecondary: '#525252',
  textTertiary: '#737373',
  backgroundBase: '#ffffff',
  backgroundSurface: '#fbfcfe',
  backgroundElevated: '#f5f5f5',
  border: '#e5e5e5',
  warning: '#eab308',
  warningBg: '#fefce8',
};

const baseLayout = (content: string): string => `
<!DOCTYPE html>
<html lang="en">
  <head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
  </head>
  <body style="margin: 0; padding: 0; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; background-color: ${COLORS.backgroundSurface};">
    <table role="presentation" style="width: 100%; border-collapse: collapse;">
      <tr>
        <td align="center" style="padding: 48px 20px;">
          <table role="presentation" style="max-width: 480px; width: 100%; border-collapse: collapse; background-color: ${COLORS.backgroundBase}; border-radius: 12px; border: 1px solid ${COLORS.border};">
            ${content}
          </table>
          <p style="margin: 24px 0 0; font-size: 12px; color: ${COLORS.textTertiary};">
            © ${new Date().getFullYear()} Naab
          </p>
        </td>
      </tr>
    </table>
  </body>
</html>
`;

const getInitial = (name: string): string => {
  const trimmed = name?.trim();
  if (!trimmed) return '?';
  return trimmed[0]?.toUpperCase() ?? '?';
};

const avatar = (name: string, image?: string, color: string = COLORS.primary): string => {
  if (image) {
    return `
      <table role="presentation" style="border-collapse: collapse; margin: 0 auto;">
        <tr>
          <td style="width: 48px; height: 48px; text-align: center; vertical-align: middle;">
            <img src="${image}" alt="${name}" width="48" height="48" border="0" style="width: 48px; height: 48px; border-radius: 50%; display: block; object-fit: cover;" />
          </td>
        </tr>
      </table>
    `;
  }
  return `
    <table role="presentation" style="border-collapse: collapse; margin: 0 auto;">
      <tr>
        <td style="width: 48px; height: 48px; border-radius: 50%; background-color: ${color}; text-align: center; vertical-align: middle;">
          <span style="font-size: 20px; color: #ffffff; font-weight: 600; line-height: 1;">${getInitial(name)}</span>
        </td>
      </tr>
    </table>
  `;
};

const button = (text: string, url: string, color: string = COLORS.primary): string => `
  <a href="${url}" style="display: inline-block; background-color: ${color}; color: #ffffff; padding: 12px 32px; text-decoration: none; border-radius: 8px; font-size: 14px; font-weight: 500;">
    ${text}
  </a>
`;

export const getVerificationEmailTemplate = (
  userName: string,
  verificationUrl: string,
  userImage?: string
): string => {
  return baseLayout(`
    <tr>
      <td style="padding: 32px 32px 24px; text-align: center;">
        ${avatar(userName, userImage)}
      </td>
    </tr>
    <tr>
      <td style="padding: 0 32px;">
        <h1 style="margin: 0 0 8px; font-size: 20px; color: ${COLORS.textPrimary}; font-weight: 600; text-align: center;">
          Verify your email
        </h1>
        <p style="margin: 0 0 24px; font-size: 14px; color: ${COLORS.textSecondary}; line-height: 1.6; text-align: center;">
          Hi ${userName}, click the button below to verify your email address.
        </p>
      </td>
    </tr>
    <tr>
      <td align="center" style="padding: 0 32px 24px;">
        ${button('Verify Email', verificationUrl)}
      </td>
    </tr>
    <tr>
      <td style="padding: 0 32px 32px;">
        <p style="margin: 0; font-size: 12px; color: ${COLORS.textTertiary}; text-align: center;">
          This link expires in 24 hours. If the button doesn't work, <a href="${verificationUrl}" style="color: ${COLORS.primary}; text-decoration: underline;">click here</a>.
        </p>
        <p style="margin: 8px 0 0; font-size: 12px; color: ${COLORS.textTertiary}; text-align: center;">
          If you didn't create an account, ignore this email.
        </p>
      </td>
    </tr>
  `);
};

export const getOtpVerificationEmailTemplate = (
  userName: string,
  otp: string,
  type: 'sign-in' | 'email-verification' | 'forget-password',
  userImage?: string
): string => {
  const typeMessages = {
    'sign-in': {
      title: 'Sign in code',
      description: 'Use this code to sign in to your account.',
    },
    'email-verification': {
      title: 'Verification code',
      description: 'Use this code to verify your email address.',
    },
    'forget-password': {
      title: 'Password reset code',
      description: 'Use this code to reset your password.',
    },
  };

  const { title, description } = typeMessages[type];

  return baseLayout(`
    <tr>
      <td style="padding: 32px 32px 24px; text-align: center;">
        ${avatar(userName, userImage)}
      </td>
    </tr>
    <tr>
      <td style="padding: 0 32px;">
        <h1 style="margin: 0 0 8px; font-size: 20px; color: ${COLORS.textPrimary}; font-weight: 600; text-align: center;">
          ${title}
        </h1>
        <p style="margin: 0 0 24px; font-size: 14px; color: ${COLORS.textSecondary}; line-height: 1.6; text-align: center;">
          Hi ${userName}, ${description.toLowerCase()}
        </p>
      </td>
    </tr>
    <tr>
      <td align="center" style="padding: 0 32px 24px;">
        <div style="background-color: ${COLORS.primaryLight}; border-radius: 8px; padding: 20px 32px; display: inline-block;">
          <p style="margin: 0; font-size: 32px; color: ${COLORS.primary}; font-weight: 700; letter-spacing: 8px; font-family: monospace;">
            ${otp}
          </p>
        </div>
      </td>
    </tr>
    <tr>
      <td style="padding: 0 32px 32px;">
        <p style="margin: 0; font-size: 12px; color: ${COLORS.textTertiary}; text-align: center;">
          This code expires in 5 minutes. Never share it with anyone.
        </p>
      </td>
    </tr>
  `);
};

export const getOrganizationInviteTemplate = (
  inviterName: string,
  organizationName: string,
  inviteUrl: string,
  inviterImage?: string
): string => {
  return baseLayout(`
    <tr>
      <td style="padding: 32px 32px 24px; text-align: center;">
        ${avatar(inviterName, inviterImage)}
      </td>
    </tr>
    <tr>
      <td style="padding: 0 32px;">
        <h1 style="margin: 0 0 8px; font-size: 20px; color: ${COLORS.textPrimary}; font-weight: 600; text-align: center;">
          You're invited
        </h1>
        <p style="margin: 0 0 24px; font-size: 14px; color: ${COLORS.textSecondary}; line-height: 1.6; text-align: center;">
          <strong>${inviterName}</strong> invited you to join <strong>${organizationName}</strong> on Naab.
        </p>
      </td>
    </tr>
    <tr>
      <td align="center" style="padding: 0 32px 24px;">
        ${button('Accept Invitation', inviteUrl)}
      </td>
    </tr>
    <tr>
      <td style="padding: 0 32px 32px;">
        <p style="margin: 0; font-size: 12px; color: ${COLORS.textTertiary}; text-align: center;">
          If the button doesn't work, <a href="${inviteUrl}" style="color: ${COLORS.primary}; text-decoration: underline;">click here</a>.
        </p>
        <p style="margin: 8px 0 0; font-size: 12px; color: ${COLORS.textTertiary}; text-align: center;">
          If you weren't expecting this invitation, you can ignore this email.
        </p>
      </td>
    </tr>
  `);
};

export const get2FAOtpEmailTemplate = (
  userName: string,
  otp: string,
  userImage?: string
): string => {
  return baseLayout(`
    <tr>
      <td style="padding: 32px 32px 24px; text-align: center;">
        ${avatar(userName, userImage)}
      </td>
    </tr>
    <tr>
      <td style="padding: 0 32px;">
        <h1 style="margin: 0 0 8px; font-size: 20px; color: ${COLORS.textPrimary}; font-weight: 600; text-align: center;">
          Two-Factor Authentication
        </h1>
        <p style="margin: 0 0 24px; font-size: 14px; color: ${COLORS.textSecondary}; line-height: 1.6; text-align: center;">
          Hi ${userName}, use this code to verify your identity.
        </p>
      </td>
    </tr>
    <tr>
      <td align="center" style="padding: 0 32px 24px;">
        <div style="background-color: ${COLORS.primaryLight}; border-radius: 8px; padding: 20px 32px; display: inline-block;">
          <p style="margin: 0; font-size: 32px; color: ${COLORS.primary}; font-weight: 700; letter-spacing: 8px; font-family: monospace;">
            ${otp}
          </p>
        </div>
      </td>
    </tr>
    <tr>
      <td style="padding: 0 32px 32px;">
        <p style="margin: 0; font-size: 12px; color: ${COLORS.textTertiary}; text-align: center;">
          This code expires in 5 minutes. If you didn't request this, please secure your account immediately.
        </p>
      </td>
    </tr>
  `);
};

export const getOwnershipTransferTemplate = (
  inviterName: string,
  organizationName: string,
  inviteUrl: string,
  inviterImage?: string
): string => {
  return baseLayout(`
    <tr>
      <td style="padding: 32px 32px 24px; text-align: center;">
        ${avatar(inviterName, inviterImage, COLORS.purple)}
      </td>
    </tr>
    <tr>
      <td style="padding: 0 32px;">
        <h1 style="margin: 0 0 8px; font-size: 20px; color: ${COLORS.textPrimary}; font-weight: 600; text-align: center;">
          Ownership transfer
        </h1>
        <p style="margin: 0 0 24px; font-size: 14px; color: ${COLORS.textSecondary}; line-height: 1.6; text-align: center;">
          <strong>${inviterName}</strong> wants to transfer ownership of <strong>${organizationName}</strong> to you.
        </p>
      </td>
    </tr>
    <tr>
      <td style="padding: 0 32px 24px;">
        <div style="background-color: ${COLORS.warningBg}; border-radius: 8px; padding: 12px 16px;">
          <p style="margin: 0; font-size: 13px; color: #92400e;">
            Once accepted, the current owner's account will be scheduled for deletion.
          </p>
        </div>
      </td>
    </tr>
    <tr>
      <td align="center" style="padding: 0 32px 24px;">
        ${button('Accept Ownership', inviteUrl, COLORS.purple)}
      </td>
    </tr>
    <tr>
      <td style="padding: 0 32px 32px;">
        <p style="margin: 0; font-size: 12px; color: ${COLORS.textTertiary}; text-align: center;">
          This link expires in 48 hours. If the button doesn't work, <a href="${inviteUrl}" style="color: ${COLORS.purple}; text-decoration: underline;">click here</a>.
        </p>
        <p style="margin: 8px 0 0; font-size: 12px; color: ${COLORS.textTertiary}; text-align: center;">
          If you don't want to become the owner, ignore this email.
        </p>
      </td>
    </tr>
  `);
};

export const getOwnershipTransferOtpTemplate = (
  userName: string,
  organizationName: string,
  newOwnerName: string,
  otp: string,
  userImage?: string
): string => {
  return baseLayout(`
    <tr>
      <td style="padding: 32px 32px 24px; text-align: center;">
        ${avatar(userName, userImage, COLORS.purple)}
      </td>
    </tr>
    <tr>
      <td style="padding: 0 32px;">
        <h1 style="margin: 0 0 8px; font-size: 20px; color: ${COLORS.textPrimary}; font-weight: 600; text-align: center;">
          Ownership Transfer Verification
        </h1>
        <p style="margin: 0 0 24px; font-size: 14px; color: ${COLORS.textSecondary}; line-height: 1.6; text-align: center;">
          Hi ${userName}, use this code to confirm transferring ownership of <strong>${organizationName}</strong> to <strong>${newOwnerName}</strong>.
        </p>
      </td>
    </tr>
    <tr>
      <td align="center" style="padding: 0 32px 24px;">
        <div style="background-color: ${COLORS.purpleBg}; border-radius: 8px; padding: 20px 32px; display: inline-block;">
          <p style="margin: 0; font-size: 32px; color: ${COLORS.purple}; font-weight: 700; letter-spacing: 8px; font-family: monospace;">
            ${otp}
          </p>
        </div>
      </td>
    </tr>
    <tr>
      <td style="padding: 0 32px 24px;">
        <div style="background-color: ${COLORS.warningBg}; border-radius: 8px; padding: 12px 16px;">
          <p style="margin: 0; font-size: 13px; color: #92400e;">
            After transfer, you will be demoted to admin and the new owner will have full control.
          </p>
        </div>
      </td>
    </tr>
    <tr>
      <td style="padding: 0 32px 32px;">
        <p style="margin: 0; font-size: 12px; color: ${COLORS.textTertiary}; text-align: center;">
          This code expires in 5 minutes. Never share it with anyone.
        </p>
      </td>
    </tr>
  `);
};
