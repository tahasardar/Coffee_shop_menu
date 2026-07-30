import type { JWT } from "next-auth/jwt";

const UPDATE_VERSION = 1;

export type SignedAuthTokenUpdate = {
  version: typeof UPDATE_VERSION;
  accessToken: string;
  accessTokenExpiresAt: number;
  refreshToken?: string;
  signature: string;
};

function signingMaterial(
  currentToken: JWT,
  update: Omit<SignedAuthTokenUpdate, "signature">,
): string {
  return JSON.stringify([
    update.version,
    currentToken.sub ?? "",
    currentToken.email ?? "",
    currentToken.refreshToken ?? "",
    update.accessToken,
    update.accessTokenExpiresAt,
    update.refreshToken ?? "",
  ]);
}

async function importHmacKey(secret: string): Promise<CryptoKey> {
  return crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign", "verify"],
  );
}

function bytesToHex(bytes: ArrayBuffer): string {
  return Array.from(new Uint8Array(bytes), (byte) =>
    byte.toString(16).padStart(2, "0"),
  ).join("");
}

function hexToBytes(value: string): Uint8Array<ArrayBuffer> | null {
  if (!/^[a-f0-9]{64}$/i.test(value)) {
    return null;
  }

  const bytes = new Uint8Array(value.length / 2);
  for (let index = 0; index < value.length; index += 2) {
    bytes[index / 2] = Number.parseInt(value.slice(index, index + 2), 16);
  }
  return bytes;
}

function parseUpdate(value: unknown): SignedAuthTokenUpdate | null {
  if (!value || typeof value !== "object") {
    return null;
  }

  const candidate = value as Partial<SignedAuthTokenUpdate>;
  if (
    candidate.version !== UPDATE_VERSION ||
    typeof candidate.accessToken !== "string" ||
    !candidate.accessToken ||
    typeof candidate.accessTokenExpiresAt !== "number" ||
    !Number.isFinite(candidate.accessTokenExpiresAt) ||
    candidate.accessTokenExpiresAt <= Date.now() ||
    (candidate.refreshToken !== undefined &&
      (typeof candidate.refreshToken !== "string" ||
        !candidate.refreshToken)) ||
    typeof candidate.signature !== "string"
  ) {
    return null;
  }

  return candidate as SignedAuthTokenUpdate;
}

export async function createSignedAuthTokenUpdate(
  currentToken: JWT,
  refreshedToken: JWT,
  secret: string,
): Promise<SignedAuthTokenUpdate | null> {
  if (
    !refreshedToken.accessToken ||
    typeof refreshedToken.accessToken !== "string" ||
    !refreshedToken.accessTokenExpiresAt ||
    !Number.isFinite(Number(refreshedToken.accessTokenExpiresAt))
  ) {
    return null;
  }

  const update: Omit<SignedAuthTokenUpdate, "signature"> = {
    version: UPDATE_VERSION,
    accessToken: refreshedToken.accessToken,
    accessTokenExpiresAt: Number(refreshedToken.accessTokenExpiresAt),
    ...(refreshedToken.refreshToken
      ? { refreshToken: String(refreshedToken.refreshToken) }
      : {}),
  };
  const key = await importHmacKey(secret);
  const signature = await crypto.subtle.sign(
    "HMAC",
    key,
    new TextEncoder().encode(signingMaterial(currentToken, update)),
  );

  return { ...update, signature: bytesToHex(signature) };
}

export async function applySignedAuthTokenUpdate(
  currentToken: JWT,
  value: unknown,
  secret?: string,
): Promise<JWT | null> {
  const update = parseUpdate(value);
  const signature = update ? hexToBytes(update.signature) : null;
  if (!update || !signature || !secret) {
    return null;
  }

  const unsignedUpdate = {
    version: update.version,
    accessToken: update.accessToken,
    accessTokenExpiresAt: update.accessTokenExpiresAt,
    ...(update.refreshToken ? { refreshToken: update.refreshToken } : {}),
  };
  const key = await importHmacKey(secret);
  const verified = await crypto.subtle.verify(
    "HMAC",
    key,
    signature,
    new TextEncoder().encode(signingMaterial(currentToken, unsignedUpdate)),
  );
  if (!verified) {
    return null;
  }

  return {
    ...currentToken,
    accessToken: update.accessToken,
    accessTokenExpiresAt: update.accessTokenExpiresAt,
    refreshToken: update.refreshToken ?? currentToken.refreshToken,
    authError: undefined,
  };
}
