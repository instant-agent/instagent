// Secrets at rest: AES-GCM with a key per owner, derived (HKDF) from the VAULT_KEY secret. Only ciphertext is stored;
// plaintext lives in this Worker's memory while a call runs. Owner ids leave this Worker only as an HMAC (Composio user_id).

const te = new TextEncoder(), td = new TextDecoder();
const b64 = (u8) => btoa(String.fromCharCode(...u8));
const unb64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
export const b64url = (u8) => b64(u8).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");

async function master(env) {
  if (!env.VAULT_KEY) throw new Error("VAULT_KEY not set");
  return crypto.subtle.importKey("raw", unb64(env.VAULT_KEY), "HKDF", false, ["deriveKey", "deriveBits"]);
}

async function ownerKey(env, owner) {
  return crypto.subtle.deriveKey({ name: "HKDF", hash: "SHA-256", salt: te.encode("instagent-vault-v1"), info: te.encode(owner) },
    await master(env), { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
}

export async function seal(env, owner, value) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv, additionalData: te.encode(owner) }, await ownerKey(env, owner), te.encode(JSON.stringify(value))));
  return `v1.${b64(iv)}.${b64(ct)}`;
}

export async function open(env, owner, box) {
  if (!box) return null;
  const [v, iv, ct] = String(box).split(".");
  if (v !== "v1") throw new Error("unknown box");
  const pt = await crypto.subtle.decrypt({ name: "AES-GCM", iv: unb64(iv), additionalData: te.encode(owner) }, await ownerKey(env, owner), unb64(ct));
  return JSON.parse(td.decode(pt));
}

// a stable pseudonym for an owner (what third parties such as Composio see instead of a phone number)
export async function pseudonym(env, owner, purpose = "composio") {
  const bits = await crypto.subtle.deriveBits({ name: "HKDF", hash: "SHA-256", salt: te.encode(`instagent-${purpose}`), info: te.encode(owner) }, await master(env), 128);
  return `ig_${b64url(new Uint8Array(bits))}`;
}

export const token = (n = 18) => b64url(crypto.getRandomValues(new Uint8Array(n)));

export async function sha256(s) {
  return b64url(new Uint8Array(await crypto.subtle.digest("SHA-256", te.encode(s))));
}
