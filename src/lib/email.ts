import nodemailer from "nodemailer";

const SMTP_HOST = process.env.SMTP_HOST;
const SMTP_PORT = Number(process.env.SMTP_PORT || 465);
const SMTP_USER = process.env.SMTP_USER;
const SMTP_PASS = process.env.SMTP_PASS;
const SMTP_FROM = process.env.SMTP_FROM;

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (char) => {
    const entities: Record<string, string> = {
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;",
    };
    return entities[char];
  });
}

export async function sendPasswordResetEmail(
  recipient: string,
  resetUrl: string,
): Promise<void> {
  if (!SMTP_HOST || !SMTP_USER || !SMTP_PASS || !SMTP_FROM) {
    throw new Error("SMTP configuration is incomplete.");
  }

  if (![465, 587].includes(SMTP_PORT)) {
    throw new Error("Unsupported SMTP port.");
  }

  const transporter = nodemailer.createTransport({
    host: SMTP_HOST,
    port: SMTP_PORT,
    secure: SMTP_PORT === 465,
    auth: {
      user: SMTP_USER,
      pass: SMTP_PASS,
    },
    connectionTimeout: 10000,
    greetingTimeout: 10000,
    socketTimeout: 15000,
  });

  const safeUrl = escapeHtml(resetUrl);

  try {
    await transporter.sendMail({
      from: SMTP_FROM,
      to: recipient,
      subject: "CloudGuard - Password Reset Request",
      text: [
        "We received a request to reset your CloudGuard password.",
        "",
        `Use this link to choose a new password: ${resetUrl}`,
        "",
        "This link expires in 30 minutes and can only be used once.",
        "If you did not request this, you can safely ignore this email.",
      ].join("\n"),
      html: `
        <div style="font-family:Arial,sans-serif;max-width:560px;margin:auto;color:#172033;line-height:1.6">
          <h2>CloudGuard Password Reset</h2>
          <p>We received a request to reset your CloudGuard password.</p>
          <p>
            <a href="${safeUrl}"
               style="display:inline-block;padding:12px 22px;background:#172033;color:#ffffff;text-decoration:none;border-radius:6px">
              Reset Password
            </a>
          </p>
          <p>This link expires in <strong>30 minutes</strong> and can only be used once.</p>
          <p>If you did not request this, you can safely ignore this email.</p>
        </div>
      `,
    });
  } finally {
    transporter.close();
  }
}


export async function sendUserInvitationEmail(
  recipient: string,
  recipientName: string,
  setupUrl: string,
): Promise<void> {
  if (!SMTP_HOST || !SMTP_USER || !SMTP_PASS || !SMTP_FROM) {
    throw new Error("SMTP configuration is incomplete.");
  }

  if (![465, 587].includes(SMTP_PORT)) {
    throw new Error("Unsupported SMTP port.");
  }

  const transporter = nodemailer.createTransport({
    host: SMTP_HOST,
    port: SMTP_PORT,
    secure: SMTP_PORT === 465,
    auth: {
      user: SMTP_USER,
      pass: SMTP_PASS,
    },
    connectionTimeout: 10000,
    greetingTimeout: 10000,
    socketTimeout: 15000,
  });

  const safeName = escapeHtml(recipientName);
  const safeUrl = escapeHtml(setupUrl);

  try {
    await transporter.sendMail({
      from: SMTP_FROM,
      to: recipient,
      subject: "CloudGuard - Your Account Invitation",
      text: [
        `Hello ${recipientName},`,
        "",
        "An administrator has created a CloudGuard account for you.",
        "Use the link below to set your password and activate your access:",
        setupUrl,
        "",
        "This link expires in 30 minutes and can only be used once.",
        "If you were not expecting this invitation, you can ignore this email.",
      ].join("\n"),
      html: `
        <div style="font-family:Arial,sans-serif;max-width:560px;margin:auto;color:#172033;line-height:1.6">
          <h2>Welcome to CloudGuard</h2>
          <p>Hello ${safeName},</p>
          <p>An administrator has created a CloudGuard account for you.</p>
          <p>Use the button below to set your password and activate your access.</p>
          <p>
            <a href="${safeUrl}"
               style="display:inline-block;padding:12px 22px;background:#172033;color:#ffffff;text-decoration:none;border-radius:6px">
              Set Your Password
            </a>
          </p>
          <p>This link expires in <strong>30 minutes</strong> and can only be used once.</p>
          <p>If you were not expecting this invitation, you can ignore this email.</p>
        </div>
      `,
    });
  } finally {
    transporter.close();
  }
}
