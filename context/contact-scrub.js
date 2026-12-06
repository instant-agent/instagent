// Keep the email forms handled by relink-relay/pool/cv_enrich.py.
const EMAIL = /[\p{L}\p{N}_.+-]+\s*(?:@|\(at\)|\[at\]| at )\s*[\p{L}\p{N}_-]+(?:\s*(?:\.|\(dot\)|\[dot\]| dot )\s*[\p{L}\p{N}_-]+)+/giu;

const PHONE_LABEL = String.raw`(?:(?<![\p{L}\p{N}_])(?:tel|phone|fax|mobile|cell|ph|t|p)|联系电话|电话|手机|座机)[ \t\u00a0:：.]*`;
const SEPARATOR = String.raw`[ \t\u00a0-]`;
const PHONE_NUMBER = String.raw`(?:(?:\d+${SEPARATOR}*)?\(\d+\)${SEPARATOR}*)?\d+(?:${SEPARATOR}+\d+)*`;

// Keep full numeric tokens intact, including decimals and hyphenated IDs.
const PHONE_START = String.raw`(?<![\p{L}\p{N}_/+])(?<!\d[.-])`;
const PHONE_END = String.raw`(?![\p{L}\p{N}_/]|[.-]\d)`;
const NORTH_AMERICAN = String.raw`(?:\(\d{3}\)[ \t\u00a0]*|\d{3}-)\d{3}-\d{4}`;
const MAINLAND_MOBILE = String.raw`1[3-9]\d{9}`;

// Consume each URL before looking for numbers in its path or query.
const PHONE_OR_URL = new RegExp([
  String.raw`https?://\S+`,
  String.raw`(?:(${PHONE_LABEL})\+?|${PHONE_START}\+)(${PHONE_NUMBER})${PHONE_END}`,
  String.raw`${PHONE_START}(${NORTH_AMERICAN}|${MAINLAND_MOBILE})${PHONE_END}`,
].join("|"), "giu");

export function scrubContacts(text) {
  return text.replace(EMAIL, "[email]").replace(PHONE_OR_URL, (match, label, number, standalone) => {
    if (standalone) return "[phone]";
    if (number && number.replace(/\D/g, "").length >= (label ? 7 : 8)) return `${label ?? ""}[phone]`;
    return match;
  });
}
