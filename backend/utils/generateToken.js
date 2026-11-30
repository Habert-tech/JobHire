const jwt = require('jsonwebtoken');

function generateToken(userId) {
  if (userId === undefined || userId === null) {
    throw new TypeError('userId is required to generate a token');
  }

  if (!process.env.JWT_SECRET) {
    throw new Error('JWT_SECRET is not configured');
  }

  return jwt.sign(
    { id: userId },
    process.env.JWT_SECRET,
    { expiresIn: process.env.JWT_EXPIRE || '7d' }
  );
}

function attachTokenCookie(res, token) {
  return res.cookie('token', token, {
    httpOnly: true,
    secure: true,
    sameSite: 'none'
  });
}

module.exports = generateToken;
module.exports.attachTokenCookie = attachTokenCookie;
