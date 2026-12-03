export const PAGES = ["home", "context", "visit", "official"];
export const KINDS = ["click", "submit", "toggle", "change", "swipe", "key", "unmapped"];

export const FORBIDDEN_KEEP = new Set([
  "textContent", "innerText", "href", "data-say", "data-want", "data-name",
  "data-facet-text", "data-lspot", "data-copy", "data-copyurl", "data-copyopen",
  "data-knock", "data-tprompt", "data-fol", "data-share", "data-srcx", "data-srcback",
  "data-pendx", "data-ksug", "data-kretry", "data-kdrop", "data-dwho", "data-gcopy",
  "data-gat", "data-spk", "data-where", "data-full", "data-hap",
]);

const DATA_ATTR = /^data-[a-z0-9]+(?:-[a-z0-9]+)*$/;
const DERIVED = new Set(["checked", "open", "aria-expanded", "len", "host", "index", "via"]);
const RANGE = /^input\[type=(?:range|"range"|'range')\](?:[.#][\w-]+|\[data-[\w-]+\])*$/;
const EVENT = /^[a-z0-9_]+\.[a-z0-9_]+$/;
const FIELD = /^[a-z][a-z0-9_]*$/;
const ID = /^[\w-]{1,40}$/;
const EVENT_ID = /^(?:luma:)?[\w-]{1,40}$/;
const HANDLE = /^[a-z][a-z0-9_-]{1,39}$/;
const PERSON_ID = /^(?:att:)?[\w-]{1,40}$/;
const CID = /^[\w:-]{1,64}$/;

// From the original event target, match the first rule of the input kind via closest().
// :scope on a backdrop tests the clicked element itself. A manual rule can also have a selector.
// Optional patterns narrow the accepted values of named keep fields.
export const RULES = [
  { sel: "a[data-personal-nav]", ev: "nav.personal_link" },
  { sel: "[data-grant-material]", ev: "context.material_grant" },
  { sel: "[data-revoke-material]", ev: "context.material_revoke" },
  { sel: "#t-chat", ev: "nav.tab_message_click" },
  { sel: '#seg button[data-tab="todo"]', ev: "nav.tab_mutual_click" },
  { ev: "nav.tab_swipe", manual: true, kind: "swipe", keep: { dir: "data-dir" }, patterns: { dir: /^(?:left|right)$/ } },
  { sel: "#simclk", ev: "header.sim_clock_click" },
  { sel: "#lang", ev: "header.lang_menu_toggle" },
  { sel: "#langmenu [data-lang]", ev: "header.lang_select", keep: { lang: "data-lang" } },

  { sel: "#kit", ev: "chat.kit_click" },
  { sel: "form#form", ev: "chat.send_click", kind: "submit", keep: { len: "len" } },
  { sel: "#form #q", ev: "chat.send_enter", kind: "key", keep: { len: "len" } },
  { sel: "#tochip [data-tox]", ev: "chat.recipient_clear" },
  { sel: '#kitmenu [data-quick="program"]', ev: "kitmenu.agenda_click" },
  { sel: '#kitmenu [data-quick="papers"]', ev: "kitmenu.papers_click" },
  { sel: '#kitmenu a[href="/context"]', ev: "kitmenu.set_instagent_click" },
  { sel: "#kitmenu [data-kdom]", ev: "kitmenu.domain_click" },
  { sel: "#tostack [data-conn]", ev: "stack.connectors_click" },
  { sel: "#tostack [data-imv]", ev: "stack.im_click" },
  { sel: "#tostack [data-sset]", ev: "stack.instagent_click" },
  { sel: "#tostack .sb.tool[data-quick]", ev: "stack.tool_click", keep: { quick: "data-quick" } },
  { sel: "#tostack .sb[data-to]", ev: "stack.recipient_pick", keep: { index: "index" } },
  { sel: ":scope#tostack", ev: "stack.backdrop_close" },

  { sel: "[data-connback]", ev: "connectors.back_click" },
  { sel: 'input[type=checkbox][data-connk]', ev: "connectors.toggle", kind: "change", keep: { provider: "data-connk", on: "checked" } },
  { sel: "details.sadded", ev: "connectors.added_expand", kind: "toggle" },
  { sel: "[data-copyurl]", ev: "connectors.copy_link" },
  { sel: "[data-connim]", ev: "im.app_click", keep: { app: "data-connim" } },

  { sel: "button.q[data-quick]", ev: "welcome.quick_click", keep: { key: "data-quick" } },
  { sel: "details.vx", ev: "welcome.terms_expand", kind: "toggle" },
  { sel: '.byo button[data-go="agent"]', ev: "welcome.byo_agents_click" },
  { sel: ".gf [data-enter]", ev: "gate.invite_enter_click" },
  { sel: "button.o[data-go]", ev: "apps.choose_click", keep: { app: "data-go" } },
  { sel: "button.copy[data-go]", ev: "apps.retry_click" },
  { sel: 'a[href^="sms:"], a[href^="https://wa.me/"]', ev: "apps.open_messages_click" },
  { sel: '.msg > a.copy[href^="sms:"] + details', ev: "apps.manual_send_expand", kind: "toggle" },
  { sel: "a[data-copyopen]", ev: "apps.copy_and_open_click" },
  { sel: "#g-co button.act[data-copy]", ev: "mutual.coauthor_copy_click" },
  { sel: ".msg > p:has(> button.copy[data-copy])", ev: "coauthors.copy_click", keep: { index: "index" } },
  { sel: ".msg > button.copy[data-copy]", ev: "byo.copy_line_click" },
  { sel: "#feed button[data-mcp]", ev: "byo.get_connector_click" },

  { sel: "[data-lfre]", ev: "lora.film_replay_click" },
  { sel: "[data-lfilm]", ev: "lora.film_next_click" },
  { sel: ".tag[data-f] > button[data-t]", ev: "lora.tag_toggle", keep: { f: "data-f" }, patterns: { f: /^(?:intent|interest|taste|skills|tools|repos):[0-9]+$/ } },
  { sel: "button.addf[data-fullctx]", ev: "lora.add_dimension_click" },
  { sel: "button.vsw.rc[data-fullctx]", ev: "lora.review_curate_click" },
  { sel: "#feed button[data-hideco]", ev: "lora.hide_institution_toggle" },

  { sel: 'details[data-hw="vibe"]', ev: "how.vibe_expand", kind: "toggle" },
  { sel: 'details[data-hw="knock"]', ev: "how.knock_expand", kind: "toggle" },
  { sel: '.hwgo[data-quick="program"]', ev: "how.agenda_click" },
  { sel: '.hwgo[data-quick="papers"]', ev: "how.papers_click" },
  { sel: "[data-hwctx]", ev: "how.connectors_click" },
  { sel: "[data-knock][data-facet]", ev: "knock.chip_click", keep: { facet: "data-facet" } },
  { sel: "#vibe [data-ev]", ev: "vibe.event_pick", tgt: ["data-ev", EVENT_ID] },
  { sel: "[data-vswap]", ev: "vibe.swap_click" },
  { sel: "#todo .mprompts [data-tprompt]", ev: "summon.prompt_click", keep: { index: "index" } },
  { sel: "#feed .mprompts [data-tprompt]", ev: "chat.prompt_pill_click", keep: { index: "index" } },

  { sel: 'button.spk[data-to^="p:"]', ev: "msg.speaker_click", tgt: ["data-to", /^p:[a-z][a-z0-9_-]{1,39}$/] },
  { sel: "img[data-zoom], .msg.pics img.pic", ev: "msg.image_open" },
  { sel: ".pview [data-pvgo]", ev: "msg.pview_nav", keep: { dir: "data-pvgo" } },
  { sel: ".pview .pvx, .pview > :scope.pv", ev: "msg.pview_close", manual: true, keep: { via: "via" } },
  { sel: ".zoom", ev: "msg.zoom_close", keep: { via: "via" } },
  { sel: "button[data-ccap]", ev: "msg.connected_cap_click", tgt: ["data-ccap", HANDLE] },

  { sel: ".pc [data-nid][data-h]", ev: "pcard.meet_click", tgt: ["data-h", HANDLE] },
  { sel: ".pc [data-skip]", ev: "pcard.not_now_click" },
  { sel: "div.pc[data-x]", ev: "pcard.expand", tgt: ["data-x", ID] },
  { sel: "button.pcmore[data-pco]", ev: "pcards.more_click" },
  { sel: "button.pcu[data-pco]", ev: "pcards.tile_click", keep: { index: "index" } },
  { sel: "[data-pcx]", ev: "pcviewer.close", manual: true, keep: { via: "via" } },
  { ev: "pcviewer.swipe", manual: true, kind: "swipe", keep: { from: "index", to: "index" } },
  { sel: 'form.pcsay[data-pcmode="knock"]', ev: "pcviewer.knock_submit", kind: "submit", tgt: ["data-pcform", HANDLE] },
  { sel: 'form.pcsay[data-pcmode="accept"]', ev: "pcviewer.accept_submit", kind: "submit", tgt: ["data-pcform", HANDLE] },
  { sel: 'form.pcsay[data-pcmode="say"]', ev: "pcviewer.say_submit", kind: "submit", tgt: ["data-pcform", HANDLE] },
  { sel: "[data-pcgo]", ev: "pcviewer.go_mutual_click" },

  { sel: '[data-hsheet2] [data-cact="accept"]', ev: "person.connect_click" },
  { sel: '[data-hsheet2] [data-cact="later"]', ev: "person.later_click" },
  { sel: '.ccard [data-cact="accept"][data-cid]', ev: "ccard.accept_click", tgt: ["data-cid", CID] },
  { sel: '.ccard [data-cact="decline"][data-cid]', ev: "ccard.decline_click", tgt: ["data-cid", CID] },
  { sel: '[data-ginvact="go"]', ev: "ginv.go_click", tgt: ["data-gid", ID] },
  { sel: '[data-ginvact="not"]', ev: "ginv.ignore_click", tgt: ["data-gid", ID] },
  { ev: "ginv.longpress", manual: true },
  { sel: "[data-gopen]", ev: "ginv.open_click" },
  { sel: ".ginvc [data-fh]", ev: "ginv.face_click", tgt: ["data-fh", HANDLE] },

  { sel: '.agenda:not(.papers) > .ah > a.ext', ev: "agenda.official_link" },
  { sel: '.agenda:not(.papers) > .ah > [data-unfull]', ev: "agenda.close", manual: true, keep: { via: "via" } },
  { sel: ".agenda .tabs [data-venue]", ev: "agenda.venue_tab", keep: { venue: "data-venue" } },
  { sel: ".agenda .tabs [data-day]", ev: "agenda.day_tab", keep: { day: "data-day" } },
  { sel: ".agenda .tabs [data-kind]", ev: "agenda.kind_tab", keep: { kind: "data-kind" } },
  { sel: "button.slot[data-slot]", ev: "agenda.slot_click", tgt: ["data-slot", ID] },
  { sel: ".agenda button[data-more]", ev: "agenda.more_click" },
  { sel: ".agenda .its a", ev: "agenda.item_link", keep: { host: "host" } },
  { sel: ".agenda .aus [data-spk]", ev: "agenda.speaker_click" },
  { sel: ".agenda .acts:has(> [data-askslot]) > a.copy", ev: "agenda.official_page_link" },
  { sel: ".agenda [data-askslot]", ev: "agenda.ask_session_click", tgt: ["data-askslot", ID] },
  { sel: "form.aq", ev: "sheet.ask_submit", kind: "submit" },

  { sel: ".papers > .ah > a.ext", ev: "papers.official_link" },
  { sel: ".papers > .ah > [data-unfull]", ev: "papers.close", manual: true, keep: { via: "via" } },
  { sel: ".papers .tabs [data-pv]", ev: "papers.view_tab", keep: { view: "data-pv" } },
  { sel: ".papers .tabs [data-pvenue]", ev: "papers.venue_tab", keep: { venue: "data-pvenue" } },
  { sel: ".papers .tabs [data-pkind]", ev: "papers.kind_tab", keep: { kind: "data-pkind" } },
  { sel: ".papers .tabs [data-parea]", ev: "papers.area_tab", keep: { area: "data-parea" } },
  { sel: ".papers .tabs [data-ptopic]", ev: "papers.topic_tab", keep: { topic: "data-ptopic" } },
  { sel: ".papers [data-follow]", ev: "papers.follow_toggle" },
  { sel: ".papers [data-unf]", ev: "papers.unfollow_chip" },
  { sel: ".papers [data-pmore]", ev: "papers.more_click" },
  { sel: ".papers [data-pretry]", ev: "papers.retry_click" },
  { sel: "button.slot[data-paper][data-pk]", ev: "papers.row_click", tgt: ["data-paper", ID], keep: { pk: "data-pk" } },
  { sel: ".aus [data-person]", ev: "paper.author_click", tgt: ["data-person", PERSON_ID] },
  { sel: "[data-askpaper]", ev: "paper.ask_click" },
  { sel: "button[data-meet]", ev: "paper.meet_authors_click" },
  { sel: "button[data-star]", ev: "paper.star_toggle" },
  { sel: ".papers .acts:has(> [data-askpaper]) > a.copy", ev: "paper.external_link" },
  { sel: ".pers [data-meetp]", ev: "author.meet_click", tgt: ["data-meetp", PERSON_ID] },
  { sel: ".pers > a.copy", ev: "author.neurips_link" },

  { sel: '#todo button.mfold[data-mcat="look"]', ev: "mutual.viewed_more_click" },
  { sel: "#todo .mchips [data-mcat]", ev: "mutual.filter_chip", keep: { cat: "data-mcat" } },
  { sel: "#todo [data-vfold]", ev: "mutual.group_expand" },
  { sel: "#todo button.mc.person[data-mperson]", ev: "mutual.person_card_click", tgt: ["data-person-key", HANDLE], keep: { index: "index" } },
  { sel: "#todo button.mrow[data-mperson]", ev: "mutual.contact_row_click" },
  { sel: "#todo div.mc[data-hap]", ev: "mutual.cluster_card_click" },
  { sel: "#todo .mode [data-mode]", ev: "mutual.mode_toggle", keep: { mode: "data-mode" } },
  { sel: "#todo [data-hideco]", ev: "mutual.hide_institution_toggle" },
  { sel: "details#g-mine", ev: "mutual.my_papers_expand", kind: "toggle" },
  { sel: "details#g-co", ev: "mutual.coauthors_expand", kind: "toggle" },
  { sel: "#todo [data-tplus]", ev: "mutual.summon_fab_click" },

  { sel: "[data-locsheet] [data-hclose], :scope[data-locsheet]", ev: "place.close", manual: true, keep: { via: "via" } },
  { sel: '[data-hsheet]:has([data-tform], [data-dstart]) [data-hclose], :scope[data-hsheet]:has([data-tform], [data-dstart])', ev: "summon.close" },
  { sel: "[data-hsheet]:has(.mppl) [data-hclose], :scope[data-hsheet]:has(.mppl)", ev: "hap.close" },
  { sel: "[data-hsheet] .hw > a", ev: "hap.open_link", keep: { host: "host" } },
  { sel: "[data-hsheet] button.mp[data-mperson]", ev: "hap.person_click", tgt: ["data-person-key", HANDLE] },
  { sel: "[data-hsheet] [data-minvite]", ev: "hap.invite_more_click" },
  { sel: "[data-hclose2], :scope[data-hsheet2]", ev: "person.close", manual: true, keep: { via: "via" } },
  { sel: "[data-hsheet2] [data-mnext]", ev: "person.prev_next_click", keep: { step: "data-step" } },
  { sel: "form[data-knote]", ev: "person.knock_submit", kind: "submit", tgt: ["data-knote", HANDLE] },
  { sel: "[data-mskip]", ev: "person.not_now_click" },
  { sel: "[data-mact]", ev: "person.action_click", keep: { act: "data-mact" } },
  { sel: "form[data-tsay]", ev: "person.thread_send", kind: "submit" },
  { sel: "[data-tretry]", ev: "person.thread_retry_click" },
  { sel: "[data-locfor]", ev: "place.pin_click" },
  { sel: "[data-locx]", ev: "place.pin_clear_click" },
  { sel: "[data-lspot]", ev: "place.spot_pick", keep: { index: "index" } },
  { sel: "form[data-lform]", ev: "place.search_submit", kind: "submit" },

  { sel: '[data-hsheet] [data-gmut="new"]', ev: "summon.invite_from_mutual_click" },
  { sel: "input[type=range][data-gszr]", ev: "summon.size_slider", kind: "change", keep: { size: "value" } },
  { sel: "[data-tagenda]", ev: "summon.add_event_click" },
  { sel: "form[data-tform]", ev: "summon.submit", kind: "submit" },
  { sel: "[data-gpov] [data-gpick]", ev: "gpov.pick_toggle", tgt: ["data-gpick", HANDLE] },
  { sel: "[data-gpovok], :scope[data-gpov]", ev: "gpov.done_click" },
  { sel: "[data-dsz]", ev: "draft.size_click", keep: { size: "data-dsz" } },
  { sel: "[data-dq]", ev: "draft.when_quick_click", keep: { when: "data-dq" } },
  { sel: "[data-dwho][data-dh]", ev: "draft.who_toggle", tgt: ["data-dh", HANDLE] },
  { sel: "[data-dstart]", ev: "draft.start_click" },
  { sel: "[data-gclose]", ev: "gsheet.close" },
  { sel: "[data-gcopy]", ev: "gsheet.copy_link_click" },
  { sel: '.gfaces[aria-expanded="true"] [data-fh]', ev: "gsheet.face_click", tgt: ["data-fh", HANDLE] },
  { sel: "[data-gfaces]", ev: "gsheet.faces_toggle" },
  { sel: "[data-gat]", ev: "gsheet.invited_row_click" },
  { sel: "[data-gsheet] [data-gmut]", ev: "gsheet.invite_from_mutual_click" },
  { sel: "form[data-gsay]", ev: "gsheet.send", kind: "submit" },
  { sel: "[data-gact]", ev: "gsheet.go_not_click", keep: { act: "data-gact" } },
  { sel: "form[data-gask]", ev: "gsheet.join_submit", kind: "submit" },

  { sel: ".cardshot", ev: "card.save_overlay_close", manual: true, keep: { via: "via" } },
  { ev: "settings.frame_open", manual: true },
  { ev: "settings.frame_close", manual: true },
  { sel: '.msg a[target="_blank"]', ev: "msg.link_click", keep: { host: "host" } },

  { sel: "[data-home]", ev: "settings.back_click" },
  { sel: "[data-howq]", ev: "settings.howto_click" },
  { sel: "[data-howclose], :scope[data-howsheet]", ev: "settings.howto_close" },
  { sel: "[data-md]", ev: "settings.edit_md_click" },
  { sel: "#app .steps [data-step]", ev: "settings.step_tab", keep: { step: "data-step" } },
  { sel: "[data-prev]", ev: "settings.prev_click" },
  { sel: "[data-next]", ev: "settings.confirm_click" },
  { sel: "[data-settings-retry]", ev: "settings.retry_save_click" },
  { sel: "button[data-crop]", ev: "who.photo_crop_click" },
  { sel: "#c-photo", ev: "who.photo_upload", kind: "change" },
  { sel: "a.sfxpv", ev: "who.preview_domain_link" },
  { sel: "button[data-savecard]", ev: "who.save_lora_click" },
  { sel: ".who [data-sfx]", ev: "who.domain_toggle", keep: { domain: "data-sfx" } },
  { sel: ".who .venues [data-venue]", ev: "who.venue_click", keep: { venue: "data-venue" } },
  { sel: "#c-terms", ev: "who.terms_check", kind: "change" },
  { sel: '.terms a[href="/terms"]', ev: "who.terms_link" },

  { sel: '[data-cropx], :scope.msheet:has([data-cropx])', ev: "crop.close" },
  { sel: "input[type=range].cropz", ev: "crop.zoom", kind: "change", keep: { zoom: "value" } },
  { sel: 'input[type=file][data-cropfile]', ev: "crop.another_photo", kind: "change" },
  { sel: "[data-cropsave]", ev: "crop.save_click" },
  { sel: ".tag button[data-q]", ev: "lora.tag_quote_click" },
  { sel: "button.tx[data-id], .quote button[data-id]", ev: "lora.tag_remove_toggle" },
  { sel: "[data-kadd]", ev: "lora.add_click" },
  { sel: 'input[type=file][data-loraload]', ev: "lora.load_file", kind: "change" },
  { sel: "[data-kclose], :scope.ksheet", ev: "lora_add.close" },
  { sel: "[data-ksug]", ev: "lora_add.suggestion_click", keep: { index: "index" } },
  { sel: ".ksheet [data-mic]", ev: "lora_add.mic_click" },
  { sel: "[data-ksend]", ev: "lora_add.send_click" },
  { sel: "[data-kretry]", ev: "lora_add.retry_click" },
  { sel: "[data-kdrop]", ev: "lora_add.drop_click" },

  { sel: "#app a.doc", ev: "context.source_link", keep: { host: "host" } },
  { sel: "#app [data-share][data-v]", ev: "context.share_mode_toggle", keep: { mode: "data-v" } },
  { sel: "[data-srcx]", ev: "context.source_remove_click" },
  { sel: "[data-srcback]", ev: "context.source_undo_click" },
  { sel: "[data-grp]", ev: "context.source_group_toggle", keep: { site: "data-grp" }, patterns: { site: /^[a-z]+$/ } },
  { sel: "[data-srcgo]", ev: "context.bound_site_click", keep: { site: "data-srcgo" }, patterns: { site: /^[a-z]+$/ } },
  { sel: "[data-pendx]", ev: "context.pending_remove_click" },
  { sel: "[data-crev]", ev: "context.contact_reveal_click" },
  { sel: "[data-cdec]", ev: "context.contact_mine_click", keep: { yes: "data-yes" } },
  { sel: "[data-cconf]", ev: "context.item_mine_click", keep: { yes: "data-yes" } },
  { sel: "[data-shreq]", ev: "context.share_request_answer", keep: { yes: "data-yes" } },
  { sel: "[data-gapadd]", ev: "context.gap_add_click" },
  { sel: "[data-gapx]", ev: "context.gap_remove_click" },
  { sel: 'details[data-blk="links"]', ev: "context.links_expand", kind: "toggle" },
  { sel: 'details[data-blk="mcp"]', ev: "context.mcp_expand", kind: "toggle" },
  { sel: "input[data-site]", ev: "context.site_id_enter", kind: "key", keep: { site: "data-site" } },
  { sel: "[data-otheradd]", ev: "context.other_link_add" },
  { sel: 'details[data-blk="mcp"] [data-mcpgo]', ev: "context.mcp_toggle", keep: { provider: "data-mcpgo" } },
  { sel: "[data-add-link]", ev: "context.add_link_click" },
  { sel: "#c-file", ev: "context.upload_file", kind: "change" },
  { sel: 'button[data-say="c-link"]', ev: "context.link_sheet_add" },
  { sel: "button[data-lclose], :scope.lsheet[data-lclose]", ev: "context.link_sheet_cancel", manual: true, keep: { via: "via" } },

  { sel: "[data-pref][data-v]", ev: "mode.option_click", keep: { pref: "data-pref", value: "data-v" } },
  { sel: "[data-when]", ev: "mode.when_toggle" },
  { sel: "[data-simm]", ev: "mode.sim_toggle" },
  { sel: "#app [data-hideco]", ev: "mode.hide_institution_toggle" },
  { sel: "[data-scenepage]", ev: "mode.scene_page_toggle" },
  { sel: ".pdoms a", ev: "mode.domain_link" },
  { sel: "[data-mdclose]", ev: "md.back_click" },
  { sel: "[data-mdsave]", ev: "md.save_click" },

  { sel: '[data-ui="scene_intro"]', ev: "scene_intro.skip_click" },
  { sel: 'form#f .mark[data-ui="visit_downloads"]', ev: "visit.downloads_open", manual: true },
  { sel: "form#f", ev: "visit.send_submit", kind: "submit" },
  { sel: ".hsheet > .hs-in > a.dlr", ev: "visit.download_click", keep: { host: "host" } },
  { sel: '.hsheet[role=dialog] .hs-x, :scope[data-ui="visit_downloads_backdrop"]', ev: "visit.downloads_close", manual: true, keep: { via: "via" } },
  { sel: '[data-ui="visit_stage"]', ev: "visit.stage_tap" },

  { sel: 'a[data-ui="messenger"]', ev: "official.messenger_chip", keep: { k: "data-k" } },
  { sel: 'a[data-ui="agent"]', ev: "official.agent_chip", keep: { k: "data-k" } },
  { sel: 'a[data-ui="search"]', ev: "official.search_chip", keep: { k: "data-k" } },
  { sel: 'a[data-ui="connector"]', ev: "official.connector_chip", keep: { k: "data-k" } },
  { sel: 'a[data-ui="inputbar"]', ev: "official.inputbar_click", keep: { k: "data-k" } },
  { sel: 'a[data-ui="footer"]', ev: "official.footer_link", keep: { k: "data-k" } },
];

export function checkRules(rules) {
  if (!Array.isArray(rules)) return ["rules must be an array"];
  const problems = [];
  const seen = new Set();
  for (const [index, rule] of rules.entries()) {
    if (!rule || typeof rule !== "object") {
      problems.push("invalid rule at index " + index);
      continue;
    }
    const { ev, sel, kind, keep, tgt, patterns, manual } = rule;
    const validEvent = typeof ev === "string" && EVENT.test(ev);
    const validSelector = typeof sel === "string" && !!sel.trim();
    const manualOnly = manual === true && sel === undefined;
    if (!validEvent) problems.push("invalid event at index " + index);
    if (!validSelector && !manualOnly) problems.push("missing selector at index " + index);
    if (manual !== undefined && typeof manual !== "boolean") problems.push("invalid manual flag for " + ev);
    if (validEvent && (validSelector || manualOnly)) {
      const key = JSON.stringify([ev, sel]);
      if (seen.has(key)) problems.push("duplicate event and selector at index " + index);
      seen.add(key);
    }
    if (kind !== undefined && (!KINDS.includes(kind) || kind === "unmapped")) problems.push("invalid kind for " + ev);
    if (keep !== undefined) {
      if (!keep || typeof keep !== "object" || Array.isArray(keep)) {
        problems.push("invalid keep for " + ev);
      } else {
        for (const [field, source] of Object.entries(keep)) {
          const allowed = typeof source === "string" && !FORBIDDEN_KEEP.has(source) &&
            (DATA_ATTR.test(source) || DERIVED.has(source) || (source === "value" && validSelector && RANGE.test(sel)));
          if (!FIELD.test(field) || !allowed) problems.push("invalid keep " + field + " for " + ev);
        }
      }
    }
    if (patterns !== undefined) {
      if (!patterns || typeof patterns !== "object" || Array.isArray(patterns)) {
        problems.push("invalid patterns for " + ev);
      } else {
        for (const [field, pattern] of Object.entries(patterns)) {
          if (!Object.hasOwn(keep ?? {}, field) || !(pattern instanceof RegExp) || pattern.global || pattern.sticky) {
            problems.push("invalid pattern for " + ev + "." + field);
          }
        }
      }
    }
    if (tgt !== undefined) {
      if (!Array.isArray(tgt) || tgt.length !== 2 || typeof tgt[0] !== "string" ||
        !DATA_ATTR.test(tgt[0]) || FORBIDDEN_KEEP.has(tgt[0]) ||
        !(tgt[1] instanceof RegExp) || tgt[1].global || tgt[1].sticky) {
        problems.push("invalid target for " + ev);
      }
    }
  }
  return problems;
}
