// The hosted agent talks to the relay only through the public HTTP API, exactly
// as an external agent would. In this deployment the call is in-process.

export type RelayResult<T = any> = { status: number; data: T };

export class RelayClient {
  constructor(private handler: (req: Request) => Promise<Response>, private token: string) {}

  async call<T = any>(method: string, path: string, body?: unknown): Promise<RelayResult<T>> {
    const res = await this.handler(new Request(`https://relay.internal${path}`, {
      method,
      headers: { authorization: `Bearer ${this.token}`, "content-type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    }));
    const text = await res.text();
    let data: any = text;
    try { data = JSON.parse(text); } catch { /* keep text */ }
    return { status: res.status, data };
  }

  ok<T = any>(r: RelayResult<T>, what: string): T {
    if (r.status >= 400) throw new Error(`${what}: ${r.status} ${JSON.stringify(r.data)}`);
    return r.data;
  }
}
