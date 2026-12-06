import { requestJSON, errorReference } from './state.mjs';

// A draft proof is single-use. Polling must never redeem it more than once.
export function createIdentityRestorer({ storage, fetchImpl, onStatus, onSuccess = () => {}, onFailure = () => {}, zh = true }) {
  const attempted = new Set(), running = new Set(), verified = new Set();
  let active = '', destroyed = false;
  const t = (cn, en) => zh ? cn : en;
  const usedMessage = () => t('原网页凭证已使用。请通过其他已绑定入口确认绑定这个浏览器。', 'The original Web proof was used. Approve this browser from another linked entry.');
  function isUsed(key) {
    try { return ['1', '"1"'].includes(storage.getItem(key)); } catch { return false; }
  }
  async function restore(draft, meta, context) {
    if (destroyed) return;
    active = draft?.id || '';
    if (!draft?.id || !draft.token || !['done', 'warnings'].includes(meta?.build?.state) || attempted.has(draft.id)) return;
    attempted.add(draft.id);
    const key = 'andbot-web-proof-used:' + draft.id;
    const report = (message, error) => { if (!destroyed && active === draft.id) onStatus([message, errorReference(error, zh)].filter(Boolean).join('\n')); };
    const fail = error => { if (!destroyed && active === draft.id) onFailure({ ...error, context }); };
    if (isUsed(key)) { report(usedMessage()); fail({ code: 'proof_used' }); return; }
    running.add(draft.id);
    report(t('正在核验当前浏览器的 bot 凭证…', 'Verifying this browser’s bot credential…'));
    const options = { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json', 'x-andbot-request': '1' } };
    const post = (path, body) => requestJSON('/api/identity/' + path, { ...options, body: JSON.stringify(body) }, { fetchImpl });
    try {
      const session = await post('session', {});
      if (!session.ok) throw new Error('invalid_session');
      if (destroyed || active !== draft.id) return;
      // A previously restored browser already has its identity; do not consume a proof again.
      const expected = meta.build.handle || meta.handle;
      if (session.principal?.handle && session.principal.handle !== expected) {
        report(t('这个浏览器已绑定其他 bot，请在“绑定已有 bot”中查看。', 'This browser is linked to another bot. Open “Bind an existing bot” to review it.'));
        fail({ code: 'identity_conflict' });
        return;
      }
      const result = session.principal?.handle === expected && expected ? session : await post('restore', { draftId: draft.id, token: draft.token });
      if (destroyed || active !== draft.id) return;
      if (!result.ok || result.principal?.handle !== expected || !expected) throw new Error('invalid_identity');
      verified.add(draft.id);
      report(t('已保留这个浏览器使用 @', 'This browser can use @') + result.principal.handle + t(' 的凭证。可在“绑定已有 bot”中为其他入口授权。', '. Open “Bind an existing bot” to authorize another entry.'));
      onSuccess({ draftId: draft.id, handle: result.principal.handle, context });
    } catch (error) {
      if (destroyed || active !== draft.id) return;
      if (error.code === 'proof_used') {
        try { storage.setItem(key, '1'); } catch { /* In-memory guard still prevents polling retries. */ }
        report(usedMessage(), error);
      } else {
        report(t('bot 已创建，当前浏览器身份尚未核验。打开“绑定已有 bot”查看状态或通过已绑定入口确认。', 'Your bot is created; this browser’s identity is unverified. Open “Bind an existing bot” to check or approve it from a linked entry.'), error);
      }
      fail(error);
    } finally { running.delete(draft.id); }
  }
  return { restore, retry(draft, meta, context) { if (!destroyed && draft?.id && !running.has(draft.id) && !verified.has(draft.id)) { attempted.delete(draft.id); return restore(draft, meta, context); } }, destroy() { destroyed = true; active = ''; } };
}
