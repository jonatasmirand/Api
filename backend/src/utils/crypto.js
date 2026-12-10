const crypto = require('crypto');
const openFinanceConfig = require('../config/openFinance');

const ALGORITHM = 'aes-256-gcm';
const IV_LENGTH = 12;

function getEncryptionKey() {
  const keyHex = openFinanceConfig.encryptionKeyHex;
  if (!keyHex || !/^[0-9a-fA-F]{64}$/.test(keyHex)) {
    throw new Error(
      'OPEN_FINANCE_ENCRYPTION_KEY deve ser configurada com 64 caracteres hexadecimais (32 bytes).'
    );
  }
  return Buffer.from(keyHex, 'hex');
}

function encryptText(plainText) {
  if (plainText === null || plainText === undefined) return null;
  const key = getEncryptionKey();
  const iv = crypto.randomBytes(IV_LENGTH);
  const cipher = crypto.createCipheriv(ALGORITHM, key, iv);
  const encrypted = Buffer.concat([cipher.update(String(plainText), 'utf8'), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return `${iv.toString('hex')}:${authTag.toString('hex')}:${encrypted.toString('hex')}`;
}

function decryptText(cipherPayload) {
  if (!cipherPayload) return null;
  const key = getEncryptionKey();
  const parts = String(cipherPayload).split(':');
  if (parts.length !== 3) {
    throw new Error('Formato de dado criptografado inválido.');
  }
  const [ivHex, authTagHex, encryptedHex] = parts;
  const decipher = crypto.createDecipheriv(ALGORITHM, key, Buffer.from(ivHex, 'hex'));
  decipher.setAuthTag(Buffer.from(authTagHex, 'hex'));
  const decrypted = Buffer.concat([
    decipher.update(Buffer.from(encryptedHex, 'hex')),
    decipher.final()
  ]);
  return decrypted.toString('utf8');
}

function maskAccountNumber(accountNumber) {
  if (!accountNumber) return null;
  const raw = String(accountNumber).trim();
  if (raw.length <= 4) return raw;
  return `****${raw.slice(-4)}`;
}

module.exports = {
  encryptText,
  decryptText,
  maskAccountNumber
};
