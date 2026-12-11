const path = require('path');
const dotenv = require('dotenv');
const nodemailer = require('nodemailer');

dotenv.config({ path: path.resolve(__dirname, '..', '.env') });

const requiredSettings = ['EMAIL_USER', 'EMAIL_APP_PASSWORD'];
const errorExplanations = {
  EAUTH: 'Gmail authentication failed; check EMAIL_USER and its Google App Password.',
  ECONNECTION: 'The connection to Gmail failed; check network access.',
  ETIMEDOUT: 'The connection to Gmail timed out; check network access.',
  EENVELOPE: 'The sender or recipient address was rejected; check the email addresses.',
  ESOCKET: 'The connection to Gmail failed; check network access.'
};

function redactCredentials(message) {
  return [process.env.EMAIL_USER, process.env.EMAIL_APP_PASSWORD]
    .filter(Boolean)
    .reduce((result, credential) => result.split(credential).join('[redacted]'), message);
}

function reportFailure(error) {
  const code = error && typeof error.code === 'string'
    ? error.code
    : error && typeof error.name === 'string'
      ? error.name
      : 'UNKNOWN';
  const explanation = errorExplanations[code]
    || 'The Gmail email configuration check failed; inspect the error details.';
  const message = error && typeof error.message === 'string' ? error.message : String(error);
  console.error(`Gmail verification failed (${code}): ${explanation} ${redactCredentials(message)}`);
}

async function main() {
  for (const setting of requiredSettings) {
    console.log(`${setting}: ${process.env[setting]?.trim() ? 'set' : 'missing'}`);
  }

  const missingSettings = requiredSettings.filter((setting) => !process.env[setting]?.trim());
  if (missingSettings.length > 0) {
    console.error(`Gmail verify failed: missing ${missingSettings.join(', ')}.`);
    process.exitCode = 1;
    return;
  }

  const transporter = nodemailer.createTransport({
    service: 'gmail',
    auth: {
      user: process.env.EMAIL_USER,
      pass: process.env.EMAIL_APP_PASSWORD
    }
  });

  try {
    await transporter.verify();
    console.log('Gmail verify: success');
  } catch (error) {
    reportFailure(error);
    process.exitCode = 1;
  } finally {
    transporter.close();
  }
}

main().catch((error) => {
  reportFailure(error);
  process.exitCode = 1;
});
