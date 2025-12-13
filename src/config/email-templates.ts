export const getVerificationEmailTemplate = (userName: string, verificationUrl: string): string => {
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
                    <div style="width: 80px; height: 80px; background: rgba(255, 255, 255, 0.2); border-radius: 50%; margin: 0 auto 20px; display: flex; align-items: center; justify-content: center; backdrop-filter: blur(10px);">
                      <svg width="48" height="48" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
                        <path d="M12 2L2 7L12 12L22 7L12 2Z" stroke="white" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
                        <path d="M2 17L12 22L22 17" stroke="white" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
                        <path d="M2 12L12 17L22 12" stroke="white" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
                      </svg>
                    </div>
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
      <body style="margin: 0; padding: 0; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif; background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);">
        <table role="presentation" style="width: 100%; border-collapse: collapse; min-height: 100vh;">
          <tr>
            <td align="center" style="padding: 60px 20px;">
              <table role="presentation" style="max-width: 600px; width: 100%; border-collapse: collapse; background-color: #ffffff; border-radius: 16px; overflow: hidden; box-shadow: 0 20px 60px rgba(0, 0, 0, 0.3);">
                <tr>
                  <td style="background: linear-gradient(135deg, #667eea 0%, #764ba2 100%); padding: 48px 40px; text-align: center;">
                    <div style="width: 80px; height: 80px; background: rgba(255, 255, 255, 0.2); border-radius: 50%; margin: 0 auto 20px; display: flex; align-items: center; justify-content: center; backdrop-filter: blur(10px);">
                      <svg width="48" height="48" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
                        <path d="M17 21V19C17 17.9391 16.5786 16.9217 15.8284 16.1716C15.0783 15.4214 14.0609 15 13 15H5C3.93913 15 2.92172 15.4214 2.17157 16.1716C1.42143 16.9217 1 17.9391 1 19V21" stroke="white" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
                        <path d="M9 11C11.2091 11 13 9.20914 13 7C13 4.79086 11.2091 3 9 3C6.79086 3 5 4.79086 5 7C5 9.20914 6.79086 11 9 11Z" stroke="white" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
                        <path d="M23 21V19C22.9993 18.1137 22.7044 17.2528 22.1614 16.5523C21.6184 15.8519 20.8581 15.3516 20 15.13" stroke="white" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
                        <path d="M16 3.13C16.8604 3.35031 17.623 3.85071 18.1676 4.55232C18.7122 5.25392 19.0078 6.11683 19.0078 7.005C19.0078 7.89318 18.7122 8.75608 18.1676 9.45769C17.623 10.1593 16.8604 10.6597 16 10.88" stroke="white" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
                      </svg>
                    </div>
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
