// The public programme is scheduled in Shanghai time and may supply either language.
export const AGENDA_SVC = new Set(["break", "lunch", "welcome", "closing"]);

export function agendaHM(iso) {
  const date = new Date(Date.parse(iso) + 8 * 36e5);
  if (isNaN(date)) return "";
  const hours = String(date.getUTCHours()).padStart(2, "0");
  const minutes = String(date.getUTCMinutes()).padStart(2, "0");
  return `${date.getUTCMonth() + 1}/${date.getUTCDate()} ${hours}:${minutes}`;
}

export function agendaPick(value, zh) {
  if (value && typeof value === "object") return (zh ? value.cn || value.en : value.en || value.cn) || "";
  return String(value || "");
}
