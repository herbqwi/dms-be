export const getVerificationEmailTemplate = (
  userName: string,
  verificationUrl: string,
  userImage?: string
): string => {
  return `
    <!DOCTYPE html>
    <html lang="en">
      <head>
        <meta charset="UTF-8">
        <meta name="viewport" content="width=device-width, initial-scale=1.0">
        <title>Verify Your Email</title>
      </head>
      <body style="margin: 0; padding: 0; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif; background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);">
        <table role="presentation" style="width: 100%; border-collapse: collapse; min-height: 100vh;">
          <tr>
            <td align="center" style="padding: 60px 20px;">
              <table role="presentation" style="max-width: 600px; width: 100%; border-collapse: collapse; background-color: #ffffff; border-radius: 16px; overflow: hidden; box-shadow: 0 20px 60px rgba(0, 0, 0, 0.3);">
                <tr>
                  <td style="background: linear-gradient(135deg, #667eea 0%, #764ba2 100%); padding: 48px 40px; text-align: center;">
                    ${userImage ? `<table role="presentation" style="margin: 0 auto 20px;"><tr><td><img src="${userImage}" alt="${userName}" style="width: 80px; height: 80px; border-radius: 50%; border: 4px solid rgba(255, 255, 255, 0.3); display: block;" /></td></tr></table>` : `<table role="presentation" style="width: 80px; height: 80px; margin: 0 auto 20px; background: rgba(255, 255, 255, 0.3); border-radius: 50%; border: 4px solid rgba(255, 255, 255, 0.2);"><tr><td style="text-align: center; vertical-align: middle; height: 80px;"><span style="font-size: 32px; color: #ffffff; font-weight: 700; line-height: 80px;">${userName.charAt(0).toUpperCase()}</span></td></tr></table>`}
                    <h1 style="margin: 0; font-size: 32px; color: #ffffff; font-weight: 700; letter-spacing: -0.5px;">
                      Welcome to Naab App
                    </h1>
                    <p style="margin: 12px 0 0; font-size: 16px; color: rgba(255, 255, 255, 0.9); font-weight: 400;">
                      Your Dental Management Solution
                    </p>
                  </td>
                </tr>
                <tr>
                  <td style="padding: 48px 40px;">
                    <p style="margin: 0 0 16px; font-size: 18px; color: #1f2937; font-weight: 600;">
                      Hi ${userName},
                    </p>
                    <p style="margin: 0 0 24px; font-size: 16px; color: #4b5563; line-height: 1.6;">
                      Thank you for joining Naab App! We're excited to have you on board. To get started and access all features, please verify your email address.
                    </p>
                    <table role="presentation" style="width: 100%; border-collapse: collapse;">
                      <tr>
                        <td align="center" style="padding: 32px 0;">
                          <a href="${verificationUrl}" style="display: inline-block; background: linear-gradient(135deg, #667eea 0%, #764ba2 100%); color: #ffffff; padding: 16px 48px; text-decoration: none; border-radius: 8px; font-size: 16px; font-weight: 600; box-shadow: 0 4px 12px rgba(102, 126, 234, 0.4); transition: transform 0.2s;">
                            Verify Email Address
                          </a>
                        </td>
                      </tr>
                    </table>
                    <div style="background: #f9fafb; border-left: 4px solid #667eea; padding: 16px 20px; border-radius: 4px; margin: 24px 0;">
                      <p style="margin: 0 0 8px; font-size: 13px; color: #6b7280; font-weight: 600; text-transform: uppercase; letter-spacing: 0.5px;">
                        Alternative Option
                      </p>
                      <p style="margin: 0 0 8px; font-size: 14px; color: #4b5563;">
                        If the button doesn't work, copy and paste this link:
                      </p>
                      <p style="margin: 0; font-size: 13px; color: #667eea; word-break: break-all; font-family: 'Courier New', monospace;">
                        ${verificationUrl}
                      </p>
                    </div>
                    <div style="border-top: 1px solid #e5e7eb; margin-top: 40px; padding-top: 24px;">
                      <p style="margin: 0; font-size: 13px; color: #9ca3af; line-height: 1.5;">
                        If you didn't create an account with Naab App, you can safely ignore this email. This verification link will expire in 24 hours.
                      </p>
                    </div>
                  </td>
                </tr>
                <tr>
                  <td style="background: #f9fafb; padding: 24px 40px; text-align: center;">
                    <p style="margin: 0 0 8px; font-size: 13px; color: #6b7280;">
                      © 2025 Naab App. All rights reserved.
                    </p>
                    <p style="margin: 0; font-size: 12px; color: #9ca3af;">
                      Naab App - Simplifying Practice Management
                    </p>
                  </td>
                </tr>
              </table>
            </td>
          </tr>
        </table>
      </body>
    </html>
  `;
};

export const getOtpVerificationEmailTemplate = (
  userName: string,
  otp: string,
  type: 'sign-in' | 'email-verification' | 'forget-password',
  userImage?: string
): string => {
  const typeMessages = {
    'sign-in': {
      title: 'Sign In Verification',
      description: 'Use this code to complete your sign-in to Naab App.',
    },
    'email-verification': {
      title: 'Verify Your Email',
      description: 'Use this code to verify your email address for Naab App.',
    },
    'forget-password': {
      title: 'Reset Your Password',
      description: 'Use this code to reset your password for Naab App.',
    },
  };

  const { title, description } = typeMessages[type];

  return `
    <!DOCTYPE html>
    <html lang="en">
      <head>
        <meta charset="UTF-8">
        <meta name="viewport" content="width=device-width, initial-scale=1.0">
        <title>${title}</title>
      </head>
      <body style="margin: 0; padding: 0; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif; background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);">
        <table role="presentation" style="width: 100%; border-collapse: collapse; min-height: 100vh;">
          <tr>
            <td align="center" style="padding: 60px 20px;">
              <table role="presentation" style="max-width: 600px; width: 100%; border-collapse: collapse; background-color: #ffffff; border-radius: 16px; overflow: hidden; box-shadow: 0 20px 60px rgba(0, 0, 0, 0.3);">
                <tr>
                  <td style="background: linear-gradient(135deg, #667eea 0%, #764ba2 100%); padding: 48px 40px; text-align: center;">
                    ${userImage ? `<table role="presentation" style="margin: 0 auto 20px;"><tr><td><img src="${userImage}" alt="${userName}" style="width: 80px; height: 80px; border-radius: 50%; border: 4px solid rgba(255, 255, 255, 0.3); display: block;" /></td></tr></table>` : `<table role="presentation" style="width: 80px; height: 80px; margin: 0 auto 20px; background: rgba(255, 255, 255, 0.3); border-radius: 50%; border: 4px solid rgba(255, 255, 255, 0.2);"><tr><td style="text-align: center; vertical-align: middle; height: 80px;"><span style="font-size: 32px; color: #ffffff; font-weight: 700; line-height: 80px;">${userName.charAt(0).toUpperCase()}</span></td></tr></table>`}
                    <h1 style="margin: 0; font-size: 32px; color: #ffffff; font-weight: 700; letter-spacing: -0.5px;">
                      ${title}
                    </h1>
                    <p style="margin: 12px 0 0; font-size: 16px; color: rgba(255, 255, 255, 0.9); font-weight: 400;">
                      Naab App - Your Dental Management Solution
                    </p>
                  </td>
                </tr>
                <tr>
                  <td style="padding: 48px 40px;">
                    <p style="margin: 0 0 16px; font-size: 18px; color: #1f2937; font-weight: 600;">
                      Hi ${userName},
                    </p>
                    <p style="margin: 0 0 32px; font-size: 16px; color: #4b5563; line-height: 1.6;">
                      ${description}
                    </p>
                    <table role="presentation" style="width: 100%; border-collapse: collapse;">
                      <tr>
                        <td align="center" style="padding: 24px 0;">
                          <div style="background: linear-gradient(135deg, rgba(102, 126, 234, 0.1) 0%, rgba(118, 75, 162, 0.1) 100%); border-radius: 16px; padding: 32px 48px; display: inline-block;">
                            <p style="margin: 0 0 8px; font-size: 14px; color: #6b7280; font-weight: 500; text-transform: uppercase; letter-spacing: 1px;">
                              Your Verification Code
                            </p>
                            <p style="margin: 0; font-size: 48px; color: #667eea; font-weight: 700; letter-spacing: 12px; font-family: 'Courier New', monospace;">
                              ${otp}
                            </p>
                          </div>
                        </td>
                      </tr>
                    </table>
                    <div style="background: #f9fafb; border-left: 4px solid #667eea; padding: 16px 20px; border-radius: 4px; margin: 24px 0;">
                      <p style="margin: 0; font-size: 14px; color: #4b5563;">
                        <strong>Security Tip:</strong> This code will expire in 5 minutes. Never share this code with anyone.
                      </p>
                    </div>
                    <div style="border-top: 1px solid #e5e7eb; margin-top: 40px; padding-top: 24px;">
                      <p style="margin: 0; font-size: 13px; color: #9ca3af; line-height: 1.5;">
                        If you didn't request this code, you can safely ignore this email. Someone may have entered your email address by mistake.
                      </p>
                    </div>
                  </td>
                </tr>
                <tr>
                  <td style="background: #f9fafb; padding: 24px 40px; text-align: center;">
                    <p style="margin: 0 0 8px; font-size: 13px; color: #6b7280;">
                      © 2025 Naab App. All rights reserved.
                    </p>
                    <p style="margin: 0; font-size: 12px; color: #9ca3af;">
                      Naab App - Simplifying Practice Management
                    </p>
                  </td>
                </tr>
              </table>
            </td>
          </tr>
        </table>
      </body>
    </html>
  `;
};

export const getOrganizationInviteTemplate = (
  inviterName: string,
  organizationName: string,
  inviteUrl: string,
  inviterImage?: string
): string => {
  return `
    <!DOCTYPE html>
    <html lang="en">
      <head>
        <meta charset="UTF-8">
        <meta name="viewport" content="width=device-width, initial-scale=1.0">
        <title>Organization Invitation</title>
      </head>
      <body style="margin: 0; padding: 0; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif; background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);">
        <table role="presentation" style="width: 100%; border-collapse: collapse; min-height: 100vh;">
          <tr>
            <td align="center" style="padding: 60px 20px;">
              <table role="presentation" style="max-width: 600px; width: 100%; border-collapse: collapse; background-color: #ffffff; border-radius: 16px; overflow: hidden; box-shadow: 0 20px 60px rgba(0, 0, 0, 0.3);">
                <tr>
                  <td style="background: linear-gradient(135deg, #667eea 0%, #764ba2 100%); padding: 48px 40px; text-align: center;">
                    ${inviterImage ? `<table role="presentation" style="margin: 0 auto 20px;"><tr><td><img src="${inviterImage}" alt="${inviterName}" style="width: 80px; height: 80px; border-radius: 50%; border: 4px solid rgba(255, 255, 255, 0.3); display: block;" /></td></tr></table>` : `<table role="presentation" style="width: 80px; height: 80px; margin: 0 auto 20px; background: rgba(255, 255, 255, 0.3); border-radius: 50%; border: 4px solid rgba(255, 255, 255, 0.2);"><tr><td style="text-align: center; vertical-align: middle; height: 80px;"><span style="font-size: 32px; color: #ffffff; font-weight: 700; line-height: 80px;">${inviterName.charAt(0).toUpperCase()}</span></td></tr></table>`}
                    <h1 style="margin: 0; font-size: 32px; color: #ffffff; font-weight: 700; letter-spacing: -0.5px;">
                      You're Invited!
                    </h1>
                    <p style="margin: 12px 0 0; font-size: 16px; color: rgba(255, 255, 255, 0.9); font-weight: 400;">
                      Join ${organizationName}
                    </p>
                  </td>
                </tr>
                <tr>
                  <td style="padding: 48px 40px;">
                    <div style="background: linear-gradient(135deg, rgba(102, 126, 234, 0.1) 0%, rgba(118, 75, 162, 0.1) 100%); border-radius: 12px; padding: 24px; margin-bottom: 32px;">
                      <p style="margin: 0 0 8px; font-size: 14px; color: #6b7280; font-weight: 500;">
                        Invited by
                      </p>
                      <p style="margin: 0; font-size: 20px; color: #1f2937; font-weight: 600;">
                        ${inviterName}
                      </p>
                    </div>
                    <p style="margin: 0 0 24px; font-size: 16px; color: #4b5563; line-height: 1.6;">
                      You've been invited to join <strong style="color: #667eea;">${organizationName}</strong> on Naab App. Accept this invitation to collaborate and manage dental practice operations together.
                    </p>
                    <table role="presentation" style="width: 100%; border-collapse: collapse;">
                      <tr>
                        <td align="center" style="padding: 32px 0;">
                          <a href="${inviteUrl}" style="display: inline-block; background: linear-gradient(135deg, #667eea 0%, #764ba2 100%); color: #ffffff; padding: 16px 48px; text-decoration: none; border-radius: 8px; font-size: 16px; font-weight: 600; box-shadow: 0 4px 12px rgba(102, 126, 234, 0.4); transition: transform 0.2s;">
                            Accept Invitation
                          </a>
                        </td>
                      </tr>
                    </table>
                    <div style="background: #f9fafb; border-left: 4px solid #667eea; padding: 16px 20px; border-radius: 4px; margin: 24px 0;">
                      <p style="margin: 0 0 8px; font-size: 13px; color: #6b7280; font-weight: 600; text-transform: uppercase; letter-spacing: 0.5px;">
                        Alternative Option
                      </p>
                      <p style="margin: 0 0 8px; font-size: 14px; color: #4b5563;">
                        If the button doesn't work, copy and paste this link:
                      </p>
                      <p style="margin: 0; font-size: 13px; color: #667eea; word-break: break-all; font-family: 'Courier New', monospace;">
                        ${inviteUrl}
                      </p>
                    </div>
                    <div style="border-top: 1px solid #e5e7eb; margin-top: 40px; padding-top: 24px;">
                      <p style="margin: 0; font-size: 13px; color: #9ca3af; line-height: 1.5;">
                        If you weren't expecting this invitation, you can safely ignore this email. This invitation link will expire based on the organization's settings.
                      </p>
                    </div>
                  </td>
                </tr>
                <tr>
                  <td style="background: #f9fafb; padding: 24px 40px; text-align: center;">
                    <p style="margin: 0 0 8px; font-size: 13px; color: #6b7280;">
                      © 2025 Naab App. All rights reserved.
                    </p>
                    <p style="margin: 0; font-size: 12px; color: #9ca3af;">
                      Naab App - Simplifying Practice Management
                    </p>
                  </td>
                </tr>
              </table>
            </td>
          </tr>
        </table>
      </body>
    </html>
  `;
};

export const getOwnershipTransferTemplate = (
  inviterName: string,
  organizationName: string,
  inviteUrl: string,
  inviterImage?: string
): string => {
  return `
    <!DOCTYPE html>
    <html lang="en">
      <head>
        <meta charset="UTF-8">
        <meta name="viewport" content="width=device-width, initial-scale=1.0">
        <title>Ownership Transfer Invitation</title>
      </head>
      <body style="margin: 0; padding: 0; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif; background: linear-gradient(135deg, #9333ea 0%, #7c3aed 100%);">
        <table role="presentation" style="width: 100%; border-collapse: collapse; min-height: 100vh;">
          <tr>
            <td align="center" style="padding: 60px 20px;">
              <table role="presentation" style="max-width: 600px; width: 100%; border-collapse: collapse; background-color: #ffffff; border-radius: 16px; overflow: hidden; box-shadow: 0 20px 60px rgba(0, 0, 0, 0.3);">
                <tr>
                  <td style="background: linear-gradient(135deg, #9333ea 0%, #7c3aed 100%); padding: 48px 40px; text-align: center;">
                    ${inviterImage ? `<table role="presentation" style="margin: 0 auto 20px;"><tr><td><img src="${inviterImage}" alt="${inviterName}" style="width: 80px; height: 80px; border-radius: 50%; border: 4px solid rgba(255, 255, 255, 0.3); display: block;" /></td></tr></table>` : `<table role="presentation" style="width: 80px; height: 80px; margin: 0 auto 20px; background: rgba(255, 255, 255, 0.3); border-radius: 50%; border: 4px solid rgba(255, 255, 255, 0.2);"><tr><td style="text-align: center; vertical-align: middle; height: 80px;"><span style="font-size: 32px; color: #ffffff; font-weight: 700; line-height: 80px;">${inviterName.charAt(0).toUpperCase()}</span></td></tr></table>`}
                    <h1 style="margin: 0; font-size: 32px; color: #ffffff; font-weight: 700; letter-spacing: -0.5px;">
                      Ownership Transfer
                    </h1>
                    <p style="margin: 12px 0 0; font-size: 16px; color: rgba(255, 255, 255, 0.9); font-weight: 400;">
                      ${organizationName}
                    </p>
                  </td>
                </tr>
                <tr>
                  <td style="padding: 48px 40px;">
                    <div style="background: linear-gradient(135deg, rgba(147, 51, 234, 0.1) 0%, rgba(124, 58, 237, 0.1) 100%); border-radius: 12px; padding: 24px; margin-bottom: 32px;">
                      <p style="margin: 0 0 8px; font-size: 14px; color: #6b7280; font-weight: 500;">
                        Transfer initiated by
                      </p>
                      <p style="margin: 0; font-size: 20px; color: #1f2937; font-weight: 600;">
                        ${inviterName}
                      </p>
                    </div>
                    <p style="margin: 0 0 24px; font-size: 16px; color: #4b5563; line-height: 1.6;">
                      You've been selected to become the new owner of <strong style="color: #9333ea;">${organizationName}</strong> on Naab App. By accepting this invitation, you will receive full ownership and administrative control of this clinic.
                    </p>
                    <div style="background: #fef3c7; border-left: 4px solid #f59e0b; padding: 16px 20px; border-radius: 4px; margin: 24px 0;">
                      <p style="margin: 0; font-size: 14px; color: #92400e;">
                        <strong>Important:</strong> Once you accept, the current owner's account will be scheduled for deletion. This action cannot be undone.
                      </p>
                    </div>
                    <table role="presentation" style="width: 100%; border-collapse: collapse;">
                      <tr>
                        <td align="center" style="padding: 32px 0;">
                          <a href="${inviteUrl}" style="display: inline-block; background: linear-gradient(135deg, #9333ea 0%, #7c3aed 100%); color: #ffffff; padding: 16px 48px; text-decoration: none; border-radius: 8px; font-size: 16px; font-weight: 600; box-shadow: 0 4px 12px rgba(147, 51, 234, 0.4); transition: transform 0.2s;">
                            Accept Ownership
                          </a>
                        </td>
                      </tr>
                    </table>
                    <div style="background: #f9fafb; border-left: 4px solid #9333ea; padding: 16px 20px; border-radius: 4px; margin: 24px 0;">
                      <p style="margin: 0 0 8px; font-size: 13px; color: #6b7280; font-weight: 600; text-transform: uppercase; letter-spacing: 0.5px;">
                        Alternative Option
                      </p>
                      <p style="margin: 0 0 8px; font-size: 14px; color: #4b5563;">
                        If the button doesn't work, copy and paste this link:
                      </p>
                      <p style="margin: 0; font-size: 13px; color: #9333ea; word-break: break-all; font-family: 'Courier New', monospace;">
                        ${inviteUrl}
                      </p>
                    </div>
                    <div style="border-top: 1px solid #e5e7eb; margin-top: 40px; padding-top: 24px;">
                      <p style="margin: 0; font-size: 13px; color: #9ca3af; line-height: 1.5;">
                        If you weren't expecting this invitation or don't want to become the owner, you can safely ignore this email. This invitation link will expire in 48 hours.
                      </p>
                    </div>
                  </td>
                </tr>
                <tr>
                  <td style="background: #f9fafb; padding: 24px 40px; text-align: center;">
                    <p style="margin: 0 0 8px; font-size: 13px; color: #6b7280;">
                      © 2025 Naab App. All rights reserved.
                    </p>
                    <p style="margin: 0; font-size: 12px; color: #9ca3af;">
                      Naab App - Simplifying Practice Management
                    </p>
                  </td>
                </tr>
              </table>
            </td>
          </tr>
        </table>
      </body>
    </html>
  `;
};
