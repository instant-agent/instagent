export function publicHttpUrl(raw: string | URL, options?: {
  httpsOnly?: boolean;
  defaultPort?: boolean;
}): URL;

export function fetchPublic(raw: string | URL, options?: {
  fetcher?: typeof fetch;
  redirects?: number;
  validate?: (url: URL) => void;
  timeout?: number;
  headers?: HeadersInit;
  signal?: AbortSignal;
  cf?: RequestInit["cf"];
}): Promise<{ response: Response; url: string }>;
