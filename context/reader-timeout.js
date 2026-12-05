// a step that takes too long is given up on; what it still hands back after that (a browser, a page) is closed by
// discard, so a timed-out launch or newPage does not leave a browser session or a page open
export async function within(ms, pending, what, discard) {
  let timer, expired = false;
  const result = Promise.resolve(pending).then(async (value) => {
    if (expired && discard) await discard(value);
    return value;
  });
  const deadline = new Promise((_, reject) => { timer = setTimeout(() => { expired = true; reject(new Error(`${what} timed out after ${ms / 1000}s`)); }, ms); });
  try { return await Promise.race([result, deadline]); }
  finally { clearTimeout(timer); }
}
