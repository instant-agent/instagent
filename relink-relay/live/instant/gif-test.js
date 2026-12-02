// TEMPORARY (11-30, the user: "gif实测一下" / "其他的你发啊"): in the test environment only, the words "gif test" get an
// animated card back through the channel's own picture path (Feishu image upload, DingTalk media, WeChat 客服 media), to
// learn whether each chat app plays a GIF. Production never answers it. Remove after the check.
export const GIF_TEST_URL = "https://img.neu.rip/test/scene-1130/card-simmira.gif";
export const gifTest = (env, text) => env.RELAY_ENV === "staging" && String(text || "").trim().toLowerCase() === "gif test";
