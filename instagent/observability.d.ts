export interface LogContext { trace_id: string; span_id: string }
export function setLogSink(sink: (record: Record<string, unknown>) => void): void;
export function logEvent(event: string, fields?: Record<string, unknown>, level?: string): void;
export function traceContext(): LogContext | undefined;
export function logSpan<T>(event: string, fields: Record<string, unknown>, operation: () => T | Promise<T>, remote?: LogContext, service?: string): Promise<T>;
export function withService<T>(service: string, env: unknown, operation: () => T): T;
export function observeEnv<T>(env: T): T;
export function observeStub<T>(binding: T, kind?: string): T;
export function deliveryReceipt(channel: string, outcome: string, receipt?: unknown): Promise<void>;
export function linkQueuedTraces(rows: Array<{ logContext?: LogContext }>): Promise<void>;
export function observeDelivery<T>(channel: string, operation: () => T | Promise<T>, reportsReceipt?: boolean): Promise<T>;
export function observeWorker<T>(service: string, worker: T): T;
export function requestTrace(request: Request): LogContext | undefined;
export function serviceFetch(binding: { fetch(request: Request): Promise<Response> }, input: Request | string, init?: RequestInit): Promise<Response>;
export function createLogger(service: string, component: string, options: { legacyLineNumbers: false }): Record<'log' | 'info' | 'error' | 'warn' | 'debug', (event: string, ...values: unknown[]) => void>;
export function createLogger(service: string, component: string): Record<'log' | 'info' | 'error' | 'warn' | 'debug', (event: string, location: number, ...values: unknown[]) => void>;
