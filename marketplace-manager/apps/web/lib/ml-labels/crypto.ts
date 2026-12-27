/**
 * Cifrado AES-256-GCM para tokens de Mercado Libre.
 *
 * Formato almacenado: `${iv_hex}:${authTag_hex}:${ciphertext_hex}`
 * Cada operación de cifrado genera un IV único de 12 bytes.
 *
 * La clave se lee de ML_TOKEN_ENCRYPTION_KEY (64 chars hex = 32 bytes).
 */
import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

const ALGORITHM = "aes-256-gcm";
const IV_LENGTH = 12; // 96 bits recomendado para GCM
const AUTH_TAG_LENGTH = 16; // 128 bits

function getKey(): Buffer {
  const keyHex = process.env.ML_TOKEN_ENCRYPTION_KEY;
  if (!keyHex || keyHex.length !== 64) {
    throw new Error(
      "ML_TOKEN_ENCRYPTION_KEY debe ser 64 caracteres hex (32 bytes). " +
        "Generar con: node -e \"console.log(require('crypto').randomBytes(32).toString('hex'))\""
    );
  }
  return Buffer.from(keyHex, "hex");
}

/**
 * Cifra un texto plano con AES-256-GCM.
 * @returns string formato `iv:authTag:ciphertext` (todo hex)
 */
export function encryptToken(plaintext: string): string {
  const key = getKey();
  const iv = randomBytes(IV_LENGTH);
  const cipher = createCipheriv(ALGORITHM, key, iv, {
    authTagLength: AUTH_TAG_LENGTH,
  });

  let encrypted = cipher.update(plaintext, "utf8", "hex");
  encrypted += cipher.final("hex");
  const authTag = cipher.getAuthTag();

  return `${iv.toString("hex")}:${authTag.toString("hex")}:${encrypted}`;
}

/**
 * Descifra un token cifrado con AES-256-GCM.
 * @param encryptedData formato `iv:authTag:ciphertext` (hex)
 * @returns texto plano
 */
export function decryptToken(encryptedData: string): string {
  const parts = encryptedData.split(":");
  if (parts.length !== 3) {
    throw new Error("Formato de token cifrado inválido");
  }

  const [ivHex, authTagHex, ciphertext] = parts;
  const key = getKey();
  const iv = Buffer.from(ivHex, "hex");
  const authTag = Buffer.from(authTagHex, "hex");

  const decipher = createDecipheriv(ALGORITHM, key, iv, {
    authTagLength: AUTH_TAG_LENGTH,
  });
  decipher.setAuthTag(authTag);

  let decrypted = decipher.update(ciphertext, "hex", "utf8");
  decrypted += decipher.final("utf8");

  return decrypted;
}

/**
 * Genera una clave de cifrado aleatoria (para setup inicial).
 * @returns string de 64 caracteres hex
 */
export function generateEncryptionKey(): string {
  return randomBytes(32).toString("hex");
}
