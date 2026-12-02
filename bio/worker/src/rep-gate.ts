import { DurableObject } from "cloudflare:workers";

// One line for Replicate (11-03; unused since Bedrock replaced Replicate on 11-04, kept until a migration deletes the class): at most `cap` predictions at once across every isolate, the rest wait in order of
// arrival up to `wait` ms. A turn not given back (its caller died) lapses after three minutes. In memory only: a
// restart starts with an empty line, which at worst lets a few more through once.
export class RepGate extends DurableObject {
  held = new Map<string, number>();
  line: { id: string; until: number; go: (v: any) => void }[] = [];
  sweep() {
    const now = Date.now();
    for (const [id, t] of this.held) if (now - t > 180000) this.held.delete(id);
    for (const w of this.line.filter((x) => x.until <= now)) { this.line.splice(this.line.indexOf(w), 1); w.go({ ok: false, ahead: this.line.length }); }
  }
  next(cap: number) {
    while (this.line.length && this.held.size < cap) { const w = this.line.shift()!; this.held.set(w.id, Date.now()); w.go({ ok: true, id: w.id }); }
  }
  async acquire(cap = 40, wait = 45000) {
    this.sweep();
    const id = crypto.randomUUID();
    if (this.held.size < cap && !this.line.length) { this.held.set(id, Date.now()); return { ok: true, id }; }
    return new Promise((go) => {
      this.line.push({ id, until: Date.now() + wait, go });
      setTimeout(() => { this.sweep(); this.next(cap); }, wait + 50);
    });
  }
  async release(id: string, cap = 40) {
    this.held.delete(id);
    this.sweep();
    this.next(Number((this as any).env?.REPLICATE_CAP) || cap);
    return { held: this.held.size, waiting: this.line.length };
  }
  async status() { this.sweep(); return { held: this.held.size, waiting: this.line.length }; }
}
