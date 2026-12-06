export const PROFILE_NOT_FOUND = "agent not ingested";
export const PROFILE_UNAVAILABLE = "profile_check_unavailable";

export function isProfileMissing(error) {
  // The RPC transport keeps the existing error message across Worker versions.
  return error?.message === PROFILE_NOT_FOUND;
}

export async function profileOrNull(read) {
  try {
    return (await read()) ?? null;
  } catch (error) {
    if (isProfileMissing(error)) return null;
    throw error;
  }
}

export async function namedProfile(stub, json) {
  let profile;
  try {
    profile = await profileOrNull(() => stub.profile());
  } catch {
    return json({ error: PROFILE_UNAVAILABLE }, 503);
  }
  return profile?.name ? profile : json({ error: "not_found" }, 404);
}

export async function requireProfile(stub, json) {
  const exists = await stub.hasProfile().catch(() => null);
  if (exists === null) return json({ error: PROFILE_UNAVAILABLE }, 503);
  return exists ? null : json({ error: "not_found" }, 404);
}
