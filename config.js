module.exports = {
  PORT: process.env.PORT || 3000,
  JWT_SECRET: process.env.JWT_SECRET || 'secret-key-123',
  JWT_EXPIRES_IN: '1d',
  BCRYPT_ROUNDS: 10,
};
