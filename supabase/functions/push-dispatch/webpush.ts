// Web Push payload encryption (RFC 8291 / aes128gcm) and VAPID (RFC 8292)
// implemented with the standard Web Crypto API so it runs in Supabase Edge
// Functions without a Node compatibility dependency. VAPID private keys stay
// in Edge Function secrets and are never returned to the browser.

const encoder = new TextEncoder();

export type VapidEnv = {
  subject: string;
  publicKey: string;
  privateKey: string;
};

export type ImportedVapid = {
  subject: string;
  publicKeyBase64Url: string;
  signingKey: CryptoKey;
};

export type PushSubscriptionRecord = {
  endpoint: string;
  p256dh: string;
  auth: string;
};

export type PushSendResult = {
  ok: boolean;
  status: number;
  expired: boolean;
  error?: string;
};

function concatBytes(...parts: Uint8Array[]): Uint8Array {
  const length = parts.reduce((total, part) => total + part.length, 0);
  const result = new Uint8Array(length);
  let offset = 0;
  for (const part of parts) {
    result.set(part, offset);
    offset += part.length;
  }
  return result;
}

export function base64UrlToBytes(value: string): Uint8Array {
  const normalized = value.trim().replace(/-/g, "+").replace(/_/g, "/");
  if (!/^[A-Za-z0-9+/]*={0,2}$/.test(normalized)) {
    throw new Error("invalid_base64url");
  }
  const padded = normalized + "=".repeat((4 - (normalized.length % 4)) % 4);
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index);
  }
  return bytes;
}

export function bytesToBase64Url(value: Uint8Array): string {
  let binary = "";
  for (let index = 0; index < value.length; index += 1) {
    binary += String.fromCharCode(value[index]);
  }
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

async function hkdf(
  ikm: Uint8Array,
  salt: Uint8Array,
  info: Uint8Array,
  lengthBytes: number
): Promise<Uint8Array> {
  const key = await crypto.subtle.importKey("raw", ikm, "HKDF", false, [
    "deriveBits",
  ]);
  const bits = await crypto.subtle.deriveBits(
    {
      name: "HKDF",
      hash: "SHA-256",
      salt,
      info,
    },
    key,
    lengthBytes * 8
  );
  return new Uint8Array(bits);
}

export async function importVapid(vapid: VapidEnv): Promise<ImportedVapid> {
  const subject = (vapid.subject ?? "").trim();
  if (!/^(mailto:|https:\/\/)/.test(subject)) {
    throw new Error("invalid_vapid_subject");
  }

  const publicBytes = base64UrlToBytes(vapid.publicKey ?? "");
  const privateBytes = base64UrlToBytes(vapid.privateKey ?? "");

  if (publicBytes.length !== 65 || publicBytes[0] !== 0x04) {
    throw new Error("invalid_vapid_public_key");
  }
  if (privateBytes.length !== 32) {
    throw new Error("invalid_vapid_private_key");
  }

  const signingKey = await crypto.subtle.importKey(
    "jwk",
    {
      kty: "EC",
      crv: "P-256",
      x: bytesToBase64Url(publicBytes.slice(1, 33)),
      y: bytesToBase64Url(publicBytes.slice(33, 65)),
      d: bytesToBase64Url(privateBytes),
      ext: false,
    },
    { name: "ECDSA", namedCurve: "P-256" },
    false,
    ["sign"]
  );

  return {
    subject,
    publicKeyBase64Url: bytesToBase64Url(publicBytes),
    signingKey,
  };
}

export async function createVapidAuthorization(
  vapid: ImportedVapid,
  audience: string,
  nowMs: number = Date.now()
): Promise<string> {
  const header = bytesToBase64Url(
    encoder.encode(JSON.stringify({ typ: "JWT", alg: "ES256" }))
  );
  const claims = {
    aud: audience,
    exp: Math.floor(nowMs / 1000) + 12 * 60 * 60,
    sub: vapid.subject,
  };
  const payload = bytesToBase64Url(encoder.encode(JSON.stringify(claims)));
  const unsigned = `${header}.${payload}`;

  const signatureBuffer = await crypto.subtle.sign(
    { name: "ECDSA", hash: "SHA-256" },
    vapid.signingKey,
    encoder.encode(unsigned)
  );
  const signature = new Uint8Array(signatureBuffer);

  // WebCrypto ECDSA signatures are already the raw 64-byte r || s form that
  // JWS ES256 requires (not ASN.1 DER).
  if (signature.length !== 64) {
    throw new Error("invalid_vapid_signature");
  }

  return `vapid t=${unsigned}.${bytesToBase64Url(signature)}, k=${vapid.publicKeyBase64Url}`;
}

export async function encryptPushPayload(
  subscription: Pick<PushSubscriptionRecord, "p256dh" | "auth">,
  payload: string
): Promise<Uint8Array> {
  const uaPublic = base64UrlToBytes(subscription.p256dh);
  const authSecret = base64UrlToBytes(subscription.auth);

  if (uaPublic.length !== 65 || uaPublic[0] !== 0x04) {
    throw new Error("invalid_subscription_key");
  }
  if (authSecret.length !== 16) {
    throw new Error("invalid_subscription_auth");
  }

  const plaintext = encoder.encode(payload);
  const recordSize = 4096;

  // Single-record messages only: plaintext + 0x02 delimiter + 16-byte tag.
  if (plaintext.length + 17 > recordSize) {
    throw new Error("payload_too_large");
  }

  const uaKey = await crypto.subtle.importKey(
    "raw",
    uaPublic,
    { name: "ECDH", namedCurve: "P-256" },
    false,
    []
  );

  const ephemeral = await crypto.subtle.generateKey(
    { name: "ECDH", namedCurve: "P-256" },
    true,
    ["deriveBits"]
  );

  const asPublicBuffer = await crypto.subtle.exportKey(
    "raw",
    ephemeral.publicKey
  );
  const asPublic = new Uint8Array(asPublicBuffer);

  const ecdhSecretBuffer = await crypto.subtle.deriveBits(
    { name: "ECDH", public: uaKey },
    ephemeral.privateKey,
    256
  );
  const ecdhSecret = new Uint8Array(ecdhSecretBuffer);

  // RFC 8291 section 3.3: IKM = HKDF(auth_secret, ecdh_secret,
  // "WebPush: info" || 0x00 || ua_public || as_public, 32).
  const keyInfo = concatBytes(
    encoder.encode("WebPush: info\0"),
    uaPublic,
    asPublic
  );
  const ikm = await hkdf(ecdhSecret, authSecret, keyInfo, 32);

  const salt = crypto.getRandomValues(new Uint8Array(16));
  const contentEncryptionKey = await hkdf(
    ikm,
    salt,
    encoder.encode("Content-Encoding: aes128gcm\0"),
    16
  );
  const nonce = await hkdf(
    ikm,
    salt,
    encoder.encode("Content-Encoding: nonce\0"),
    12
  );

  const aesKey = await crypto.subtle.importKey(
    "raw",
    contentEncryptionKey,
    "AES-GCM",
    false,
    ["encrypt"]
  );

  const record = new Uint8Array(plaintext.length + 1);
  record.set(plaintext, 0);
  record[plaintext.length] = 0x02; // final-record padding delimiter

  const ciphertextBuffer = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv: nonce, tagLength: 128 },
    aesKey,
    record
  );
  const ciphertext = new Uint8Array(ciphertextBuffer);

  // aes128gcm header: salt(16) || rs(4, big-endian) || idlen(1) || keyid.
  const header = new Uint8Array(16 + 4 + 1 + asPublic.length);
  header.set(salt, 0);
  new DataView(header.buffer).setUint32(16, recordSize, false);
  header[20] = asPublic.length;
  header.set(asPublic, 21);

  return concatBytes(header, ciphertext);
}

export async function sendWebPush(
  subscription: PushSubscriptionRecord,
  payload: string,
  vapid: ImportedVapid,
  options: { ttl?: number; urgency?: "very-low" | "low" | "normal" | "high" } = {}
): Promise<PushSendResult> {
  let endpointUrl: URL;
  try {
    endpointUrl = new URL(subscription.endpoint);
  } catch {
    return { ok: false, status: 0, expired: true, error: "invalid_endpoint" };
  }

  if (endpointUrl.protocol !== "https:") {
    return { ok: false, status: 0, expired: true, error: "invalid_endpoint" };
  }

  let body: Uint8Array;
  let authorization: string;
  try {
    body = await encryptPushPayload(subscription, payload);
    authorization = await createVapidAuthorization(vapid, endpointUrl.origin);
  } catch (error) {
    return {
      ok: false,
      status: 0,
      expired: false,
      error: error instanceof Error ? error.message : "encryption_failed",
    };
  }

  const headers: Record<string, string> = {
    Authorization: authorization,
    "Content-Encoding": "aes128gcm",
    "Content-Type": "application/octet-stream",
    TTL: String(Math.max(1, Math.min(2419200, options.ttl ?? 3600))),
    Urgency: options.urgency ?? "normal",
  };

  let response: Response;
  try {
    const init: RequestInit = {
      method: "POST",
      headers,
      body,
    };
    if (
      typeof AbortSignal !== "undefined" &&
      typeof AbortSignal.timeout === "function"
    ) {
      init.signal = AbortSignal.timeout(10_000);
    }
    response = await fetch(subscription.endpoint, init);
  } catch (error) {
    return {
      ok: false,
      status: 0,
      expired: false,
      error: error instanceof Error ? error.name : "network_error",
    };
  }

  if (response.ok) {
    return { ok: true, status: response.status, expired: false };
  }

  const text = await response.text().catch(() => "");
  return {
    ok: false,
    status: response.status,
    expired: response.status === 404 || response.status === 410,
    error: `http_${response.status}${text ? `:${text.slice(0, 160)}` : ""}`,
  };
}
