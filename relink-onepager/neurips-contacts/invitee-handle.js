// D1 serializes writes. Check both directions in the same statement so two callers cannot claim the same handle.
export async function bindInviteeHandle(db, id, handle) {
  const result = await db.prepare(`UPDATE invitee SET handle = ?
    WHERE invitee_id = ? AND (handle IS NULL OR handle = '' OR handle = ?)
    AND NOT EXISTS (SELECT 1 FROM invitee WHERE handle = ? AND invitee_id <> ?)`)
    .bind(handle, id, handle, handle, id).run();
  return result.meta.changes === 1;
}
