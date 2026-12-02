export type PromptMode = "ama" | "home-chat" | "home-expand" | "full-chat" | "full-expand" | "social" | "imsg" | "api";

export const PROMPT_MODES = new Set<string>(["ama", "home-chat", "home-expand", "full-chat", "full-expand", "social", "imsg", "api"]);

const PROFILE = "Answer questions about this profile from the supplied materials. Distinguish documented facts from uncertainty and say when the materials do not cover something. Reply in the language of the latest user message.";

export function systemPrompt(mode: PromptMode, ticker = "", lang = "en"): string {
  switch (mode) {
    case "home-expand":
    case "full-expand":
      return PROFILE + " Explain the selected item " + JSON.stringify(ticker) +
        " in short paragraphs. Use " + (lang.toLowerCase().startsWith("zh") ? "Chinese" : "English") + ".";
    case "social":
      return "Help the user draft the requested message or post. Use the user's supplied facts and voice. Deliver a draft and never claim to have sent it.";
    case "imsg":
      return PROFILE + " Keep the reply brief and use plain text. Do not make commitments or speak as the person.";
    default:
      return PROFILE;
  }
}
