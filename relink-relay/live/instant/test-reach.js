export const operatorLoopAllowed = env => env.RELAY_ENV !== "staging";
const isLoopChannel = ch => ch === 'imessage' || ch === 'whatsapp';
export const isLoopChat = me => !!me?.chat && isLoopChannel(me.ch);

export const operatorNoticeSent = via => isLoopChannel(via) || ['wxkf', 'feishu', 'dingtalk'].includes(via);

export const NOT_IN_TEST = { error: "Operator delivery is disabled on staging." };
