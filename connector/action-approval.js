const PENDING_KEY = 'action:pending';
const RECEIPT_KEY = 'action:receipt';
const VALID_FOR = 10 * 60 * 1000;

export async function stageAction(storage, action, now = Date.now()) {
  const code = Array.from(crypto.getRandomValues(new Uint8Array(12)), byte => byte.toString(16).padStart(2, '0')).join('');
  await storage.put(PENDING_KEY, { ...action, code, expires: now + VALID_FOR });
  return { needs: 'approval', code, action: action.type, preview: action.options };
}

export async function takeAction(storage, code, now = Date.now()) {
  if (!/^[a-f0-9]{24}$/.test(code)) return null;
  return storage.transaction(async transaction => {
    const pending = await transaction.get(PENDING_KEY);
    if (!pending) return null;
    if (pending.expires <= now) {
      await transaction.delete(PENDING_KEY);
      return null;
    }
    if (pending.code !== code) return null;
    await transaction.delete(PENDING_KEY);
    await transaction.put(RECEIPT_KEY, { code, state: 'executing' });
    return pending;
  });
}

export async function approvalReceipt(storage, code) {
  const receipt = await storage.get(RECEIPT_KEY);
  return receipt?.code === code ? receipt.state : null;
}

export async function finishApproval(storage, code, approved) {
  await storage.transaction(async transaction => {
    const receipt = await transaction.get(RECEIPT_KEY);
    if (receipt?.code === code) await transaction.put(RECEIPT_KEY, { code, state: approved ? 'completed' : 'unknown' });
  });
}

export async function pendingApprovalExpiry(storage, now = Date.now()) {
  return storage.transaction(async transaction => {
    const pending = await transaction.get(PENDING_KEY);
    if (!pending) return null;
    if (pending.expires > now) return pending.expires;
    await transaction.delete(PENDING_KEY);
    return null;
  });
}
