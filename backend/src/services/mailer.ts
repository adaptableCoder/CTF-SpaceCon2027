import nodemailer from 'nodemailer';
import { env } from '../config/env';

export function isMailerConfigured(): boolean {
  return Boolean(env.SMTP_HOST && env.SMTP_PORT && env.SMTP_USER && env.SMTP_PASS);
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function buildCredentialsEmail(params: {
  teamName: string;
  username: string;
  password: string;
}): { subject: string; text: string; html: string } {
  const loginUrl = `${env.FRONTEND_URL}/login`;
  const subject = "SPACECON'27 CTF: Your Team Login Credentials";

  const text = [
    `Hello Team ${params.teamName},`,
    '',
    "Here are your official login credentials for the SPACECON'27 Capture The Flag platform:",
    '',
    `Login URL: ${loginUrl}`,
    `Username: ${params.username}`,
    `Password: ${params.password}`,
    '',
    'Please do not share these credentials outside your team (Rulebook Section 2.8).',
    'Reporting and login open at 12:00 noon IST at NSUT Main Campus, Dwarka.',
    '',
    "Best of luck,\nSPACECON'27 Organising Team",
  ].join('\n');

  const safeTeam = escapeHtml(params.teamName);
  const safeUser = escapeHtml(params.username);
  const safePass = escapeHtml(params.password);
  const safeUrl = escapeHtml(loginUrl);
  const safeLogoUrl = escapeHtml(`${env.FRONTEND_URL.replace(/\/$/, '')}/white_logo_withoutbg.png`);

  const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeHtml(subject)}</title>
</head>
<body style="margin:0;padding:24px;background-color:#F7EBE3;font-family:'Segoe UI',Arial,sans-serif;color:#1a1715;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:560px;margin:0 auto;background-color:#ffffff;border:1px solid #DED0BE;border-radius:14px;overflow:hidden;">
    <tr>
      <td style="background-color:#1a1715;padding:22px 28px;">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0">
          <tr>
            <td style="width:1%;vertical-align:middle;padding-right:16px;">
              <img src="${safeLogoUrl}" alt="SPACECON'27" height="38" style="display:block;height:38px;width:auto;" />
            </td>
            <td style="vertical-align:middle;">
              <div style="font-size:11px;letter-spacing:2px;text-transform:uppercase;color:#DC5849;font-weight:700;">SPACECON'27</div>
              <div style="font-size:20px;font-weight:700;color:#F7EBE3;margin-top:4px;">Capture The Flag: Team Credentials</div>
            </td>
          </tr>
        </table>
      </td>
    </tr>
    <tr>
      <td style="padding:28px;">
        <p style="margin:0 0 14px;font-size:15px;line-height:1.6;">
          Hello <strong>Team ${safeTeam}</strong>,
        </p>
        <p style="margin:0 0 20px;font-size:14px;line-height:1.6;color:#4d433b;">
          Your team is registered for the SPACECON'27 Capture The Flag competition. Use the credentials below to sign in on event day:
        </p>

        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color:#F7EBE3;border:1px solid #E8DFCF;border-radius:10px;margin-bottom:22px;">
          <tr>
            <td style="padding:16px 20px;">
              <div style="font-size:11px;text-transform:uppercase;letter-spacing:1px;color:#786a5e;margin-bottom:4px;">Username</div>
              <div style="font-family:Consolas,'Courier New',monospace;font-size:15px;font-weight:700;color:#1a1715;margin-bottom:14px;">${safeUser}</div>
              <div style="font-size:11px;text-transform:uppercase;letter-spacing:1px;color:#786a5e;margin-bottom:4px;">Password</div>
              <div style="font-family:Consolas,'Courier New',monospace;font-size:15px;font-weight:700;color:#953F4A;">${safePass}</div>
            </td>
          </tr>
        </table>

        <div style="margin-bottom:22px;">
          <a href="${safeUrl}" target="_blank" rel="noopener noreferrer" style="display:inline-block;background-color:#953F4A;color:#F7EBE3;text-decoration:none;font-size:14px;font-weight:600;padding:11px 22px;border-radius:8px;">
            Open Team Login
          </a>
        </div>

        <p style="margin:0 0 10px;font-size:12px;line-height:1.6;color:#5e5349;">
          <strong>Important:</strong> Do not share these credentials outside your team (Rulebook Section 2.8). Reporting and login open at <strong>12:00 noon IST</strong> at NSUT Main Campus, Dwarka.
        </p>
        <p style="margin:18px 0 0;font-size:13px;color:#1a1715;">
          Best of luck,<br />
          <strong>SPACECON'27 Organising Team</strong>
        </p>
      </td>
    </tr>
  </table>
</body>
</html>`;

  return { subject, text, html };
}

let pooledTransporter: ReturnType<typeof nodemailer.createTransport> | null = null;

function getTransporter() {
  if (!pooledTransporter) {
    pooledTransporter = nodemailer.createTransport({
      host: env.SMTP_HOST,
      port: env.SMTP_PORT,
      secure: env.SMTP_PORT === 465,
      pool: true,
      maxConnections: 3,
      maxMessages: 100,
      auth: {
        user: env.SMTP_USER,
        pass: env.SMTP_PASS,
      },
    });
  }
  return pooledTransporter;
}

export async function sendCredentialsEmail(params: {
  to: string;
  teamName: string;
  username: string;
  password: string;
}): Promise<void> {
  if (!isMailerConfigured()) {
    throw new Error(
      'SMTP is not configured. Set SMTP_HOST, SMTP_PORT, SMTP_USER, and SMTP_PASS in backend/.env'
    );
  }

  const transporter = getTransporter();
  const { subject, text, html } = buildCredentialsEmail(params);

  await transporter.sendMail({
    from: env.SMTP_FROM || env.SMTP_USER,
    to: params.to,
    subject,
    text,
    html,
  });
}
