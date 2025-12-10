export const getVerificationEmailTemplate = (userName: string, verificationUrl: string): string => {
  return `
    <!DOCTYPE html>
    <html lang="en">
      <head>
        <meta charset="UTF-8">
        <meta name="viewport" content="width=device-width, initial-scale=1.0">
        <title>Verify Your Email</title>
      </head>
      <body style="margin: 0; padding: 0; font-family: Arial, sans-serif; line-height: 1.6; color: #333; background-color: #f4f4f4;">
        <table role="presentation" style="width: 100%; border-collapse: collapse;">
          <tr>
            <td align="center" style="padding: 40px 0;">
              <table role="presentation" style="width: 600px; border-collapse: collapse; background-color: #ffffff; box-shadow: 0 2px 4px rgba(0,0,0,0.1);">
                <tr>
                  <td style="padding: 40px 30px;">
                    <h1 style="margin: 0 0 20px 0; font-size: 24px; color: #2563eb; font-weight: 600;">
                      Welcome to DMS!
                    </h1>
                    <p style="margin: 0 0 20px 0; font-size: 16px;">
                      Hi ${userName},
                    </p>
                    <p style="margin: 0 0 30px 0; font-size: 16px;">
                      Thank you for signing up for our Dental Management System. Please verify your email address to get started.
                    </p>
                    <table role="presentation" style="width: 100%; border-collapse: collapse;">
                      <tr>
                        <td align="center" style="padding: 20px 0;">
                          <a href="${verificationUrl}" style="display: inline-block; background-color: #2563eb; color: #ffffff; padding: 14px 40px; text-decoration: none; border-radius: 6px; font-size: 16px; font-weight: 600;">
                            Verify Email Address
                          </a>
                        </td>
                      </tr>
                    </table>
                    <p style="margin: 30px 0 10px 0; font-size: 14px; color: #666;">
                      Or copy and paste this link into your browser:
                    </p>
                    <p style="margin: 0 0 30px 0; font-size: 13px; color: #2563eb; word-break: break-all;">
                      ${verificationUrl}
                    </p>
                    <hr style="border: none; border-top: 1px solid #e5e7eb; margin: 30px 0;">
                    <p style="margin: 0; font-size: 13px; color: #9ca3af;">
                      If you didn't create an account with DMS, you can safely ignore this email.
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
  inviteUrl: string
): string => {
  return `
    <!DOCTYPE html>
    <html lang="en">
      <head>
        <meta charset="UTF-8">
        <meta name="viewport" content="width=device-width, initial-scale=1.0">
        <title>Organization Invitation</title>
      </head>
      <body style="margin: 0; padding: 0; font-family: Arial, sans-serif; line-height: 1.6; color: #333; background-color: #f4f4f4;">
        <table role="presentation" style="width: 100%; border-collapse: collapse;">
          <tr>
            <td align="center" style="padding: 40px 0;">
              <table role="presentation" style="width: 600px; border-collapse: collapse; background-color: #ffffff; box-shadow: 0 2px 4px rgba(0,0,0,0.1);">
                <tr>
                  <td style="padding: 40px 30px;">
                    <h1 style="margin: 0 0 20px 0; font-size: 24px; color: #2563eb; font-weight: 600;">
                      You've Been Invited!
                    </h1>
                    <p style="margin: 0 0 20px 0; font-size: 16px;">
                      ${inviterName} has invited you to join <strong>${organizationName}</strong> on the Dental Management System.
                    </p>
                    <p style="margin: 0 0 30px 0; font-size: 16px;">
                      Click the button below to accept the invitation and join the organization.
                    </p>
                    <table role="presentation" style="width: 100%; border-collapse: collapse;">
                      <tr>
                        <td align="center" style="padding: 20px 0;">
                          <a href="${inviteUrl}" style="display: inline-block; background-color: #2563eb; color: #ffffff; padding: 14px 40px; text-decoration: none; border-radius: 6px; font-size: 16px; font-weight: 600;">
                            Accept Invitation
                          </a>
                        </td>
                      </tr>
                    </table>
                    <p style="margin: 30px 0 10px 0; font-size: 14px; color: #666;">
                      Or copy and paste this link into your browser:
                    </p>
                    <p style="margin: 0 0 30px 0; font-size: 13px; color: #2563eb; word-break: break-all;">
                      ${inviteUrl}
                    </p>
                    <hr style="border: none; border-top: 1px solid #e5e7eb; margin: 30px 0;">
                    <p style="margin: 0; font-size: 13px; color: #9ca3af;">
                      If you weren't expecting this invitation, you can safely ignore this email.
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
