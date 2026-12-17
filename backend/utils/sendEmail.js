const axios = require('axios');
const nodemailer = require('nodemailer');

const BREVO_EMAIL_URL = 'https://api.brevo.com/v3/smtp/email';
let transporter;

function getTransporter() {
  const requiredSettings = ['EMAIL_USER', 'EMAIL_APP_PASSWORD'];
  const missingSettings = requiredSettings.filter((setting) => !process.env[setting]?.trim());
  if (missingSettings.length > 0) {
    throw new Error(`Missing Gmail email configuration: ${missingSettings.join(', ')}`);
  }

  if (!transporter) {
    console.info('[Email] BREVO_API_KEY missing; using Gmail SMTP fallback.');
    console.info(`[Email] Gmail transport configured user=${process.env.EMAIL_USER}`);
    transporter = nodemailer.createTransport({
      service: 'gmail',
      auth: {
        user: process.env.EMAIL_USER,
        pass: process.env.EMAIL_APP_PASSWORD
      }
    });
  }

  return transporter;
}

function redactCredentials(message) {
  return [
    process.env.BREVO_API_KEY,
    process.env.EMAIL_USER,
    process.env.EMAIL_APP_PASSWORD
  ]
    .filter(Boolean)
    .reduce((result, credential) => result.split(credential).join('[redacted]'), message);
}

async function sendViaBrevo({ to, subject, text, html }, apiKey) {
  const senderEmail = process.env.FROM_EMAIL?.trim() || process.env.EMAIL_USER?.trim();
  if (!senderEmail) {
    throw new Error('Missing email sender configuration: set FROM_EMAIL or EMAIL_USER.');
  }

  const payload = {
    sender: { email: senderEmail },
    to: [{ email: to }],
    subject,
    ...(text !== undefined && { textContent: text }),
    ...(html !== undefined && { htmlContent: html })
  };
  const response = await axios.post(BREVO_EMAIL_URL, payload, {
    headers: {
      'api-key': apiKey,
      'content-type': 'application/json',
      accept: 'application/json'
    }
  });
  const info = response.data;
  if (!info || !info.messageId) {
    throw new Error('Brevo API returned no messageId.');
  }

  console.info(`[Email] Brevo accepted 1 recipient; messageId=${info.messageId}`);
  return info;
}

async function sendViaGmail({ to, subject, text, html }) {
  const info = await getTransporter().sendMail({
    from: process.env.EMAIL_USER,
    to,
    subject,
    text,
    html
  });

  const acceptedCount = Array.isArray(info.accepted) ? info.accepted.length : 0;
  const rejectedCount = Array.isArray(info.rejected) ? info.rejected.length : 0;
  if (acceptedCount === 0 || rejectedCount > 0) {
    const error = new Error(
      `Gmail did not accept all recipients (accepted: ${acceptedCount}, rejected: ${rejectedCount})`
    );
    error.code = 'EENVELOPE';
    throw error;
  }

  console.info(`[Email] Gmail accepted ${acceptedCount} recipient(s); messageId=${info.messageId}`);
  return info;
}

async function sendEmail(email) {
  try {
    const apiKey = process.env.BREVO_API_KEY?.trim();
    if (apiKey) {
      return await sendViaBrevo(email, apiKey);
    }
    return await sendViaGmail(email);
  } catch (error) {
    const code = error && typeof error.code === 'string' ? error.code : 'UNKNOWN';
    const message = error && typeof error.message === 'string' ? error.message : String(error);
    console.error(`[Email] Failed to send email (${code}): ${redactCredentials(message)}`);
    throw error;
  }
}

module.exports = sendEmail;
