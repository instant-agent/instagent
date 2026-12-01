// All profile image mutations for a handle run in its PersonAgent. The durable owner marker also
// protects an intentional removal and a retry after the owner changed their picture.
export async function writeFace(storage, kv, handle, { kind, bytes, ifAbsent, crawlHash, photoKind, page, owner }) {
  const avatarKey = `avatar:${handle}`, photoKey = `photo:${handle}`, metaKey = `photo:meta:${handle}`;
  const old = kind === "photo" ? await kv.get(metaKey, "json") : null;
  if (ifAbsent) {
    if (await storage.get("ownerFaceEdited")) return { skipped: true };
    const avatar = await kv.getWithMetadata(avatarKey, "arrayBuffer");
    if (old || await kv.get(photoKey, "arrayBuffer") || (avatar.value &&
      (kind === "avatar" || avatar.metadata?.crawl_sha256 !== crawlHash || !crawlHash))) return { skipped: true };
  }
  if (owner) await storage.put("ownerFaceEdited", true);
  if (kind === "avatar") {
    await kv.put(avatarKey, bytes, crawlHash ? { metadata: { crawl_sha256: crawlHash } } : undefined);
    return { handle, bytes: bytes.byteLength };
  }
  if (old?.token) await kv.delete(`photo:tok:${old.token}`);
  await kv.delete(photoKey);
  await kv.delete(metaKey);
  if (!bytes) return { handle, deleted: true };
  const token = crypto.randomUUID().replace(/-/g, "").slice(0, 24);
  const meta = { token, kind: photoKind, page, bytes: bytes.byteLength, at: new Date().toISOString() };
  await kv.put(photoKey, bytes);
  await kv.put(`photo:tok:${token}`, handle);
  await kv.put(metaKey, JSON.stringify(meta));
  return { handle, ...meta };
}
