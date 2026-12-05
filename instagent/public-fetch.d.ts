export interface LocalPublicFetchBindings {
  LOCAL_PUBLIC_FETCH_URL?: string;
  LOCAL_PUBLIC_FETCH_KEY?: string;
}

export function publicHttpUrl(raw: string | URL, options?: {
  httpsOnly?: boolean;
  defaultPort?: boolean;
}): URL;

export function fetchPublic(raw: string | URL, options?: {
  env?: LocalPublicFetchBindings;
  fetcher?: typeof fetch;
  redirects?: number;
  followRedirects?: boolean;
  validate?: (url: URL) => void;
  timeout?: number;
  headers?: HeadersInit;
  signal?: AbortSignal;
  cf?: RequestInit["cf"];
  method?: "GET" | "HEAD" | "POST";
  body?: string;
}): Promise<{ response: Response; url: string }>;

export function readPublicText(response: Response, maxBytes: number): Promise<string | null>;
