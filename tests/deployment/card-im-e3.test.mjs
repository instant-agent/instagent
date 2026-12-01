// Chat apps get the page's person card E3 as their people pictures (11-29): /d/<id> draws a kind "e3" deck from the
// same data the NeurIPS page draws from, card-render shoots it; WeChat gets four as one sheet.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { e3DeckPage, e3Card, e3MutualPage, feishuPeopleCard, dingtalkPeopleCard, knockSaid, GLYPH_SPRITE } from "../../relink-relay/live/instant/card-e3.js";

const P = { handle: "simkai", name: "Kai Sample", aff: "Sample Lab", verdict: "Plans long hikes", points: ["One.", "Two <b>."], badges: [{ k: "work", label: "Agents", g: "agent" }, { k: "interest", label: "Hiking", g: "mountain" }, { k: "seek", label: "Testers" }] };

test("the card: name · place on one line, verdict, points escaped, badges with their pictures", () => {
  const h = e3Card(P, "");
  assert.match(h, /class="card pcc"/);
  assert.match(h, /<b>Kai Sample<\/b><span class="pcn"> · Sample Lab<\/span>/); assert.ok(!/@simkai/.test(h), "the handle is not on the card"); assert.match(h, /Plans long hikes/);
  assert.match(h, /Two &lt;b&gt;\./);
  assert.match(h, /#g-agent/); assert.match(h, /#g-search/, "a seek badge without a picture name gets the kind's");
  assert.match(h, /<svg class="pcart"/, "no photo: their octopus");
  assert.ok(!/<img/.test(h));
  assert.match(e3Card(P, "data:image/jpeg;base64,AAAA"), /<img src="data:image\/jpeg;base64,AAAA"/);
});

test("the page: one card for card-render, four for the WeChat sheet, the glyphs in it, height as the card's", () => {
  const d = { people: [P, { ...P, handle: "b" }, { ...P, handle: "c" }, { ...P, handle: "d" }, { ...P, handle: "e" }] };
  assert.equal((e3DeckPage(d, { only: 1 }).match(/class="card pcc"/g) || []).length, 1);
  const sh = e3DeckPage(d, { sheet: 0 });
  assert.equal((sh.match(/<div class="c" /g) || []).length, 4); assert.match(sh, /class="deck W"/); assert.match(sh, /<i>4<\/i>/, "numbered for the menu / buttons"); assert.match(sh, /scrollHeight>t.clientHeight/, "a point that does not fit goes whole");
  assert.ok(sh.includes(GLYPH_SPRITE) && GLYPH_SPRITE.includes('id="g-mountain"'));
  assert.match(sh, /height:auto!important;min-height:0!important/, "card-render's 866 px is not forced on it");
});

test("the Mutual card: two halves, the × between, both handles, the title and line for the two", () => {
  const h = e3MutualPage({ title: "Small agents meet arms", sub: "Both build", me: { handle: "simkai" }, other: { handle: "simmira" } }, { me: "data:image/jpeg;base64,AA" });
  assert.match(h, /class="card MC"/); assert.match(h, /@simkai[\s\S]*@simmira/); assert.match(h, /Small agents meet arms/); assert.match(h, /Mutual/);
  assert.equal((h.match(/<img /g) || []).length, 1, "the one without a photo gets their octopus");
});

test("the relay: IM turns take E3 from data before the old pictures; the web page keeps its data cards", () => {
  const src = readFileSync(new URL("../../relink-relay/live/index.js", import.meta.url), "utf8");
  const a = src.indexOf('if ((im || !!IM_TURN.getStore()?.kind) && await this.flag("CARDS_IM_E3", contact)) {');
  assert.ok(a > 0 && a < src.indexOf("const dataP = this.env.CARDS_DATA"));
  assert.ok(src.includes('people: ppl, cards: ppl.map((p) => ({ ...p?.handle ? { handle: p.handle } : {} })), at:'), "card-render counts a deck's pictures by its cards (production's render found no deck)");
  assert.ok(src.includes('kind: "e3"') && src.includes("else for (let i = 0; i < imgs.length; i++) await push(`[[img:/api/d/${id}/c${i}.jpg]]`, FINDER);"));
  assert.ok(src.includes('async imTurn(m) { return IM_TURN.run({ kind: m.im.kind || "", im: m.im }, () => m.im.kind === "feishu" ? withFeishuApp(m.im.app || "", () => this.imTurnRun(m)) : m.im.kind === "dingtalk" ? withDingtalkApp(m.im.app || "", () => this.imTurnRun(m)) : this.imTurnRun(m)); }'), "the surface travels with the turn");
  assert.ok(!/this\._imTurn/.test(src), "no surface flag on the shared object");
  const r = readFileSync(new URL("../../relink-relay/live/public-http-routes.js", import.meta.url), "utf8");
  assert.ok(r.includes('if (d.kind === "e3") {') && r.includes('if (d.kind === "conn" && env.CARDS_IM_E3 === "on" && !d.conn?.code) {'));
  assert.ok(src.includes('ppl = cd.people.slice(0, f.sheet ? WX_SHEET * 2 : 6)'), "six full cards, as the page's batch");
  assert.ok(src.includes('IM_TURN.getStore()?.kind === "dingtalk"'), "DingTalk takes the sheet");
  assert.match(readFileSync(new URL("../../relink-relay/live/wrangler.staging.toml", import.meta.url), "utf8"), /^CARDS_IM_E3 = "on"$/m);
  assert.match(readFileSync(new URL("../../relink-relay/live/wrangler.toml", import.meta.url), "utf8"), /^CARDS_IM_E3 = "on"$/m, "production too (the user, 11-29)");
});

test("Feishu: one native card, each person written out with their avatar when there is one and a Knock", () => {
  const c = feishuPeopleCard([P, { ...P, handle: "b", name: "B" }], "2 · hiking", false, { simkai: "img_k" });
  assert.equal(c.header.title.content, "2 · hiking");
  const j = JSON.stringify(c);
  assert.match(j, /img_k/); assert.match(j, /\*\*Kai Sample\*\* <font color='grey'>· Sample Lab/); assert.match(j, /Plans long hikes/);
  assert.equal(c.elements.filter((e) => e.tag === "action").length, 2);
  assert.deepEqual(c.elements.find((e) => e.tag === "action").actions[0].value, { k: "pk", h: "simkai", zh: 0 });
  assert.equal(c.elements.filter((e) => e.tag === "hr").length, 1);
  assert.equal(knockSaid("simkai", true), "敲门 @simkai");
});

test("DingTalk: the sheet on top, a numbered Knock each (at most four), More when there are more", () => {
  const ppl = ["a", "b", "c", "d", "e"].map((h) => ({ ...P, handle: h, name: h.toUpperCase() }));
  const c = dingtalkPeopleCard(ppl, "5 · hiking", false, "https://x/d/1/sheet0.jpg", 1, (t) => `go:${t}`);
  assert.match(c.text, /^!\[\]\(https:\/\/x\/d\/1\/sheet0\.jpg\)/);
  assert.equal(c.btns.length, 5);
  assert.deepEqual(c.btns[0], { title: "Knock 1 A", actionURL: "go:Knock @a" });
  assert.equal(c.btns[4].title, "More");
  const src = readFileSync(new URL("../../relink-relay/live/index.js", import.meta.url), "utf8");
  assert.ok(src.includes('if (v.k === "pk" &&') && src.includes("knockSaid(String(v.h), !!v.zh)"), "the Feishu callback takes the Knock");
});
