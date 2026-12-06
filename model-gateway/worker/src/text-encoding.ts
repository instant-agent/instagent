// Encode non-ASCII chars to \\uXXXX so console.error never hands
// multi-byte strings to workerd's Rust layer (avoids str-slice panic).
export function asciiSafe(s: string, maxChars = 500): string {
  const truncated = [...s].slice(0, maxChars).join("");
  return truncated.replace(/[^\x20-\x7E]/g, (ch) => {
    const code = ch.codePointAt(0)!;
    return code > 0xffff
      ? `\\u{${code.toString(16)}}`
      : `\\u${code.toString(16).padStart(4, "0")}`;
  });
}


// Decode \\uXXXX sequences back to real Unicode characters.
// Used to restore Vectorize metadata text that was ASCII-encoded at ingest time.
export function asciiDecode(s: string): string {
  return s
    .replace(/\\u\{([0-9a-fA-F]+)\}/g, (_, hex) => String.fromCodePoint(parseInt(hex, 16)))
    .replace(/\\u([0-9a-fA-F]{4})/g, (_, hex) => String.fromCharCode(parseInt(hex, 16)));
}
