const nodemailer = require('nodemailer');

let transporter;

function getTransporter() {
  const requiredSettings = ['EMAIL_USER', 'EMAIL_APP_PASSWORD'];
  const missingSettings = requiredSettings.filter((setting) => !process.env[setting]?.trim());
  if (missingSettings.length > 0) {
    throw new Error(`Missing Gmail email configuration: ${missingSettings.join(', ')}`);
  }

  if (!transporter) {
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
  return [process.env.EMAIL_USER, process.env.EMAIL_APP_PASSWORD]
    .filter(Boolean)
    .reduce((result, credential) => result.split(credential).join('[redacted]'), message);
}

async function sendEmail({ to, subject, text, html }) {
  try {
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
  } catch (error) {
    const code = error && typeof error.code === 'string' ? error.code : 'UNKNOWN';
    const message = error && typeof error.message === 'string' ? error.message : String(error);
    console.error(`[Email] Failed to send email (${code}): ${redactCredentials(message)}`);
    throw error;
  }
}

module.exports = sendEmail;
