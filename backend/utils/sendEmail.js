const nodemailer = require('nodemailer');

let transporter;

function getTransporter() {
  const requiredSettings = ['SMTP_HOST', 'SMTP_PORT', 'SMTP_USER', 'SMTP_PASS', 'FROM_EMAIL'];
  const missingSettings = requiredSettings.filter((setting) => !process.env[setting]);
  if (missingSettings.length > 0) {
    throw new Error(`Missing SMTP configuration: ${missingSettings.join(', ')}`);
  }

  const port = Number(process.env.SMTP_PORT);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error('SMTP_PORT must be a valid TCP port');
  }

  if (!transporter) {
    transporter = nodemailer.createTransport({
      host: process.env.SMTP_HOST,
      port,
      secure: port === 465,
      auth: {
        user: process.env.SMTP_USER,
        pass: process.env.SMTP_PASS
      }
    });
  }

  return transporter;
}

async function sendEmail({ to, subject, text, html }) {
  try {
    return await getTransporter().sendMail({
      from: process.env.FROM_EMAIL,
      to,
      subject,
      text,
      html
    });
  } catch (error) {
    const code = error && typeof error.code === 'string' ? error.code : 'UNKNOWN';
    console.error(`[Email] Failed to send email (${code}).`);
    throw error;
  }
}

module.exports = sendEmail;
