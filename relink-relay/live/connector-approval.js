export function connectorApprovalCommand(text) {
  return /^(?:confirm action |确认操作\s+)([a-f0-9]{24})$/i.exec(text)?.[1].toLowerCase() || null;
}

export async function confirmConnectorAction({ code, contact, principal, currentSession, ownerOf, connect, zh }) {
  const unavailable = zh ? "请使用你自己的网页登录会话确认。" : "Confirm from your own signed-in web chat.";
  if (!principal || principal.contact !== contact || !connect) return unavailable;
  try {
    const current = await currentSession();
    if (!current || current.contact !== contact || current.id !== principal.id || current.handle !== principal.handle) return unavailable;
    const handle = await ownerOf(contact);
    if (handle !== (current.handle || null)) return unavailable;
    const result = await connect.confirmAction(handle ? "agent:" + handle : contact, code);
    if (result.ok) return zh ? "操作已完成。" : "The approved action completed.";
    if (result.receipt === "completed") return zh ? "这项操作已经完成。" : "This action already completed.";
    if (result.error === "approval missing, expired or already used") {
      return zh ? "这项操作已过期、已执行或被更新。请重新核对。" : "This action expired, was already approved, or was replaced. Review a new request.";
    }
  } catch {
    // The provider may have accepted a request before losing the response.
  }
  return zh ? "未能确认执行结果。重试前请先到服务商核对。" : "The outcome could not be confirmed. Check the connected service before retrying.";
}
