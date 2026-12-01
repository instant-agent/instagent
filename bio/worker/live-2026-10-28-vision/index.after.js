var __defProp = Object.defineProperty;
var __name = (target, value) => __defProp(target, "name", { value, configurable: true });

// node_modules/unenv/dist/runtime/_internal/utils.mjs
// @__NO_SIDE_EFFECTS__
function createNotImplementedError(name) {
  return new Error(`[unenv] ${name} is not implemented yet!`);
}
__name(createNotImplementedError, "createNotImplementedError");
// @__NO_SIDE_EFFECTS__
function notImplemented(name) {
  const fn = /* @__PURE__ */ __name(() => {
    throw /* @__PURE__ */ createNotImplementedError(name);
  }, "fn");
  return Object.assign(fn, { __unenv__: true });
}
__name(notImplemented, "notImplemented");
// @__NO_SIDE_EFFECTS__
function notImplementedClass(name) {
  return class {
    __unenv__ = true;
    constructor() {
      throw new Error(`[unenv] ${name} is not implemented yet!`);
    }
  };
}
__name(notImplementedClass, "notImplementedClass");

// node_modules/unenv/dist/runtime/node/internal/perf_hooks/performance.mjs
var _timeOrigin = globalThis.performance?.timeOrigin ?? Date.now();
var _performanceNow = globalThis.performance?.now ? globalThis.performance.now.bind(globalThis.performance) : () => Date.now() - _timeOrigin;
var nodeTiming = {
  name: "node",
  entryType: "node",
  startTime: 0,
  duration: 0,
  nodeStart: 0,
  v8Start: 0,
  bootstrapComplete: 0,
  environment: 0,
  loopStart: 0,
  loopExit: 0,
  idleTime: 0,
  uvMetricsInfo: {
    loopCount: 0,
    events: 0,
    eventsWaiting: 0
  },
  detail: void 0,
  toJSON() {
    return this;
  }
};
var PerformanceEntry = class {
  static {
    __name(this, "PerformanceEntry");
  }
  __unenv__ = true;
  detail;
  entryType = "event";
  name;
  startTime;
  constructor(name, options) {
    this.name = name;
    this.startTime = options?.startTime || _performanceNow();
    this.detail = options?.detail;
  }
  get duration() {
    return _performanceNow() - this.startTime;
  }
  toJSON() {
    return {
      name: this.name,
      entryType: this.entryType,
      startTime: this.startTime,
      duration: this.duration,
      detail: this.detail
    };
  }
};
var PerformanceMark = class PerformanceMark2 extends PerformanceEntry {
  static {
    __name(this, "PerformanceMark");
  }
  entryType = "mark";
  constructor() {
    super(...arguments);
  }
  get duration() {
    return 0;
  }
};
var PerformanceMeasure = class extends PerformanceEntry {
  static {
    __name(this, "PerformanceMeasure");
  }
  entryType = "measure";
};
var PerformanceResourceTiming = class extends PerformanceEntry {
  static {
    __name(this, "PerformanceResourceTiming");
  }
  entryType = "resource";
  serverTiming = [];
  connectEnd = 0;
  connectStart = 0;
  decodedBodySize = 0;
  domainLookupEnd = 0;
  domainLookupStart = 0;
  encodedBodySize = 0;
  fetchStart = 0;
  initiatorType = "";
  name = "";
  nextHopProtocol = "";
  redirectEnd = 0;
  redirectStart = 0;
  requestStart = 0;
  responseEnd = 0;
  responseStart = 0;
  secureConnectionStart = 0;
  startTime = 0;
  transferSize = 0;
  workerStart = 0;
  responseStatus = 0;
};
var PerformanceObserverEntryList = class {
  static {
    __name(this, "PerformanceObserverEntryList");
  }
  __unenv__ = true;
  getEntries() {
    return [];
  }
  getEntriesByName(_name, _type) {
    return [];
  }
  getEntriesByType(type) {
    return [];
  }
};
var Performance = class {
  static {
    __name(this, "Performance");
  }
  __unenv__ = true;
  timeOrigin = _timeOrigin;
  eventCounts = /* @__PURE__ */ new Map();
  _entries = [];
  _resourceTimingBufferSize = 0;
  navigation = void 0;
  timing = void 0;
  timerify(_fn, _options) {
    throw createNotImplementedError("Performance.timerify");
  }
  get nodeTiming() {
    return nodeTiming;
  }
  eventLoopUtilization() {
    return {};
  }
  markResourceTiming() {
    return new PerformanceResourceTiming("");
  }
  onresourcetimingbufferfull = null;
  now() {
    if (this.timeOrigin === _timeOrigin) {
      return _performanceNow();
    }
    return Date.now() - this.timeOrigin;
  }
  clearMarks(markName) {
    this._entries = markName ? this._entries.filter((e) => e.name !== markName) : this._entries.filter((e) => e.entryType !== "mark");
  }
  clearMeasures(measureName) {
    this._entries = measureName ? this._entries.filter((e) => e.name !== measureName) : this._entries.filter((e) => e.entryType !== "measure");
  }
  clearResourceTimings() {
    this._entries = this._entries.filter((e) => e.entryType !== "resource" || e.entryType !== "navigation");
  }
  getEntries() {
    return this._entries;
  }
  getEntriesByName(name, type) {
    return this._entries.filter((e) => e.name === name && (!type || e.entryType === type));
  }
  getEntriesByType(type) {
    return this._entries.filter((e) => e.entryType === type);
  }
  mark(name, options) {
    const entry = new PerformanceMark(name, options);
    this._entries.push(entry);
    return entry;
  }
  measure(measureName, startOrMeasureOptions, endMark) {
    let start;
    let end;
    if (typeof startOrMeasureOptions === "string") {
      start = this.getEntriesByName(startOrMeasureOptions, "mark")[0]?.startTime;
      end = this.getEntriesByName(endMark, "mark")[0]?.startTime;
    } else {
      start = Number.parseFloat(startOrMeasureOptions?.start) || this.now();
      end = Number.parseFloat(startOrMeasureOptions?.end) || this.now();
    }
    const entry = new PerformanceMeasure(measureName, {
      startTime: start,
      detail: {
        start,
        end
      }
    });
    this._entries.push(entry);
    return entry;
  }
  setResourceTimingBufferSize(maxSize) {
    this._resourceTimingBufferSize = maxSize;
  }
  addEventListener(type, listener, options) {
    throw createNotImplementedError("Performance.addEventListener");
  }
  removeEventListener(type, listener, options) {
    throw createNotImplementedError("Performance.removeEventListener");
  }
  dispatchEvent(event) {
    throw createNotImplementedError("Performance.dispatchEvent");
  }
  toJSON() {
    return this;
  }
};
var PerformanceObserver = class {
  static {
    __name(this, "PerformanceObserver");
  }
  __unenv__ = true;
  static supportedEntryTypes = [];
  _callback = null;
  constructor(callback) {
    this._callback = callback;
  }
  takeRecords() {
    return [];
  }
  disconnect() {
    throw createNotImplementedError("PerformanceObserver.disconnect");
  }
  observe(options) {
    throw createNotImplementedError("PerformanceObserver.observe");
  }
  bind(fn) {
    return fn;
  }
  runInAsyncScope(fn, thisArg, ...args) {
    return fn.call(thisArg, ...args);
  }
  asyncId() {
    return 0;
  }
  triggerAsyncId() {
    return 0;
  }
  emitDestroy() {
    return this;
  }
};
var performance2 = globalThis.performance && "addEventListener" in globalThis.performance ? globalThis.performance : new Performance();

// node_modules/@cloudflare/unenv-preset/dist/runtime/polyfill/performance.mjs
if (!("__unenv__" in performance2)) {
  const proto = Performance.prototype;
  for (const key of Object.getOwnPropertyNames(proto)) {
    if (key !== "constructor" && !(key in performance2)) {
      const desc = Object.getOwnPropertyDescriptor(proto, key);
      if (desc) {
        Object.defineProperty(performance2, key, desc);
      }
    }
  }
}
globalThis.performance = performance2;
globalThis.Performance = Performance;
globalThis.PerformanceEntry = PerformanceEntry;
globalThis.PerformanceMark = PerformanceMark;
globalThis.PerformanceMeasure = PerformanceMeasure;
globalThis.PerformanceObserver = PerformanceObserver;
globalThis.PerformanceObserverEntryList = PerformanceObserverEntryList;
globalThis.PerformanceResourceTiming = PerformanceResourceTiming;

// node_modules/unenv/dist/runtime/node/console.mjs
import { Writable } from "node:stream";

// node_modules/unenv/dist/runtime/mock/noop.mjs
var noop_default = Object.assign(() => {
}, { __unenv__: true });

// node_modules/unenv/dist/runtime/node/console.mjs
var _console = globalThis.console;
var _ignoreErrors = true;
var _stderr = new Writable();
var _stdout = new Writable();
var log = _console?.log ?? noop_default;
var info = _console?.info ?? log;
var trace = _console?.trace ?? info;
var debug = _console?.debug ?? log;
var table = _console?.table ?? log;
var error = _console?.error ?? log;
var warn = _console?.warn ?? error;
var createTask = _console?.createTask ?? /* @__PURE__ */ notImplemented("console.createTask");
var clear = _console?.clear ?? noop_default;
var count = _console?.count ?? noop_default;
var countReset = _console?.countReset ?? noop_default;
var dir = _console?.dir ?? noop_default;
var dirxml = _console?.dirxml ?? noop_default;
var group = _console?.group ?? noop_default;
var groupEnd = _console?.groupEnd ?? noop_default;
var groupCollapsed = _console?.groupCollapsed ?? noop_default;
var profile = _console?.profile ?? noop_default;
var profileEnd = _console?.profileEnd ?? noop_default;
var time = _console?.time ?? noop_default;
var timeEnd = _console?.timeEnd ?? noop_default;
var timeLog = _console?.timeLog ?? noop_default;
var timeStamp = _console?.timeStamp ?? noop_default;
var Console = _console?.Console ?? /* @__PURE__ */ notImplementedClass("console.Console");
var _times = /* @__PURE__ */ new Map();
var _stdoutErrorHandler = noop_default;
var _stderrErrorHandler = noop_default;

// node_modules/@cloudflare/unenv-preset/dist/runtime/node/console.mjs
var workerdConsole = globalThis["console"];
var {
  assert,
  clear: clear2,
  // @ts-expect-error undocumented public API
  context,
  count: count2,
  countReset: countReset2,
  // @ts-expect-error undocumented public API
  createTask: createTask2,
  debug: debug2,
  dir: dir2,
  dirxml: dirxml2,
  error: error2,
  group: group2,
  groupCollapsed: groupCollapsed2,
  groupEnd: groupEnd2,
  info: info2,
  log: log2,
  profile: profile2,
  profileEnd: profileEnd2,
  table: table2,
  time: time2,
  timeEnd: timeEnd2,
  timeLog: timeLog2,
  timeStamp: timeStamp2,
  trace: trace2,
  warn: warn2
} = workerdConsole;
Object.assign(workerdConsole, {
  Console,
  _ignoreErrors,
  _stderr,
  _stderrErrorHandler,
  _stdout,
  _stdoutErrorHandler,
  _times
});
var console_default = workerdConsole;

// node_modules/wrangler/_virtual_unenv_global_polyfill-@cloudflare-unenv-preset-node-console
globalThis.console = console_default;

// node_modules/unenv/dist/runtime/node/internal/process/hrtime.mjs
var hrtime = /* @__PURE__ */ Object.assign(/* @__PURE__ */ __name(function hrtime2(startTime) {
  const now = Date.now();
  const seconds = Math.trunc(now / 1e3);
  const nanos = now % 1e3 * 1e6;
  if (startTime) {
    let diffSeconds = seconds - startTime[0];
    let diffNanos = nanos - startTime[0];
    if (diffNanos < 0) {
      diffSeconds = diffSeconds - 1;
      diffNanos = 1e9 + diffNanos;
    }
    return [diffSeconds, diffNanos];
  }
  return [seconds, nanos];
}, "hrtime"), { bigint: /* @__PURE__ */ __name(function bigint() {
  return BigInt(Date.now() * 1e6);
}, "bigint") });

// node_modules/unenv/dist/runtime/node/internal/process/process.mjs
import { EventEmitter } from "node:events";

// node_modules/unenv/dist/runtime/node/internal/tty/read-stream.mjs
var ReadStream = class {
  static {
    __name(this, "ReadStream");
  }
  fd;
  isRaw = false;
  isTTY = false;
  constructor(fd) {
    this.fd = fd;
  }
  setRawMode(mode) {
    this.isRaw = mode;
    return this;
  }
};

// node_modules/unenv/dist/runtime/node/internal/tty/write-stream.mjs
var WriteStream = class {
  static {
    __name(this, "WriteStream");
  }
  fd;
  columns = 80;
  rows = 24;
  isTTY = false;
  constructor(fd) {
    this.fd = fd;
  }
  clearLine(dir3, callback) {
    callback && callback();
    return false;
  }
  clearScreenDown(callback) {
    callback && callback();
    return false;
  }
  cursorTo(x, y, callback) {
    callback && typeof callback === "function" && callback();
    return false;
  }
  moveCursor(dx, dy, callback) {
    callback && callback();
    return false;
  }
  getColorDepth(env2) {
    return 1;
  }
  hasColors(count3, env2) {
    return false;
  }
  getWindowSize() {
    return [this.columns, this.rows];
  }
  write(str, encoding, cb) {
    if (str instanceof Uint8Array) {
      str = new TextDecoder().decode(str);
    }
    try {
      console.log(str);
    } catch {
    }
    cb && typeof cb === "function" && cb();
    return false;
  }
};

// node_modules/unenv/dist/runtime/node/internal/process/node-version.mjs
var NODE_VERSION = "22.14.0";

// node_modules/unenv/dist/runtime/node/internal/process/process.mjs
var Process = class _Process extends EventEmitter {
  static {
    __name(this, "Process");
  }
  env;
  hrtime;
  nextTick;
  constructor(impl) {
    super();
    this.env = impl.env;
    this.hrtime = impl.hrtime;
    this.nextTick = impl.nextTick;
    for (const prop of [...Object.getOwnPropertyNames(_Process.prototype), ...Object.getOwnPropertyNames(EventEmitter.prototype)]) {
      const value = this[prop];
      if (typeof value === "function") {
        this[prop] = value.bind(this);
      }
    }
  }
  // --- event emitter ---
  emitWarning(warning, type, code) {
    console.warn(`${code ? `[${code}] ` : ""}${type ? `${type}: ` : ""}${warning}`);
  }
  emit(...args) {
    return super.emit(...args);
  }
  listeners(eventName) {
    return super.listeners(eventName);
  }
  // --- stdio (lazy initializers) ---
  #stdin;
  #stdout;
  #stderr;
  get stdin() {
    return this.#stdin ??= new ReadStream(0);
  }
  get stdout() {
    return this.#stdout ??= new WriteStream(1);
  }
  get stderr() {
    return this.#stderr ??= new WriteStream(2);
  }
  // --- cwd ---
  #cwd = "/";
  chdir(cwd2) {
    this.#cwd = cwd2;
  }
  cwd() {
    return this.#cwd;
  }
  // --- dummy props and getters ---
  arch = "";
  platform = "";
  argv = [];
  argv0 = "";
  execArgv = [];
  execPath = "";
  title = "";
  pid = 200;
  ppid = 100;
  get version() {
    return `v${NODE_VERSION}`;
  }
  get versions() {
    return { node: NODE_VERSION };
  }
  get allowedNodeEnvironmentFlags() {
    return /* @__PURE__ */ new Set();
  }
  get sourceMapsEnabled() {
    return false;
  }
  get debugPort() {
    return 0;
  }
  get throwDeprecation() {
    return false;
  }
  get traceDeprecation() {
    return false;
  }
  get features() {
    return {};
  }
  get release() {
    return {};
  }
  get connected() {
    return false;
  }
  get config() {
    return {};
  }
  get moduleLoadList() {
    return [];
  }
  constrainedMemory() {
    return 0;
  }
  availableMemory() {
    return 0;
  }
  uptime() {
    return 0;
  }
  resourceUsage() {
    return {};
  }
  // --- noop methods ---
  ref() {
  }
  unref() {
  }
  // --- unimplemented methods ---
  umask() {
    throw createNotImplementedError("process.umask");
  }
  getBuiltinModule() {
    return void 0;
  }
  getActiveResourcesInfo() {
    throw createNotImplementedError("process.getActiveResourcesInfo");
  }
  exit() {
    throw createNotImplementedError("process.exit");
  }
  reallyExit() {
    throw createNotImplementedError("process.reallyExit");
  }
  kill() {
    throw createNotImplementedError("process.kill");
  }
  abort() {
    throw createNotImplementedError("process.abort");
  }
  dlopen() {
    throw createNotImplementedError("process.dlopen");
  }
  setSourceMapsEnabled() {
    throw createNotImplementedError("process.setSourceMapsEnabled");
  }
  loadEnvFile() {
    throw createNotImplementedError("process.loadEnvFile");
  }
  disconnect() {
    throw createNotImplementedError("process.disconnect");
  }
  cpuUsage() {
    throw createNotImplementedError("process.cpuUsage");
  }
  setUncaughtExceptionCaptureCallback() {
    throw createNotImplementedError("process.setUncaughtExceptionCaptureCallback");
  }
  hasUncaughtExceptionCaptureCallback() {
    throw createNotImplementedError("process.hasUncaughtExceptionCaptureCallback");
  }
  initgroups() {
    throw createNotImplementedError("process.initgroups");
  }
  openStdin() {
    throw createNotImplementedError("process.openStdin");
  }
  assert() {
    throw createNotImplementedError("process.assert");
  }
  binding() {
    throw createNotImplementedError("process.binding");
  }
  // --- attached interfaces ---
  permission = { has: /* @__PURE__ */ notImplemented("process.permission.has") };
  report = {
    directory: "",
    filename: "",
    signal: "SIGUSR2",
    compact: false,
    reportOnFatalError: false,
    reportOnSignal: false,
    reportOnUncaughtException: false,
    getReport: /* @__PURE__ */ notImplemented("process.report.getReport"),
    writeReport: /* @__PURE__ */ notImplemented("process.report.writeReport")
  };
  finalization = {
    register: /* @__PURE__ */ notImplemented("process.finalization.register"),
    unregister: /* @__PURE__ */ notImplemented("process.finalization.unregister"),
    registerBeforeExit: /* @__PURE__ */ notImplemented("process.finalization.registerBeforeExit")
  };
  memoryUsage = Object.assign(() => ({
    arrayBuffers: 0,
    rss: 0,
    external: 0,
    heapTotal: 0,
    heapUsed: 0
  }), { rss: /* @__PURE__ */ __name(() => 0, "rss") });
  // --- undefined props ---
  mainModule = void 0;
  domain = void 0;
  // optional
  send = void 0;
  exitCode = void 0;
  channel = void 0;
  getegid = void 0;
  geteuid = void 0;
  getgid = void 0;
  getgroups = void 0;
  getuid = void 0;
  setegid = void 0;
  seteuid = void 0;
  setgid = void 0;
  setgroups = void 0;
  setuid = void 0;
  // internals
  _events = void 0;
  _eventsCount = void 0;
  _exiting = void 0;
  _maxListeners = void 0;
  _debugEnd = void 0;
  _debugProcess = void 0;
  _fatalException = void 0;
  _getActiveHandles = void 0;
  _getActiveRequests = void 0;
  _kill = void 0;
  _preload_modules = void 0;
  _rawDebug = void 0;
  _startProfilerIdleNotifier = void 0;
  _stopProfilerIdleNotifier = void 0;
  _tickCallback = void 0;
  _disconnect = void 0;
  _handleQueue = void 0;
  _pendingMessage = void 0;
  _channel = void 0;
  _send = void 0;
  _linkedBinding = void 0;
};

// node_modules/@cloudflare/unenv-preset/dist/runtime/node/process.mjs
var globalProcess = globalThis["process"];
var getBuiltinModule = globalProcess.getBuiltinModule;
var workerdProcess = getBuiltinModule("node:process");
var unenvProcess = new Process({
  env: globalProcess.env,
  hrtime,
  // `nextTick` is available from workerd process v1
  nextTick: workerdProcess.nextTick
});
var { exit, features, platform } = workerdProcess;
var {
  _channel,
  _debugEnd,
  _debugProcess,
  _disconnect,
  _events,
  _eventsCount,
  _exiting,
  _fatalException,
  _getActiveHandles,
  _getActiveRequests,
  _handleQueue,
  _kill,
  _linkedBinding,
  _maxListeners,
  _pendingMessage,
  _preload_modules,
  _rawDebug,
  _send,
  _startProfilerIdleNotifier,
  _stopProfilerIdleNotifier,
  _tickCallback,
  abort,
  addListener,
  allowedNodeEnvironmentFlags,
  arch,
  argv,
  argv0,
  assert: assert2,
  availableMemory,
  binding,
  channel,
  chdir,
  config,
  connected,
  constrainedMemory,
  cpuUsage,
  cwd,
  debugPort,
  disconnect,
  dlopen,
  domain,
  emit,
  emitWarning,
  env,
  eventNames,
  execArgv,
  execPath,
  exitCode,
  finalization,
  getActiveResourcesInfo,
  getegid,
  geteuid,
  getgid,
  getgroups,
  getMaxListeners,
  getuid,
  hasUncaughtExceptionCaptureCallback,
  hrtime: hrtime3,
  initgroups,
  kill,
  listenerCount,
  listeners,
  loadEnvFile,
  mainModule,
  memoryUsage,
  moduleLoadList,
  nextTick,
  off,
  on,
  once,
  openStdin,
  permission,
  pid,
  ppid,
  prependListener,
  prependOnceListener,
  rawListeners,
  reallyExit,
  ref,
  release,
  removeAllListeners,
  removeListener,
  report,
  resourceUsage,
  send,
  setegid,
  seteuid,
  setgid,
  setgroups,
  setMaxListeners,
  setSourceMapsEnabled,
  setuid,
  setUncaughtExceptionCaptureCallback,
  sourceMapsEnabled,
  stderr,
  stdin,
  stdout,
  throwDeprecation,
  title,
  traceDeprecation,
  umask,
  unref,
  uptime,
  version,
  versions
} = unenvProcess;
var _process = {
  abort,
  addListener,
  allowedNodeEnvironmentFlags,
  hasUncaughtExceptionCaptureCallback,
  setUncaughtExceptionCaptureCallback,
  loadEnvFile,
  sourceMapsEnabled,
  arch,
  argv,
  argv0,
  chdir,
  config,
  connected,
  constrainedMemory,
  availableMemory,
  cpuUsage,
  cwd,
  debugPort,
  dlopen,
  disconnect,
  emit,
  emitWarning,
  env,
  eventNames,
  execArgv,
  execPath,
  exit,
  finalization,
  features,
  getBuiltinModule,
  getActiveResourcesInfo,
  getMaxListeners,
  hrtime: hrtime3,
  kill,
  listeners,
  listenerCount,
  memoryUsage,
  nextTick,
  on,
  off,
  once,
  pid,
  platform,
  ppid,
  prependListener,
  prependOnceListener,
  rawListeners,
  release,
  removeAllListeners,
  removeListener,
  report,
  resourceUsage,
  setMaxListeners,
  setSourceMapsEnabled,
  stderr,
  stdin,
  stdout,
  title,
  throwDeprecation,
  traceDeprecation,
  umask,
  uptime,
  version,
  versions,
  // @ts-expect-error old API
  domain,
  initgroups,
  moduleLoadList,
  reallyExit,
  openStdin,
  assert: assert2,
  binding,
  send,
  exitCode,
  channel,
  getegid,
  geteuid,
  getgid,
  getgroups,
  getuid,
  setegid,
  seteuid,
  setgid,
  setgroups,
  setuid,
  permission,
  mainModule,
  _events,
  _eventsCount,
  _exiting,
  _maxListeners,
  _debugEnd,
  _debugProcess,
  _fatalException,
  _getActiveHandles,
  _getActiveRequests,
  _kill,
  _preload_modules,
  _rawDebug,
  _startProfilerIdleNotifier,
  _stopProfilerIdleNotifier,
  _tickCallback,
  _disconnect,
  _handleQueue,
  _pendingMessage,
  _channel,
  _send,
  _linkedBinding
};
var process_default = _process;

// node_modules/wrangler/_virtual_unenv_global_polyfill-@cloudflare-unenv-preset-node-process
globalThis.process = process_default;

// node_modules/hono/dist/compose.js
var compose = /* @__PURE__ */ __name((middleware, onError, onNotFound) => {
  return (context2, next) => {
    let index = -1;
    return dispatch(0);
    async function dispatch(i) {
      if (i <= index) {
        throw new Error("next() called multiple times");
      }
      index = i;
      let res;
      let isError = false;
      let handler;
      if (middleware[i]) {
        handler = middleware[i][0][0];
        context2.req.routeIndex = i;
      } else {
        handler = i === middleware.length && next || void 0;
      }
      if (handler) {
        try {
          res = await handler(context2, () => dispatch(i + 1));
        } catch (err) {
          if (err instanceof Error && onError) {
            context2.error = err;
            res = await onError(err, context2);
            isError = true;
          } else {
            throw err;
          }
        }
      } else {
        if (context2.finalized === false && onNotFound) {
          res = await onNotFound(context2);
        }
      }
      if (res && (context2.finalized === false || isError)) {
        context2.res = res;
      }
      return context2;
    }
    __name(dispatch, "dispatch");
  };
}, "compose");

// node_modules/hono/dist/request/constants.js
var GET_MATCH_RESULT = /* @__PURE__ */ Symbol();

// node_modules/hono/dist/utils/body.js
var parseBody = /* @__PURE__ */ __name(async (request, options = /* @__PURE__ */ Object.create(null)) => {
  const { all = false, dot = false } = options;
  const headers = request instanceof HonoRequest ? request.raw.headers : request.headers;
  const contentType = headers.get("Content-Type");
  if (contentType?.startsWith("multipart/form-data") || contentType?.startsWith("application/x-www-form-urlencoded")) {
    return parseFormData(request, { all, dot });
  }
  return {};
}, "parseBody");
async function parseFormData(request, options) {
  const formData = await request.formData();
  if (formData) {
    return convertFormDataToBodyData(formData, options);
  }
  return {};
}
__name(parseFormData, "parseFormData");
function convertFormDataToBodyData(formData, options) {
  const form = /* @__PURE__ */ Object.create(null);
  formData.forEach((value, key) => {
    const shouldParseAllValues = options.all || key.endsWith("[]");
    if (!shouldParseAllValues) {
      form[key] = value;
    } else {
      handleParsingAllValues(form, key, value);
    }
  });
  if (options.dot) {
    Object.entries(form).forEach(([key, value]) => {
      const shouldParseDotValues = key.includes(".");
      if (shouldParseDotValues) {
        handleParsingNestedValues(form, key, value);
        delete form[key];
      }
    });
  }
  return form;
}
__name(convertFormDataToBodyData, "convertFormDataToBodyData");
var handleParsingAllValues = /* @__PURE__ */ __name((form, key, value) => {
  if (form[key] !== void 0) {
    if (Array.isArray(form[key])) {
      ;
      form[key].push(value);
    } else {
      form[key] = [form[key], value];
    }
  } else {
    if (!key.endsWith("[]")) {
      form[key] = value;
    } else {
      form[key] = [value];
    }
  }
}, "handleParsingAllValues");
var handleParsingNestedValues = /* @__PURE__ */ __name((form, key, value) => {
  let nestedForm = form;
  const keys = key.split(".");
  keys.forEach((key2, index) => {
    if (index === keys.length - 1) {
      nestedForm[key2] = value;
    } else {
      if (!nestedForm[key2] || typeof nestedForm[key2] !== "object" || Array.isArray(nestedForm[key2]) || nestedForm[key2] instanceof File) {
        nestedForm[key2] = /* @__PURE__ */ Object.create(null);
      }
      nestedForm = nestedForm[key2];
    }
  });
}, "handleParsingNestedValues");

// node_modules/hono/dist/utils/url.js
var splitPath = /* @__PURE__ */ __name((path) => {
  const paths = path.split("/");
  if (paths[0] === "") {
    paths.shift();
  }
  return paths;
}, "splitPath");
var splitRoutingPath = /* @__PURE__ */ __name((routePath) => {
  const { groups, path } = extractGroupsFromPath(routePath);
  const paths = splitPath(path);
  return replaceGroupMarks(paths, groups);
}, "splitRoutingPath");
var extractGroupsFromPath = /* @__PURE__ */ __name((path) => {
  const groups = [];
  path = path.replace(/\{[^}]+\}/g, (match2, index) => {
    const mark = `@${index}`;
    groups.push([mark, match2]);
    return mark;
  });
  return { groups, path };
}, "extractGroupsFromPath");
var replaceGroupMarks = /* @__PURE__ */ __name((paths, groups) => {
  for (let i = groups.length - 1; i >= 0; i--) {
    const [mark] = groups[i];
    for (let j = paths.length - 1; j >= 0; j--) {
      if (paths[j].includes(mark)) {
        paths[j] = paths[j].replace(mark, groups[i][1]);
        break;
      }
    }
  }
  return paths;
}, "replaceGroupMarks");
var patternCache = {};
var getPattern = /* @__PURE__ */ __name((label, next) => {
  if (label === "*") {
    return "*";
  }
  const match2 = label.match(/^\:([^\{\}]+)(?:\{(.+)\})?$/);
  if (match2) {
    const cacheKey = `${label}#${next}`;
    if (!patternCache[cacheKey]) {
      if (match2[2]) {
        patternCache[cacheKey] = next && next[0] !== ":" && next[0] !== "*" ? [cacheKey, match2[1], new RegExp(`^${match2[2]}(?=/${next})`)] : [label, match2[1], new RegExp(`^${match2[2]}$`)];
      } else {
        patternCache[cacheKey] = [label, match2[1], true];
      }
    }
    return patternCache[cacheKey];
  }
  return null;
}, "getPattern");
var tryDecode = /* @__PURE__ */ __name((str, decoder) => {
  try {
    return decoder(str);
  } catch {
    return str.replace(/(?:%[0-9A-Fa-f]{2})+/g, (match2) => {
      try {
        return decoder(match2);
      } catch {
        return match2;
      }
    });
  }
}, "tryDecode");
var tryDecodeURI = /* @__PURE__ */ __name((str) => tryDecode(str, decodeURI), "tryDecodeURI");
var getPath = /* @__PURE__ */ __name((request) => {
  const url = request.url;
  const start = url.indexOf("/", url.indexOf(":") + 4);
  let i = start;
  for (; i < url.length; i++) {
    const charCode = url.charCodeAt(i);
    if (charCode === 37) {
      const queryIndex = url.indexOf("?", i);
      const hashIndex = url.indexOf("#", i);
      const end = queryIndex === -1 ? hashIndex === -1 ? void 0 : hashIndex : hashIndex === -1 ? queryIndex : Math.min(queryIndex, hashIndex);
      const path = url.slice(start, end);
      return tryDecodeURI(path.includes("%25") ? path.replace(/%25/g, "%2525") : path);
    } else if (charCode === 63 || charCode === 35) {
      break;
    }
  }
  return url.slice(start, i);
}, "getPath");
var getPathNoStrict = /* @__PURE__ */ __name((request) => {
  const result = getPath(request);
  return result.length > 1 && result.at(-1) === "/" ? result.slice(0, -1) : result;
}, "getPathNoStrict");
var mergePath = /* @__PURE__ */ __name((base, sub, ...rest) => {
  if (rest.length) {
    sub = mergePath(sub, ...rest);
  }
  return `${base?.[0] === "/" ? "" : "/"}${base}${sub === "/" ? "" : `${base?.at(-1) === "/" ? "" : "/"}${sub?.[0] === "/" ? sub.slice(1) : sub}`}`;
}, "mergePath");
var checkOptionalParameter = /* @__PURE__ */ __name((path) => {
  if (path.charCodeAt(path.length - 1) !== 63 || !path.includes(":")) {
    return null;
  }
  const segments = path.split("/");
  const results = [];
  let basePath = "";
  segments.forEach((segment) => {
    if (segment !== "" && !/\:/.test(segment)) {
      basePath += "/" + segment;
    } else if (/\:/.test(segment)) {
      if (/\?/.test(segment)) {
        if (results.length === 0 && basePath === "") {
          results.push("/");
        } else {
          results.push(basePath);
        }
        const optionalSegment = segment.replace("?", "");
        basePath += "/" + optionalSegment;
        results.push(basePath);
      } else {
        basePath += "/" + segment;
      }
    }
  });
  return results.filter((v, i, a) => a.indexOf(v) === i);
}, "checkOptionalParameter");
var _decodeURI = /* @__PURE__ */ __name((value) => {
  if (!/[%+]/.test(value)) {
    return value;
  }
  if (value.indexOf("+") !== -1) {
    value = value.replace(/\+/g, " ");
  }
  return value.indexOf("%") !== -1 ? tryDecode(value, decodeURIComponent_) : value;
}, "_decodeURI");
var _getQueryParam = /* @__PURE__ */ __name((url, key, multiple) => {
  let encoded;
  if (!multiple && key && !/[%+]/.test(key)) {
    let keyIndex2 = url.indexOf("?", 8);
    if (keyIndex2 === -1) {
      return void 0;
    }
    if (!url.startsWith(key, keyIndex2 + 1)) {
      keyIndex2 = url.indexOf(`&${key}`, keyIndex2 + 1);
    }
    while (keyIndex2 !== -1) {
      const trailingKeyCode = url.charCodeAt(keyIndex2 + key.length + 1);
      if (trailingKeyCode === 61) {
        const valueIndex = keyIndex2 + key.length + 2;
        const endIndex = url.indexOf("&", valueIndex);
        return _decodeURI(url.slice(valueIndex, endIndex === -1 ? void 0 : endIndex));
      } else if (trailingKeyCode == 38 || isNaN(trailingKeyCode)) {
        return "";
      }
      keyIndex2 = url.indexOf(`&${key}`, keyIndex2 + 1);
    }
    encoded = /[%+]/.test(url);
    if (!encoded) {
      return void 0;
    }
  }
  const results = {};
  encoded ??= /[%+]/.test(url);
  let keyIndex = url.indexOf("?", 8);
  while (keyIndex !== -1) {
    const nextKeyIndex = url.indexOf("&", keyIndex + 1);
    let valueIndex = url.indexOf("=", keyIndex);
    if (valueIndex > nextKeyIndex && nextKeyIndex !== -1) {
      valueIndex = -1;
    }
    let name = url.slice(
      keyIndex + 1,
      valueIndex === -1 ? nextKeyIndex === -1 ? void 0 : nextKeyIndex : valueIndex
    );
    if (encoded) {
      name = _decodeURI(name);
    }
    keyIndex = nextKeyIndex;
    if (name === "") {
      continue;
    }
    let value;
    if (valueIndex === -1) {
      value = "";
    } else {
      value = url.slice(valueIndex + 1, nextKeyIndex === -1 ? void 0 : nextKeyIndex);
      if (encoded) {
        value = _decodeURI(value);
      }
    }
    if (multiple) {
      if (!(results[name] && Array.isArray(results[name]))) {
        results[name] = [];
      }
      ;
      results[name].push(value);
    } else {
      results[name] ??= value;
    }
  }
  return key ? results[key] : results;
}, "_getQueryParam");
var getQueryParam = _getQueryParam;
var getQueryParams = /* @__PURE__ */ __name((url, key) => {
  return _getQueryParam(url, key, true);
}, "getQueryParams");
var decodeURIComponent_ = decodeURIComponent;

// node_modules/hono/dist/request.js
var tryDecodeURIComponent = /* @__PURE__ */ __name((str) => tryDecode(str, decodeURIComponent_), "tryDecodeURIComponent");
var HonoRequest = class {
  static {
    __name(this, "HonoRequest");
  }
  /**
   * `.raw` can get the raw Request object.
   *
   * @see {@link https://hono.dev/docs/api/request#raw}
   *
   * @example
   * ```ts
   * // For Cloudflare Workers
   * app.post('/', async (c) => {
   *   const metadata = c.req.raw.cf?.hostMetadata?
   *   ...
   * })
   * ```
   */
  raw;
  #validatedData;
  // Short name of validatedData
  #matchResult;
  routeIndex = 0;
  /**
   * `.path` can get the pathname of the request.
   *
   * @see {@link https://hono.dev/docs/api/request#path}
   *
   * @example
   * ```ts
   * app.get('/about/me', (c) => {
   *   const pathname = c.req.path // `/about/me`
   * })
   * ```
   */
  path;
  bodyCache = {};
  constructor(request, path = "/", matchResult = [[]]) {
    this.raw = request;
    this.path = path;
    this.#matchResult = matchResult;
    this.#validatedData = {};
  }
  param(key) {
    return key ? this.#getDecodedParam(key) : this.#getAllDecodedParams();
  }
  #getDecodedParam(key) {
    const paramKey = this.#matchResult[0][this.routeIndex][1][key];
    const param = this.#getParamValue(paramKey);
    return param && /\%/.test(param) ? tryDecodeURIComponent(param) : param;
  }
  #getAllDecodedParams() {
    const decoded = {};
    const keys = Object.keys(this.#matchResult[0][this.routeIndex][1]);
    for (const key of keys) {
      const value = this.#getParamValue(this.#matchResult[0][this.routeIndex][1][key]);
      if (value !== void 0) {
        decoded[key] = /\%/.test(value) ? tryDecodeURIComponent(value) : value;
      }
    }
    return decoded;
  }
  #getParamValue(paramKey) {
    return this.#matchResult[1] ? this.#matchResult[1][paramKey] : paramKey;
  }
  query(key) {
    return getQueryParam(this.url, key);
  }
  queries(key) {
    return getQueryParams(this.url, key);
  }
  header(name) {
    if (name) {
      return this.raw.headers.get(name) ?? void 0;
    }
    const headerData = {};
    this.raw.headers.forEach((value, key) => {
      headerData[key] = value;
    });
    return headerData;
  }
  async parseBody(options) {
    return this.bodyCache.parsedBody ??= await parseBody(this, options);
  }
  #cachedBody = /* @__PURE__ */ __name((key) => {
    const { bodyCache, raw: raw2 } = this;
    const cachedBody = bodyCache[key];
    if (cachedBody) {
      return cachedBody;
    }
    const anyCachedKey = Object.keys(bodyCache)[0];
    if (anyCachedKey) {
      return bodyCache[anyCachedKey].then((body) => {
        if (anyCachedKey === "json") {
          body = JSON.stringify(body);
        }
        return new Response(body)[key]();
      });
    }
    return bodyCache[key] = raw2[key]();
  }, "#cachedBody");
  /**
   * `.json()` can parse Request body of type `application/json`
   *
   * @see {@link https://hono.dev/docs/api/request#json}
   *
   * @example
   * ```ts
   * app.post('/entry', async (c) => {
   *   const body = await c.req.json()
   * })
   * ```
   */
  json() {
    return this.#cachedBody("text").then((text) => JSON.parse(text));
  }
  /**
   * `.text()` can parse Request body of type `text/plain`
   *
   * @see {@link https://hono.dev/docs/api/request#text}
   *
   * @example
   * ```ts
   * app.post('/entry', async (c) => {
   *   const body = await c.req.text()
   * })
   * ```
   */
  text() {
    return this.#cachedBody("text");
  }
  /**
   * `.arrayBuffer()` parse Request body as an `ArrayBuffer`
   *
   * @see {@link https://hono.dev/docs/api/request#arraybuffer}
   *
   * @example
   * ```ts
   * app.post('/entry', async (c) => {
   *   const body = await c.req.arrayBuffer()
   * })
   * ```
   */
  arrayBuffer() {
    return this.#cachedBody("arrayBuffer");
  }
  /**
   * Parses the request body as a `Blob`.
   * @example
   * ```ts
   * app.post('/entry', async (c) => {
   *   const body = await c.req.blob();
   * });
   * ```
   * @see https://hono.dev/docs/api/request#blob
   */
  blob() {
    return this.#cachedBody("blob");
  }
  /**
   * Parses the request body as `FormData`.
   * @example
   * ```ts
   * app.post('/entry', async (c) => {
   *   const body = await c.req.formData();
   * });
   * ```
   * @see https://hono.dev/docs/api/request#formdata
   */
  formData() {
    return this.#cachedBody("formData");
  }
  /**
   * Adds validated data to the request.
   *
   * @param target - The target of the validation.
   * @param data - The validated data to add.
   */
  addValidatedData(target, data) {
    this.#validatedData[target] = data;
  }
  valid(target) {
    return this.#validatedData[target];
  }
  /**
   * `.url()` can get the request url strings.
   *
   * @see {@link https://hono.dev/docs/api/request#url}
   *
   * @example
   * ```ts
   * app.get('/about/me', (c) => {
   *   const url = c.req.url // `http://localhost:8787/about/me`
   *   ...
   * })
   * ```
   */
  get url() {
    return this.raw.url;
  }
  /**
   * `.method()` can get the method name of the request.
   *
   * @see {@link https://hono.dev/docs/api/request#method}
   *
   * @example
   * ```ts
   * app.get('/about/me', (c) => {
   *   const method = c.req.method // `GET`
   * })
   * ```
   */
  get method() {
    return this.raw.method;
  }
  get [GET_MATCH_RESULT]() {
    return this.#matchResult;
  }
  /**
   * `.matchedRoutes()` can return a matched route in the handler
   *
   * @deprecated
   *
   * Use matchedRoutes helper defined in "hono/route" instead.
   *
   * @see {@link https://hono.dev/docs/api/request#matchedroutes}
   *
   * @example
   * ```ts
   * app.use('*', async function logger(c, next) {
   *   await next()
   *   c.req.matchedRoutes.forEach(({ handler, method, path }, i) => {
   *     const name = handler.name || (handler.length < 2 ? '[handler]' : '[middleware]')
   *     console.log(
   *       method,
   *       ' ',
   *       path,
   *       ' '.repeat(Math.max(10 - path.length, 0)),
   *       name,
   *       i === c.req.routeIndex ? '<- respond from here' : ''
   *     )
   *   })
   * })
   * ```
   */
  get matchedRoutes() {
    return this.#matchResult[0].map(([[, route]]) => route);
  }
  /**
   * `routePath()` can retrieve the path registered within the handler
   *
   * @deprecated
   *
   * Use routePath helper defined in "hono/route" instead.
   *
   * @see {@link https://hono.dev/docs/api/request#routepath}
   *
   * @example
   * ```ts
   * app.get('/posts/:id', (c) => {
   *   return c.json({ path: c.req.routePath })
   * })
   * ```
   */
  get routePath() {
    return this.#matchResult[0].map(([[, route]]) => route)[this.routeIndex].path;
  }
};

// node_modules/hono/dist/utils/html.js
var HtmlEscapedCallbackPhase = {
  Stringify: 1,
  BeforeStream: 2,
  Stream: 3
};
var raw = /* @__PURE__ */ __name((value, callbacks) => {
  const escapedString = new String(value);
  escapedString.isEscaped = true;
  escapedString.callbacks = callbacks;
  return escapedString;
}, "raw");
var resolveCallback = /* @__PURE__ */ __name(async (str, phase, preserveCallbacks, context2, buffer) => {
  if (typeof str === "object" && !(str instanceof String)) {
    if (!(str instanceof Promise)) {
      str = str.toString();
    }
    if (str instanceof Promise) {
      str = await str;
    }
  }
  const callbacks = str.callbacks;
  if (!callbacks?.length) {
    return Promise.resolve(str);
  }
  if (buffer) {
    buffer[0] += str;
  } else {
    buffer = [str];
  }
  const resStr = Promise.all(callbacks.map((c) => c({ phase, buffer, context: context2 }))).then(
    (res) => Promise.all(
      res.filter(Boolean).map((str2) => resolveCallback(str2, phase, false, context2, buffer))
    ).then(() => buffer[0])
  );
  if (preserveCallbacks) {
    return raw(await resStr, callbacks);
  } else {
    return resStr;
  }
}, "resolveCallback");

// node_modules/hono/dist/context.js
var TEXT_PLAIN = "text/plain; charset=UTF-8";
var setDefaultContentType = /* @__PURE__ */ __name((contentType, headers) => {
  return {
    "Content-Type": contentType,
    ...headers
  };
}, "setDefaultContentType");
var createResponseInstance = /* @__PURE__ */ __name((body, init) => new Response(body, init), "createResponseInstance");
var Context = class {
  static {
    __name(this, "Context");
  }
  #rawRequest;
  #req;
  /**
   * `.env` can get bindings (environment variables, secrets, KV namespaces, D1 database, R2 bucket etc.) in Cloudflare Workers.
   *
   * @see {@link https://hono.dev/docs/api/context#env}
   *
   * @example
   * ```ts
   * // Environment object for Cloudflare Workers
   * app.get('*', async c => {
   *   const counter = c.env.COUNTER
   * })
   * ```
   */
  env = {};
  #var;
  finalized = false;
  /**
   * `.error` can get the error object from the middleware if the Handler throws an error.
   *
   * @see {@link https://hono.dev/docs/api/context#error}
   *
   * @example
   * ```ts
   * app.use('*', async (c, next) => {
   *   await next()
   *   if (c.error) {
   *     // do something...
   *   }
   * })
   * ```
   */
  error;
  #status;
  #executionCtx;
  #res;
  #layout;
  #renderer;
  #notFoundHandler;
  #preparedHeaders;
  #matchResult;
  #path;
  /**
   * Creates an instance of the Context class.
   *
   * @param req - The Request object.
   * @param options - Optional configuration options for the context.
   */
  constructor(req, options) {
    this.#rawRequest = req;
    if (options) {
      this.#executionCtx = options.executionCtx;
      this.env = options.env;
      this.#notFoundHandler = options.notFoundHandler;
      this.#path = options.path;
      this.#matchResult = options.matchResult;
    }
  }
  /**
   * `.req` is the instance of {@link HonoRequest}.
   */
  get req() {
    this.#req ??= new HonoRequest(this.#rawRequest, this.#path, this.#matchResult);
    return this.#req;
  }
  /**
   * @see {@link https://hono.dev/docs/api/context#event}
   * The FetchEvent associated with the current request.
   *
   * @throws Will throw an error if the context does not have a FetchEvent.
   */
  get event() {
    if (this.#executionCtx && "respondWith" in this.#executionCtx) {
      return this.#executionCtx;
    } else {
      throw Error("This context has no FetchEvent");
    }
  }
  /**
   * @see {@link https://hono.dev/docs/api/context#executionctx}
   * The ExecutionContext associated with the current request.
   *
   * @throws Will throw an error if the context does not have an ExecutionContext.
   */
  get executionCtx() {
    if (this.#executionCtx) {
      return this.#executionCtx;
    } else {
      throw Error("This context has no ExecutionContext");
    }
  }
  /**
   * @see {@link https://hono.dev/docs/api/context#res}
   * The Response object for the current request.
   */
  get res() {
    return this.#res ||= createResponseInstance(null, {
      headers: this.#preparedHeaders ??= new Headers()
    });
  }
  /**
   * Sets the Response object for the current request.
   *
   * @param _res - The Response object to set.
   */
  set res(_res) {
    if (this.#res && _res) {
      _res = createResponseInstance(_res.body, _res);
      for (const [k, v] of this.#res.headers.entries()) {
        if (k === "content-type") {
          continue;
        }
        if (k === "set-cookie") {
          const cookies = this.#res.headers.getSetCookie();
          _res.headers.delete("set-cookie");
          for (const cookie of cookies) {
            _res.headers.append("set-cookie", cookie);
          }
        } else {
          _res.headers.set(k, v);
        }
      }
    }
    this.#res = _res;
    this.finalized = true;
  }
  /**
   * `.render()` can create a response within a layout.
   *
   * @see {@link https://hono.dev/docs/api/context#render-setrenderer}
   *
   * @example
   * ```ts
   * app.get('/', (c) => {
   *   return c.render('Hello!')
   * })
   * ```
   */
  render = /* @__PURE__ */ __name((...args) => {
    this.#renderer ??= (content) => this.html(content);
    return this.#renderer(...args);
  }, "render");
  /**
   * Sets the layout for the response.
   *
   * @param layout - The layout to set.
   * @returns The layout function.
   */
  setLayout = /* @__PURE__ */ __name((layout) => this.#layout = layout, "setLayout");
  /**
   * Gets the current layout for the response.
   *
   * @returns The current layout function.
   */
  getLayout = /* @__PURE__ */ __name(() => this.#layout, "getLayout");
  /**
   * `.setRenderer()` can set the layout in the custom middleware.
   *
   * @see {@link https://hono.dev/docs/api/context#render-setrenderer}
   *
   * @example
   * ```tsx
   * app.use('*', async (c, next) => {
   *   c.setRenderer((content) => {
   *     return c.html(
   *       <html>
   *         <body>
   *           <p>{content}</p>
   *         </body>
   *       </html>
   *     )
   *   })
   *   await next()
   * })
   * ```
   */
  setRenderer = /* @__PURE__ */ __name((renderer) => {
    this.#renderer = renderer;
  }, "setRenderer");
  /**
   * `.header()` can set headers.
   *
   * @see {@link https://hono.dev/docs/api/context#header}
   *
   * @example
   * ```ts
   * app.get('/welcome', (c) => {
   *   // Set headers
   *   c.header('X-Message', 'Hello!')
   *   c.header('Content-Type', 'text/plain')
   *
   *   return c.body('Thank you for coming')
   * })
   * ```
   */
  header = /* @__PURE__ */ __name((name, value, options) => {
    if (this.finalized) {
      this.#res = createResponseInstance(this.#res.body, this.#res);
    }
    const headers = this.#res ? this.#res.headers : this.#preparedHeaders ??= new Headers();
    if (value === void 0) {
      headers.delete(name);
    } else if (options?.append) {
      headers.append(name, value);
    } else {
      headers.set(name, value);
    }
  }, "header");
  status = /* @__PURE__ */ __name((status) => {
    this.#status = status;
  }, "status");
  /**
   * `.set()` can set the value specified by the key.
   *
   * @see {@link https://hono.dev/docs/api/context#set-get}
   *
   * @example
   * ```ts
   * app.use('*', async (c, next) => {
   *   c.set('message', 'Hono is hot!!')
   *   await next()
   * })
   * ```
   */
  set = /* @__PURE__ */ __name((key, value) => {
    this.#var ??= /* @__PURE__ */ new Map();
    this.#var.set(key, value);
  }, "set");
  /**
   * `.get()` can use the value specified by the key.
   *
   * @see {@link https://hono.dev/docs/api/context#set-get}
   *
   * @example
   * ```ts
   * app.get('/', (c) => {
   *   const message = c.get('message')
   *   return c.text(`The message is "${message}"`)
   * })
   * ```
   */
  get = /* @__PURE__ */ __name((key) => {
    return this.#var ? this.#var.get(key) : void 0;
  }, "get");
  /**
   * `.var` can access the value of a variable.
   *
   * @see {@link https://hono.dev/docs/api/context#var}
   *
   * @example
   * ```ts
   * const result = c.var.client.oneMethod()
   * ```
   */
  // c.var.propName is a read-only
  get var() {
    if (!this.#var) {
      return {};
    }
    return Object.fromEntries(this.#var);
  }
  #newResponse(data, arg, headers) {
    const responseHeaders = this.#res ? new Headers(this.#res.headers) : this.#preparedHeaders ?? new Headers();
    if (typeof arg === "object" && "headers" in arg) {
      const argHeaders = arg.headers instanceof Headers ? arg.headers : new Headers(arg.headers);
      for (const [key, value] of argHeaders) {
        if (key.toLowerCase() === "set-cookie") {
          responseHeaders.append(key, value);
        } else {
          responseHeaders.set(key, value);
        }
      }
    }
    if (headers) {
      for (const [k, v] of Object.entries(headers)) {
        if (typeof v === "string") {
          responseHeaders.set(k, v);
        } else {
          responseHeaders.delete(k);
          for (const v2 of v) {
            responseHeaders.append(k, v2);
          }
        }
      }
    }
    const status = typeof arg === "number" ? arg : arg?.status ?? this.#status;
    return createResponseInstance(data, { status, headers: responseHeaders });
  }
  newResponse = /* @__PURE__ */ __name((...args) => this.#newResponse(...args), "newResponse");
  /**
   * `.body()` can return the HTTP response.
   * You can set headers with `.header()` and set HTTP status code with `.status`.
   * This can also be set in `.text()`, `.json()` and so on.
   *
   * @see {@link https://hono.dev/docs/api/context#body}
   *
   * @example
   * ```ts
   * app.get('/welcome', (c) => {
   *   // Set headers
   *   c.header('X-Message', 'Hello!')
   *   c.header('Content-Type', 'text/plain')
   *   // Set HTTP status code
   *   c.status(201)
   *
   *   // Return the response body
   *   return c.body('Thank you for coming')
   * })
   * ```
   */
  body = /* @__PURE__ */ __name((data, arg, headers) => this.#newResponse(data, arg, headers), "body");
  /**
   * `.text()` can render text as `Content-Type:text/plain`.
   *
   * @see {@link https://hono.dev/docs/api/context#text}
   *
   * @example
   * ```ts
   * app.get('/say', (c) => {
   *   return c.text('Hello!')
   * })
   * ```
   */
  text = /* @__PURE__ */ __name((text, arg, headers) => {
    return !this.#preparedHeaders && !this.#status && !arg && !headers && !this.finalized ? new Response(text) : this.#newResponse(
      text,
      arg,
      setDefaultContentType(TEXT_PLAIN, headers)
    );
  }, "text");
  /**
   * `.json()` can render JSON as `Content-Type:application/json`.
   *
   * @see {@link https://hono.dev/docs/api/context#json}
   *
   * @example
   * ```ts
   * app.get('/api', (c) => {
   *   return c.json({ message: 'Hello!' })
   * })
   * ```
   */
  json = /* @__PURE__ */ __name((object, arg, headers) => {
    return this.#newResponse(
      JSON.stringify(object),
      arg,
      setDefaultContentType("application/json", headers)
    );
  }, "json");
  html = /* @__PURE__ */ __name((html, arg, headers) => {
    const res = /* @__PURE__ */ __name((html2) => this.#newResponse(html2, arg, setDefaultContentType("text/html; charset=UTF-8", headers)), "res");
    return typeof html === "object" ? resolveCallback(html, HtmlEscapedCallbackPhase.Stringify, false, {}).then(res) : res(html);
  }, "html");
  /**
   * `.redirect()` can Redirect, default status code is 302.
   *
   * @see {@link https://hono.dev/docs/api/context#redirect}
   *
   * @example
   * ```ts
   * app.get('/redirect', (c) => {
   *   return c.redirect('/')
   * })
   * app.get('/redirect-permanently', (c) => {
   *   return c.redirect('/', 301)
   * })
   * ```
   */
  redirect = /* @__PURE__ */ __name((location, status) => {
    const locationString = String(location);
    this.header(
      "Location",
      // Multibyes should be encoded
      // eslint-disable-next-line no-control-regex
      !/[^\x00-\xFF]/.test(locationString) ? locationString : encodeURI(locationString)
    );
    return this.newResponse(null, status ?? 302);
  }, "redirect");
  /**
   * `.notFound()` can return the Not Found Response.
   *
   * @see {@link https://hono.dev/docs/api/context#notfound}
   *
   * @example
   * ```ts
   * app.get('/notfound', (c) => {
   *   return c.notFound()
   * })
   * ```
   */
  notFound = /* @__PURE__ */ __name(() => {
    this.#notFoundHandler ??= () => createResponseInstance();
    return this.#notFoundHandler(this);
  }, "notFound");
};

// node_modules/hono/dist/router.js
var METHOD_NAME_ALL = "ALL";
var METHOD_NAME_ALL_LOWERCASE = "all";
var METHODS = ["get", "post", "put", "delete", "options", "patch"];
var MESSAGE_MATCHER_IS_ALREADY_BUILT = "Can not add a route since the matcher is already built.";
var UnsupportedPathError = class extends Error {
  static {
    __name(this, "UnsupportedPathError");
  }
};

// node_modules/hono/dist/utils/constants.js
var COMPOSED_HANDLER = "__COMPOSED_HANDLER";

// node_modules/hono/dist/hono-base.js
var notFoundHandler = /* @__PURE__ */ __name((c) => {
  return c.text("404 Not Found", 404);
}, "notFoundHandler");
var errorHandler = /* @__PURE__ */ __name((err, c) => {
  if ("getResponse" in err) {
    const res = err.getResponse();
    return c.newResponse(res.body, res);
  }
  console.error(err);
  return c.text("Internal Server Error", 500);
}, "errorHandler");
var Hono = class _Hono {
  static {
    __name(this, "_Hono");
  }
  get;
  post;
  put;
  delete;
  options;
  patch;
  all;
  on;
  use;
  /*
    This class is like an abstract class and does not have a router.
    To use it, inherit the class and implement router in the constructor.
  */
  router;
  getPath;
  // Cannot use `#` because it requires visibility at JavaScript runtime.
  _basePath = "/";
  #path = "/";
  routes = [];
  constructor(options = {}) {
    const allMethods = [...METHODS, METHOD_NAME_ALL_LOWERCASE];
    allMethods.forEach((method) => {
      this[method] = (args1, ...args) => {
        if (typeof args1 === "string") {
          this.#path = args1;
        } else {
          this.#addRoute(method, this.#path, args1);
        }
        args.forEach((handler) => {
          this.#addRoute(method, this.#path, handler);
        });
        return this;
      };
    });
    this.on = (method, path, ...handlers) => {
      for (const p of [path].flat()) {
        this.#path = p;
        for (const m of [method].flat()) {
          handlers.map((handler) => {
            this.#addRoute(m.toUpperCase(), this.#path, handler);
          });
        }
      }
      return this;
    };
    this.use = (arg1, ...handlers) => {
      if (typeof arg1 === "string") {
        this.#path = arg1;
      } else {
        this.#path = "*";
        handlers.unshift(arg1);
      }
      handlers.forEach((handler) => {
        this.#addRoute(METHOD_NAME_ALL, this.#path, handler);
      });
      return this;
    };
    const { strict, ...optionsWithoutStrict } = options;
    Object.assign(this, optionsWithoutStrict);
    this.getPath = strict ?? true ? options.getPath ?? getPath : getPathNoStrict;
  }
  #clone() {
    const clone = new _Hono({
      router: this.router,
      getPath: this.getPath
    });
    clone.errorHandler = this.errorHandler;
    clone.#notFoundHandler = this.#notFoundHandler;
    clone.routes = this.routes;
    return clone;
  }
  #notFoundHandler = notFoundHandler;
  // Cannot use `#` because it requires visibility at JavaScript runtime.
  errorHandler = errorHandler;
  /**
   * `.route()` allows grouping other Hono instance in routes.
   *
   * @see {@link https://hono.dev/docs/api/routing#grouping}
   *
   * @param {string} path - base Path
   * @param {Hono} app - other Hono instance
   * @returns {Hono} routed Hono instance
   *
   * @example
   * ```ts
   * const app = new Hono()
   * const app2 = new Hono()
   *
   * app2.get("/user", (c) => c.text("user"))
   * app.route("/api", app2) // GET /api/user
   * ```
   */
  route(path, app2) {
    const subApp = this.basePath(path);
    app2.routes.map((r) => {
      let handler;
      if (app2.errorHandler === errorHandler) {
        handler = r.handler;
      } else {
        handler = /* @__PURE__ */ __name(async (c, next) => (await compose([], app2.errorHandler)(c, () => r.handler(c, next))).res, "handler");
        handler[COMPOSED_HANDLER] = r.handler;
      }
      subApp.#addRoute(r.method, r.path, handler);
    });
    return this;
  }
  /**
   * `.basePath()` allows base paths to be specified.
   *
   * @see {@link https://hono.dev/docs/api/routing#base-path}
   *
   * @param {string} path - base Path
   * @returns {Hono} changed Hono instance
   *
   * @example
   * ```ts
   * const api = new Hono().basePath('/api')
   * ```
   */
  basePath(path) {
    const subApp = this.#clone();
    subApp._basePath = mergePath(this._basePath, path);
    return subApp;
  }
  /**
   * `.onError()` handles an error and returns a customized Response.
   *
   * @see {@link https://hono.dev/docs/api/hono#error-handling}
   *
   * @param {ErrorHandler} handler - request Handler for error
   * @returns {Hono} changed Hono instance
   *
   * @example
   * ```ts
   * app.onError((err, c) => {
   *   console.error(`${err}`)
   *   return c.text('Custom Error Message', 500)
   * })
   * ```
   */
  onError = /* @__PURE__ */ __name((handler) => {
    this.errorHandler = handler;
    return this;
  }, "onError");
  /**
   * `.notFound()` allows you to customize a Not Found Response.
   *
   * @see {@link https://hono.dev/docs/api/hono#not-found}
   *
   * @param {NotFoundHandler} handler - request handler for not-found
   * @returns {Hono} changed Hono instance
   *
   * @example
   * ```ts
   * app.notFound((c) => {
   *   return c.text('Custom 404 Message', 404)
   * })
   * ```
   */
  notFound = /* @__PURE__ */ __name((handler) => {
    this.#notFoundHandler = handler;
    return this;
  }, "notFound");
  /**
   * `.mount()` allows you to mount applications built with other frameworks into your Hono application.
   *
   * @see {@link https://hono.dev/docs/api/hono#mount}
   *
   * @param {string} path - base Path
   * @param {Function} applicationHandler - other Request Handler
   * @param {MountOptions} [options] - options of `.mount()`
   * @returns {Hono} mounted Hono instance
   *
   * @example
   * ```ts
   * import { Router as IttyRouter } from 'itty-router'
   * import { Hono } from 'hono'
   * // Create itty-router application
   * const ittyRouter = IttyRouter()
   * // GET /itty-router/hello
   * ittyRouter.get('/hello', () => new Response('Hello from itty-router'))
   *
   * const app = new Hono()
   * app.mount('/itty-router', ittyRouter.handle)
   * ```
   *
   * @example
   * ```ts
   * const app = new Hono()
   * // Send the request to another application without modification.
   * app.mount('/app', anotherApp, {
   *   replaceRequest: (req) => req,
   * })
   * ```
   */
  mount(path, applicationHandler, options) {
    let replaceRequest;
    let optionHandler;
    if (options) {
      if (typeof options === "function") {
        optionHandler = options;
      } else {
        optionHandler = options.optionHandler;
        if (options.replaceRequest === false) {
          replaceRequest = /* @__PURE__ */ __name((request) => request, "replaceRequest");
        } else {
          replaceRequest = options.replaceRequest;
        }
      }
    }
    const getOptions = optionHandler ? (c) => {
      const options2 = optionHandler(c);
      return Array.isArray(options2) ? options2 : [options2];
    } : (c) => {
      let executionContext = void 0;
      try {
        executionContext = c.executionCtx;
      } catch {
      }
      return [c.env, executionContext];
    };
    replaceRequest ||= (() => {
      const mergedPath = mergePath(this._basePath, path);
      const pathPrefixLength = mergedPath === "/" ? 0 : mergedPath.length;
      return (request) => {
        const url = new URL(request.url);
        url.pathname = url.pathname.slice(pathPrefixLength) || "/";
        return new Request(url, request);
      };
    })();
    const handler = /* @__PURE__ */ __name(async (c, next) => {
      const res = await applicationHandler(replaceRequest(c.req.raw), ...getOptions(c));
      if (res) {
        return res;
      }
      await next();
    }, "handler");
    this.#addRoute(METHOD_NAME_ALL, mergePath(path, "*"), handler);
    return this;
  }
  #addRoute(method, path, handler) {
    method = method.toUpperCase();
    path = mergePath(this._basePath, path);
    const r = { basePath: this._basePath, path, method, handler };
    this.router.add(method, path, [handler, r]);
    this.routes.push(r);
  }
  #handleError(err, c) {
    if (err instanceof Error) {
      return this.errorHandler(err, c);
    }
    throw err;
  }
  #dispatch(request, executionCtx, env2, method) {
    if (method === "HEAD") {
      return (async () => new Response(null, await this.#dispatch(request, executionCtx, env2, "GET")))();
    }
    const path = this.getPath(request, { env: env2 });
    const matchResult = this.router.match(method, path);
    const c = new Context(request, {
      path,
      matchResult,
      env: env2,
      executionCtx,
      notFoundHandler: this.#notFoundHandler
    });
    if (matchResult[0].length === 1) {
      let res;
      try {
        res = matchResult[0][0][0][0](c, async () => {
          c.res = await this.#notFoundHandler(c);
        });
      } catch (err) {
        return this.#handleError(err, c);
      }
      return res instanceof Promise ? res.then(
        (resolved) => resolved || (c.finalized ? c.res : this.#notFoundHandler(c))
      ).catch((err) => this.#handleError(err, c)) : res ?? this.#notFoundHandler(c);
    }
    const composed = compose(matchResult[0], this.errorHandler, this.#notFoundHandler);
    return (async () => {
      try {
        const context2 = await composed(c);
        if (!context2.finalized) {
          throw new Error(
            "Context is not finalized. Did you forget to return a Response object or `await next()`?"
          );
        }
        return context2.res;
      } catch (err) {
        return this.#handleError(err, c);
      }
    })();
  }
  /**
   * `.fetch()` will be entry point of your app.
   *
   * @see {@link https://hono.dev/docs/api/hono#fetch}
   *
   * @param {Request} request - request Object of request
   * @param {Env} Env - env Object
   * @param {ExecutionContext} - context of execution
   * @returns {Response | Promise<Response>} response of request
   *
   */
  fetch = /* @__PURE__ */ __name((request, ...rest) => {
    return this.#dispatch(request, rest[1], rest[0], request.method);
  }, "fetch");
  /**
   * `.request()` is a useful method for testing.
   * You can pass a URL or pathname to send a GET request.
   * app will return a Response object.
   * ```ts
   * test('GET /hello is ok', async () => {
   *   const res = await app.request('/hello')
   *   expect(res.status).toBe(200)
   * })
   * ```
   * @see https://hono.dev/docs/api/hono#request
   */
  request = /* @__PURE__ */ __name((input, requestInit, Env, executionCtx) => {
    if (input instanceof Request) {
      return this.fetch(requestInit ? new Request(input, requestInit) : input, Env, executionCtx);
    }
    input = input.toString();
    return this.fetch(
      new Request(
        /^https?:\/\//.test(input) ? input : `http://localhost${mergePath("/", input)}`,
        requestInit
      ),
      Env,
      executionCtx
    );
  }, "request");
  /**
   * `.fire()` automatically adds a global fetch event listener.
   * This can be useful for environments that adhere to the Service Worker API, such as non-ES module Cloudflare Workers.
   * @deprecated
   * Use `fire` from `hono/service-worker` instead.
   * ```ts
   * import { Hono } from 'hono'
   * import { fire } from 'hono/service-worker'
   *
   * const app = new Hono()
   * // ...
   * fire(app)
   * ```
   * @see https://hono.dev/docs/api/hono#fire
   * @see https://developer.mozilla.org/en-US/docs/Web/API/Service_Worker_API
   * @see https://developers.cloudflare.com/workers/reference/migrate-to-module-workers/
   */
  fire = /* @__PURE__ */ __name(() => {
    addEventListener("fetch", (event) => {
      event.respondWith(this.#dispatch(event.request, event, void 0, event.request.method));
    });
  }, "fire");
};

// node_modules/hono/dist/router/reg-exp-router/matcher.js
var emptyParam = [];
function match(method, path) {
  const matchers = this.buildAllMatchers();
  const match2 = /* @__PURE__ */ __name(((method2, path2) => {
    const matcher = matchers[method2] || matchers[METHOD_NAME_ALL];
    const staticMatch = matcher[2][path2];
    if (staticMatch) {
      return staticMatch;
    }
    const match3 = path2.match(matcher[0]);
    if (!match3) {
      return [[], emptyParam];
    }
    const index = match3.indexOf("", 1);
    return [matcher[1][index], match3];
  }), "match2");
  this.match = match2;
  return match2(method, path);
}
__name(match, "match");

// node_modules/hono/dist/router/reg-exp-router/node.js
var LABEL_REG_EXP_STR = "[^/]+";
var ONLY_WILDCARD_REG_EXP_STR = ".*";
var TAIL_WILDCARD_REG_EXP_STR = "(?:|/.*)";
var PATH_ERROR = /* @__PURE__ */ Symbol();
var regExpMetaChars = new Set(".\\+*[^]$()");
function compareKey(a, b) {
  if (a.length === 1) {
    return b.length === 1 ? a < b ? -1 : 1 : -1;
  }
  if (b.length === 1) {
    return 1;
  }
  if (a === ONLY_WILDCARD_REG_EXP_STR || a === TAIL_WILDCARD_REG_EXP_STR) {
    return 1;
  } else if (b === ONLY_WILDCARD_REG_EXP_STR || b === TAIL_WILDCARD_REG_EXP_STR) {
    return -1;
  }
  if (a === LABEL_REG_EXP_STR) {
    return 1;
  } else if (b === LABEL_REG_EXP_STR) {
    return -1;
  }
  return a.length === b.length ? a < b ? -1 : 1 : b.length - a.length;
}
__name(compareKey, "compareKey");
var Node = class _Node {
  static {
    __name(this, "_Node");
  }
  #index;
  #varIndex;
  #children = /* @__PURE__ */ Object.create(null);
  insert(tokens, index, paramMap, context2, pathErrorCheckOnly) {
    if (tokens.length === 0) {
      if (this.#index !== void 0) {
        throw PATH_ERROR;
      }
      if (pathErrorCheckOnly) {
        return;
      }
      this.#index = index;
      return;
    }
    const [token, ...restTokens] = tokens;
    const pattern = token === "*" ? restTokens.length === 0 ? ["", "", ONLY_WILDCARD_REG_EXP_STR] : ["", "", LABEL_REG_EXP_STR] : token === "/*" ? ["", "", TAIL_WILDCARD_REG_EXP_STR] : token.match(/^\:([^\{\}]+)(?:\{(.+)\})?$/);
    let node;
    if (pattern) {
      const name = pattern[1];
      let regexpStr = pattern[2] || LABEL_REG_EXP_STR;
      if (name && pattern[2]) {
        if (regexpStr === ".*") {
          throw PATH_ERROR;
        }
        regexpStr = regexpStr.replace(/^\((?!\?:)(?=[^)]+\)$)/, "(?:");
        if (/\((?!\?:)/.test(regexpStr)) {
          throw PATH_ERROR;
        }
      }
      node = this.#children[regexpStr];
      if (!node) {
        if (Object.keys(this.#children).some(
          (k) => k !== ONLY_WILDCARD_REG_EXP_STR && k !== TAIL_WILDCARD_REG_EXP_STR
        )) {
          throw PATH_ERROR;
        }
        if (pathErrorCheckOnly) {
          return;
        }
        node = this.#children[regexpStr] = new _Node();
        if (name !== "") {
          node.#varIndex = context2.varIndex++;
        }
      }
      if (!pathErrorCheckOnly && name !== "") {
        paramMap.push([name, node.#varIndex]);
      }
    } else {
      node = this.#children[token];
      if (!node) {
        if (Object.keys(this.#children).some(
          (k) => k.length > 1 && k !== ONLY_WILDCARD_REG_EXP_STR && k !== TAIL_WILDCARD_REG_EXP_STR
        )) {
          throw PATH_ERROR;
        }
        if (pathErrorCheckOnly) {
          return;
        }
        node = this.#children[token] = new _Node();
      }
    }
    node.insert(restTokens, index, paramMap, context2, pathErrorCheckOnly);
  }
  buildRegExpStr() {
    const childKeys = Object.keys(this.#children).sort(compareKey);
    const strList = childKeys.map((k) => {
      const c = this.#children[k];
      return (typeof c.#varIndex === "number" ? `(${k})@${c.#varIndex}` : regExpMetaChars.has(k) ? `\\${k}` : k) + c.buildRegExpStr();
    });
    if (typeof this.#index === "number") {
      strList.unshift(`#${this.#index}`);
    }
    if (strList.length === 0) {
      return "";
    }
    if (strList.length === 1) {
      return strList[0];
    }
    return "(?:" + strList.join("|") + ")";
  }
};

// node_modules/hono/dist/router/reg-exp-router/trie.js
var Trie = class {
  static {
    __name(this, "Trie");
  }
  #context = { varIndex: 0 };
  #root = new Node();
  insert(path, index, pathErrorCheckOnly) {
    const paramAssoc = [];
    const groups = [];
    for (let i = 0; ; ) {
      let replaced = false;
      path = path.replace(/\{[^}]+\}/g, (m) => {
        const mark = `@\\${i}`;
        groups[i] = [mark, m];
        i++;
        replaced = true;
        return mark;
      });
      if (!replaced) {
        break;
      }
    }
    const tokens = path.match(/(?::[^\/]+)|(?:\/\*$)|./g) || [];
    for (let i = groups.length - 1; i >= 0; i--) {
      const [mark] = groups[i];
      for (let j = tokens.length - 1; j >= 0; j--) {
        if (tokens[j].indexOf(mark) !== -1) {
          tokens[j] = tokens[j].replace(mark, groups[i][1]);
          break;
        }
      }
    }
    this.#root.insert(tokens, index, paramAssoc, this.#context, pathErrorCheckOnly);
    return paramAssoc;
  }
  buildRegExp() {
    let regexp = this.#root.buildRegExpStr();
    if (regexp === "") {
      return [/^$/, [], []];
    }
    let captureIndex = 0;
    const indexReplacementMap = [];
    const paramReplacementMap = [];
    regexp = regexp.replace(/#(\d+)|@(\d+)|\.\*\$/g, (_, handlerIndex, paramIndex) => {
      if (handlerIndex !== void 0) {
        indexReplacementMap[++captureIndex] = Number(handlerIndex);
        return "$()";
      }
      if (paramIndex !== void 0) {
        paramReplacementMap[Number(paramIndex)] = ++captureIndex;
        return "";
      }
      return "";
    });
    return [new RegExp(`^${regexp}`), indexReplacementMap, paramReplacementMap];
  }
};

// node_modules/hono/dist/router/reg-exp-router/router.js
var nullMatcher = [/^$/, [], /* @__PURE__ */ Object.create(null)];
var wildcardRegExpCache = /* @__PURE__ */ Object.create(null);
function buildWildcardRegExp(path) {
  return wildcardRegExpCache[path] ??= new RegExp(
    path === "*" ? "" : `^${path.replace(
      /\/\*$|([.\\+*[^\]$()])/g,
      (_, metaChar) => metaChar ? `\\${metaChar}` : "(?:|/.*)"
    )}$`
  );
}
__name(buildWildcardRegExp, "buildWildcardRegExp");
function clearWildcardRegExpCache() {
  wildcardRegExpCache = /* @__PURE__ */ Object.create(null);
}
__name(clearWildcardRegExpCache, "clearWildcardRegExpCache");
function buildMatcherFromPreprocessedRoutes(routes) {
  const trie = new Trie();
  const handlerData = [];
  if (routes.length === 0) {
    return nullMatcher;
  }
  const routesWithStaticPathFlag = routes.map(
    (route) => [!/\*|\/:/.test(route[0]), ...route]
  ).sort(
    ([isStaticA, pathA], [isStaticB, pathB]) => isStaticA ? 1 : isStaticB ? -1 : pathA.length - pathB.length
  );
  const staticMap = /* @__PURE__ */ Object.create(null);
  for (let i = 0, j = -1, len = routesWithStaticPathFlag.length; i < len; i++) {
    const [pathErrorCheckOnly, path, handlers] = routesWithStaticPathFlag[i];
    if (pathErrorCheckOnly) {
      staticMap[path] = [handlers.map(([h]) => [h, /* @__PURE__ */ Object.create(null)]), emptyParam];
    } else {
      j++;
    }
    let paramAssoc;
    try {
      paramAssoc = trie.insert(path, j, pathErrorCheckOnly);
    } catch (e) {
      throw e === PATH_ERROR ? new UnsupportedPathError(path) : e;
    }
    if (pathErrorCheckOnly) {
      continue;
    }
    handlerData[j] = handlers.map(([h, paramCount]) => {
      const paramIndexMap = /* @__PURE__ */ Object.create(null);
      paramCount -= 1;
      for (; paramCount >= 0; paramCount--) {
        const [key, value] = paramAssoc[paramCount];
        paramIndexMap[key] = value;
      }
      return [h, paramIndexMap];
    });
  }
  const [regexp, indexReplacementMap, paramReplacementMap] = trie.buildRegExp();
  for (let i = 0, len = handlerData.length; i < len; i++) {
    for (let j = 0, len2 = handlerData[i].length; j < len2; j++) {
      const map = handlerData[i][j]?.[1];
      if (!map) {
        continue;
      }
      const keys = Object.keys(map);
      for (let k = 0, len3 = keys.length; k < len3; k++) {
        map[keys[k]] = paramReplacementMap[map[keys[k]]];
      }
    }
  }
  const handlerMap = [];
  for (const i in indexReplacementMap) {
    handlerMap[i] = handlerData[indexReplacementMap[i]];
  }
  return [regexp, handlerMap, staticMap];
}
__name(buildMatcherFromPreprocessedRoutes, "buildMatcherFromPreprocessedRoutes");
function findMiddleware(middleware, path) {
  if (!middleware) {
    return void 0;
  }
  for (const k of Object.keys(middleware).sort((a, b) => b.length - a.length)) {
    if (buildWildcardRegExp(k).test(path)) {
      return [...middleware[k]];
    }
  }
  return void 0;
}
__name(findMiddleware, "findMiddleware");
var RegExpRouter = class {
  static {
    __name(this, "RegExpRouter");
  }
  name = "RegExpRouter";
  #middleware;
  #routes;
  constructor() {
    this.#middleware = { [METHOD_NAME_ALL]: /* @__PURE__ */ Object.create(null) };
    this.#routes = { [METHOD_NAME_ALL]: /* @__PURE__ */ Object.create(null) };
  }
  add(method, path, handler) {
    const middleware = this.#middleware;
    const routes = this.#routes;
    if (!middleware || !routes) {
      throw new Error(MESSAGE_MATCHER_IS_ALREADY_BUILT);
    }
    if (!middleware[method]) {
      ;
      [middleware, routes].forEach((handlerMap) => {
        handlerMap[method] = /* @__PURE__ */ Object.create(null);
        Object.keys(handlerMap[METHOD_NAME_ALL]).forEach((p) => {
          handlerMap[method][p] = [...handlerMap[METHOD_NAME_ALL][p]];
        });
      });
    }
    if (path === "/*") {
      path = "*";
    }
    const paramCount = (path.match(/\/:/g) || []).length;
    if (/\*$/.test(path)) {
      const re = buildWildcardRegExp(path);
      if (method === METHOD_NAME_ALL) {
        Object.keys(middleware).forEach((m) => {
          middleware[m][path] ||= findMiddleware(middleware[m], path) || findMiddleware(middleware[METHOD_NAME_ALL], path) || [];
        });
      } else {
        middleware[method][path] ||= findMiddleware(middleware[method], path) || findMiddleware(middleware[METHOD_NAME_ALL], path) || [];
      }
      Object.keys(middleware).forEach((m) => {
        if (method === METHOD_NAME_ALL || method === m) {
          Object.keys(middleware[m]).forEach((p) => {
            re.test(p) && middleware[m][p].push([handler, paramCount]);
          });
        }
      });
      Object.keys(routes).forEach((m) => {
        if (method === METHOD_NAME_ALL || method === m) {
          Object.keys(routes[m]).forEach(
            (p) => re.test(p) && routes[m][p].push([handler, paramCount])
          );
        }
      });
      return;
    }
    const paths = checkOptionalParameter(path) || [path];
    for (let i = 0, len = paths.length; i < len; i++) {
      const path2 = paths[i];
      Object.keys(routes).forEach((m) => {
        if (method === METHOD_NAME_ALL || method === m) {
          routes[m][path2] ||= [
            ...findMiddleware(middleware[m], path2) || findMiddleware(middleware[METHOD_NAME_ALL], path2) || []
          ];
          routes[m][path2].push([handler, paramCount - len + i + 1]);
        }
      });
    }
  }
  match = match;
  buildAllMatchers() {
    const matchers = /* @__PURE__ */ Object.create(null);
    Object.keys(this.#routes).concat(Object.keys(this.#middleware)).forEach((method) => {
      matchers[method] ||= this.#buildMatcher(method);
    });
    this.#middleware = this.#routes = void 0;
    clearWildcardRegExpCache();
    return matchers;
  }
  #buildMatcher(method) {
    const routes = [];
    let hasOwnRoute = method === METHOD_NAME_ALL;
    [this.#middleware, this.#routes].forEach((r) => {
      const ownRoute = r[method] ? Object.keys(r[method]).map((path) => [path, r[method][path]]) : [];
      if (ownRoute.length !== 0) {
        hasOwnRoute ||= true;
        routes.push(...ownRoute);
      } else if (method !== METHOD_NAME_ALL) {
        routes.push(
          ...Object.keys(r[METHOD_NAME_ALL]).map((path) => [path, r[METHOD_NAME_ALL][path]])
        );
      }
    });
    if (!hasOwnRoute) {
      return null;
    } else {
      return buildMatcherFromPreprocessedRoutes(routes);
    }
  }
};

// node_modules/hono/dist/router/smart-router/router.js
var SmartRouter = class {
  static {
    __name(this, "SmartRouter");
  }
  name = "SmartRouter";
  #routers = [];
  #routes = [];
  constructor(init) {
    this.#routers = init.routers;
  }
  add(method, path, handler) {
    if (!this.#routes) {
      throw new Error(MESSAGE_MATCHER_IS_ALREADY_BUILT);
    }
    this.#routes.push([method, path, handler]);
  }
  match(method, path) {
    if (!this.#routes) {
      throw new Error("Fatal error");
    }
    const routers = this.#routers;
    const routes = this.#routes;
    const len = routers.length;
    let i = 0;
    let res;
    for (; i < len; i++) {
      const router = routers[i];
      try {
        for (let i2 = 0, len2 = routes.length; i2 < len2; i2++) {
          router.add(...routes[i2]);
        }
        res = router.match(method, path);
      } catch (e) {
        if (e instanceof UnsupportedPathError) {
          continue;
        }
        throw e;
      }
      this.match = router.match.bind(router);
      this.#routers = [router];
      this.#routes = void 0;
      break;
    }
    if (i === len) {
      throw new Error("Fatal error");
    }
    this.name = `SmartRouter + ${this.activeRouter.name}`;
    return res;
  }
  get activeRouter() {
    if (this.#routes || this.#routers.length !== 1) {
      throw new Error("No active router has been determined yet.");
    }
    return this.#routers[0];
  }
};

// node_modules/hono/dist/router/trie-router/node.js
var emptyParams = /* @__PURE__ */ Object.create(null);
var hasChildren = /* @__PURE__ */ __name((children) => {
  for (const _ in children) {
    return true;
  }
  return false;
}, "hasChildren");
var Node2 = class _Node2 {
  static {
    __name(this, "_Node");
  }
  #methods;
  #children;
  #patterns;
  #order = 0;
  #params = emptyParams;
  constructor(method, handler, children) {
    this.#children = children || /* @__PURE__ */ Object.create(null);
    this.#methods = [];
    if (method && handler) {
      const m = /* @__PURE__ */ Object.create(null);
      m[method] = { handler, possibleKeys: [], score: 0 };
      this.#methods = [m];
    }
    this.#patterns = [];
  }
  insert(method, path, handler) {
    this.#order = ++this.#order;
    let curNode = this;
    const parts = splitRoutingPath(path);
    const possibleKeys = [];
    for (let i = 0, len = parts.length; i < len; i++) {
      const p = parts[i];
      const nextP = parts[i + 1];
      const pattern = getPattern(p, nextP);
      const key = Array.isArray(pattern) ? pattern[0] : p;
      if (key in curNode.#children) {
        curNode = curNode.#children[key];
        if (pattern) {
          possibleKeys.push(pattern[1]);
        }
        continue;
      }
      curNode.#children[key] = new _Node2();
      if (pattern) {
        curNode.#patterns.push(pattern);
        possibleKeys.push(pattern[1]);
      }
      curNode = curNode.#children[key];
    }
    curNode.#methods.push({
      [method]: {
        handler,
        possibleKeys: possibleKeys.filter((v, i, a) => a.indexOf(v) === i),
        score: this.#order
      }
    });
    return curNode;
  }
  #pushHandlerSets(handlerSets, node, method, nodeParams, params) {
    for (let i = 0, len = node.#methods.length; i < len; i++) {
      const m = node.#methods[i];
      const handlerSet = m[method] || m[METHOD_NAME_ALL];
      const processedSet = {};
      if (handlerSet !== void 0) {
        handlerSet.params = /* @__PURE__ */ Object.create(null);
        handlerSets.push(handlerSet);
        if (nodeParams !== emptyParams || params && params !== emptyParams) {
          for (let i2 = 0, len2 = handlerSet.possibleKeys.length; i2 < len2; i2++) {
            const key = handlerSet.possibleKeys[i2];
            const processed = processedSet[handlerSet.score];
            handlerSet.params[key] = params?.[key] && !processed ? params[key] : nodeParams[key] ?? params?.[key];
            processedSet[handlerSet.score] = true;
          }
        }
      }
    }
  }
  search(method, path) {
    const handlerSets = [];
    this.#params = emptyParams;
    const curNode = this;
    let curNodes = [curNode];
    const parts = splitPath(path);
    const curNodesQueue = [];
    const len = parts.length;
    let partOffsets = null;
    for (let i = 0; i < len; i++) {
      const part = parts[i];
      const isLast = i === len - 1;
      const tempNodes = [];
      for (let j = 0, len2 = curNodes.length; j < len2; j++) {
        const node = curNodes[j];
        const nextNode = node.#children[part];
        if (nextNode) {
          nextNode.#params = node.#params;
          if (isLast) {
            if (nextNode.#children["*"]) {
              this.#pushHandlerSets(handlerSets, nextNode.#children["*"], method, node.#params);
            }
            this.#pushHandlerSets(handlerSets, nextNode, method, node.#params);
          } else {
            tempNodes.push(nextNode);
          }
        }
        for (let k = 0, len3 = node.#patterns.length; k < len3; k++) {
          const pattern = node.#patterns[k];
          const params = node.#params === emptyParams ? {} : { ...node.#params };
          if (pattern === "*") {
            const astNode = node.#children["*"];
            if (astNode) {
              this.#pushHandlerSets(handlerSets, astNode, method, node.#params);
              astNode.#params = params;
              tempNodes.push(astNode);
            }
            continue;
          }
          const [key, name, matcher] = pattern;
          if (!part && !(matcher instanceof RegExp)) {
            continue;
          }
          const child = node.#children[key];
          if (matcher instanceof RegExp) {
            if (partOffsets === null) {
              partOffsets = new Array(len);
              let offset = path[0] === "/" ? 1 : 0;
              for (let p = 0; p < len; p++) {
                partOffsets[p] = offset;
                offset += parts[p].length + 1;
              }
            }
            const restPathString = path.substring(partOffsets[i]);
            const m = matcher.exec(restPathString);
            if (m) {
              params[name] = m[0];
              this.#pushHandlerSets(handlerSets, child, method, node.#params, params);
              if (hasChildren(child.#children)) {
                child.#params = params;
                const componentCount = m[0].match(/\//)?.length ?? 0;
                const targetCurNodes = curNodesQueue[componentCount] ||= [];
                targetCurNodes.push(child);
              }
              continue;
            }
          }
          if (matcher === true || matcher.test(part)) {
            params[name] = part;
            if (isLast) {
              this.#pushHandlerSets(handlerSets, child, method, params, node.#params);
              if (child.#children["*"]) {
                this.#pushHandlerSets(
                  handlerSets,
                  child.#children["*"],
                  method,
                  params,
                  node.#params
                );
              }
            } else {
              child.#params = params;
              tempNodes.push(child);
            }
          }
        }
      }
      const shifted = curNodesQueue.shift();
      curNodes = shifted ? tempNodes.concat(shifted) : tempNodes;
    }
    if (handlerSets.length > 1) {
      handlerSets.sort((a, b) => {
        return a.score - b.score;
      });
    }
    return [handlerSets.map(({ handler, params }) => [handler, params])];
  }
};

// node_modules/hono/dist/router/trie-router/router.js
var TrieRouter = class {
  static {
    __name(this, "TrieRouter");
  }
  name = "TrieRouter";
  #node;
  constructor() {
    this.#node = new Node2();
  }
  add(method, path, handler) {
    const results = checkOptionalParameter(path);
    if (results) {
      for (let i = 0, len = results.length; i < len; i++) {
        this.#node.insert(method, results[i], handler);
      }
      return;
    }
    this.#node.insert(method, path, handler);
  }
  match(method, path) {
    return this.#node.search(method, path);
  }
};

// node_modules/hono/dist/hono.js
var Hono2 = class extends Hono {
  static {
    __name(this, "Hono");
  }
  /**
   * Creates an instance of the Hono class.
   *
   * @param options - Optional configuration options for the Hono instance.
   */
  constructor(options = {}) {
    super(options);
    this.router = options.router ?? new SmartRouter({
      routers: [new RegExpRouter(), new TrieRouter()]
    });
  }
};

// src/index.ts
import { WorkerEntrypoint } from "cloudflare:workers";

// node_modules/hono/dist/middleware/cors/index.js
var cors = /* @__PURE__ */ __name((options) => {
  const defaults = {
    origin: "*",
    allowMethods: ["GET", "HEAD", "PUT", "POST", "DELETE", "PATCH"],
    allowHeaders: [],
    exposeHeaders: []
  };
  const opts = {
    ...defaults,
    ...options
  };
  const findAllowOrigin = ((optsOrigin) => {
    if (typeof optsOrigin === "string") {
      if (optsOrigin === "*") {
        return () => optsOrigin;
      } else {
        return (origin) => optsOrigin === origin ? origin : null;
      }
    } else if (typeof optsOrigin === "function") {
      return optsOrigin;
    } else {
      return (origin) => optsOrigin.includes(origin) ? origin : null;
    }
  })(opts.origin);
  const findAllowMethods = ((optsAllowMethods) => {
    if (typeof optsAllowMethods === "function") {
      return optsAllowMethods;
    } else if (Array.isArray(optsAllowMethods)) {
      return () => optsAllowMethods;
    } else {
      return () => [];
    }
  })(opts.allowMethods);
  return /* @__PURE__ */ __name(async function cors2(c, next) {
    function set(key, value) {
      c.res.headers.set(key, value);
    }
    __name(set, "set");
    const allowOrigin = await findAllowOrigin(c.req.header("origin") || "", c);
    if (allowOrigin) {
      set("Access-Control-Allow-Origin", allowOrigin);
    }
    if (opts.credentials) {
      set("Access-Control-Allow-Credentials", "true");
    }
    if (opts.exposeHeaders?.length) {
      set("Access-Control-Expose-Headers", opts.exposeHeaders.join(","));
    }
    if (c.req.method === "OPTIONS") {
      if (opts.origin !== "*") {
        set("Vary", "Origin");
      }
      if (opts.maxAge != null) {
        set("Access-Control-Max-Age", opts.maxAge.toString());
      }
      const allowMethods = await findAllowMethods(c.req.header("origin") || "", c);
      if (allowMethods.length) {
        set("Access-Control-Allow-Methods", allowMethods.join(","));
      }
      let headers = opts.allowHeaders;
      if (!headers?.length) {
        const requestHeaders = c.req.header("Access-Control-Request-Headers");
        if (requestHeaders) {
          headers = requestHeaders.split(/\s*,\s*/);
        }
      }
      if (headers?.length) {
        set("Access-Control-Allow-Headers", headers.join(","));
        c.res.headers.append("Vary", "Access-Control-Request-Headers");
      }
      c.res.headers.delete("Content-Length");
      c.res.headers.delete("Content-Type");
      return new Response(null, {
        headers: c.res.headers,
        status: 204,
        statusText: "No Content"
      });
    }
    await next();
    if (opts.origin !== "*") {
      c.header("Vary", "Origin", { append: true });
    }
  }, "cors2");
}, "cors");

// node_modules/uncrypto/dist/crypto.web.mjs
var webCrypto = globalThis.crypto;
var subtle = webCrypto.subtle;

// node_modules/@upstash/redis/chunk-NB23BFCV.mjs
var __defProp2 = Object.defineProperty;
var __export = /* @__PURE__ */ __name((target, all) => {
  for (var name in all)
    __defProp2(target, name, { get: all[name], enumerable: true });
}, "__export");
var error_exports = {};
__export(error_exports, {
  UpstashError: /* @__PURE__ */ __name(() => UpstashError, "UpstashError"),
  UpstashJSONParseError: /* @__PURE__ */ __name(() => UpstashJSONParseError, "UpstashJSONParseError"),
  UrlError: /* @__PURE__ */ __name(() => UrlError, "UrlError")
});
var UpstashError = class extends Error {
  static {
    __name(this, "UpstashError");
  }
  constructor(message, options) {
    super(message, options);
    this.name = "UpstashError";
  }
};
var UrlError = class extends Error {
  static {
    __name(this, "UrlError");
  }
  constructor(url) {
    super(
      `Upstash Redis client was passed an invalid URL. You should pass a URL starting with https. Received: "${url}". `
    );
    this.name = "UrlError";
  }
};
var UpstashJSONParseError = class extends UpstashError {
  static {
    __name(this, "UpstashJSONParseError");
  }
  constructor(body, options) {
    const truncatedBody = body.length > 200 ? body.slice(0, 200) + "..." : body;
    super(`Unable to parse response body: ${truncatedBody}`, options);
    this.name = "UpstashJSONParseError";
  }
};
function parseRecursive(obj) {
  const parsed = Array.isArray(obj) ? obj.map((o) => {
    try {
      return parseRecursive(o);
    } catch {
      return o;
    }
  }) : JSON.parse(obj);
  if (typeof parsed === "number" && parsed.toString() !== obj) {
    return obj;
  }
  return parsed;
}
__name(parseRecursive, "parseRecursive");
function parseResponse(result) {
  try {
    return parseRecursive(result);
  } catch {
    return result;
  }
}
__name(parseResponse, "parseResponse");
function deserializeScanResponse(result) {
  return [result[0], ...parseResponse(result.slice(1))];
}
__name(deserializeScanResponse, "deserializeScanResponse");
function deserializeScanWithTypesResponse(result) {
  const [cursor, keys] = result;
  const parsedKeys = [];
  for (let i = 0; i < keys.length; i += 2) {
    parsedKeys.push({ key: keys[i], type: keys[i + 1] });
  }
  return [cursor, parsedKeys];
}
__name(deserializeScanWithTypesResponse, "deserializeScanWithTypesResponse");
function mergeHeaders(...headers) {
  const merged = {};
  for (const header of headers) {
    if (!header) continue;
    for (const [key, value] of Object.entries(header)) {
      if (value !== void 0 && value !== null) {
        merged[key] = value;
      }
    }
  }
  return merged;
}
__name(mergeHeaders, "mergeHeaders");
function kvArrayToObject(v) {
  if (typeof v === "object" && v !== null && !Array.isArray(v)) return v;
  if (!Array.isArray(v)) return {};
  const obj = {};
  for (let i = 0; i < v.length; i += 2) {
    if (typeof v[i] === "string") obj[v[i]] = v[i + 1];
  }
  return obj;
}
__name(kvArrayToObject, "kvArrayToObject");
var MAX_BUFFER_SIZE = 1024 * 1024;
var HttpClient = class {
  static {
    __name(this, "HttpClient");
  }
  baseUrl;
  headers;
  options;
  readYourWrites;
  upstashSyncToken = "";
  hasCredentials;
  retry;
  constructor(config2) {
    this.options = {
      backend: config2.options?.backend,
      agent: config2.agent,
      responseEncoding: config2.responseEncoding ?? "base64",
      // default to base64
      cache: config2.cache,
      signal: config2.signal,
      keepAlive: config2.keepAlive ?? true
    };
    this.upstashSyncToken = "";
    this.readYourWrites = config2.readYourWrites ?? true;
    this.baseUrl = (config2.baseUrl || "").replace(/\/$/, "");
    const urlRegex = /^https?:\/\/[^\s#$./?].\S*$/;
    if (this.baseUrl && !urlRegex.test(this.baseUrl)) {
      throw new UrlError(this.baseUrl);
    }
    this.headers = {
      "Content-Type": "application/json",
      ...config2.headers
    };
    this.hasCredentials = Boolean(this.baseUrl && this.headers.authorization.split(" ")[1]);
    if (this.options.responseEncoding === "base64") {
      this.headers["Upstash-Encoding"] = "base64";
    }
    this.retry = typeof config2.retry === "boolean" && !config2.retry ? {
      attempts: 1,
      backoff: /* @__PURE__ */ __name(() => 0, "backoff")
    } : {
      attempts: config2.retry?.retries ?? 5,
      backoff: config2.retry?.backoff ?? ((retryCount) => Math.exp(retryCount) * 50)
    };
  }
  mergeTelemetry(telemetry) {
    this.headers = merge(this.headers, "Upstash-Telemetry-Runtime", telemetry.runtime);
    this.headers = merge(this.headers, "Upstash-Telemetry-Platform", telemetry.platform);
    this.headers = merge(this.headers, "Upstash-Telemetry-Sdk", telemetry.sdk);
  }
  async request(req) {
    const requestHeaders = mergeHeaders(this.headers, req.headers ?? {});
    const requestUrl = [this.baseUrl, ...req.path ?? []].join("/");
    const isEventStream = requestHeaders.Accept === "text/event-stream";
    const signal = req.signal ?? this.options.signal;
    const isSignalFunction = typeof signal === "function";
    const requestOptions = {
      //@ts-expect-error this should throw due to bun regression
      cache: this.options.cache,
      method: "POST",
      headers: requestHeaders,
      body: JSON.stringify(req.body),
      keepalive: this.options.keepAlive,
      agent: this.options.agent,
      signal: isSignalFunction ? signal() : signal,
      /**
       * Fastly specific
       */
      backend: this.options.backend
    };
    if (!this.hasCredentials) {
      console.warn(
        "[Upstash Redis] Redis client was initialized without url or token. Failed to execute command."
      );
    }
    if (this.readYourWrites) {
      const newHeader = this.upstashSyncToken;
      this.headers["upstash-sync-token"] = newHeader;
    }
    let res = null;
    let error3 = null;
    for (let i = 0; i <= this.retry.attempts; i++) {
      try {
        res = await fetch(requestUrl, requestOptions);
        break;
      } catch (error_) {
        if (requestOptions.signal?.aborted && isSignalFunction) {
          throw error_;
        } else if (requestOptions.signal?.aborted) {
          const myBlob = new Blob([
            JSON.stringify({ result: requestOptions.signal.reason ?? "Aborted" })
          ]);
          const myOptions = {
            status: 200,
            statusText: requestOptions.signal.reason ?? "Aborted"
          };
          res = new Response(myBlob, myOptions);
          break;
        }
        error3 = error_;
        if (i < this.retry.attempts) {
          await new Promise((r) => setTimeout(r, this.retry.backoff(i)));
        }
      }
    }
    if (!res) {
      throw error3 ?? new Error("Exhausted all retries");
    }
    if (!res.ok) {
      let body2;
      const rawBody2 = await res.text();
      try {
        body2 = JSON.parse(rawBody2);
      } catch (error22) {
        throw new UpstashJSONParseError(rawBody2, { cause: error22 });
      }
      throw new UpstashError(`${body2.error}, command was: ${JSON.stringify(req.body)}`);
    }
    if (this.readYourWrites) {
      const headers = res.headers;
      this.upstashSyncToken = headers.get("upstash-sync-token") ?? "";
    }
    if (isEventStream && req && req.onMessage && res.body) {
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      (async () => {
        try {
          let buffer = "";
          while (true) {
            const { value, done } = await reader.read();
            if (done) break;
            buffer += decoder.decode(value, { stream: true });
            const lines = buffer.split("\n");
            buffer = lines.pop() || "";
            if (buffer.length > MAX_BUFFER_SIZE) {
              throw new Error("Buffer size exceeded (1MB)");
            }
            for (const line of lines) {
              if (line.startsWith("data: ")) {
                const data = line.slice(6);
                req.onMessage?.(data);
              }
            }
          }
        } catch (error22) {
          if (error22 instanceof Error && error22.name === "AbortError") {
          } else {
            console.error("Stream reading error:", error22);
          }
        } finally {
          try {
            await reader.cancel();
          } catch {
          }
        }
      })();
      return { result: 1 };
    }
    let body;
    const rawBody = await res.text();
    try {
      body = JSON.parse(rawBody);
    } catch (error22) {
      throw new UpstashJSONParseError(rawBody, { cause: error22 });
    }
    if (this.readYourWrites) {
      const headers = res.headers;
      this.upstashSyncToken = headers.get("upstash-sync-token") ?? "";
    }
    if (this.options.responseEncoding === "base64") {
      if (Array.isArray(body)) {
        return body.map(({ result: result2, error: error22 }) => ({
          result: decode(result2),
          error: error22
        }));
      }
      const result = decode(body.result);
      return { result, error: body.error };
    }
    return body;
  }
};
function base64decode(b64) {
  let dec = "";
  try {
    const binString = atob(b64);
    const size = binString.length;
    const bytes = new Uint8Array(size);
    for (let i = 0; i < size; i++) {
      bytes[i] = binString.charCodeAt(i);
    }
    dec = new TextDecoder().decode(bytes);
  } catch {
    dec = b64;
  }
  return dec;
}
__name(base64decode, "base64decode");
function decode(raw2) {
  let result = void 0;
  switch (typeof raw2) {
    case "undefined": {
      return raw2;
    }
    case "number": {
      result = raw2;
      break;
    }
    case "object": {
      if (Array.isArray(raw2)) {
        result = raw2.map(
          (v) => typeof v === "string" ? base64decode(v) : Array.isArray(v) ? v.map((element) => decode(element)) : v
        );
      } else {
        result = null;
      }
      break;
    }
    case "string": {
      result = raw2 === "OK" ? "OK" : base64decode(raw2);
      break;
    }
    default: {
      break;
    }
  }
  return result;
}
__name(decode, "decode");
function merge(obj, key, value) {
  if (!value) {
    return obj;
  }
  obj[key] = obj[key] ? [obj[key], value].join(",") : value;
  return obj;
}
__name(merge, "merge");
var defaultSerializer = /* @__PURE__ */ __name((c) => {
  switch (typeof c) {
    case "string":
    case "number":
    case "boolean": {
      return c;
    }
    default: {
      return JSON.stringify(c);
    }
  }
}, "defaultSerializer");
var Command = class {
  static {
    __name(this, "Command");
  }
  command;
  serialize;
  deserialize;
  headers;
  path;
  onMessage;
  isStreaming;
  signal;
  /**
   * Create a new command instance.
   *
   * You can define a custom `deserialize` function. By default we try to deserialize as json.
   */
  constructor(command, opts) {
    this.serialize = defaultSerializer;
    this.deserialize = opts?.automaticDeserialization === void 0 || opts.automaticDeserialization ? opts?.deserialize ?? parseResponse : (x) => x;
    this.command = command.map((c) => this.serialize(c));
    this.headers = opts?.headers;
    this.path = opts?.path;
    this.onMessage = opts?.streamOptions?.onMessage;
    this.isStreaming = opts?.streamOptions?.isStreaming ?? false;
    this.signal = opts?.streamOptions?.signal;
    if (opts?.latencyLogging) {
      const originalExec = this.exec.bind(this);
      this.exec = async (client) => {
        const start = performance.now();
        const result = await originalExec(client);
        const end = performance.now();
        const loggerResult = (end - start).toFixed(2);
        console.log(
          `Latency for \x1B[38;2;19;185;39m${this.command[0].toString().toUpperCase()}\x1B[0m: \x1B[38;2;0;255;255m${loggerResult} ms\x1B[0m`
        );
        return result;
      };
    }
  }
  /**
   * Execute the command using a client.
   */
  async exec(client) {
    const { result, error: error3 } = await client.request({
      body: this.command,
      path: this.path,
      upstashSyncToken: client.upstashSyncToken,
      headers: this.headers,
      onMessage: this.onMessage,
      isStreaming: this.isStreaming,
      signal: this.signal
    });
    if (error3) {
      throw new UpstashError(error3);
    }
    if (result === void 0) {
      throw new TypeError("Request did not return a result");
    }
    return this.deserialize(result);
  }
};
function deserialize(result) {
  if (result.length === 0) {
    return null;
  }
  const obj = {};
  for (let i = 0; i < result.length; i += 2) {
    const key = result[i];
    const value = result[i + 1];
    try {
      obj[key] = JSON.parse(value);
    } catch {
      obj[key] = value;
    }
  }
  return obj;
}
__name(deserialize, "deserialize");
var HRandFieldCommand = class extends Command {
  static {
    __name(this, "HRandFieldCommand");
  }
  constructor(cmd, opts) {
    const command = ["hrandfield", cmd[0]];
    if (typeof cmd[1] === "number") {
      command.push(cmd[1]);
    }
    if (cmd[2]) {
      command.push("WITHVALUES");
    }
    super(command, {
      // @ts-expect-error to silence compiler
      deserialize: cmd[2] ? (result) => deserialize(result) : opts?.deserialize,
      ...opts
    });
  }
};
var AppendCommand = class extends Command {
  static {
    __name(this, "AppendCommand");
  }
  constructor(cmd, opts) {
    super(["append", ...cmd], opts);
  }
};
var BitCountCommand = class extends Command {
  static {
    __name(this, "BitCountCommand");
  }
  constructor([key, start, end], opts) {
    const command = ["bitcount", key];
    if (typeof start === "number") {
      command.push(start);
    }
    if (typeof end === "number") {
      command.push(end);
    }
    super(command, opts);
  }
};
var BitFieldCommand = class {
  static {
    __name(this, "BitFieldCommand");
  }
  constructor(args, client, opts, execOperation = (command) => command.exec(this.client)) {
    this.client = client;
    this.opts = opts;
    this.execOperation = execOperation;
    this.command = ["bitfield", ...args];
  }
  command;
  chain(...args) {
    this.command.push(...args);
    return this;
  }
  get(...args) {
    return this.chain("get", ...args);
  }
  set(...args) {
    return this.chain("set", ...args);
  }
  incrby(...args) {
    return this.chain("incrby", ...args);
  }
  overflow(overflow) {
    return this.chain("overflow", overflow);
  }
  exec() {
    const command = new Command(this.command, this.opts);
    return this.execOperation(command);
  }
};
var BitOpCommand = class extends Command {
  static {
    __name(this, "BitOpCommand");
  }
  constructor(cmd, opts) {
    super(["bitop", ...cmd], opts);
  }
};
var BitPosCommand = class extends Command {
  static {
    __name(this, "BitPosCommand");
  }
  constructor(cmd, opts) {
    super(["bitpos", ...cmd], opts);
  }
};
var ClientSetInfoCommand = class extends Command {
  static {
    __name(this, "ClientSetInfoCommand");
  }
  constructor([attribute, value], opts) {
    super(["CLIENT", "SETINFO", attribute.toUpperCase(), value], opts);
  }
};
var CopyCommand = class extends Command {
  static {
    __name(this, "CopyCommand");
  }
  constructor([key, destinationKey, opts], commandOptions) {
    super(["COPY", key, destinationKey, ...opts?.replace ? ["REPLACE"] : []], {
      ...commandOptions,
      deserialize(result) {
        if (result > 0) {
          return "COPIED";
        }
        return "NOT_COPIED";
      }
    });
  }
};
var DBSizeCommand = class extends Command {
  static {
    __name(this, "DBSizeCommand");
  }
  constructor(opts) {
    super(["dbsize"], opts);
  }
};
var DecrCommand = class extends Command {
  static {
    __name(this, "DecrCommand");
  }
  constructor(cmd, opts) {
    super(["decr", ...cmd], opts);
  }
};
var DecrByCommand = class extends Command {
  static {
    __name(this, "DecrByCommand");
  }
  constructor(cmd, opts) {
    super(["decrby", ...cmd], opts);
  }
};
var DelCommand = class extends Command {
  static {
    __name(this, "DelCommand");
  }
  constructor(cmd, opts) {
    super(["del", ...cmd], opts);
  }
};
var EchoCommand = class extends Command {
  static {
    __name(this, "EchoCommand");
  }
  constructor(cmd, opts) {
    super(["echo", ...cmd], opts);
  }
};
var EvalROCommand = class extends Command {
  static {
    __name(this, "EvalROCommand");
  }
  constructor([script, keys, args], opts) {
    super(["eval_ro", script, keys.length, ...keys, ...args ?? []], opts);
  }
};
var EvalCommand = class extends Command {
  static {
    __name(this, "EvalCommand");
  }
  constructor([script, keys, args], opts) {
    super(["eval", script, keys.length, ...keys, ...args ?? []], opts);
  }
};
var EvalshaROCommand = class extends Command {
  static {
    __name(this, "EvalshaROCommand");
  }
  constructor([sha, keys, args], opts) {
    super(["evalsha_ro", sha, keys.length, ...keys, ...args ?? []], opts);
  }
};
var EvalshaCommand = class extends Command {
  static {
    __name(this, "EvalshaCommand");
  }
  constructor([sha, keys, args], opts) {
    super(["evalsha", sha, keys.length, ...keys, ...args ?? []], opts);
  }
};
var ExecCommand = class extends Command {
  static {
    __name(this, "ExecCommand");
  }
  constructor(cmd, opts) {
    const normalizedCmd = cmd.map((arg) => typeof arg === "string" ? arg : String(arg));
    super(normalizedCmd, opts);
  }
};
var ExistsCommand = class extends Command {
  static {
    __name(this, "ExistsCommand");
  }
  constructor(cmd, opts) {
    super(["exists", ...cmd], opts);
  }
};
var ExpireCommand = class extends Command {
  static {
    __name(this, "ExpireCommand");
  }
  constructor(cmd, opts) {
    super(["expire", ...cmd.filter(Boolean)], opts);
  }
};
var ExpireAtCommand = class extends Command {
  static {
    __name(this, "ExpireAtCommand");
  }
  constructor(cmd, opts) {
    super(["expireat", ...cmd], opts);
  }
};
var FCallCommand = class extends Command {
  static {
    __name(this, "FCallCommand");
  }
  constructor([functionName, keys, args], opts) {
    super(["fcall", functionName, ...keys ? [keys.length, ...keys] : [0], ...args ?? []], opts);
  }
};
var FCallRoCommand = class extends Command {
  static {
    __name(this, "FCallRoCommand");
  }
  constructor([functionName, keys, args], opts) {
    super(
      ["fcall_ro", functionName, ...keys ? [keys.length, ...keys] : [0], ...args ?? []],
      opts
    );
  }
};
var FlushAllCommand = class extends Command {
  static {
    __name(this, "FlushAllCommand");
  }
  constructor(args, opts) {
    const command = ["flushall"];
    if (args && args.length > 0 && args[0].async) {
      command.push("async");
    }
    super(command, opts);
  }
};
var FlushDBCommand = class extends Command {
  static {
    __name(this, "FlushDBCommand");
  }
  constructor([opts], cmdOpts) {
    const command = ["flushdb"];
    if (opts?.async) {
      command.push("async");
    }
    super(command, cmdOpts);
  }
};
var FunctionDeleteCommand = class extends Command {
  static {
    __name(this, "FunctionDeleteCommand");
  }
  constructor([libraryName], opts) {
    super(["function", "delete", libraryName], opts);
  }
};
var FunctionFlushCommand = class extends Command {
  static {
    __name(this, "FunctionFlushCommand");
  }
  constructor(opts) {
    super(["function", "flush"], opts);
  }
};
var FunctionListCommand = class extends Command {
  static {
    __name(this, "FunctionListCommand");
  }
  constructor([args], opts) {
    const command = ["function", "list"];
    if (args?.libraryName) {
      command.push("libraryname", args.libraryName);
    }
    if (args?.withCode) {
      command.push("withcode");
    }
    super(command, { deserialize: deserialize2, ...opts });
  }
};
function deserialize2(result) {
  if (!Array.isArray(result)) return [];
  return result.map((libRaw) => {
    const lib = kvArrayToObject(libRaw);
    const functionsParsed = lib.functions.map(
      (fnRaw) => kvArrayToObject(fnRaw)
    );
    return {
      libraryName: lib.library_name,
      engine: lib.engine,
      functions: functionsParsed.map((fn) => ({
        name: fn.name,
        description: fn.description ?? void 0,
        flags: fn.flags
      })),
      libraryCode: lib.library_code
    };
  });
}
__name(deserialize2, "deserialize2");
var FunctionLoadCommand = class extends Command {
  static {
    __name(this, "FunctionLoadCommand");
  }
  constructor([args], opts) {
    super(["function", "load", ...args.replace ? ["replace"] : [], args.code], opts);
  }
};
var FunctionStatsCommand = class extends Command {
  static {
    __name(this, "FunctionStatsCommand");
  }
  constructor(opts) {
    super(["function", "stats"], { deserialize: deserialize3, ...opts });
  }
};
function deserialize3(result) {
  const rawEngines = kvArrayToObject(kvArrayToObject(result).engines);
  const parsedEngines = Object.fromEntries(
    Object.entries(rawEngines).map(([key, value]) => [key, kvArrayToObject(value)])
  );
  const final = {
    engines: Object.fromEntries(
      Object.entries(parsedEngines).map(([key, value]) => [
        key,
        {
          librariesCount: value.libraries_count,
          functionsCount: value.functions_count
        }
      ])
    )
  };
  return final;
}
__name(deserialize3, "deserialize3");
var GeoAddCommand = class extends Command {
  static {
    __name(this, "GeoAddCommand");
  }
  constructor([key, arg1, ...arg2], opts) {
    const command = ["geoadd", key];
    if ("nx" in arg1 && arg1.nx) {
      command.push("nx");
    } else if ("xx" in arg1 && arg1.xx) {
      command.push("xx");
    }
    if ("ch" in arg1 && arg1.ch) {
      command.push("ch");
    }
    if ("latitude" in arg1 && arg1.latitude) {
      command.push(arg1.longitude, arg1.latitude, arg1.member);
    }
    command.push(
      ...arg2.flatMap(({ latitude, longitude, member }) => [longitude, latitude, member])
    );
    super(command, opts);
  }
};
var GeoDistCommand = class extends Command {
  static {
    __name(this, "GeoDistCommand");
  }
  constructor([key, member1, member2, unit = "M"], opts) {
    super(["GEODIST", key, member1, member2, unit], opts);
  }
};
var GeoHashCommand = class extends Command {
  static {
    __name(this, "GeoHashCommand");
  }
  constructor(cmd, opts) {
    const [key] = cmd;
    const members = Array.isArray(cmd[1]) ? cmd[1] : cmd.slice(1);
    super(["GEOHASH", key, ...members], opts);
  }
};
var GeoPosCommand = class extends Command {
  static {
    __name(this, "GeoPosCommand");
  }
  constructor(cmd, opts) {
    const [key] = cmd;
    const members = Array.isArray(cmd[1]) ? cmd[1] : cmd.slice(1);
    super(["GEOPOS", key, ...members], {
      deserialize: /* @__PURE__ */ __name((result) => transform(result), "deserialize"),
      ...opts
    });
  }
};
function transform(result) {
  const final = [];
  for (const pos of result) {
    if (!pos?.[0] || !pos?.[1]) {
      continue;
    }
    final.push({ lng: Number.parseFloat(pos[0]), lat: Number.parseFloat(pos[1]) });
  }
  return final;
}
__name(transform, "transform");
var GeoSearchCommand = class extends Command {
  static {
    __name(this, "GeoSearchCommand");
  }
  constructor([key, centerPoint, shape, order, opts], commandOptions) {
    const command = ["GEOSEARCH", key];
    if (centerPoint.type === "FROMMEMBER" || centerPoint.type === "frommember") {
      command.push(centerPoint.type, centerPoint.member);
    }
    if (centerPoint.type === "FROMLONLAT" || centerPoint.type === "fromlonlat") {
      command.push(centerPoint.type, centerPoint.coordinate.lon, centerPoint.coordinate.lat);
    }
    if (shape.type === "BYRADIUS" || shape.type === "byradius") {
      command.push(shape.type, shape.radius, shape.radiusType);
    }
    if (shape.type === "BYBOX" || shape.type === "bybox") {
      command.push(shape.type, shape.rect.width, shape.rect.height, shape.rectType);
    }
    command.push(order);
    if (opts?.count) {
      command.push("COUNT", opts.count.limit, ...opts.count.any ? ["ANY"] : []);
    }
    const transform2 = /* @__PURE__ */ __name((result) => {
      if (!opts?.withCoord && !opts?.withDist && !opts?.withHash) {
        return result.map((member) => {
          try {
            return { member: JSON.parse(member) };
          } catch {
            return { member };
          }
        });
      }
      return result.map((members) => {
        let counter = 1;
        const obj = {};
        try {
          obj.member = JSON.parse(members[0]);
        } catch {
          obj.member = members[0];
        }
        if (opts.withDist) {
          obj.dist = Number.parseFloat(members[counter++]);
        }
        if (opts.withHash) {
          obj.hash = members[counter++].toString();
        }
        if (opts.withCoord) {
          obj.coord = {
            long: Number.parseFloat(members[counter][0]),
            lat: Number.parseFloat(members[counter][1])
          };
        }
        return obj;
      });
    }, "transform2");
    super(
      [
        ...command,
        ...opts?.withCoord ? ["WITHCOORD"] : [],
        ...opts?.withDist ? ["WITHDIST"] : [],
        ...opts?.withHash ? ["WITHHASH"] : []
      ],
      {
        deserialize: transform2,
        ...commandOptions
      }
    );
  }
};
var GeoSearchStoreCommand = class extends Command {
  static {
    __name(this, "GeoSearchStoreCommand");
  }
  constructor([destination, key, centerPoint, shape, order, opts], commandOptions) {
    const command = ["GEOSEARCHSTORE", destination, key];
    if (centerPoint.type === "FROMMEMBER" || centerPoint.type === "frommember") {
      command.push(centerPoint.type, centerPoint.member);
    }
    if (centerPoint.type === "FROMLONLAT" || centerPoint.type === "fromlonlat") {
      command.push(centerPoint.type, centerPoint.coordinate.lon, centerPoint.coordinate.lat);
    }
    if (shape.type === "BYRADIUS" || shape.type === "byradius") {
      command.push(shape.type, shape.radius, shape.radiusType);
    }
    if (shape.type === "BYBOX" || shape.type === "bybox") {
      command.push(shape.type, shape.rect.width, shape.rect.height, shape.rectType);
    }
    command.push(order);
    if (opts?.count) {
      command.push("COUNT", opts.count.limit, ...opts.count.any ? ["ANY"] : []);
    }
    super([...command, ...opts?.storeDist ? ["STOREDIST"] : []], commandOptions);
  }
};
var GetCommand = class extends Command {
  static {
    __name(this, "GetCommand");
  }
  constructor(cmd, opts) {
    super(["get", ...cmd], opts);
  }
};
var GetBitCommand = class extends Command {
  static {
    __name(this, "GetBitCommand");
  }
  constructor(cmd, opts) {
    super(["getbit", ...cmd], opts);
  }
};
var GetDelCommand = class extends Command {
  static {
    __name(this, "GetDelCommand");
  }
  constructor(cmd, opts) {
    super(["getdel", ...cmd], opts);
  }
};
var GetExCommand = class extends Command {
  static {
    __name(this, "GetExCommand");
  }
  constructor([key, opts], cmdOpts) {
    const command = ["getex", key];
    if (opts) {
      if ("ex" in opts && typeof opts.ex === "number") {
        command.push("ex", opts.ex);
      } else if ("px" in opts && typeof opts.px === "number") {
        command.push("px", opts.px);
      } else if ("exat" in opts && typeof opts.exat === "number") {
        command.push("exat", opts.exat);
      } else if ("pxat" in opts && typeof opts.pxat === "number") {
        command.push("pxat", opts.pxat);
      } else if ("persist" in opts && opts.persist) {
        command.push("persist");
      }
    }
    super(command, cmdOpts);
  }
};
var GetRangeCommand = class extends Command {
  static {
    __name(this, "GetRangeCommand");
  }
  constructor(cmd, opts) {
    super(["getrange", ...cmd], opts);
  }
};
var GetSetCommand = class extends Command {
  static {
    __name(this, "GetSetCommand");
  }
  constructor(cmd, opts) {
    super(["getset", ...cmd], opts);
  }
};
var HDelCommand = class extends Command {
  static {
    __name(this, "HDelCommand");
  }
  constructor(cmd, opts) {
    super(["hdel", ...cmd], opts);
  }
};
var HExistsCommand = class extends Command {
  static {
    __name(this, "HExistsCommand");
  }
  constructor(cmd, opts) {
    super(["hexists", ...cmd], opts);
  }
};
var HExpireCommand = class extends Command {
  static {
    __name(this, "HExpireCommand");
  }
  constructor(cmd, opts) {
    const [key, fields, seconds, option] = cmd;
    const fieldArray = Array.isArray(fields) ? fields : [fields];
    super(
      [
        "hexpire",
        key,
        seconds,
        ...option ? [option] : [],
        "FIELDS",
        fieldArray.length,
        ...fieldArray
      ],
      opts
    );
  }
};
var HExpireAtCommand = class extends Command {
  static {
    __name(this, "HExpireAtCommand");
  }
  constructor(cmd, opts) {
    const [key, fields, timestamp, option] = cmd;
    const fieldArray = Array.isArray(fields) ? fields : [fields];
    super(
      [
        "hexpireat",
        key,
        timestamp,
        ...option ? [option] : [],
        "FIELDS",
        fieldArray.length,
        ...fieldArray
      ],
      opts
    );
  }
};
var HExpireTimeCommand = class extends Command {
  static {
    __name(this, "HExpireTimeCommand");
  }
  constructor(cmd, opts) {
    const [key, fields] = cmd;
    const fieldArray = Array.isArray(fields) ? fields : [fields];
    super(["hexpiretime", key, "FIELDS", fieldArray.length, ...fieldArray], opts);
  }
};
var HPersistCommand = class extends Command {
  static {
    __name(this, "HPersistCommand");
  }
  constructor(cmd, opts) {
    const [key, fields] = cmd;
    const fieldArray = Array.isArray(fields) ? fields : [fields];
    super(["hpersist", key, "FIELDS", fieldArray.length, ...fieldArray], opts);
  }
};
var HPExpireCommand = class extends Command {
  static {
    __name(this, "HPExpireCommand");
  }
  constructor(cmd, opts) {
    const [key, fields, milliseconds, option] = cmd;
    const fieldArray = Array.isArray(fields) ? fields : [fields];
    super(
      [
        "hpexpire",
        key,
        milliseconds,
        ...option ? [option] : [],
        "FIELDS",
        fieldArray.length,
        ...fieldArray
      ],
      opts
    );
  }
};
var HPExpireAtCommand = class extends Command {
  static {
    __name(this, "HPExpireAtCommand");
  }
  constructor(cmd, opts) {
    const [key, fields, timestamp, option] = cmd;
    const fieldArray = Array.isArray(fields) ? fields : [fields];
    super(
      [
        "hpexpireat",
        key,
        timestamp,
        ...option ? [option] : [],
        "FIELDS",
        fieldArray.length,
        ...fieldArray
      ],
      opts
    );
  }
};
var HPExpireTimeCommand = class extends Command {
  static {
    __name(this, "HPExpireTimeCommand");
  }
  constructor(cmd, opts) {
    const [key, fields] = cmd;
    const fieldArray = Array.isArray(fields) ? fields : [fields];
    super(["hpexpiretime", key, "FIELDS", fieldArray.length, ...fieldArray], opts);
  }
};
var HPTtlCommand = class extends Command {
  static {
    __name(this, "HPTtlCommand");
  }
  constructor(cmd, opts) {
    const [key, fields] = cmd;
    const fieldArray = Array.isArray(fields) ? fields : [fields];
    super(["hpttl", key, "FIELDS", fieldArray.length, ...fieldArray], opts);
  }
};
var HGetCommand = class extends Command {
  static {
    __name(this, "HGetCommand");
  }
  constructor(cmd, opts) {
    super(["hget", ...cmd], opts);
  }
};
function deserialize4(result) {
  if (result.length === 0) {
    return null;
  }
  const obj = {};
  for (let i = 0; i < result.length; i += 2) {
    const key = result[i];
    const value = result[i + 1];
    try {
      const valueIsNumberAndNotSafeInteger = !Number.isNaN(Number(value)) && !Number.isSafeInteger(Number(value));
      obj[key] = valueIsNumberAndNotSafeInteger ? value : JSON.parse(value);
    } catch {
      obj[key] = value;
    }
  }
  return obj;
}
__name(deserialize4, "deserialize4");
var HGetAllCommand = class extends Command {
  static {
    __name(this, "HGetAllCommand");
  }
  constructor(cmd, opts) {
    super(["hgetall", ...cmd], {
      deserialize: /* @__PURE__ */ __name((result) => deserialize4(result), "deserialize"),
      ...opts
    });
  }
};
function deserialize5(fields, result) {
  if (result.every((field) => field === null)) {
    return null;
  }
  const obj = {};
  for (const [i, field] of fields.entries()) {
    try {
      obj[field] = JSON.parse(result[i]);
    } catch {
      obj[field] = result[i];
    }
  }
  return obj;
}
__name(deserialize5, "deserialize5");
var HMGetCommand = class extends Command {
  static {
    __name(this, "HMGetCommand");
  }
  constructor([key, ...fields], opts) {
    super(["hmget", key, ...fields], {
      deserialize: /* @__PURE__ */ __name((result) => deserialize5(fields, result), "deserialize"),
      ...opts
    });
  }
};
var HGetDelCommand = class extends Command {
  static {
    __name(this, "HGetDelCommand");
  }
  constructor([key, ...fields], opts) {
    super(["hgetdel", key, "FIELDS", fields.length, ...fields], {
      deserialize: /* @__PURE__ */ __name((result) => deserialize5(fields.map(String), result), "deserialize"),
      ...opts
    });
  }
};
var HGetExCommand = class extends Command {
  static {
    __name(this, "HGetExCommand");
  }
  constructor([key, opts, ...fields], cmdOpts) {
    const command = ["hgetex", key];
    if ("ex" in opts && typeof opts.ex === "number") {
      command.push("EX", opts.ex);
    } else if ("px" in opts && typeof opts.px === "number") {
      command.push("PX", opts.px);
    } else if ("exat" in opts && typeof opts.exat === "number") {
      command.push("EXAT", opts.exat);
    } else if ("pxat" in opts && typeof opts.pxat === "number") {
      command.push("PXAT", opts.pxat);
    } else if ("persist" in opts && opts.persist) {
      command.push("PERSIST");
    }
    command.push("FIELDS", fields.length, ...fields);
    super(command, {
      deserialize: /* @__PURE__ */ __name((result) => deserialize5(fields.map(String), result), "deserialize"),
      ...cmdOpts
    });
  }
};
var HIncrByCommand = class extends Command {
  static {
    __name(this, "HIncrByCommand");
  }
  constructor(cmd, opts) {
    super(["hincrby", ...cmd], opts);
  }
};
var HIncrByFloatCommand = class extends Command {
  static {
    __name(this, "HIncrByFloatCommand");
  }
  constructor(cmd, opts) {
    super(["hincrbyfloat", ...cmd], opts);
  }
};
var HKeysCommand = class extends Command {
  static {
    __name(this, "HKeysCommand");
  }
  constructor([key], opts) {
    super(["hkeys", key], opts);
  }
};
var HLenCommand = class extends Command {
  static {
    __name(this, "HLenCommand");
  }
  constructor(cmd, opts) {
    super(["hlen", ...cmd], opts);
  }
};
var HMSetCommand = class extends Command {
  static {
    __name(this, "HMSetCommand");
  }
  constructor([key, kv], opts) {
    super(["hmset", key, ...Object.entries(kv).flatMap(([field, value]) => [field, value])], opts);
  }
};
var HScanCommand = class extends Command {
  static {
    __name(this, "HScanCommand");
  }
  constructor([key, cursor, cmdOpts], opts) {
    const command = ["hscan", key, cursor];
    if (cmdOpts?.match) {
      command.push("match", cmdOpts.match);
    }
    if (typeof cmdOpts?.count === "number") {
      command.push("count", cmdOpts.count);
    }
    super(command, {
      deserialize: deserializeScanResponse,
      ...opts
    });
  }
};
var HSetCommand = class extends Command {
  static {
    __name(this, "HSetCommand");
  }
  constructor([key, kv], opts) {
    super(["hset", key, ...Object.entries(kv).flatMap(([field, value]) => [field, value])], opts);
  }
};
var HSetExCommand = class extends Command {
  static {
    __name(this, "HSetExCommand");
  }
  constructor([key, opts, kv], cmdOpts) {
    const command = ["hsetex", key];
    if (opts.conditional) {
      command.push(opts.conditional.toUpperCase());
    }
    if (opts.expiration) {
      if ("ex" in opts.expiration && typeof opts.expiration.ex === "number") {
        command.push("EX", opts.expiration.ex);
      } else if ("px" in opts.expiration && typeof opts.expiration.px === "number") {
        command.push("PX", opts.expiration.px);
      } else if ("exat" in opts.expiration && typeof opts.expiration.exat === "number") {
        command.push("EXAT", opts.expiration.exat);
      } else if ("pxat" in opts.expiration && typeof opts.expiration.pxat === "number") {
        command.push("PXAT", opts.expiration.pxat);
      } else if ("keepttl" in opts.expiration && opts.expiration.keepttl) {
        command.push("KEEPTTL");
      }
    }
    const entries = Object.entries(kv);
    command.push("FIELDS", entries.length);
    for (const [field, value] of entries) {
      command.push(field, value);
    }
    super(command, cmdOpts);
  }
};
var HSetNXCommand = class extends Command {
  static {
    __name(this, "HSetNXCommand");
  }
  constructor(cmd, opts) {
    super(["hsetnx", ...cmd], opts);
  }
};
var HStrLenCommand = class extends Command {
  static {
    __name(this, "HStrLenCommand");
  }
  constructor(cmd, opts) {
    super(["hstrlen", ...cmd], opts);
  }
};
var HTtlCommand = class extends Command {
  static {
    __name(this, "HTtlCommand");
  }
  constructor(cmd, opts) {
    const [key, fields] = cmd;
    const fieldArray = Array.isArray(fields) ? fields : [fields];
    super(["httl", key, "FIELDS", fieldArray.length, ...fieldArray], opts);
  }
};
var HValsCommand = class extends Command {
  static {
    __name(this, "HValsCommand");
  }
  constructor(cmd, opts) {
    super(["hvals", ...cmd], opts);
  }
};
var IncrCommand = class extends Command {
  static {
    __name(this, "IncrCommand");
  }
  constructor(cmd, opts) {
    super(["incr", ...cmd], opts);
  }
};
var IncrByCommand = class extends Command {
  static {
    __name(this, "IncrByCommand");
  }
  constructor(cmd, opts) {
    super(["incrby", ...cmd], opts);
  }
};
var IncrByFloatCommand = class extends Command {
  static {
    __name(this, "IncrByFloatCommand");
  }
  constructor(cmd, opts) {
    super(["incrbyfloat", ...cmd], opts);
  }
};
var JsonArrAppendCommand = class extends Command {
  static {
    __name(this, "JsonArrAppendCommand");
  }
  constructor(cmd, opts) {
    super(["JSON.ARRAPPEND", ...cmd], opts);
  }
};
var JsonArrIndexCommand = class extends Command {
  static {
    __name(this, "JsonArrIndexCommand");
  }
  constructor(cmd, opts) {
    super(["JSON.ARRINDEX", ...cmd], opts);
  }
};
var JsonArrInsertCommand = class extends Command {
  static {
    __name(this, "JsonArrInsertCommand");
  }
  constructor(cmd, opts) {
    super(["JSON.ARRINSERT", ...cmd], opts);
  }
};
var JsonArrLenCommand = class extends Command {
  static {
    __name(this, "JsonArrLenCommand");
  }
  constructor(cmd, opts) {
    super(["JSON.ARRLEN", cmd[0], cmd[1] ?? "$"], opts);
  }
};
var JsonArrPopCommand = class extends Command {
  static {
    __name(this, "JsonArrPopCommand");
  }
  constructor(cmd, opts) {
    super(["JSON.ARRPOP", ...cmd], opts);
  }
};
var JsonArrTrimCommand = class extends Command {
  static {
    __name(this, "JsonArrTrimCommand");
  }
  constructor(cmd, opts) {
    const path = cmd[1] ?? "$";
    const start = cmd[2] ?? 0;
    const stop = cmd[3] ?? 0;
    super(["JSON.ARRTRIM", cmd[0], path, start, stop], opts);
  }
};
var JsonClearCommand = class extends Command {
  static {
    __name(this, "JsonClearCommand");
  }
  constructor(cmd, opts) {
    super(["JSON.CLEAR", ...cmd], opts);
  }
};
var JsonDelCommand = class extends Command {
  static {
    __name(this, "JsonDelCommand");
  }
  constructor(cmd, opts) {
    super(["JSON.DEL", ...cmd], opts);
  }
};
var JsonForgetCommand = class extends Command {
  static {
    __name(this, "JsonForgetCommand");
  }
  constructor(cmd, opts) {
    super(["JSON.FORGET", ...cmd], opts);
  }
};
var JsonGetCommand = class extends Command {
  static {
    __name(this, "JsonGetCommand");
  }
  constructor(cmd, opts) {
    const command = ["JSON.GET"];
    if (typeof cmd[1] === "string") {
      command.push(...cmd);
    } else {
      command.push(cmd[0]);
      if (cmd[1]) {
        if (cmd[1].indent) {
          command.push("INDENT", cmd[1].indent);
        }
        if (cmd[1].newline) {
          command.push("NEWLINE", cmd[1].newline);
        }
        if (cmd[1].space) {
          command.push("SPACE", cmd[1].space);
        }
      }
      command.push(...cmd.slice(2));
    }
    super(command, opts);
  }
};
var JsonMergeCommand = class extends Command {
  static {
    __name(this, "JsonMergeCommand");
  }
  constructor(cmd, opts) {
    const command = ["JSON.MERGE", ...cmd];
    super(command, opts);
  }
};
var JsonMGetCommand = class extends Command {
  static {
    __name(this, "JsonMGetCommand");
  }
  constructor(cmd, opts) {
    super(["JSON.MGET", ...cmd[0], cmd[1]], opts);
  }
};
var JsonMSetCommand = class extends Command {
  static {
    __name(this, "JsonMSetCommand");
  }
  constructor(cmd, opts) {
    const command = ["JSON.MSET"];
    for (const c of cmd) {
      command.push(c.key, c.path, c.value);
    }
    super(command, opts);
  }
};
var JsonNumIncrByCommand = class extends Command {
  static {
    __name(this, "JsonNumIncrByCommand");
  }
  constructor(cmd, opts) {
    super(["JSON.NUMINCRBY", ...cmd], opts);
  }
};
var JsonNumMultByCommand = class extends Command {
  static {
    __name(this, "JsonNumMultByCommand");
  }
  constructor(cmd, opts) {
    super(["JSON.NUMMULTBY", ...cmd], opts);
  }
};
var JsonObjKeysCommand = class extends Command {
  static {
    __name(this, "JsonObjKeysCommand");
  }
  constructor(cmd, opts) {
    super(["JSON.OBJKEYS", ...cmd], opts);
  }
};
var JsonObjLenCommand = class extends Command {
  static {
    __name(this, "JsonObjLenCommand");
  }
  constructor(cmd, opts) {
    super(["JSON.OBJLEN", ...cmd], opts);
  }
};
var JsonRespCommand = class extends Command {
  static {
    __name(this, "JsonRespCommand");
  }
  constructor(cmd, opts) {
    super(["JSON.RESP", ...cmd], opts);
  }
};
var JsonSetCommand = class extends Command {
  static {
    __name(this, "JsonSetCommand");
  }
  constructor(cmd, opts) {
    const command = ["JSON.SET", cmd[0], cmd[1], cmd[2]];
    if (cmd[3]) {
      if (cmd[3].nx) {
        command.push("NX");
      } else if (cmd[3].xx) {
        command.push("XX");
      }
    }
    super(command, opts);
  }
};
var JsonStrAppendCommand = class extends Command {
  static {
    __name(this, "JsonStrAppendCommand");
  }
  constructor(cmd, opts) {
    super(["JSON.STRAPPEND", ...cmd], opts);
  }
};
var JsonStrLenCommand = class extends Command {
  static {
    __name(this, "JsonStrLenCommand");
  }
  constructor(cmd, opts) {
    super(["JSON.STRLEN", ...cmd], opts);
  }
};
var JsonToggleCommand = class extends Command {
  static {
    __name(this, "JsonToggleCommand");
  }
  constructor(cmd, opts) {
    super(["JSON.TOGGLE", ...cmd], opts);
  }
};
var JsonTypeCommand = class extends Command {
  static {
    __name(this, "JsonTypeCommand");
  }
  constructor(cmd, opts) {
    super(["JSON.TYPE", ...cmd], opts);
  }
};
var KeysCommand = class extends Command {
  static {
    __name(this, "KeysCommand");
  }
  constructor(cmd, opts) {
    super(["keys", ...cmd], opts);
  }
};
var LIndexCommand = class extends Command {
  static {
    __name(this, "LIndexCommand");
  }
  constructor(cmd, opts) {
    super(["lindex", ...cmd], opts);
  }
};
var LInsertCommand = class extends Command {
  static {
    __name(this, "LInsertCommand");
  }
  constructor(cmd, opts) {
    super(["linsert", ...cmd], opts);
  }
};
var LLenCommand = class extends Command {
  static {
    __name(this, "LLenCommand");
  }
  constructor(cmd, opts) {
    super(["llen", ...cmd], opts);
  }
};
var LMoveCommand = class extends Command {
  static {
    __name(this, "LMoveCommand");
  }
  constructor(cmd, opts) {
    super(["lmove", ...cmd], opts);
  }
};
var LmPopCommand = class extends Command {
  static {
    __name(this, "LmPopCommand");
  }
  constructor(cmd, opts) {
    const [numkeys, keys, direction, count3] = cmd;
    super(["LMPOP", numkeys, ...keys, direction, ...count3 ? ["COUNT", count3] : []], opts);
  }
};
var LPopCommand = class extends Command {
  static {
    __name(this, "LPopCommand");
  }
  constructor(cmd, opts) {
    super(["lpop", ...cmd], opts);
  }
};
var LPosCommand = class extends Command {
  static {
    __name(this, "LPosCommand");
  }
  constructor(cmd, opts) {
    const args = ["lpos", cmd[0], cmd[1]];
    if (typeof cmd[2]?.rank === "number") {
      args.push("rank", cmd[2].rank);
    }
    if (typeof cmd[2]?.count === "number") {
      args.push("count", cmd[2].count);
    }
    if (typeof cmd[2]?.maxLen === "number") {
      args.push("maxLen", cmd[2].maxLen);
    }
    super(args, opts);
  }
};
var LPushCommand = class extends Command {
  static {
    __name(this, "LPushCommand");
  }
  constructor(cmd, opts) {
    super(["lpush", ...cmd], opts);
  }
};
var LPushXCommand = class extends Command {
  static {
    __name(this, "LPushXCommand");
  }
  constructor(cmd, opts) {
    super(["lpushx", ...cmd], opts);
  }
};
var LRangeCommand = class extends Command {
  static {
    __name(this, "LRangeCommand");
  }
  constructor(cmd, opts) {
    super(["lrange", ...cmd], opts);
  }
};
var LRemCommand = class extends Command {
  static {
    __name(this, "LRemCommand");
  }
  constructor(cmd, opts) {
    super(["lrem", ...cmd], opts);
  }
};
var LSetCommand = class extends Command {
  static {
    __name(this, "LSetCommand");
  }
  constructor(cmd, opts) {
    super(["lset", ...cmd], opts);
  }
};
var LTrimCommand = class extends Command {
  static {
    __name(this, "LTrimCommand");
  }
  constructor(cmd, opts) {
    super(["ltrim", ...cmd], opts);
  }
};
var MGetCommand = class extends Command {
  static {
    __name(this, "MGetCommand");
  }
  constructor(cmd, opts) {
    const keys = Array.isArray(cmd[0]) ? cmd[0] : cmd;
    super(["mget", ...keys], opts);
  }
};
var MSetCommand = class extends Command {
  static {
    __name(this, "MSetCommand");
  }
  constructor([kv], opts) {
    super(["mset", ...Object.entries(kv).flatMap(([key, value]) => [key, value])], opts);
  }
};
var MSetNXCommand = class extends Command {
  static {
    __name(this, "MSetNXCommand");
  }
  constructor([kv], opts) {
    super(["msetnx", ...Object.entries(kv).flat()], opts);
  }
};
var PersistCommand = class extends Command {
  static {
    __name(this, "PersistCommand");
  }
  constructor(cmd, opts) {
    super(["persist", ...cmd], opts);
  }
};
var PExpireCommand = class extends Command {
  static {
    __name(this, "PExpireCommand");
  }
  constructor(cmd, opts) {
    super(["pexpire", ...cmd], opts);
  }
};
var PExpireAtCommand = class extends Command {
  static {
    __name(this, "PExpireAtCommand");
  }
  constructor(cmd, opts) {
    super(["pexpireat", ...cmd], opts);
  }
};
var PfAddCommand = class extends Command {
  static {
    __name(this, "PfAddCommand");
  }
  constructor(cmd, opts) {
    super(["pfadd", ...cmd], opts);
  }
};
var PfCountCommand = class extends Command {
  static {
    __name(this, "PfCountCommand");
  }
  constructor(cmd, opts) {
    super(["pfcount", ...cmd], opts);
  }
};
var PfMergeCommand = class extends Command {
  static {
    __name(this, "PfMergeCommand");
  }
  constructor(cmd, opts) {
    super(["pfmerge", ...cmd], opts);
  }
};
var PingCommand = class extends Command {
  static {
    __name(this, "PingCommand");
  }
  constructor(cmd, opts) {
    const command = ["ping"];
    if (cmd?.[0] !== void 0) {
      command.push(cmd[0]);
    }
    super(command, opts);
  }
};
var PSetEXCommand = class extends Command {
  static {
    __name(this, "PSetEXCommand");
  }
  constructor(cmd, opts) {
    super(["psetex", ...cmd], opts);
  }
};
var PTtlCommand = class extends Command {
  static {
    __name(this, "PTtlCommand");
  }
  constructor(cmd, opts) {
    super(["pttl", ...cmd], opts);
  }
};
var PublishCommand = class extends Command {
  static {
    __name(this, "PublishCommand");
  }
  constructor(cmd, opts) {
    super(["publish", ...cmd], opts);
  }
};
var RandomKeyCommand = class extends Command {
  static {
    __name(this, "RandomKeyCommand");
  }
  constructor(opts) {
    super(["randomkey"], opts);
  }
};
var RenameCommand = class extends Command {
  static {
    __name(this, "RenameCommand");
  }
  constructor(cmd, opts) {
    super(["rename", ...cmd], opts);
  }
};
var RenameNXCommand = class extends Command {
  static {
    __name(this, "RenameNXCommand");
  }
  constructor(cmd, opts) {
    super(["renamenx", ...cmd], opts);
  }
};
var RPopCommand = class extends Command {
  static {
    __name(this, "RPopCommand");
  }
  constructor(cmd, opts) {
    super(["rpop", ...cmd], opts);
  }
};
var RPushCommand = class extends Command {
  static {
    __name(this, "RPushCommand");
  }
  constructor(cmd, opts) {
    super(["rpush", ...cmd], opts);
  }
};
var RPushXCommand = class extends Command {
  static {
    __name(this, "RPushXCommand");
  }
  constructor(cmd, opts) {
    super(["rpushx", ...cmd], opts);
  }
};
var SAddCommand = class extends Command {
  static {
    __name(this, "SAddCommand");
  }
  constructor(cmd, opts) {
    super(["sadd", ...cmd], opts);
  }
};
var ScanCommand = class extends Command {
  static {
    __name(this, "ScanCommand");
  }
  constructor([cursor, opts], cmdOpts) {
    const command = ["scan", cursor];
    if (opts?.match) {
      command.push("match", opts.match);
    }
    if (typeof opts?.count === "number") {
      command.push("count", opts.count);
    }
    if (opts && "withType" in opts && opts.withType === true) {
      command.push("withtype");
    } else if (opts && "type" in opts && opts.type && opts.type.length > 0) {
      command.push("type", opts.type);
    }
    super(command, {
      // @ts-expect-error ignore types here
      deserialize: opts?.withType ? deserializeScanWithTypesResponse : deserializeScanResponse,
      ...cmdOpts
    });
  }
};
var SCardCommand = class extends Command {
  static {
    __name(this, "SCardCommand");
  }
  constructor(cmd, opts) {
    super(["scard", ...cmd], opts);
  }
};
var ScriptExistsCommand = class extends Command {
  static {
    __name(this, "ScriptExistsCommand");
  }
  constructor(hashes, opts) {
    super(["script", "exists", ...hashes], {
      deserialize: /* @__PURE__ */ __name((result) => result, "deserialize"),
      ...opts
    });
  }
};
var ScriptFlushCommand = class extends Command {
  static {
    __name(this, "ScriptFlushCommand");
  }
  constructor([opts], cmdOpts) {
    const cmd = ["script", "flush"];
    if (opts?.sync) {
      cmd.push("sync");
    } else if (opts?.async) {
      cmd.push("async");
    }
    super(cmd, cmdOpts);
  }
};
var ScriptLoadCommand = class extends Command {
  static {
    __name(this, "ScriptLoadCommand");
  }
  constructor(args, opts) {
    super(["script", "load", ...args], opts);
  }
};
var SDiffCommand = class extends Command {
  static {
    __name(this, "SDiffCommand");
  }
  constructor(cmd, opts) {
    super(["sdiff", ...cmd], opts);
  }
};
var SDiffStoreCommand = class extends Command {
  static {
    __name(this, "SDiffStoreCommand");
  }
  constructor(cmd, opts) {
    super(["sdiffstore", ...cmd], opts);
  }
};
var SetCommand = class extends Command {
  static {
    __name(this, "SetCommand");
  }
  constructor([key, value, opts], cmdOpts) {
    const command = ["set", key, value];
    if (opts) {
      if ("nx" in opts && opts.nx) {
        command.push("nx");
      } else if ("xx" in opts && opts.xx) {
        command.push("xx");
      }
      if ("get" in opts && opts.get) {
        command.push("get");
      }
      if ("ex" in opts && typeof opts.ex === "number") {
        command.push("ex", opts.ex);
      } else if ("px" in opts && typeof opts.px === "number") {
        command.push("px", opts.px);
      } else if ("exat" in opts && typeof opts.exat === "number") {
        command.push("exat", opts.exat);
      } else if ("pxat" in opts && typeof opts.pxat === "number") {
        command.push("pxat", opts.pxat);
      } else if ("keepTtl" in opts && opts.keepTtl) {
        command.push("keepTtl");
      }
    }
    super(command, cmdOpts);
  }
};
var SetBitCommand = class extends Command {
  static {
    __name(this, "SetBitCommand");
  }
  constructor(cmd, opts) {
    super(["setbit", ...cmd], opts);
  }
};
var SetExCommand = class extends Command {
  static {
    __name(this, "SetExCommand");
  }
  constructor(cmd, opts) {
    super(["setex", ...cmd], opts);
  }
};
var SetNxCommand = class extends Command {
  static {
    __name(this, "SetNxCommand");
  }
  constructor(cmd, opts) {
    super(["setnx", ...cmd], opts);
  }
};
var SetRangeCommand = class extends Command {
  static {
    __name(this, "SetRangeCommand");
  }
  constructor(cmd, opts) {
    super(["setrange", ...cmd], opts);
  }
};
var SInterCommand = class extends Command {
  static {
    __name(this, "SInterCommand");
  }
  constructor(cmd, opts) {
    super(["sinter", ...cmd], opts);
  }
};
var SInterCardCommand = class extends Command {
  static {
    __name(this, "SInterCardCommand");
  }
  constructor(cmd, cmdOpts) {
    const [keys, opts] = cmd;
    const command = ["sintercard", keys.length, ...keys];
    if (opts?.limit !== void 0) {
      command.push("LIMIT", opts.limit);
    }
    super(command, cmdOpts);
  }
};
var SInterStoreCommand = class extends Command {
  static {
    __name(this, "SInterStoreCommand");
  }
  constructor(cmd, opts) {
    super(["sinterstore", ...cmd], opts);
  }
};
var SIsMemberCommand = class extends Command {
  static {
    __name(this, "SIsMemberCommand");
  }
  constructor(cmd, opts) {
    super(["sismember", ...cmd], opts);
  }
};
var SMembersCommand = class extends Command {
  static {
    __name(this, "SMembersCommand");
  }
  constructor(cmd, opts) {
    super(["smembers", ...cmd], opts);
  }
};
var SMIsMemberCommand = class extends Command {
  static {
    __name(this, "SMIsMemberCommand");
  }
  constructor(cmd, opts) {
    super(["smismember", cmd[0], ...cmd[1]], opts);
  }
};
var SMoveCommand = class extends Command {
  static {
    __name(this, "SMoveCommand");
  }
  constructor(cmd, opts) {
    super(["smove", ...cmd], opts);
  }
};
var SPopCommand = class extends Command {
  static {
    __name(this, "SPopCommand");
  }
  constructor([key, count3], opts) {
    const command = ["spop", key];
    if (typeof count3 === "number") {
      command.push(count3);
    }
    super(command, opts);
  }
};
var SRandMemberCommand = class extends Command {
  static {
    __name(this, "SRandMemberCommand");
  }
  constructor([key, count3], opts) {
    const command = ["srandmember", key];
    if (typeof count3 === "number") {
      command.push(count3);
    }
    super(command, opts);
  }
};
var SRemCommand = class extends Command {
  static {
    __name(this, "SRemCommand");
  }
  constructor(cmd, opts) {
    super(["srem", ...cmd], opts);
  }
};
var SScanCommand = class extends Command {
  static {
    __name(this, "SScanCommand");
  }
  constructor([key, cursor, opts], cmdOpts) {
    const command = ["sscan", key, cursor];
    if (opts?.match) {
      command.push("match", opts.match);
    }
    if (typeof opts?.count === "number") {
      command.push("count", opts.count);
    }
    super(command, {
      deserialize: deserializeScanResponse,
      ...cmdOpts
    });
  }
};
var StrLenCommand = class extends Command {
  static {
    __name(this, "StrLenCommand");
  }
  constructor(cmd, opts) {
    super(["strlen", ...cmd], opts);
  }
};
var SUnionCommand = class extends Command {
  static {
    __name(this, "SUnionCommand");
  }
  constructor(cmd, opts) {
    super(["sunion", ...cmd], opts);
  }
};
var SUnionStoreCommand = class extends Command {
  static {
    __name(this, "SUnionStoreCommand");
  }
  constructor(cmd, opts) {
    super(["sunionstore", ...cmd], opts);
  }
};
var TimeCommand = class extends Command {
  static {
    __name(this, "TimeCommand");
  }
  constructor(opts) {
    super(["time"], opts);
  }
};
var TouchCommand = class extends Command {
  static {
    __name(this, "TouchCommand");
  }
  constructor(cmd, opts) {
    super(["touch", ...cmd], opts);
  }
};
var TtlCommand = class extends Command {
  static {
    __name(this, "TtlCommand");
  }
  constructor(cmd, opts) {
    super(["ttl", ...cmd], opts);
  }
};
var TypeCommand = class extends Command {
  static {
    __name(this, "TypeCommand");
  }
  constructor(cmd, opts) {
    super(["type", ...cmd], opts);
  }
};
var UnlinkCommand = class extends Command {
  static {
    __name(this, "UnlinkCommand");
  }
  constructor(cmd, opts) {
    super(["unlink", ...cmd], opts);
  }
};
var XAckCommand = class extends Command {
  static {
    __name(this, "XAckCommand");
  }
  constructor([key, group3, id], opts) {
    const ids = Array.isArray(id) ? [...id] : [id];
    super(["XACK", key, group3, ...ids], opts);
  }
};
var XAckDelCommand = class extends Command {
  static {
    __name(this, "XAckDelCommand");
  }
  constructor([key, group3, opts, ...ids], cmdOpts) {
    const command = ["XACKDEL", key, group3];
    command.push(opts.toUpperCase());
    command.push("IDS", ids.length, ...ids);
    super(command, cmdOpts);
  }
};
var XAddCommand = class extends Command {
  static {
    __name(this, "XAddCommand");
  }
  constructor([key, id, entries, opts], commandOptions) {
    const command = ["XADD", key];
    if (opts) {
      if (opts.nomkStream) {
        command.push("NOMKSTREAM");
      }
      if (opts.trim) {
        command.push(opts.trim.type, opts.trim.comparison, opts.trim.threshold);
        if (opts.trim.limit !== void 0) {
          command.push("LIMIT", opts.trim.limit);
        }
      }
    }
    command.push(id);
    for (const [k, v] of Object.entries(entries)) {
      command.push(k, v);
    }
    super(command, commandOptions);
  }
};
var XAutoClaim = class extends Command {
  static {
    __name(this, "XAutoClaim");
  }
  constructor([key, group3, consumer, minIdleTime, start, options], opts) {
    const commands = [];
    if (options?.count) {
      commands.push("COUNT", options.count);
    }
    if (options?.justId) {
      commands.push("JUSTID");
    }
    super(["XAUTOCLAIM", key, group3, consumer, minIdleTime, start, ...commands], opts);
  }
};
var XClaimCommand = class extends Command {
  static {
    __name(this, "XClaimCommand");
  }
  constructor([key, group3, consumer, minIdleTime, id, options], opts) {
    const ids = Array.isArray(id) ? [...id] : [id];
    const commands = [];
    if (options?.idleMS) {
      commands.push("IDLE", options.idleMS);
    }
    if (options?.idleMS) {
      commands.push("TIME", options.timeMS);
    }
    if (options?.retryCount) {
      commands.push("RETRYCOUNT", options.retryCount);
    }
    if (options?.force) {
      commands.push("FORCE");
    }
    if (options?.justId) {
      commands.push("JUSTID");
    }
    if (options?.lastId) {
      commands.push("LASTID", options.lastId);
    }
    super(["XCLAIM", key, group3, consumer, minIdleTime, ...ids, ...commands], opts);
  }
};
var XDelCommand = class extends Command {
  static {
    __name(this, "XDelCommand");
  }
  constructor([key, ids], opts) {
    const cmds = Array.isArray(ids) ? [...ids] : [ids];
    super(["XDEL", key, ...cmds], opts);
  }
};
var XDelExCommand = class extends Command {
  static {
    __name(this, "XDelExCommand");
  }
  constructor([key, opts, ...ids], cmdOpts) {
    const command = ["XDELEX", key];
    if (opts) {
      command.push(opts.toUpperCase());
    }
    command.push("IDS", ids.length, ...ids);
    super(command, cmdOpts);
  }
};
var XGroupCommand = class extends Command {
  static {
    __name(this, "XGroupCommand");
  }
  constructor([key, opts], commandOptions) {
    const command = ["XGROUP"];
    switch (opts.type) {
      case "CREATE": {
        command.push("CREATE", key, opts.group, opts.id);
        if (opts.options) {
          if (opts.options.MKSTREAM) {
            command.push("MKSTREAM");
          }
          if (opts.options.ENTRIESREAD !== void 0) {
            command.push("ENTRIESREAD", opts.options.ENTRIESREAD.toString());
          }
        }
        break;
      }
      case "CREATECONSUMER": {
        command.push("CREATECONSUMER", key, opts.group, opts.consumer);
        break;
      }
      case "DELCONSUMER": {
        command.push("DELCONSUMER", key, opts.group, opts.consumer);
        break;
      }
      case "DESTROY": {
        command.push("DESTROY", key, opts.group);
        break;
      }
      case "SETID": {
        command.push("SETID", key, opts.group, opts.id);
        if (opts.options?.ENTRIESREAD !== void 0) {
          command.push("ENTRIESREAD", opts.options.ENTRIESREAD.toString());
        }
        break;
      }
      default: {
        throw new Error("Invalid XGROUP");
      }
    }
    super(command, commandOptions);
  }
};
var XInfoCommand = class extends Command {
  static {
    __name(this, "XInfoCommand");
  }
  constructor([key, options], opts) {
    const cmds = [];
    if (options.type === "CONSUMERS") {
      cmds.push("CONSUMERS", key, options.group);
    } else {
      cmds.push("GROUPS", key);
    }
    super(["XINFO", ...cmds], opts);
  }
};
var XLenCommand = class extends Command {
  static {
    __name(this, "XLenCommand");
  }
  constructor(cmd, opts) {
    super(["XLEN", ...cmd], opts);
  }
};
var XPendingCommand = class extends Command {
  static {
    __name(this, "XPendingCommand");
  }
  constructor([key, group3, start, end, count3, options], opts) {
    const consumers = options?.consumer === void 0 ? [] : Array.isArray(options.consumer) ? [...options.consumer] : [options.consumer];
    super(
      [
        "XPENDING",
        key,
        group3,
        ...options?.idleTime ? ["IDLE", options.idleTime] : [],
        start,
        end,
        count3,
        ...consumers
      ],
      opts
    );
  }
};
function deserialize6(result) {
  const obj = {};
  for (const e of result) {
    for (let i = 0; i < e.length; i += 2) {
      const streamId = e[i];
      const entries = e[i + 1];
      if (!(streamId in obj)) {
        obj[streamId] = {};
      }
      for (let j = 0; j < entries.length; j += 2) {
        const field = entries[j];
        const value = entries[j + 1];
        try {
          obj[streamId][field] = JSON.parse(value);
        } catch {
          obj[streamId][field] = value;
        }
      }
    }
  }
  return obj;
}
__name(deserialize6, "deserialize6");
var XRangeCommand = class extends Command {
  static {
    __name(this, "XRangeCommand");
  }
  constructor([key, start, end, count3], opts) {
    const command = ["XRANGE", key, start, end];
    if (typeof count3 === "number") {
      command.push("COUNT", count3);
    }
    super(command, {
      deserialize: /* @__PURE__ */ __name((result) => deserialize6(result), "deserialize"),
      ...opts
    });
  }
};
var UNBALANCED_XREAD_ERR = "ERR Unbalanced XREAD list of streams: for each stream key an ID or '$' must be specified";
var XReadCommand = class extends Command {
  static {
    __name(this, "XReadCommand");
  }
  constructor([key, id, options], opts) {
    if (Array.isArray(key) && Array.isArray(id) && key.length !== id.length) {
      throw new Error(UNBALANCED_XREAD_ERR);
    }
    const commands = [];
    if (typeof options?.count === "number") {
      commands.push("COUNT", options.count);
    }
    if (typeof options?.blockMS === "number") {
      commands.push("BLOCK", options.blockMS);
    }
    commands.push(
      "STREAMS",
      ...Array.isArray(key) ? [...key] : [key],
      ...Array.isArray(id) ? [...id] : [id]
    );
    super(["XREAD", ...commands], opts);
  }
};
var UNBALANCED_XREADGROUP_ERR = "ERR Unbalanced XREADGROUP list of streams: for each stream key an ID or '$' must be specified";
var XReadGroupCommand = class extends Command {
  static {
    __name(this, "XReadGroupCommand");
  }
  constructor([group3, consumer, key, id, options], opts) {
    if (Array.isArray(key) && Array.isArray(id) && key.length !== id.length) {
      throw new Error(UNBALANCED_XREADGROUP_ERR);
    }
    const commands = [];
    if (typeof options?.count === "number") {
      commands.push("COUNT", options.count);
    }
    if (typeof options?.blockMS === "number") {
      commands.push("BLOCK", options.blockMS);
    }
    if (typeof options?.NOACK === "boolean" && options.NOACK) {
      commands.push("NOACK");
    }
    commands.push(
      "STREAMS",
      ...Array.isArray(key) ? [...key] : [key],
      ...Array.isArray(id) ? [...id] : [id]
    );
    super(["XREADGROUP", "GROUP", group3, consumer, ...commands], opts);
  }
};
var XRevRangeCommand = class extends Command {
  static {
    __name(this, "XRevRangeCommand");
  }
  constructor([key, end, start, count3], opts) {
    const command = ["XREVRANGE", key, end, start];
    if (typeof count3 === "number") {
      command.push("COUNT", count3);
    }
    super(command, {
      deserialize: /* @__PURE__ */ __name((result) => deserialize7(result), "deserialize"),
      ...opts
    });
  }
};
function deserialize7(result) {
  const obj = {};
  for (const e of result) {
    for (let i = 0; i < e.length; i += 2) {
      const streamId = e[i];
      const entries = e[i + 1];
      if (!(streamId in obj)) {
        obj[streamId] = {};
      }
      for (let j = 0; j < entries.length; j += 2) {
        const field = entries[j];
        const value = entries[j + 1];
        try {
          obj[streamId][field] = JSON.parse(value);
        } catch {
          obj[streamId][field] = value;
        }
      }
    }
  }
  return obj;
}
__name(deserialize7, "deserialize7");
var XTrimCommand = class extends Command {
  static {
    __name(this, "XTrimCommand");
  }
  constructor([key, options], opts) {
    const { limit, strategy, threshold, exactness = "~" } = options;
    super(["XTRIM", key, strategy, exactness, threshold, ...limit ? ["LIMIT", limit] : []], opts);
  }
};
var ZAddCommand = class extends Command {
  static {
    __name(this, "ZAddCommand");
  }
  constructor([key, arg1, ...arg2], opts) {
    const command = ["zadd", key];
    if ("nx" in arg1 && arg1.nx) {
      command.push("nx");
    } else if ("xx" in arg1 && arg1.xx) {
      command.push("xx");
    }
    if ("ch" in arg1 && arg1.ch) {
      command.push("ch");
    }
    if ("incr" in arg1 && arg1.incr) {
      command.push("incr");
    }
    if ("lt" in arg1 && arg1.lt) {
      command.push("lt");
    } else if ("gt" in arg1 && arg1.gt) {
      command.push("gt");
    }
    if ("score" in arg1 && "member" in arg1) {
      command.push(arg1.score, arg1.member);
    }
    command.push(...arg2.flatMap(({ score, member }) => [score, member]));
    super(command, opts);
  }
};
var ZCardCommand = class extends Command {
  static {
    __name(this, "ZCardCommand");
  }
  constructor(cmd, opts) {
    super(["zcard", ...cmd], opts);
  }
};
var ZCountCommand = class extends Command {
  static {
    __name(this, "ZCountCommand");
  }
  constructor(cmd, opts) {
    super(["zcount", ...cmd], opts);
  }
};
var ZIncrByCommand = class extends Command {
  static {
    __name(this, "ZIncrByCommand");
  }
  constructor(cmd, opts) {
    super(["zincrby", ...cmd], opts);
  }
};
var ZInterStoreCommand = class extends Command {
  static {
    __name(this, "ZInterStoreCommand");
  }
  constructor([destination, numKeys, keyOrKeys, opts], cmdOpts) {
    const command = ["zinterstore", destination, numKeys];
    if (Array.isArray(keyOrKeys)) {
      command.push(...keyOrKeys);
    } else {
      command.push(keyOrKeys);
    }
    if (opts) {
      if ("weights" in opts && opts.weights) {
        command.push("weights", ...opts.weights);
      } else if ("weight" in opts && typeof opts.weight === "number") {
        command.push("weights", opts.weight);
      }
      if ("aggregate" in opts) {
        command.push("aggregate", opts.aggregate);
      }
    }
    super(command, cmdOpts);
  }
};
var ZLexCountCommand = class extends Command {
  static {
    __name(this, "ZLexCountCommand");
  }
  constructor(cmd, opts) {
    super(["zlexcount", ...cmd], opts);
  }
};
var ZPopMaxCommand = class extends Command {
  static {
    __name(this, "ZPopMaxCommand");
  }
  constructor([key, count3], opts) {
    const command = ["zpopmax", key];
    if (typeof count3 === "number") {
      command.push(count3);
    }
    super(command, opts);
  }
};
var ZPopMinCommand = class extends Command {
  static {
    __name(this, "ZPopMinCommand");
  }
  constructor([key, count3], opts) {
    const command = ["zpopmin", key];
    if (typeof count3 === "number") {
      command.push(count3);
    }
    super(command, opts);
  }
};
var ZRangeCommand = class extends Command {
  static {
    __name(this, "ZRangeCommand");
  }
  constructor([key, min, max, opts], cmdOpts) {
    const command = ["zrange", key, min, max];
    if (opts?.byScore) {
      command.push("byscore");
    }
    if (opts?.byLex) {
      command.push("bylex");
    }
    if (opts?.rev) {
      command.push("rev");
    }
    if (opts?.count !== void 0 && opts.offset !== void 0) {
      command.push("limit", opts.offset, opts.count);
    }
    if (opts?.withScores) {
      command.push("withscores");
    }
    super(command, cmdOpts);
  }
};
var ZRankCommand = class extends Command {
  static {
    __name(this, "ZRankCommand");
  }
  constructor(cmd, opts) {
    super(["zrank", ...cmd], opts);
  }
};
var ZRemCommand = class extends Command {
  static {
    __name(this, "ZRemCommand");
  }
  constructor(cmd, opts) {
    super(["zrem", ...cmd], opts);
  }
};
var ZRemRangeByLexCommand = class extends Command {
  static {
    __name(this, "ZRemRangeByLexCommand");
  }
  constructor(cmd, opts) {
    super(["zremrangebylex", ...cmd], opts);
  }
};
var ZRemRangeByRankCommand = class extends Command {
  static {
    __name(this, "ZRemRangeByRankCommand");
  }
  constructor(cmd, opts) {
    super(["zremrangebyrank", ...cmd], opts);
  }
};
var ZRemRangeByScoreCommand = class extends Command {
  static {
    __name(this, "ZRemRangeByScoreCommand");
  }
  constructor(cmd, opts) {
    super(["zremrangebyscore", ...cmd], opts);
  }
};
var ZRevRankCommand = class extends Command {
  static {
    __name(this, "ZRevRankCommand");
  }
  constructor(cmd, opts) {
    super(["zrevrank", ...cmd], opts);
  }
};
var ZScanCommand = class extends Command {
  static {
    __name(this, "ZScanCommand");
  }
  constructor([key, cursor, opts], cmdOpts) {
    const command = ["zscan", key, cursor];
    if (opts?.match) {
      command.push("match", opts.match);
    }
    if (typeof opts?.count === "number") {
      command.push("count", opts.count);
    }
    super(command, {
      deserialize: deserializeScanResponse,
      ...cmdOpts
    });
  }
};
var ZScoreCommand = class extends Command {
  static {
    __name(this, "ZScoreCommand");
  }
  constructor(cmd, opts) {
    super(["zscore", ...cmd], opts);
  }
};
var ZUnionCommand = class extends Command {
  static {
    __name(this, "ZUnionCommand");
  }
  constructor([numKeys, keyOrKeys, opts], cmdOpts) {
    const command = ["zunion", numKeys];
    if (Array.isArray(keyOrKeys)) {
      command.push(...keyOrKeys);
    } else {
      command.push(keyOrKeys);
    }
    if (opts) {
      if ("weights" in opts && opts.weights) {
        command.push("weights", ...opts.weights);
      } else if ("weight" in opts && typeof opts.weight === "number") {
        command.push("weights", opts.weight);
      }
      if ("aggregate" in opts) {
        command.push("aggregate", opts.aggregate);
      }
      if (opts.withScores) {
        command.push("withscores");
      }
    }
    super(command, cmdOpts);
  }
};
var ZUnionStoreCommand = class extends Command {
  static {
    __name(this, "ZUnionStoreCommand");
  }
  constructor([destination, numKeys, keyOrKeys, opts], cmdOpts) {
    const command = ["zunionstore", destination, numKeys];
    if (Array.isArray(keyOrKeys)) {
      command.push(...keyOrKeys);
    } else {
      command.push(keyOrKeys);
    }
    if (opts) {
      if ("weights" in opts && opts.weights) {
        command.push("weights", ...opts.weights);
      } else if ("weight" in opts && typeof opts.weight === "number") {
        command.push("weights", opts.weight);
      }
      if ("aggregate" in opts) {
        command.push("aggregate", opts.aggregate);
      }
    }
    super(command, cmdOpts);
  }
};
var ZDiffStoreCommand = class extends Command {
  static {
    __name(this, "ZDiffStoreCommand");
  }
  constructor(cmd, opts) {
    super(["zdiffstore", ...cmd], opts);
  }
};
var ZMScoreCommand = class extends Command {
  static {
    __name(this, "ZMScoreCommand");
  }
  constructor(cmd, opts) {
    const [key, members] = cmd;
    super(["zmscore", key, ...members], opts);
  }
};
var Pipeline = class {
  static {
    __name(this, "Pipeline");
  }
  client;
  commands;
  commandOptions;
  multiExec;
  constructor(opts) {
    this.client = opts.client;
    this.commands = [];
    this.commandOptions = opts.commandOptions;
    this.multiExec = opts.multiExec ?? false;
    if (this.commandOptions?.latencyLogging) {
      const originalExec = this.exec.bind(this);
      this.exec = async (options) => {
        const start = performance.now();
        const result = await (options ? originalExec(options) : originalExec());
        const end = performance.now();
        const loggerResult = (end - start).toFixed(2);
        console.log(
          `Latency for \x1B[38;2;19;185;39m${this.multiExec ? ["MULTI-EXEC"] : ["PIPELINE"].toString().toUpperCase()}\x1B[0m: \x1B[38;2;0;255;255m${loggerResult} ms\x1B[0m`
        );
        return result;
      };
    }
  }
  exec = /* @__PURE__ */ __name(async (options) => {
    if (this.commands.length === 0) {
      throw new Error("Pipeline is empty");
    }
    const path = this.multiExec ? ["multi-exec"] : ["pipeline"];
    const res = await this.client.request({
      path,
      body: Object.values(this.commands).map((c) => c.command)
    });
    return options?.keepErrors ? res.map(({ error: error3, result }, i) => {
      return {
        error: error3,
        result: this.commands[i].deserialize(result)
      };
    }) : res.map(({ error: error3, result }, i) => {
      if (error3) {
        throw new UpstashError(
          `Command ${i + 1} [ ${this.commands[i].command[0]} ] failed: ${error3}`
        );
      }
      return this.commands[i].deserialize(result);
    });
  }, "exec");
  /**
   * Returns the length of pipeline before the execution
   */
  length() {
    return this.commands.length;
  }
  /**
   * Pushes a command into the pipeline and returns a chainable instance of the
   * pipeline
   */
  chain(command) {
    this.commands.push(command);
    return this;
  }
  /**
   * @see https://redis.io/commands/append
   */
  append = /* @__PURE__ */ __name((...args) => this.chain(new AppendCommand(args, this.commandOptions)), "append");
  /**
   * @see https://redis.io/commands/bitcount
   */
  bitcount = /* @__PURE__ */ __name((...args) => this.chain(new BitCountCommand(args, this.commandOptions)), "bitcount");
  /**
   * Returns an instance that can be used to execute `BITFIELD` commands on one key.
   *
   * @example
   * ```typescript
   * redis.set("mykey", 0);
   * const result = await redis.pipeline()
   *   .bitfield("mykey")
   *   .set("u4", 0, 16)
   *   .incr("u4", "#1", 1)
   *   .exec();
   * console.log(result); // [[0, 1]]
   * ```
   *
   * @see https://redis.io/commands/bitfield
   */
  bitfield = /* @__PURE__ */ __name((...args) => new BitFieldCommand(args, this.client, this.commandOptions, this.chain.bind(this)), "bitfield");
  /**
   * @see https://redis.io/commands/bitop
   */
  bitop = /* @__PURE__ */ __name((op, destinationKey, sourceKey, ...sourceKeys) => this.chain(
    new BitOpCommand([op, destinationKey, sourceKey, ...sourceKeys], this.commandOptions)
  ), "bitop");
  /**
   * @see https://redis.io/commands/bitpos
   */
  bitpos = /* @__PURE__ */ __name((...args) => this.chain(new BitPosCommand(args, this.commandOptions)), "bitpos");
  /**
   * @see https://redis.io/commands/client-setinfo
   */
  clientSetinfo = /* @__PURE__ */ __name((...args) => this.chain(new ClientSetInfoCommand(args, this.commandOptions)), "clientSetinfo");
  /**
   * @see https://redis.io/commands/copy
   */
  copy = /* @__PURE__ */ __name((...args) => this.chain(new CopyCommand(args, this.commandOptions)), "copy");
  /**
   * @see https://redis.io/commands/zdiffstore
   */
  zdiffstore = /* @__PURE__ */ __name((...args) => this.chain(new ZDiffStoreCommand(args, this.commandOptions)), "zdiffstore");
  /**
   * @see https://redis.io/commands/dbsize
   */
  dbsize = /* @__PURE__ */ __name(() => this.chain(new DBSizeCommand(this.commandOptions)), "dbsize");
  /**
   * @see https://redis.io/commands/decr
   */
  decr = /* @__PURE__ */ __name((...args) => this.chain(new DecrCommand(args, this.commandOptions)), "decr");
  /**
   * @see https://redis.io/commands/decrby
   */
  decrby = /* @__PURE__ */ __name((...args) => this.chain(new DecrByCommand(args, this.commandOptions)), "decrby");
  /**
   * @see https://redis.io/commands/del
   */
  del = /* @__PURE__ */ __name((...args) => this.chain(new DelCommand(args, this.commandOptions)), "del");
  /**
   * @see https://redis.io/commands/echo
   */
  echo = /* @__PURE__ */ __name((...args) => this.chain(new EchoCommand(args, this.commandOptions)), "echo");
  /**
   * @see https://redis.io/commands/eval_ro
   */
  evalRo = /* @__PURE__ */ __name((...args) => this.chain(new EvalROCommand(args, this.commandOptions)), "evalRo");
  /**
   * @see https://redis.io/commands/eval
   */
  eval = /* @__PURE__ */ __name((...args) => this.chain(new EvalCommand(args, this.commandOptions)), "eval");
  /**
   * @see https://redis.io/commands/evalsha_ro
   */
  evalshaRo = /* @__PURE__ */ __name((...args) => this.chain(new EvalshaROCommand(args, this.commandOptions)), "evalshaRo");
  /**
   * @see https://redis.io/commands/evalsha
   */
  evalsha = /* @__PURE__ */ __name((...args) => this.chain(new EvalshaCommand(args, this.commandOptions)), "evalsha");
  /**
   * @see https://redis.io/commands/exists
   */
  exists = /* @__PURE__ */ __name((...args) => this.chain(new ExistsCommand(args, this.commandOptions)), "exists");
  /**
   * @see https://redis.io/commands/expire
   */
  expire = /* @__PURE__ */ __name((...args) => this.chain(new ExpireCommand(args, this.commandOptions)), "expire");
  /**
   * @see https://redis.io/commands/expireat
   */
  expireat = /* @__PURE__ */ __name((...args) => this.chain(new ExpireAtCommand(args, this.commandOptions)), "expireat");
  /**
   * @see https://redis.io/commands/flushall
   */
  flushall = /* @__PURE__ */ __name((args) => this.chain(new FlushAllCommand(args, this.commandOptions)), "flushall");
  /**
   * @see https://redis.io/commands/flushdb
   */
  flushdb = /* @__PURE__ */ __name((...args) => this.chain(new FlushDBCommand(args, this.commandOptions)), "flushdb");
  /**
   * @see https://redis.io/commands/geoadd
   */
  geoadd = /* @__PURE__ */ __name((...args) => this.chain(new GeoAddCommand(args, this.commandOptions)), "geoadd");
  /**
   * @see https://redis.io/commands/geodist
   */
  geodist = /* @__PURE__ */ __name((...args) => this.chain(new GeoDistCommand(args, this.commandOptions)), "geodist");
  /**
   * @see https://redis.io/commands/geopos
   */
  geopos = /* @__PURE__ */ __name((...args) => this.chain(new GeoPosCommand(args, this.commandOptions)), "geopos");
  /**
   * @see https://redis.io/commands/geohash
   */
  geohash = /* @__PURE__ */ __name((...args) => this.chain(new GeoHashCommand(args, this.commandOptions)), "geohash");
  /**
   * @see https://redis.io/commands/geosearch
   */
  geosearch = /* @__PURE__ */ __name((...args) => this.chain(new GeoSearchCommand(args, this.commandOptions)), "geosearch");
  /**
   * @see https://redis.io/commands/geosearchstore
   */
  geosearchstore = /* @__PURE__ */ __name((...args) => this.chain(new GeoSearchStoreCommand(args, this.commandOptions)), "geosearchstore");
  /**
   * @see https://redis.io/commands/get
   */
  get = /* @__PURE__ */ __name((...args) => this.chain(new GetCommand(args, this.commandOptions)), "get");
  /**
   * @see https://redis.io/commands/getbit
   */
  getbit = /* @__PURE__ */ __name((...args) => this.chain(new GetBitCommand(args, this.commandOptions)), "getbit");
  /**
   * @see https://redis.io/commands/getdel
   */
  getdel = /* @__PURE__ */ __name((...args) => this.chain(new GetDelCommand(args, this.commandOptions)), "getdel");
  /**
   * @see https://redis.io/commands/getex
   */
  getex = /* @__PURE__ */ __name((...args) => this.chain(new GetExCommand(args, this.commandOptions)), "getex");
  /**
   * @see https://redis.io/commands/getrange
   */
  getrange = /* @__PURE__ */ __name((...args) => this.chain(new GetRangeCommand(args, this.commandOptions)), "getrange");
  /**
   * @see https://redis.io/commands/getset
   */
  getset = /* @__PURE__ */ __name((key, value) => this.chain(new GetSetCommand([key, value], this.commandOptions)), "getset");
  /**
   * @see https://redis.io/commands/hdel
   */
  hdel = /* @__PURE__ */ __name((...args) => this.chain(new HDelCommand(args, this.commandOptions)), "hdel");
  /**
   * @see https://redis.io/commands/hexists
   */
  hexists = /* @__PURE__ */ __name((...args) => this.chain(new HExistsCommand(args, this.commandOptions)), "hexists");
  /**
   * @see https://redis.io/commands/hexpire
   */
  hexpire = /* @__PURE__ */ __name((...args) => this.chain(new HExpireCommand(args, this.commandOptions)), "hexpire");
  /**
   * @see https://redis.io/commands/hexpireat
   */
  hexpireat = /* @__PURE__ */ __name((...args) => this.chain(new HExpireAtCommand(args, this.commandOptions)), "hexpireat");
  /**
   * @see https://redis.io/commands/hexpiretime
   */
  hexpiretime = /* @__PURE__ */ __name((...args) => this.chain(new HExpireTimeCommand(args, this.commandOptions)), "hexpiretime");
  /**
   * @see https://redis.io/commands/httl
   */
  httl = /* @__PURE__ */ __name((...args) => this.chain(new HTtlCommand(args, this.commandOptions)), "httl");
  /**
   * @see https://redis.io/commands/hpexpire
   */
  hpexpire = /* @__PURE__ */ __name((...args) => this.chain(new HPExpireCommand(args, this.commandOptions)), "hpexpire");
  /**
   * @see https://redis.io/commands/hpexpireat
   */
  hpexpireat = /* @__PURE__ */ __name((...args) => this.chain(new HPExpireAtCommand(args, this.commandOptions)), "hpexpireat");
  /**
   * @see https://redis.io/commands/hpexpiretime
   */
  hpexpiretime = /* @__PURE__ */ __name((...args) => this.chain(new HPExpireTimeCommand(args, this.commandOptions)), "hpexpiretime");
  /**
   * @see https://redis.io/commands/hpttl
   */
  hpttl = /* @__PURE__ */ __name((...args) => this.chain(new HPTtlCommand(args, this.commandOptions)), "hpttl");
  /**
   * @see https://redis.io/commands/hpersist
   */
  hpersist = /* @__PURE__ */ __name((...args) => this.chain(new HPersistCommand(args, this.commandOptions)), "hpersist");
  /**
   * @see https://redis.io/commands/hget
   */
  hget = /* @__PURE__ */ __name((...args) => this.chain(new HGetCommand(args, this.commandOptions)), "hget");
  /**
   * @see https://redis.io/commands/hgetall
   */
  hgetall = /* @__PURE__ */ __name((...args) => this.chain(new HGetAllCommand(args, this.commandOptions)), "hgetall");
  /**
   * @see https://redis.io/commands/hgetdel
   */
  hgetdel = /* @__PURE__ */ __name((...args) => this.chain(new HGetDelCommand(args, this.commandOptions)), "hgetdel");
  /**
   * @see https://redis.io/commands/hgetex
   */
  hgetex = /* @__PURE__ */ __name((...args) => this.chain(new HGetExCommand(args, this.commandOptions)), "hgetex");
  /**
   * @see https://redis.io/commands/hincrby
   */
  hincrby = /* @__PURE__ */ __name((...args) => this.chain(new HIncrByCommand(args, this.commandOptions)), "hincrby");
  /**
   * @see https://redis.io/commands/hincrbyfloat
   */
  hincrbyfloat = /* @__PURE__ */ __name((...args) => this.chain(new HIncrByFloatCommand(args, this.commandOptions)), "hincrbyfloat");
  /**
   * @see https://redis.io/commands/hkeys
   */
  hkeys = /* @__PURE__ */ __name((...args) => this.chain(new HKeysCommand(args, this.commandOptions)), "hkeys");
  /**
   * @see https://redis.io/commands/hlen
   */
  hlen = /* @__PURE__ */ __name((...args) => this.chain(new HLenCommand(args, this.commandOptions)), "hlen");
  /**
   * @see https://redis.io/commands/hmget
   */
  hmget = /* @__PURE__ */ __name((...args) => this.chain(new HMGetCommand(args, this.commandOptions)), "hmget");
  /**
   * @see https://redis.io/commands/hmset
   */
  hmset = /* @__PURE__ */ __name((key, kv) => this.chain(new HMSetCommand([key, kv], this.commandOptions)), "hmset");
  /**
   * @see https://redis.io/commands/hrandfield
   */
  hrandfield = /* @__PURE__ */ __name((key, count3, withValues) => this.chain(new HRandFieldCommand([key, count3, withValues], this.commandOptions)), "hrandfield");
  /**
   * @see https://redis.io/commands/hscan
   */
  hscan = /* @__PURE__ */ __name((...args) => this.chain(new HScanCommand(args, this.commandOptions)), "hscan");
  /**
   * @see https://redis.io/commands/hset
   */
  hset = /* @__PURE__ */ __name((key, kv) => this.chain(new HSetCommand([key, kv], this.commandOptions)), "hset");
  /**
   * @see https://redis.io/commands/hsetex
   */
  hsetex = /* @__PURE__ */ __name((...args) => this.chain(new HSetExCommand(args, this.commandOptions)), "hsetex");
  /**
   * @see https://redis.io/commands/hsetnx
   */
  hsetnx = /* @__PURE__ */ __name((key, field, value) => this.chain(new HSetNXCommand([key, field, value], this.commandOptions)), "hsetnx");
  /**
   * @see https://redis.io/commands/hstrlen
   */
  hstrlen = /* @__PURE__ */ __name((...args) => this.chain(new HStrLenCommand(args, this.commandOptions)), "hstrlen");
  /**
   * @see https://redis.io/commands/hvals
   */
  hvals = /* @__PURE__ */ __name((...args) => this.chain(new HValsCommand(args, this.commandOptions)), "hvals");
  /**
   * @see https://redis.io/commands/incr
   */
  incr = /* @__PURE__ */ __name((...args) => this.chain(new IncrCommand(args, this.commandOptions)), "incr");
  /**
   * @see https://redis.io/commands/incrby
   */
  incrby = /* @__PURE__ */ __name((...args) => this.chain(new IncrByCommand(args, this.commandOptions)), "incrby");
  /**
   * @see https://redis.io/commands/incrbyfloat
   */
  incrbyfloat = /* @__PURE__ */ __name((...args) => this.chain(new IncrByFloatCommand(args, this.commandOptions)), "incrbyfloat");
  /**
   * @see https://redis.io/commands/keys
   */
  keys = /* @__PURE__ */ __name((...args) => this.chain(new KeysCommand(args, this.commandOptions)), "keys");
  /**
   * @see https://redis.io/commands/lindex
   */
  lindex = /* @__PURE__ */ __name((...args) => this.chain(new LIndexCommand(args, this.commandOptions)), "lindex");
  /**
   * @see https://redis.io/commands/linsert
   */
  linsert = /* @__PURE__ */ __name((key, direction, pivot, value) => this.chain(new LInsertCommand([key, direction, pivot, value], this.commandOptions)), "linsert");
  /**
   * @see https://redis.io/commands/llen
   */
  llen = /* @__PURE__ */ __name((...args) => this.chain(new LLenCommand(args, this.commandOptions)), "llen");
  /**
   * @see https://redis.io/commands/lmove
   */
  lmove = /* @__PURE__ */ __name((...args) => this.chain(new LMoveCommand(args, this.commandOptions)), "lmove");
  /**
   * @see https://redis.io/commands/lpop
   */
  lpop = /* @__PURE__ */ __name((...args) => this.chain(new LPopCommand(args, this.commandOptions)), "lpop");
  /**
   * @see https://redis.io/commands/lmpop
   */
  lmpop = /* @__PURE__ */ __name((...args) => this.chain(new LmPopCommand(args, this.commandOptions)), "lmpop");
  /**
   * @see https://redis.io/commands/lpos
   */
  lpos = /* @__PURE__ */ __name((...args) => this.chain(new LPosCommand(args, this.commandOptions)), "lpos");
  /**
   * @see https://redis.io/commands/lpush
   */
  lpush = /* @__PURE__ */ __name((key, ...elements) => this.chain(new LPushCommand([key, ...elements], this.commandOptions)), "lpush");
  /**
   * @see https://redis.io/commands/lpushx
   */
  lpushx = /* @__PURE__ */ __name((key, ...elements) => this.chain(new LPushXCommand([key, ...elements], this.commandOptions)), "lpushx");
  /**
   * @see https://redis.io/commands/lrange
   */
  lrange = /* @__PURE__ */ __name((...args) => this.chain(new LRangeCommand(args, this.commandOptions)), "lrange");
  /**
   * @see https://redis.io/commands/lrem
   */
  lrem = /* @__PURE__ */ __name((key, count3, value) => this.chain(new LRemCommand([key, count3, value], this.commandOptions)), "lrem");
  /**
   * @see https://redis.io/commands/lset
   */
  lset = /* @__PURE__ */ __name((key, index, value) => this.chain(new LSetCommand([key, index, value], this.commandOptions)), "lset");
  /**
   * @see https://redis.io/commands/ltrim
   */
  ltrim = /* @__PURE__ */ __name((...args) => this.chain(new LTrimCommand(args, this.commandOptions)), "ltrim");
  /**
   * @see https://redis.io/commands/mget
   */
  mget = /* @__PURE__ */ __name((...args) => this.chain(new MGetCommand(args, this.commandOptions)), "mget");
  /**
   * @see https://redis.io/commands/mset
   */
  mset = /* @__PURE__ */ __name((kv) => this.chain(new MSetCommand([kv], this.commandOptions)), "mset");
  /**
   * @see https://redis.io/commands/msetnx
   */
  msetnx = /* @__PURE__ */ __name((kv) => this.chain(new MSetNXCommand([kv], this.commandOptions)), "msetnx");
  /**
   * @see https://redis.io/commands/persist
   */
  persist = /* @__PURE__ */ __name((...args) => this.chain(new PersistCommand(args, this.commandOptions)), "persist");
  /**
   * @see https://redis.io/commands/pexpire
   */
  pexpire = /* @__PURE__ */ __name((...args) => this.chain(new PExpireCommand(args, this.commandOptions)), "pexpire");
  /**
   * @see https://redis.io/commands/pexpireat
   */
  pexpireat = /* @__PURE__ */ __name((...args) => this.chain(new PExpireAtCommand(args, this.commandOptions)), "pexpireat");
  /**
   * @see https://redis.io/commands/pfadd
   */
  pfadd = /* @__PURE__ */ __name((...args) => this.chain(new PfAddCommand(args, this.commandOptions)), "pfadd");
  /**
   * @see https://redis.io/commands/pfcount
   */
  pfcount = /* @__PURE__ */ __name((...args) => this.chain(new PfCountCommand(args, this.commandOptions)), "pfcount");
  /**
   * @see https://redis.io/commands/pfmerge
   */
  pfmerge = /* @__PURE__ */ __name((...args) => this.chain(new PfMergeCommand(args, this.commandOptions)), "pfmerge");
  /**
   * @see https://redis.io/commands/ping
   */
  ping = /* @__PURE__ */ __name((args) => this.chain(new PingCommand(args, this.commandOptions)), "ping");
  /**
   * @see https://redis.io/commands/psetex
   */
  psetex = /* @__PURE__ */ __name((key, ttl, value) => this.chain(new PSetEXCommand([key, ttl, value], this.commandOptions)), "psetex");
  /**
   * @see https://redis.io/commands/pttl
   */
  pttl = /* @__PURE__ */ __name((...args) => this.chain(new PTtlCommand(args, this.commandOptions)), "pttl");
  /**
   * @see https://redis.io/commands/publish
   */
  publish = /* @__PURE__ */ __name((...args) => this.chain(new PublishCommand(args, this.commandOptions)), "publish");
  /**
   * @see https://redis.io/commands/randomkey
   */
  randomkey = /* @__PURE__ */ __name(() => this.chain(new RandomKeyCommand(this.commandOptions)), "randomkey");
  /**
   * @see https://redis.io/commands/rename
   */
  rename = /* @__PURE__ */ __name((...args) => this.chain(new RenameCommand(args, this.commandOptions)), "rename");
  /**
   * @see https://redis.io/commands/renamenx
   */
  renamenx = /* @__PURE__ */ __name((...args) => this.chain(new RenameNXCommand(args, this.commandOptions)), "renamenx");
  /**
   * @see https://redis.io/commands/rpop
   */
  rpop = /* @__PURE__ */ __name((...args) => this.chain(new RPopCommand(args, this.commandOptions)), "rpop");
  /**
   * @see https://redis.io/commands/rpush
   */
  rpush = /* @__PURE__ */ __name((key, ...elements) => this.chain(new RPushCommand([key, ...elements], this.commandOptions)), "rpush");
  /**
   * @see https://redis.io/commands/rpushx
   */
  rpushx = /* @__PURE__ */ __name((key, ...elements) => this.chain(new RPushXCommand([key, ...elements], this.commandOptions)), "rpushx");
  /**
   * @see https://redis.io/commands/sadd
   */
  sadd = /* @__PURE__ */ __name((key, member, ...members) => this.chain(new SAddCommand([key, member, ...members], this.commandOptions)), "sadd");
  /**
   * @see https://redis.io/commands/scan
   */
  scan = /* @__PURE__ */ __name((...args) => this.chain(new ScanCommand(args, this.commandOptions)), "scan");
  /**
   * @see https://redis.io/commands/scard
   */
  scard = /* @__PURE__ */ __name((...args) => this.chain(new SCardCommand(args, this.commandOptions)), "scard");
  /**
   * @see https://redis.io/commands/script-exists
   */
  scriptExists = /* @__PURE__ */ __name((...args) => this.chain(new ScriptExistsCommand(args, this.commandOptions)), "scriptExists");
  /**
   * @see https://redis.io/commands/script-flush
   */
  scriptFlush = /* @__PURE__ */ __name((...args) => this.chain(new ScriptFlushCommand(args, this.commandOptions)), "scriptFlush");
  /**
   * @see https://redis.io/commands/script-load
   */
  scriptLoad = /* @__PURE__ */ __name((...args) => this.chain(new ScriptLoadCommand(args, this.commandOptions)), "scriptLoad");
  /*)*
   * @see https://redis.io/commands/sdiff
   */
  sdiff = /* @__PURE__ */ __name((...args) => this.chain(new SDiffCommand(args, this.commandOptions)), "sdiff");
  /**
   * @see https://redis.io/commands/sdiffstore
   */
  sdiffstore = /* @__PURE__ */ __name((...args) => this.chain(new SDiffStoreCommand(args, this.commandOptions)), "sdiffstore");
  /**
   * @see https://redis.io/commands/set
   */
  set = /* @__PURE__ */ __name((key, value, opts) => this.chain(new SetCommand([key, value, opts], this.commandOptions)), "set");
  /**
   * @see https://redis.io/commands/setbit
   */
  setbit = /* @__PURE__ */ __name((...args) => this.chain(new SetBitCommand(args, this.commandOptions)), "setbit");
  /**
   * @see https://redis.io/commands/setex
   */
  setex = /* @__PURE__ */ __name((key, ttl, value) => this.chain(new SetExCommand([key, ttl, value], this.commandOptions)), "setex");
  /**
   * @see https://redis.io/commands/setnx
   */
  setnx = /* @__PURE__ */ __name((key, value) => this.chain(new SetNxCommand([key, value], this.commandOptions)), "setnx");
  /**
   * @see https://redis.io/commands/setrange
   */
  setrange = /* @__PURE__ */ __name((...args) => this.chain(new SetRangeCommand(args, this.commandOptions)), "setrange");
  /**
   * @see https://redis.io/commands/sinter
   */
  sinter = /* @__PURE__ */ __name((...args) => this.chain(new SInterCommand(args, this.commandOptions)), "sinter");
  /**
   * @see https://redis.io/commands/sintercard
   */
  sintercard = /* @__PURE__ */ __name((...args) => this.chain(new SInterCardCommand(args, this.commandOptions)), "sintercard");
  /**
   * @see https://redis.io/commands/sinterstore
   */
  sinterstore = /* @__PURE__ */ __name((...args) => this.chain(new SInterStoreCommand(args, this.commandOptions)), "sinterstore");
  /**
   * @see https://redis.io/commands/sismember
   */
  sismember = /* @__PURE__ */ __name((key, member) => this.chain(new SIsMemberCommand([key, member], this.commandOptions)), "sismember");
  /**
   * @see https://redis.io/commands/smembers
   */
  smembers = /* @__PURE__ */ __name((...args) => this.chain(new SMembersCommand(args, this.commandOptions)), "smembers");
  /**
   * @see https://redis.io/commands/smismember
   */
  smismember = /* @__PURE__ */ __name((key, members) => this.chain(new SMIsMemberCommand([key, members], this.commandOptions)), "smismember");
  /**
   * @see https://redis.io/commands/smove
   */
  smove = /* @__PURE__ */ __name((source, destination, member) => this.chain(new SMoveCommand([source, destination, member], this.commandOptions)), "smove");
  /**
   * @see https://redis.io/commands/spop
   */
  spop = /* @__PURE__ */ __name((...args) => this.chain(new SPopCommand(args, this.commandOptions)), "spop");
  /**
   * @see https://redis.io/commands/srandmember
   */
  srandmember = /* @__PURE__ */ __name((...args) => this.chain(new SRandMemberCommand(args, this.commandOptions)), "srandmember");
  /**
   * @see https://redis.io/commands/srem
   */
  srem = /* @__PURE__ */ __name((key, ...members) => this.chain(new SRemCommand([key, ...members], this.commandOptions)), "srem");
  /**
   * @see https://redis.io/commands/sscan
   */
  sscan = /* @__PURE__ */ __name((...args) => this.chain(new SScanCommand(args, this.commandOptions)), "sscan");
  /**
   * @see https://redis.io/commands/strlen
   */
  strlen = /* @__PURE__ */ __name((...args) => this.chain(new StrLenCommand(args, this.commandOptions)), "strlen");
  /**
   * @see https://redis.io/commands/sunion
   */
  sunion = /* @__PURE__ */ __name((...args) => this.chain(new SUnionCommand(args, this.commandOptions)), "sunion");
  /**
   * @see https://redis.io/commands/sunionstore
   */
  sunionstore = /* @__PURE__ */ __name((...args) => this.chain(new SUnionStoreCommand(args, this.commandOptions)), "sunionstore");
  /**
   * @see https://redis.io/commands/time
   */
  time = /* @__PURE__ */ __name(() => this.chain(new TimeCommand(this.commandOptions)), "time");
  /**
   * @see https://redis.io/commands/touch
   */
  touch = /* @__PURE__ */ __name((...args) => this.chain(new TouchCommand(args, this.commandOptions)), "touch");
  /**
   * @see https://redis.io/commands/ttl
   */
  ttl = /* @__PURE__ */ __name((...args) => this.chain(new TtlCommand(args, this.commandOptions)), "ttl");
  /**
   * @see https://redis.io/commands/type
   */
  type = /* @__PURE__ */ __name((...args) => this.chain(new TypeCommand(args, this.commandOptions)), "type");
  /**
   * @see https://redis.io/commands/unlink
   */
  unlink = /* @__PURE__ */ __name((...args) => this.chain(new UnlinkCommand(args, this.commandOptions)), "unlink");
  /**
   * @see https://redis.io/commands/zadd
   */
  zadd = /* @__PURE__ */ __name((...args) => {
    if ("score" in args[1]) {
      return this.chain(
        new ZAddCommand([args[0], args[1], ...args.slice(2)], this.commandOptions)
      );
    }
    return this.chain(
      new ZAddCommand(
        [args[0], args[1], ...args.slice(2)],
        this.commandOptions
      )
    );
  }, "zadd");
  /**
   * @see https://redis.io/commands/xadd
   */
  xadd = /* @__PURE__ */ __name((...args) => this.chain(new XAddCommand(args, this.commandOptions)), "xadd");
  /**
   * @see https://redis.io/commands/xack
   */
  xack = /* @__PURE__ */ __name((...args) => this.chain(new XAckCommand(args, this.commandOptions)), "xack");
  /**
   * @see https://redis.io/commands/xackdel
   */
  xackdel = /* @__PURE__ */ __name((...args) => this.chain(new XAckDelCommand(args, this.commandOptions)), "xackdel");
  /**
   * @see https://redis.io/commands/xdel
   */
  xdel = /* @__PURE__ */ __name((...args) => this.chain(new XDelCommand(args, this.commandOptions)), "xdel");
  /**
   * @see https://redis.io/commands/xdelex
   */
  xdelex = /* @__PURE__ */ __name((...args) => this.chain(new XDelExCommand(args, this.commandOptions)), "xdelex");
  /**
   * @see https://redis.io/commands/xgroup
   */
  xgroup = /* @__PURE__ */ __name((...args) => this.chain(new XGroupCommand(args, this.commandOptions)), "xgroup");
  /**
   * @see https://redis.io/commands/xread
   */
  xread = /* @__PURE__ */ __name((...args) => this.chain(new XReadCommand(args, this.commandOptions)), "xread");
  /**
   * @see https://redis.io/commands/xreadgroup
   */
  xreadgroup = /* @__PURE__ */ __name((...args) => this.chain(new XReadGroupCommand(args, this.commandOptions)), "xreadgroup");
  /**
   * @see https://redis.io/commands/xinfo
   */
  xinfo = /* @__PURE__ */ __name((...args) => this.chain(new XInfoCommand(args, this.commandOptions)), "xinfo");
  /**
   * @see https://redis.io/commands/xlen
   */
  xlen = /* @__PURE__ */ __name((...args) => this.chain(new XLenCommand(args, this.commandOptions)), "xlen");
  /**
   * @see https://redis.io/commands/xpending
   */
  xpending = /* @__PURE__ */ __name((...args) => this.chain(new XPendingCommand(args, this.commandOptions)), "xpending");
  /**
   * @see https://redis.io/commands/xclaim
   */
  xclaim = /* @__PURE__ */ __name((...args) => this.chain(new XClaimCommand(args, this.commandOptions)), "xclaim");
  /**
   * @see https://redis.io/commands/xautoclaim
   */
  xautoclaim = /* @__PURE__ */ __name((...args) => this.chain(new XAutoClaim(args, this.commandOptions)), "xautoclaim");
  /**
   * @see https://redis.io/commands/xtrim
   */
  xtrim = /* @__PURE__ */ __name((...args) => this.chain(new XTrimCommand(args, this.commandOptions)), "xtrim");
  /**
   * @see https://redis.io/commands/xrange
   */
  xrange = /* @__PURE__ */ __name((...args) => this.chain(new XRangeCommand(args, this.commandOptions)), "xrange");
  /**
   * @see https://redis.io/commands/xrevrange
   */
  xrevrange = /* @__PURE__ */ __name((...args) => this.chain(new XRevRangeCommand(args, this.commandOptions)), "xrevrange");
  /**
   * @see https://redis.io/commands/zcard
   */
  zcard = /* @__PURE__ */ __name((...args) => this.chain(new ZCardCommand(args, this.commandOptions)), "zcard");
  /**
   * @see https://redis.io/commands/zcount
   */
  zcount = /* @__PURE__ */ __name((...args) => this.chain(new ZCountCommand(args, this.commandOptions)), "zcount");
  /**
   * @see https://redis.io/commands/zincrby
   */
  zincrby = /* @__PURE__ */ __name((key, increment, member) => this.chain(new ZIncrByCommand([key, increment, member], this.commandOptions)), "zincrby");
  /**
   * @see https://redis.io/commands/zinterstore
   */
  zinterstore = /* @__PURE__ */ __name((...args) => this.chain(new ZInterStoreCommand(args, this.commandOptions)), "zinterstore");
  /**
   * @see https://redis.io/commands/zlexcount
   */
  zlexcount = /* @__PURE__ */ __name((...args) => this.chain(new ZLexCountCommand(args, this.commandOptions)), "zlexcount");
  /**
   * @see https://redis.io/commands/zmscore
   */
  zmscore = /* @__PURE__ */ __name((...args) => this.chain(new ZMScoreCommand(args, this.commandOptions)), "zmscore");
  /**
   * @see https://redis.io/commands/zpopmax
   */
  zpopmax = /* @__PURE__ */ __name((...args) => this.chain(new ZPopMaxCommand(args, this.commandOptions)), "zpopmax");
  /**
   * @see https://redis.io/commands/zpopmin
   */
  zpopmin = /* @__PURE__ */ __name((...args) => this.chain(new ZPopMinCommand(args, this.commandOptions)), "zpopmin");
  /**
   * @see https://redis.io/commands/zrange
   */
  zrange = /* @__PURE__ */ __name((...args) => this.chain(new ZRangeCommand(args, this.commandOptions)), "zrange");
  /**
   * @see https://redis.io/commands/zrank
   */
  zrank = /* @__PURE__ */ __name((key, member) => this.chain(new ZRankCommand([key, member], this.commandOptions)), "zrank");
  /**
   * @see https://redis.io/commands/zrem
   */
  zrem = /* @__PURE__ */ __name((key, ...members) => this.chain(new ZRemCommand([key, ...members], this.commandOptions)), "zrem");
  /**
   * @see https://redis.io/commands/zremrangebylex
   */
  zremrangebylex = /* @__PURE__ */ __name((...args) => this.chain(new ZRemRangeByLexCommand(args, this.commandOptions)), "zremrangebylex");
  /**
   * @see https://redis.io/commands/zremrangebyrank
   */
  zremrangebyrank = /* @__PURE__ */ __name((...args) => this.chain(new ZRemRangeByRankCommand(args, this.commandOptions)), "zremrangebyrank");
  /**
   * @see https://redis.io/commands/zremrangebyscore
   */
  zremrangebyscore = /* @__PURE__ */ __name((...args) => this.chain(new ZRemRangeByScoreCommand(args, this.commandOptions)), "zremrangebyscore");
  /**
   * @see https://redis.io/commands/zrevrank
   */
  zrevrank = /* @__PURE__ */ __name((key, member) => this.chain(new ZRevRankCommand([key, member], this.commandOptions)), "zrevrank");
  /**
   * @see https://redis.io/commands/zscan
   */
  zscan = /* @__PURE__ */ __name((...args) => this.chain(new ZScanCommand(args, this.commandOptions)), "zscan");
  /**
   * @see https://redis.io/commands/zscore
   */
  zscore = /* @__PURE__ */ __name((key, member) => this.chain(new ZScoreCommand([key, member], this.commandOptions)), "zscore");
  /**
   * @see https://redis.io/commands/zunionstore
   */
  zunionstore = /* @__PURE__ */ __name((...args) => this.chain(new ZUnionStoreCommand(args, this.commandOptions)), "zunionstore");
  /**
   * @see https://redis.io/commands/zunion
   */
  zunion = /* @__PURE__ */ __name((...args) => this.chain(new ZUnionCommand(args, this.commandOptions)), "zunion");
  /**
   * @see https://redis.io/commands/?group=json
   */
  get json() {
    return {
      /**
       * @see https://redis.io/commands/json.arrappend
       */
      arrappend: /* @__PURE__ */ __name((...args) => this.chain(new JsonArrAppendCommand(args, this.commandOptions)), "arrappend"),
      /**
       * @see https://redis.io/commands/json.arrindex
       */
      arrindex: /* @__PURE__ */ __name((...args) => this.chain(new JsonArrIndexCommand(args, this.commandOptions)), "arrindex"),
      /**
       * @see https://redis.io/commands/json.arrinsert
       */
      arrinsert: /* @__PURE__ */ __name((...args) => this.chain(new JsonArrInsertCommand(args, this.commandOptions)), "arrinsert"),
      /**
       * @see https://redis.io/commands/json.arrlen
       */
      arrlen: /* @__PURE__ */ __name((...args) => this.chain(new JsonArrLenCommand(args, this.commandOptions)), "arrlen"),
      /**
       * @see https://redis.io/commands/json.arrpop
       */
      arrpop: /* @__PURE__ */ __name((...args) => this.chain(new JsonArrPopCommand(args, this.commandOptions)), "arrpop"),
      /**
       * @see https://redis.io/commands/json.arrtrim
       */
      arrtrim: /* @__PURE__ */ __name((...args) => this.chain(new JsonArrTrimCommand(args, this.commandOptions)), "arrtrim"),
      /**
       * @see https://redis.io/commands/json.clear
       */
      clear: /* @__PURE__ */ __name((...args) => this.chain(new JsonClearCommand(args, this.commandOptions)), "clear"),
      /**
       * @see https://redis.io/commands/json.del
       */
      del: /* @__PURE__ */ __name((...args) => this.chain(new JsonDelCommand(args, this.commandOptions)), "del"),
      /**
       * @see https://redis.io/commands/json.forget
       */
      forget: /* @__PURE__ */ __name((...args) => this.chain(new JsonForgetCommand(args, this.commandOptions)), "forget"),
      /**
       * @see https://redis.io/commands/json.get
       */
      get: /* @__PURE__ */ __name((...args) => this.chain(new JsonGetCommand(args, this.commandOptions)), "get"),
      /**
       * @see https://redis.io/commands/json.merge
       */
      merge: /* @__PURE__ */ __name((...args) => this.chain(new JsonMergeCommand(args, this.commandOptions)), "merge"),
      /**
       * @see https://redis.io/commands/json.mget
       */
      mget: /* @__PURE__ */ __name((...args) => this.chain(new JsonMGetCommand(args, this.commandOptions)), "mget"),
      /**
       * @see https://redis.io/commands/json.mset
       */
      mset: /* @__PURE__ */ __name((...args) => this.chain(new JsonMSetCommand(args, this.commandOptions)), "mset"),
      /**
       * @see https://redis.io/commands/json.numincrby
       */
      numincrby: /* @__PURE__ */ __name((...args) => this.chain(new JsonNumIncrByCommand(args, this.commandOptions)), "numincrby"),
      /**
       * @see https://redis.io/commands/json.nummultby
       */
      nummultby: /* @__PURE__ */ __name((...args) => this.chain(new JsonNumMultByCommand(args, this.commandOptions)), "nummultby"),
      /**
       * @see https://redis.io/commands/json.objkeys
       */
      objkeys: /* @__PURE__ */ __name((...args) => this.chain(new JsonObjKeysCommand(args, this.commandOptions)), "objkeys"),
      /**
       * @see https://redis.io/commands/json.objlen
       */
      objlen: /* @__PURE__ */ __name((...args) => this.chain(new JsonObjLenCommand(args, this.commandOptions)), "objlen"),
      /**
       * @see https://redis.io/commands/json.resp
       */
      resp: /* @__PURE__ */ __name((...args) => this.chain(new JsonRespCommand(args, this.commandOptions)), "resp"),
      /**
       * @see https://redis.io/commands/json.set
       */
      set: /* @__PURE__ */ __name((...args) => this.chain(new JsonSetCommand(args, this.commandOptions)), "set"),
      /**
       * @see https://redis.io/commands/json.strappend
       */
      strappend: /* @__PURE__ */ __name((...args) => this.chain(new JsonStrAppendCommand(args, this.commandOptions)), "strappend"),
      /**
       * @see https://redis.io/commands/json.strlen
       */
      strlen: /* @__PURE__ */ __name((...args) => this.chain(new JsonStrLenCommand(args, this.commandOptions)), "strlen"),
      /**
       * @see https://redis.io/commands/json.toggle
       */
      toggle: /* @__PURE__ */ __name((...args) => this.chain(new JsonToggleCommand(args, this.commandOptions)), "toggle"),
      /**
       * @see https://redis.io/commands/json.type
       */
      type: /* @__PURE__ */ __name((...args) => this.chain(new JsonTypeCommand(args, this.commandOptions)), "type")
    };
  }
  get functions() {
    return {
      /**
       * @see https://redis.io/docs/latest/commands/function-load/
       */
      load: /* @__PURE__ */ __name((...args) => this.chain(new FunctionLoadCommand(args, this.commandOptions)), "load"),
      /**
       * @see https://redis.io/docs/latest/commands/function-list/
       */
      list: /* @__PURE__ */ __name((...args) => this.chain(new FunctionListCommand(args, this.commandOptions)), "list"),
      /**
       * @see https://redis.io/docs/latest/commands/function-delete/
       */
      delete: /* @__PURE__ */ __name((...args) => this.chain(new FunctionDeleteCommand(args, this.commandOptions)), "delete"),
      /**
       * @see https://redis.io/docs/latest/commands/function-flush/
       */
      flush: /* @__PURE__ */ __name(() => this.chain(new FunctionFlushCommand(this.commandOptions)), "flush"),
      /**
       * @see https://redis.io/docs/latest/commands/function-stats/
       */
      stats: /* @__PURE__ */ __name(() => this.chain(new FunctionStatsCommand(this.commandOptions)), "stats"),
      /**
       * @see https://redis.io/docs/latest/commands/fcall/
       */
      call: /* @__PURE__ */ __name((...args) => this.chain(new FCallCommand(args, this.commandOptions)), "call"),
      /**
       * @see https://redis.io/docs/latest/commands/fcall_ro/
       */
      callRo: /* @__PURE__ */ __name((...args) => this.chain(new FCallRoCommand(args, this.commandOptions)), "callRo")
    };
  }
};
var EXCLUDE_COMMANDS = /* @__PURE__ */ new Set([
  "scan",
  "keys",
  "flushdb",
  "flushall",
  "dbsize",
  "hscan",
  "hgetall",
  "hkeys",
  "lrange",
  "sscan",
  "smembers",
  "xrange",
  "xrevrange",
  "zscan",
  "zrange",
  "exec"
]);
function createAutoPipelineProxy(_redis, namespace = "root") {
  const redis = _redis;
  if (!redis.autoPipelineExecutor) {
    redis.autoPipelineExecutor = new AutoPipelineExecutor(redis);
  }
  return new Proxy(redis, {
    get: /* @__PURE__ */ __name((redis2, command) => {
      if (command === "pipelineCounter") {
        return redis2.autoPipelineExecutor.pipelineCounter;
      }
      if (namespace === "root" && command === "json") {
        return createAutoPipelineProxy(redis2, "json");
      }
      if (namespace === "root" && command === "functions") {
        return createAutoPipelineProxy(redis2, "functions");
      }
      if (namespace === "root") {
        const commandInRedisButNotPipeline = command in redis2 && !(command in redis2.autoPipelineExecutor.pipeline);
        const isCommandExcluded = EXCLUDE_COMMANDS.has(command);
        if (commandInRedisButNotPipeline || isCommandExcluded) {
          return redis2[command];
        }
      }
      const pipeline = redis2.autoPipelineExecutor.pipeline;
      const targetFunction = namespace === "json" ? pipeline.json[command] : namespace === "functions" ? pipeline.functions[command] : pipeline[command];
      const isFunction = typeof targetFunction === "function";
      if (isFunction) {
        return (...args) => {
          return redis2.autoPipelineExecutor.withAutoPipeline((pipeline2) => {
            const targetFunction2 = namespace === "json" ? pipeline2.json[command] : namespace === "functions" ? pipeline2.functions[command] : pipeline2[command];
            targetFunction2(...args);
          });
        };
      }
      return targetFunction;
    }, "get")
  });
}
__name(createAutoPipelineProxy, "createAutoPipelineProxy");
var AutoPipelineExecutor = class {
  static {
    __name(this, "AutoPipelineExecutor");
  }
  pipelinePromises = /* @__PURE__ */ new WeakMap();
  activePipeline = null;
  indexInCurrentPipeline = 0;
  redis;
  pipeline;
  // only to make sure that proxy can work
  pipelineCounter = 0;
  // to keep track of how many times a pipeline was executed
  constructor(redis) {
    this.redis = redis;
    this.pipeline = redis.pipeline();
  }
  async withAutoPipeline(executeWithPipeline) {
    const pipeline = this.activePipeline ?? this.redis.pipeline();
    if (!this.activePipeline) {
      this.activePipeline = pipeline;
      this.indexInCurrentPipeline = 0;
    }
    const index = this.indexInCurrentPipeline++;
    executeWithPipeline(pipeline);
    const pipelineDone = this.deferExecution().then(() => {
      if (!this.pipelinePromises.has(pipeline)) {
        const pipelinePromise = pipeline.exec({ keepErrors: true });
        this.pipelineCounter += 1;
        this.pipelinePromises.set(pipeline, pipelinePromise);
        this.activePipeline = null;
      }
      return this.pipelinePromises.get(pipeline);
    });
    const results = await pipelineDone;
    const commandResult = results[index];
    if (commandResult.error) {
      throw new UpstashError(`Command failed: ${commandResult.error}`);
    }
    return commandResult.result;
  }
  async deferExecution() {
    await Promise.resolve();
    await Promise.resolve();
  }
};
var PSubscribeCommand = class extends Command {
  static {
    __name(this, "PSubscribeCommand");
  }
  constructor(cmd, opts) {
    const sseHeaders = {
      Accept: "text/event-stream",
      "Cache-Control": "no-cache",
      Connection: "keep-alive"
    };
    super([], {
      ...opts,
      headers: sseHeaders,
      path: ["psubscribe", ...cmd],
      streamOptions: {
        isStreaming: true,
        onMessage: opts?.streamOptions?.onMessage,
        signal: opts?.streamOptions?.signal
      }
    });
  }
};
var Subscriber = class extends EventTarget {
  static {
    __name(this, "Subscriber");
  }
  subscriptions;
  client;
  listeners;
  opts;
  constructor(client, channels, isPattern = false, opts) {
    super();
    this.client = client;
    this.subscriptions = /* @__PURE__ */ new Map();
    this.listeners = /* @__PURE__ */ new Map();
    this.opts = opts;
    for (const channel2 of channels) {
      if (isPattern) {
        this.subscribeToPattern(channel2);
      } else {
        this.subscribeToChannel(channel2);
      }
    }
  }
  subscribeToChannel(channel2) {
    const controller = new AbortController();
    const command = new SubscribeCommand([channel2], {
      streamOptions: {
        signal: controller.signal,
        onMessage: /* @__PURE__ */ __name((data) => this.handleMessage(data, false), "onMessage")
      }
    });
    command.exec(this.client).catch((error3) => {
      if (error3.name !== "AbortError") {
        this.dispatchToListeners("error", error3);
      }
    });
    this.subscriptions.set(channel2, {
      command,
      controller,
      isPattern: false
    });
  }
  subscribeToPattern(pattern) {
    const controller = new AbortController();
    const command = new PSubscribeCommand([pattern], {
      streamOptions: {
        signal: controller.signal,
        onMessage: /* @__PURE__ */ __name((data) => this.handleMessage(data, true), "onMessage")
      }
    });
    command.exec(this.client).catch((error3) => {
      if (error3.name !== "AbortError") {
        this.dispatchToListeners("error", error3);
      }
    });
    this.subscriptions.set(pattern, {
      command,
      controller,
      isPattern: true
    });
  }
  handleMessage(data, isPattern) {
    const messageData = data.replace(/^data:\s*/, "");
    const firstCommaIndex = messageData.indexOf(",");
    const secondCommaIndex = messageData.indexOf(",", firstCommaIndex + 1);
    const thirdCommaIndex = isPattern ? messageData.indexOf(",", secondCommaIndex + 1) : -1;
    if (firstCommaIndex !== -1 && secondCommaIndex !== -1) {
      const type = messageData.slice(0, firstCommaIndex);
      if (isPattern && type === "pmessage" && thirdCommaIndex !== -1) {
        const pattern = messageData.slice(firstCommaIndex + 1, secondCommaIndex);
        const channel2 = messageData.slice(secondCommaIndex + 1, thirdCommaIndex);
        const messageStr = messageData.slice(thirdCommaIndex + 1);
        try {
          const message = this.opts?.automaticDeserialization === false ? messageStr : JSON.parse(messageStr);
          this.dispatchToListeners("pmessage", { pattern, channel: channel2, message });
          this.dispatchToListeners(`pmessage:${pattern}`, { pattern, channel: channel2, message });
        } catch (error3) {
          this.dispatchToListeners("error", new Error(`Failed to parse message: ${error3}`));
        }
      } else {
        const channel2 = messageData.slice(firstCommaIndex + 1, secondCommaIndex);
        const messageStr = messageData.slice(secondCommaIndex + 1);
        try {
          if (type === "subscribe" || type === "psubscribe" || type === "unsubscribe" || type === "punsubscribe") {
            const count3 = Number.parseInt(messageStr);
            this.dispatchToListeners(type, count3);
          } else {
            const message = this.opts?.automaticDeserialization === false ? messageStr : parseWithTryCatch(messageStr);
            this.dispatchToListeners(type, { channel: channel2, message });
            this.dispatchToListeners(`${type}:${channel2}`, { channel: channel2, message });
          }
        } catch (error3) {
          this.dispatchToListeners("error", new Error(`Failed to parse message: ${error3}`));
        }
      }
    }
  }
  dispatchToListeners(type, data) {
    const listeners2 = this.listeners.get(type);
    if (listeners2) {
      for (const listener of listeners2) {
        listener(data);
      }
    }
  }
  on(type, listener) {
    if (!this.listeners.has(type)) {
      this.listeners.set(type, /* @__PURE__ */ new Set());
    }
    this.listeners.get(type)?.add(listener);
  }
  removeAllListeners() {
    this.listeners.clear();
  }
  async unsubscribe(channels) {
    if (channels) {
      for (const channel2 of channels) {
        const subscription = this.subscriptions.get(channel2);
        if (subscription) {
          try {
            subscription.controller.abort();
          } catch {
          }
          this.subscriptions.delete(channel2);
        }
      }
    } else {
      for (const subscription of this.subscriptions.values()) {
        try {
          subscription.controller.abort();
        } catch {
        }
      }
      this.subscriptions.clear();
      this.removeAllListeners();
    }
  }
  getSubscribedChannels() {
    return [...this.subscriptions.keys()];
  }
};
var SubscribeCommand = class extends Command {
  static {
    __name(this, "SubscribeCommand");
  }
  constructor(cmd, opts) {
    const sseHeaders = {
      Accept: "text/event-stream",
      "Cache-Control": "no-cache",
      Connection: "keep-alive"
    };
    super([], {
      ...opts,
      headers: sseHeaders,
      path: ["subscribe", ...cmd],
      streamOptions: {
        isStreaming: true,
        onMessage: opts?.streamOptions?.onMessage,
        signal: opts?.streamOptions?.signal
      }
    });
  }
};
var parseWithTryCatch = /* @__PURE__ */ __name((str) => {
  try {
    return JSON.parse(str);
  } catch {
    return str;
  }
}, "parseWithTryCatch");
var Script = class {
  static {
    __name(this, "Script");
  }
  script;
  /**
   * @deprecated This property is initialized to an empty string and will be set in the init method
   * asynchronously. Do not use this property immidiately after the constructor.
   *
   * This property is only exposed for backwards compatibility and will be removed in the
   * future major release.
   */
  sha1;
  redis;
  constructor(redis, script) {
    this.redis = redis;
    this.script = script;
    this.sha1 = "";
    void this.init(script);
  }
  /**
   * Initialize the script by computing its SHA-1 hash.
   */
  async init(script) {
    if (this.sha1) return;
    this.sha1 = await this.digest(script);
  }
  /**
   * Send an `EVAL` command to redis.
   */
  async eval(keys, args) {
    await this.init(this.script);
    return await this.redis.eval(this.script, keys, args);
  }
  /**
   * Calculates the sha1 hash of the script and then calls `EVALSHA`.
   */
  async evalsha(keys, args) {
    await this.init(this.script);
    return await this.redis.evalsha(this.sha1, keys, args);
  }
  /**
   * Optimistically try to run `EVALSHA` first.
   * If the script is not loaded in redis, it will fall back and try again with `EVAL`.
   *
   * Following calls will be able to use the cached script
   */
  async exec(keys, args) {
    await this.init(this.script);
    const res = await this.redis.evalsha(this.sha1, keys, args).catch(async (error3) => {
      if (error3 instanceof Error && error3.message.toLowerCase().includes("noscript")) {
        return await this.redis.eval(this.script, keys, args);
      }
      throw error3;
    });
    return res;
  }
  /**
   * Compute the sha1 hash of the script and return its hex representation.
   */
  async digest(s) {
    const data = new TextEncoder().encode(s);
    const hashBuffer = await subtle.digest("SHA-1", data);
    const hashArray = [...new Uint8Array(hashBuffer)];
    return hashArray.map((b) => b.toString(16).padStart(2, "0")).join("");
  }
};
var ScriptRO = class {
  static {
    __name(this, "ScriptRO");
  }
  script;
  /**
   * @deprecated This property is initialized to an empty string and will be set in the init method
   * asynchronously. Do not use this property immidiately after the constructor.
   *
   * This property is only exposed for backwards compatibility and will be removed in the
   * future major release.
   */
  sha1;
  redis;
  constructor(redis, script) {
    this.redis = redis;
    this.sha1 = "";
    this.script = script;
    void this.init(script);
  }
  async init(script) {
    if (this.sha1) return;
    this.sha1 = await this.digest(script);
  }
  /**
   * Send an `EVAL_RO` command to redis.
   */
  async evalRo(keys, args) {
    await this.init(this.script);
    return await this.redis.evalRo(this.script, keys, args);
  }
  /**
   * Calculates the sha1 hash of the script and then calls `EVALSHA_RO`.
   */
  async evalshaRo(keys, args) {
    await this.init(this.script);
    return await this.redis.evalshaRo(this.sha1, keys, args);
  }
  /**
   * Optimistically try to run `EVALSHA_RO` first.
   * If the script is not loaded in redis, it will fall back and try again with `EVAL_RO`.
   *
   * Following calls will be able to use the cached script
   */
  async exec(keys, args) {
    await this.init(this.script);
    const res = await this.redis.evalshaRo(this.sha1, keys, args).catch(async (error3) => {
      if (error3 instanceof Error && error3.message.toLowerCase().includes("noscript")) {
        return await this.redis.evalRo(this.script, keys, args);
      }
      throw error3;
    });
    return res;
  }
  /**
   * Compute the sha1 hash of the script and return its hex representation.
   */
  async digest(s) {
    const data = new TextEncoder().encode(s);
    const hashBuffer = await subtle.digest("SHA-1", data);
    const hashArray = [...new Uint8Array(hashBuffer)];
    return hashArray.map((b) => b.toString(16).padStart(2, "0")).join("");
  }
};
var Redis = class {
  static {
    __name(this, "Redis");
  }
  client;
  opts;
  enableTelemetry;
  enableAutoPipelining;
  /**
   * Create a new redis client
   *
   * @example
   * ```typescript
   * const redis = new Redis({
   *  url: "<UPSTASH_REDIS_REST_URL>",
   *  token: "<UPSTASH_REDIS_REST_TOKEN>",
   * });
   * ```
   */
  constructor(client, opts) {
    this.client = client;
    this.opts = opts;
    this.enableTelemetry = opts?.enableTelemetry ?? true;
    if (opts?.readYourWrites === false) {
      this.client.readYourWrites = false;
    }
    this.enableAutoPipelining = opts?.enableAutoPipelining ?? true;
  }
  get readYourWritesSyncToken() {
    return this.client.upstashSyncToken;
  }
  set readYourWritesSyncToken(session) {
    this.client.upstashSyncToken = session;
  }
  get json() {
    return {
      /**
       * @see https://redis.io/commands/json.arrappend
       */
      arrappend: /* @__PURE__ */ __name((...args) => new JsonArrAppendCommand(args, this.opts).exec(this.client), "arrappend"),
      /**
       * @see https://redis.io/commands/json.arrindex
       */
      arrindex: /* @__PURE__ */ __name((...args) => new JsonArrIndexCommand(args, this.opts).exec(this.client), "arrindex"),
      /**
       * @see https://redis.io/commands/json.arrinsert
       */
      arrinsert: /* @__PURE__ */ __name((...args) => new JsonArrInsertCommand(args, this.opts).exec(this.client), "arrinsert"),
      /**
       * @see https://redis.io/commands/json.arrlen
       */
      arrlen: /* @__PURE__ */ __name((...args) => new JsonArrLenCommand(args, this.opts).exec(this.client), "arrlen"),
      /**
       * @see https://redis.io/commands/json.arrpop
       */
      arrpop: /* @__PURE__ */ __name((...args) => new JsonArrPopCommand(args, this.opts).exec(this.client), "arrpop"),
      /**
       * @see https://redis.io/commands/json.arrtrim
       */
      arrtrim: /* @__PURE__ */ __name((...args) => new JsonArrTrimCommand(args, this.opts).exec(this.client), "arrtrim"),
      /**
       * @see https://redis.io/commands/json.clear
       */
      clear: /* @__PURE__ */ __name((...args) => new JsonClearCommand(args, this.opts).exec(this.client), "clear"),
      /**
       * @see https://redis.io/commands/json.del
       */
      del: /* @__PURE__ */ __name((...args) => new JsonDelCommand(args, this.opts).exec(this.client), "del"),
      /**
       * @see https://redis.io/commands/json.forget
       */
      forget: /* @__PURE__ */ __name((...args) => new JsonForgetCommand(args, this.opts).exec(this.client), "forget"),
      /**
       * @see https://redis.io/commands/json.get
       */
      get: /* @__PURE__ */ __name((...args) => new JsonGetCommand(args, this.opts).exec(this.client), "get"),
      /**
       * @see https://redis.io/commands/json.merge
       */
      merge: /* @__PURE__ */ __name((...args) => new JsonMergeCommand(args, this.opts).exec(this.client), "merge"),
      /**
       * @see https://redis.io/commands/json.mget
       */
      mget: /* @__PURE__ */ __name((...args) => new JsonMGetCommand(args, this.opts).exec(this.client), "mget"),
      /**
       * @see https://redis.io/commands/json.mset
       */
      mset: /* @__PURE__ */ __name((...args) => new JsonMSetCommand(args, this.opts).exec(this.client), "mset"),
      /**
       * @see https://redis.io/commands/json.numincrby
       */
      numincrby: /* @__PURE__ */ __name((...args) => new JsonNumIncrByCommand(args, this.opts).exec(this.client), "numincrby"),
      /**
       * @see https://redis.io/commands/json.nummultby
       */
      nummultby: /* @__PURE__ */ __name((...args) => new JsonNumMultByCommand(args, this.opts).exec(this.client), "nummultby"),
      /**
       * @see https://redis.io/commands/json.objkeys
       */
      objkeys: /* @__PURE__ */ __name((...args) => new JsonObjKeysCommand(args, this.opts).exec(this.client), "objkeys"),
      /**
       * @see https://redis.io/commands/json.objlen
       */
      objlen: /* @__PURE__ */ __name((...args) => new JsonObjLenCommand(args, this.opts).exec(this.client), "objlen"),
      /**
       * @see https://redis.io/commands/json.resp
       */
      resp: /* @__PURE__ */ __name((...args) => new JsonRespCommand(args, this.opts).exec(this.client), "resp"),
      /**
       * @see https://redis.io/commands/json.set
       */
      set: /* @__PURE__ */ __name((...args) => new JsonSetCommand(args, this.opts).exec(this.client), "set"),
      /**
       * @see https://redis.io/commands/json.strappend
       */
      strappend: /* @__PURE__ */ __name((...args) => new JsonStrAppendCommand(args, this.opts).exec(this.client), "strappend"),
      /**
       * @see https://redis.io/commands/json.strlen
       */
      strlen: /* @__PURE__ */ __name((...args) => new JsonStrLenCommand(args, this.opts).exec(this.client), "strlen"),
      /**
       * @see https://redis.io/commands/json.toggle
       */
      toggle: /* @__PURE__ */ __name((...args) => new JsonToggleCommand(args, this.opts).exec(this.client), "toggle"),
      /**
       * @see https://redis.io/commands/json.type
       */
      type: /* @__PURE__ */ __name((...args) => new JsonTypeCommand(args, this.opts).exec(this.client), "type")
    };
  }
  get functions() {
    return {
      /**
       * @see https://redis.io/docs/latest/commands/function-load/
       */
      load: /* @__PURE__ */ __name((...args) => new FunctionLoadCommand(args, this.opts).exec(this.client), "load"),
      /**
       * @see https://redis.io/docs/latest/commands/function-list/
       */
      list: /* @__PURE__ */ __name((...args) => new FunctionListCommand(args, this.opts).exec(this.client), "list"),
      /**
       * @see https://redis.io/docs/latest/commands/function-delete/
       */
      delete: /* @__PURE__ */ __name((...args) => new FunctionDeleteCommand(args, this.opts).exec(this.client), "delete"),
      /**
       * @see https://redis.io/docs/latest/commands/function-flush/
       */
      flush: /* @__PURE__ */ __name(() => new FunctionFlushCommand(this.opts).exec(this.client), "flush"),
      /**
       * @see https://redis.io/docs/latest/commands/function-stats/
       *
       * Note: `running_script` field is not supported and therefore not included in the type.
       */
      stats: /* @__PURE__ */ __name(() => new FunctionStatsCommand(this.opts).exec(this.client), "stats"),
      /**
       * @see https://redis.io/docs/latest/commands/fcall/
       */
      call: /* @__PURE__ */ __name((...args) => new FCallCommand(args, this.opts).exec(this.client), "call"),
      /**
       * @see https://redis.io/docs/latest/commands/fcall_ro/
       */
      callRo: /* @__PURE__ */ __name((...args) => new FCallRoCommand(args, this.opts).exec(this.client), "callRo")
    };
  }
  /**
   * Wrap a new middleware around the HTTP client.
   */
  use = /* @__PURE__ */ __name((middleware) => {
    const makeRequest = this.client.request.bind(this.client);
    this.client.request = (req) => middleware(req, makeRequest);
  }, "use");
  /**
   * Technically this is not private, we can hide it from intellisense by doing this
   */
  addTelemetry = /* @__PURE__ */ __name((telemetry) => {
    if (!this.enableTelemetry) {
      return;
    }
    try {
      this.client.mergeTelemetry(telemetry);
    } catch {
    }
  }, "addTelemetry");
  /**
   * Creates a new script.
   *
   * Scripts offer the ability to optimistically try to execute a script without having to send the
   * entire script to the server. If the script is loaded on the server, it tries again by sending
   * the entire script. Afterwards, the script is cached on the server.
   *
   * @param script - The script to create
   * @param opts - Optional options to pass to the script `{ readonly?: boolean }`
   * @returns A new script
   *
   * @example
   * ```ts
   * const redis = new Redis({...})
   *
   * const script = redis.createScript<string>("return ARGV[1];")
   * const arg1 = await script.eval([], ["Hello World"])
   * expect(arg1, "Hello World")
   * ```
   * @example
   * ```ts
   * const redis = new Redis({...})
   *
   * const script = redis.createScript<string>("return ARGV[1];", { readonly: true })
   * const arg1 = await script.evalRo([], ["Hello World"])
   * expect(arg1, "Hello World")
   * ```
   */
  createScript(script, opts) {
    return opts?.readonly ? new ScriptRO(this, script) : new Script(this, script);
  }
  /**
   * Create a new pipeline that allows you to send requests in bulk.
   *
   * @see {@link Pipeline}
   */
  pipeline = /* @__PURE__ */ __name(() => new Pipeline({
    client: this.client,
    commandOptions: this.opts,
    multiExec: false
  }), "pipeline");
  autoPipeline = /* @__PURE__ */ __name(() => {
    return createAutoPipelineProxy(this);
  }, "autoPipeline");
  /**
   * Create a new transaction to allow executing multiple steps atomically.
   *
   * All the commands in a transaction are serialized and executed sequentially. A request sent by
   * another client will never be served in the middle of the execution of a Redis Transaction. This
   * guarantees that the commands are executed as a single isolated operation.
   *
   * @see {@link Pipeline}
   */
  multi = /* @__PURE__ */ __name(() => new Pipeline({
    client: this.client,
    commandOptions: this.opts,
    multiExec: true
  }), "multi");
  /**
   * Returns an instance that can be used to execute `BITFIELD` commands on one key.
   *
   * @example
   * ```typescript
   * redis.set("mykey", 0);
   * const result = await redis.bitfield("mykey")
   *   .set("u4", 0, 16)
   *   .incr("u4", "#1", 1)
   *   .exec();
   * console.log(result); // [0, 1]
   * ```
   *
   * @see https://redis.io/commands/bitfield
   */
  bitfield = /* @__PURE__ */ __name((...args) => new BitFieldCommand(args, this.client, this.opts), "bitfield");
  /**
   * @see https://redis.io/commands/append
   */
  append = /* @__PURE__ */ __name((...args) => new AppendCommand(args, this.opts).exec(this.client), "append");
  /**
   * @see https://redis.io/commands/bitcount
   */
  bitcount = /* @__PURE__ */ __name((...args) => new BitCountCommand(args, this.opts).exec(this.client), "bitcount");
  /**
   * @see https://redis.io/commands/bitop
   */
  bitop = /* @__PURE__ */ __name((op, destinationKey, sourceKey, ...sourceKeys) => new BitOpCommand([op, destinationKey, sourceKey, ...sourceKeys], this.opts).exec(
    this.client
  ), "bitop");
  /**
   * @see https://redis.io/commands/bitpos
   */
  bitpos = /* @__PURE__ */ __name((...args) => new BitPosCommand(args, this.opts).exec(this.client), "bitpos");
  /**
   * @see https://redis.io/commands/client-setinfo
   */
  clientSetinfo = /* @__PURE__ */ __name((...args) => new ClientSetInfoCommand(args, this.opts).exec(this.client), "clientSetinfo");
  /**
   * @see https://redis.io/commands/copy
   */
  copy = /* @__PURE__ */ __name((...args) => new CopyCommand(args, this.opts).exec(this.client), "copy");
  /**
   * @see https://redis.io/commands/dbsize
   */
  dbsize = /* @__PURE__ */ __name(() => new DBSizeCommand(this.opts).exec(this.client), "dbsize");
  /**
   * @see https://redis.io/commands/decr
   */
  decr = /* @__PURE__ */ __name((...args) => new DecrCommand(args, this.opts).exec(this.client), "decr");
  /**
   * @see https://redis.io/commands/decrby
   */
  decrby = /* @__PURE__ */ __name((...args) => new DecrByCommand(args, this.opts).exec(this.client), "decrby");
  /**
   * @see https://redis.io/commands/del
   */
  del = /* @__PURE__ */ __name((...args) => new DelCommand(args, this.opts).exec(this.client), "del");
  /**
   * @see https://redis.io/commands/echo
   */
  echo = /* @__PURE__ */ __name((...args) => new EchoCommand(args, this.opts).exec(this.client), "echo");
  /**
   * @see https://redis.io/commands/eval_ro
   */
  evalRo = /* @__PURE__ */ __name((...args) => new EvalROCommand(args, this.opts).exec(this.client), "evalRo");
  /**
   * @see https://redis.io/commands/eval
   */
  eval = /* @__PURE__ */ __name((...args) => new EvalCommand(args, this.opts).exec(this.client), "eval");
  /**
   * @see https://redis.io/commands/evalsha_ro
   */
  evalshaRo = /* @__PURE__ */ __name((...args) => new EvalshaROCommand(args, this.opts).exec(this.client), "evalshaRo");
  /**
   * @see https://redis.io/commands/evalsha
   */
  evalsha = /* @__PURE__ */ __name((...args) => new EvalshaCommand(args, this.opts).exec(this.client), "evalsha");
  /**
   * Generic method to execute any Redis command.
   */
  exec = /* @__PURE__ */ __name((args) => new ExecCommand(args, this.opts).exec(this.client), "exec");
  /**
   * @see https://redis.io/commands/exists
   */
  exists = /* @__PURE__ */ __name((...args) => new ExistsCommand(args, this.opts).exec(this.client), "exists");
  /**
   * @see https://redis.io/commands/expire
   */
  expire = /* @__PURE__ */ __name((...args) => new ExpireCommand(args, this.opts).exec(this.client), "expire");
  /**
   * @see https://redis.io/commands/expireat
   */
  expireat = /* @__PURE__ */ __name((...args) => new ExpireAtCommand(args, this.opts).exec(this.client), "expireat");
  /**
   * @see https://redis.io/commands/flushall
   */
  flushall = /* @__PURE__ */ __name((args) => new FlushAllCommand(args, this.opts).exec(this.client), "flushall");
  /**
   * @see https://redis.io/commands/flushdb
   */
  flushdb = /* @__PURE__ */ __name((...args) => new FlushDBCommand(args, this.opts).exec(this.client), "flushdb");
  /**
   * @see https://redis.io/commands/geoadd
   */
  geoadd = /* @__PURE__ */ __name((...args) => new GeoAddCommand(args, this.opts).exec(this.client), "geoadd");
  /**
   * @see https://redis.io/commands/geopos
   */
  geopos = /* @__PURE__ */ __name((...args) => new GeoPosCommand(args, this.opts).exec(this.client), "geopos");
  /**
   * @see https://redis.io/commands/geodist
   */
  geodist = /* @__PURE__ */ __name((...args) => new GeoDistCommand(args, this.opts).exec(this.client), "geodist");
  /**
   * @see https://redis.io/commands/geohash
   */
  geohash = /* @__PURE__ */ __name((...args) => new GeoHashCommand(args, this.opts).exec(this.client), "geohash");
  /**
   * @see https://redis.io/commands/geosearch
   */
  geosearch = /* @__PURE__ */ __name((...args) => new GeoSearchCommand(args, this.opts).exec(this.client), "geosearch");
  /**
   * @see https://redis.io/commands/geosearchstore
   */
  geosearchstore = /* @__PURE__ */ __name((...args) => new GeoSearchStoreCommand(args, this.opts).exec(this.client), "geosearchstore");
  /**
   * @see https://redis.io/commands/get
   */
  get = /* @__PURE__ */ __name((...args) => new GetCommand(args, this.opts).exec(this.client), "get");
  /**
   * @see https://redis.io/commands/getbit
   */
  getbit = /* @__PURE__ */ __name((...args) => new GetBitCommand(args, this.opts).exec(this.client), "getbit");
  /**
   * @see https://redis.io/commands/getdel
   */
  getdel = /* @__PURE__ */ __name((...args) => new GetDelCommand(args, this.opts).exec(this.client), "getdel");
  /**
   * @see https://redis.io/commands/getex
   */
  getex = /* @__PURE__ */ __name((...args) => new GetExCommand(args, this.opts).exec(this.client), "getex");
  /**
   * @see https://redis.io/commands/getrange
   */
  getrange = /* @__PURE__ */ __name((...args) => new GetRangeCommand(args, this.opts).exec(this.client), "getrange");
  /**
   * @see https://redis.io/commands/getset
   */
  getset = /* @__PURE__ */ __name((key, value) => new GetSetCommand([key, value], this.opts).exec(this.client), "getset");
  /**
   * @see https://redis.io/commands/hdel
   */
  hdel = /* @__PURE__ */ __name((...args) => new HDelCommand(args, this.opts).exec(this.client), "hdel");
  /**
   * @see https://redis.io/commands/hexists
   */
  hexists = /* @__PURE__ */ __name((...args) => new HExistsCommand(args, this.opts).exec(this.client), "hexists");
  /**
   * @see https://redis.io/commands/hexpire
   */
  hexpire = /* @__PURE__ */ __name((...args) => new HExpireCommand(args, this.opts).exec(this.client), "hexpire");
  /**
   * @see https://redis.io/commands/hexpireat
   */
  hexpireat = /* @__PURE__ */ __name((...args) => new HExpireAtCommand(args, this.opts).exec(this.client), "hexpireat");
  /**
   * @see https://redis.io/commands/hexpiretime
   */
  hexpiretime = /* @__PURE__ */ __name((...args) => new HExpireTimeCommand(args, this.opts).exec(this.client), "hexpiretime");
  /**
   * @see https://redis.io/commands/httl
   */
  httl = /* @__PURE__ */ __name((...args) => new HTtlCommand(args, this.opts).exec(this.client), "httl");
  /**
   * @see https://redis.io/commands/hpexpire
   */
  hpexpire = /* @__PURE__ */ __name((...args) => new HPExpireCommand(args, this.opts).exec(this.client), "hpexpire");
  /**
   * @see https://redis.io/commands/hpexpireat
   */
  hpexpireat = /* @__PURE__ */ __name((...args) => new HPExpireAtCommand(args, this.opts).exec(this.client), "hpexpireat");
  /**
   * @see https://redis.io/commands/hpexpiretime
   */
  hpexpiretime = /* @__PURE__ */ __name((...args) => new HPExpireTimeCommand(args, this.opts).exec(this.client), "hpexpiretime");
  /**
   * @see https://redis.io/commands/hpttl
   */
  hpttl = /* @__PURE__ */ __name((...args) => new HPTtlCommand(args, this.opts).exec(this.client), "hpttl");
  /**
   * @see https://redis.io/commands/hpersist
   */
  hpersist = /* @__PURE__ */ __name((...args) => new HPersistCommand(args, this.opts).exec(this.client), "hpersist");
  /**
   * @see https://redis.io/commands/hget
   */
  hget = /* @__PURE__ */ __name((...args) => new HGetCommand(args, this.opts).exec(this.client), "hget");
  /**
   * @see https://redis.io/commands/hgetall
   */
  hgetall = /* @__PURE__ */ __name((...args) => new HGetAllCommand(args, this.opts).exec(this.client), "hgetall");
  /**
   * @see https://redis.io/commands/hgetdel
   */
  hgetdel = /* @__PURE__ */ __name((...args) => new HGetDelCommand(args, this.opts).exec(this.client), "hgetdel");
  /**
   * @see https://redis.io/commands/hgetex
   */
  hgetex = /* @__PURE__ */ __name((...args) => new HGetExCommand(args, this.opts).exec(this.client), "hgetex");
  /**
   * @see https://redis.io/commands/hincrby
   */
  hincrby = /* @__PURE__ */ __name((...args) => new HIncrByCommand(args, this.opts).exec(this.client), "hincrby");
  /**
   * @see https://redis.io/commands/hincrbyfloat
   */
  hincrbyfloat = /* @__PURE__ */ __name((...args) => new HIncrByFloatCommand(args, this.opts).exec(this.client), "hincrbyfloat");
  /**
   * @see https://redis.io/commands/hkeys
   */
  hkeys = /* @__PURE__ */ __name((...args) => new HKeysCommand(args, this.opts).exec(this.client), "hkeys");
  /**
   * @see https://redis.io/commands/hlen
   */
  hlen = /* @__PURE__ */ __name((...args) => new HLenCommand(args, this.opts).exec(this.client), "hlen");
  /**
   * @see https://redis.io/commands/hmget
   */
  hmget = /* @__PURE__ */ __name((...args) => new HMGetCommand(args, this.opts).exec(this.client), "hmget");
  /**
   * @see https://redis.io/commands/hmset
   */
  hmset = /* @__PURE__ */ __name((key, kv) => new HMSetCommand([key, kv], this.opts).exec(this.client), "hmset");
  /**
   * @see https://redis.io/commands/hrandfield
   */
  hrandfield = /* @__PURE__ */ __name((key, count3, withValues) => new HRandFieldCommand([key, count3, withValues], this.opts).exec(this.client), "hrandfield");
  /**
   * @see https://redis.io/commands/hscan
   */
  hscan = /* @__PURE__ */ __name((...args) => new HScanCommand(args, this.opts).exec(this.client), "hscan");
  /**
   * @see https://redis.io/commands/hset
   */
  hset = /* @__PURE__ */ __name((key, kv) => new HSetCommand([key, kv], this.opts).exec(this.client), "hset");
  /**
   * @see https://redis.io/commands/hsetex
   */
  hsetex = /* @__PURE__ */ __name((...args) => new HSetExCommand(args, this.opts).exec(this.client), "hsetex");
  /**
   * @see https://redis.io/commands/hsetnx
   */
  hsetnx = /* @__PURE__ */ __name((key, field, value) => new HSetNXCommand([key, field, value], this.opts).exec(this.client), "hsetnx");
  /**
   * @see https://redis.io/commands/hstrlen
   */
  hstrlen = /* @__PURE__ */ __name((...args) => new HStrLenCommand(args, this.opts).exec(this.client), "hstrlen");
  /**
   * @see https://redis.io/commands/hvals
   */
  hvals = /* @__PURE__ */ __name((...args) => new HValsCommand(args, this.opts).exec(this.client), "hvals");
  /**
   * @see https://redis.io/commands/incr
   */
  incr = /* @__PURE__ */ __name((...args) => new IncrCommand(args, this.opts).exec(this.client), "incr");
  /**
   * @see https://redis.io/commands/incrby
   */
  incrby = /* @__PURE__ */ __name((...args) => new IncrByCommand(args, this.opts).exec(this.client), "incrby");
  /**
   * @see https://redis.io/commands/incrbyfloat
   */
  incrbyfloat = /* @__PURE__ */ __name((...args) => new IncrByFloatCommand(args, this.opts).exec(this.client), "incrbyfloat");
  /**
   * @see https://redis.io/commands/keys
   */
  keys = /* @__PURE__ */ __name((...args) => new KeysCommand(args, this.opts).exec(this.client), "keys");
  /**
   * @see https://redis.io/commands/lindex
   */
  lindex = /* @__PURE__ */ __name((...args) => new LIndexCommand(args, this.opts).exec(this.client), "lindex");
  /**
   * @see https://redis.io/commands/linsert
   */
  linsert = /* @__PURE__ */ __name((key, direction, pivot, value) => new LInsertCommand([key, direction, pivot, value], this.opts).exec(this.client), "linsert");
  /**
   * @see https://redis.io/commands/llen
   */
  llen = /* @__PURE__ */ __name((...args) => new LLenCommand(args, this.opts).exec(this.client), "llen");
  /**
   * @see https://redis.io/commands/lmove
   */
  lmove = /* @__PURE__ */ __name((...args) => new LMoveCommand(args, this.opts).exec(this.client), "lmove");
  /**
   * @see https://redis.io/commands/lpop
   */
  lpop = /* @__PURE__ */ __name((...args) => new LPopCommand(args, this.opts).exec(this.client), "lpop");
  /**
   * @see https://redis.io/commands/lmpop
   */
  lmpop = /* @__PURE__ */ __name((...args) => new LmPopCommand(args, this.opts).exec(this.client), "lmpop");
  /**
   * @see https://redis.io/commands/lpos
   */
  lpos = /* @__PURE__ */ __name((...args) => new LPosCommand(args, this.opts).exec(this.client), "lpos");
  /**
   * @see https://redis.io/commands/lpush
   */
  lpush = /* @__PURE__ */ __name((key, ...elements) => new LPushCommand([key, ...elements], this.opts).exec(this.client), "lpush");
  /**
   * @see https://redis.io/commands/lpushx
   */
  lpushx = /* @__PURE__ */ __name((key, ...elements) => new LPushXCommand([key, ...elements], this.opts).exec(this.client), "lpushx");
  /**
   * @see https://redis.io/commands/lrange
   */
  lrange = /* @__PURE__ */ __name((...args) => new LRangeCommand(args, this.opts).exec(this.client), "lrange");
  /**
   * @see https://redis.io/commands/lrem
   */
  lrem = /* @__PURE__ */ __name((key, count3, value) => new LRemCommand([key, count3, value], this.opts).exec(this.client), "lrem");
  /**
   * @see https://redis.io/commands/lset
   */
  lset = /* @__PURE__ */ __name((key, index, value) => new LSetCommand([key, index, value], this.opts).exec(this.client), "lset");
  /**
   * @see https://redis.io/commands/ltrim
   */
  ltrim = /* @__PURE__ */ __name((...args) => new LTrimCommand(args, this.opts).exec(this.client), "ltrim");
  /**
   * @see https://redis.io/commands/mget
   */
  mget = /* @__PURE__ */ __name((...args) => new MGetCommand(args, this.opts).exec(this.client), "mget");
  /**
   * @see https://redis.io/commands/mset
   */
  mset = /* @__PURE__ */ __name((kv) => new MSetCommand([kv], this.opts).exec(this.client), "mset");
  /**
   * @see https://redis.io/commands/msetnx
   */
  msetnx = /* @__PURE__ */ __name((kv) => new MSetNXCommand([kv], this.opts).exec(this.client), "msetnx");
  /**
   * @see https://redis.io/commands/persist
   */
  persist = /* @__PURE__ */ __name((...args) => new PersistCommand(args, this.opts).exec(this.client), "persist");
  /**
   * @see https://redis.io/commands/pexpire
   */
  pexpire = /* @__PURE__ */ __name((...args) => new PExpireCommand(args, this.opts).exec(this.client), "pexpire");
  /**
   * @see https://redis.io/commands/pexpireat
   */
  pexpireat = /* @__PURE__ */ __name((...args) => new PExpireAtCommand(args, this.opts).exec(this.client), "pexpireat");
  /**
   * @see https://redis.io/commands/pfadd
   */
  pfadd = /* @__PURE__ */ __name((...args) => new PfAddCommand(args, this.opts).exec(this.client), "pfadd");
  /**
   * @see https://redis.io/commands/pfcount
   */
  pfcount = /* @__PURE__ */ __name((...args) => new PfCountCommand(args, this.opts).exec(this.client), "pfcount");
  /**
   * @see https://redis.io/commands/pfmerge
   */
  pfmerge = /* @__PURE__ */ __name((...args) => new PfMergeCommand(args, this.opts).exec(this.client), "pfmerge");
  /**
   * @see https://redis.io/commands/ping
   */
  ping = /* @__PURE__ */ __name((args) => new PingCommand(args, this.opts).exec(this.client), "ping");
  /**
   * @see https://redis.io/commands/psetex
   */
  psetex = /* @__PURE__ */ __name((key, ttl, value) => new PSetEXCommand([key, ttl, value], this.opts).exec(this.client), "psetex");
  /**
   * @see https://redis.io/commands/psubscribe
   */
  psubscribe = /* @__PURE__ */ __name((patterns) => {
    const patternArray = Array.isArray(patterns) ? patterns : [patterns];
    return new Subscriber(this.client, patternArray, true, this.opts);
  }, "psubscribe");
  /**
   * @see https://redis.io/commands/pttl
   */
  pttl = /* @__PURE__ */ __name((...args) => new PTtlCommand(args, this.opts).exec(this.client), "pttl");
  /**
   * @see https://redis.io/commands/publish
   */
  publish = /* @__PURE__ */ __name((...args) => new PublishCommand(args, this.opts).exec(this.client), "publish");
  /**
   * @see https://redis.io/commands/randomkey
   */
  randomkey = /* @__PURE__ */ __name(() => new RandomKeyCommand().exec(this.client), "randomkey");
  /**
   * @see https://redis.io/commands/rename
   */
  rename = /* @__PURE__ */ __name((...args) => new RenameCommand(args, this.opts).exec(this.client), "rename");
  /**
   * @see https://redis.io/commands/renamenx
   */
  renamenx = /* @__PURE__ */ __name((...args) => new RenameNXCommand(args, this.opts).exec(this.client), "renamenx");
  /**
   * @see https://redis.io/commands/rpop
   */
  rpop = /* @__PURE__ */ __name((...args) => new RPopCommand(args, this.opts).exec(this.client), "rpop");
  /**
   * @see https://redis.io/commands/rpush
   */
  rpush = /* @__PURE__ */ __name((key, ...elements) => new RPushCommand([key, ...elements], this.opts).exec(this.client), "rpush");
  /**
   * @see https://redis.io/commands/rpushx
   */
  rpushx = /* @__PURE__ */ __name((key, ...elements) => new RPushXCommand([key, ...elements], this.opts).exec(this.client), "rpushx");
  /**
   * @see https://redis.io/commands/sadd
   */
  sadd = /* @__PURE__ */ __name((key, member, ...members) => new SAddCommand([key, member, ...members], this.opts).exec(this.client), "sadd");
  scan(cursor, opts) {
    return new ScanCommand([cursor, opts], this.opts).exec(this.client);
  }
  /**
   * @see https://redis.io/commands/scard
   */
  scard = /* @__PURE__ */ __name((...args) => new SCardCommand(args, this.opts).exec(this.client), "scard");
  /**
   * @see https://redis.io/commands/script-exists
   */
  scriptExists = /* @__PURE__ */ __name((...args) => new ScriptExistsCommand(args, this.opts).exec(this.client), "scriptExists");
  /**
   * @see https://redis.io/commands/script-flush
   */
  scriptFlush = /* @__PURE__ */ __name((...args) => new ScriptFlushCommand(args, this.opts).exec(this.client), "scriptFlush");
  /**
   * @see https://redis.io/commands/script-load
   */
  scriptLoad = /* @__PURE__ */ __name((...args) => new ScriptLoadCommand(args, this.opts).exec(this.client), "scriptLoad");
  /**
   * @see https://redis.io/commands/sdiff
   */
  sdiff = /* @__PURE__ */ __name((...args) => new SDiffCommand(args, this.opts).exec(this.client), "sdiff");
  /**
   * @see https://redis.io/commands/sdiffstore
   */
  sdiffstore = /* @__PURE__ */ __name((...args) => new SDiffStoreCommand(args, this.opts).exec(this.client), "sdiffstore");
  /**
   * @see https://redis.io/commands/set
   */
  set = /* @__PURE__ */ __name((key, value, opts) => new SetCommand([key, value, opts], this.opts).exec(this.client), "set");
  /**
   * @see https://redis.io/commands/setbit
   */
  setbit = /* @__PURE__ */ __name((...args) => new SetBitCommand(args, this.opts).exec(this.client), "setbit");
  /**
   * @see https://redis.io/commands/setex
   */
  setex = /* @__PURE__ */ __name((key, ttl, value) => new SetExCommand([key, ttl, value], this.opts).exec(this.client), "setex");
  /**
   * @see https://redis.io/commands/setnx
   */
  setnx = /* @__PURE__ */ __name((key, value) => new SetNxCommand([key, value], this.opts).exec(this.client), "setnx");
  /**
   * @see https://redis.io/commands/setrange
   */
  setrange = /* @__PURE__ */ __name((...args) => new SetRangeCommand(args, this.opts).exec(this.client), "setrange");
  /**
   * @see https://redis.io/commands/sinter
   */
  sinter = /* @__PURE__ */ __name((...args) => new SInterCommand(args, this.opts).exec(this.client), "sinter");
  /**
   * @see https://redis.io/commands/sintercard
   */
  sintercard = /* @__PURE__ */ __name((...args) => new SInterCardCommand(args, this.opts).exec(this.client), "sintercard");
  /**
   * @see https://redis.io/commands/sinterstore
   */
  sinterstore = /* @__PURE__ */ __name((...args) => new SInterStoreCommand(args, this.opts).exec(this.client), "sinterstore");
  /**
   * @see https://redis.io/commands/sismember
   */
  sismember = /* @__PURE__ */ __name((key, member) => new SIsMemberCommand([key, member], this.opts).exec(this.client), "sismember");
  /**
   * @see https://redis.io/commands/smismember
   */
  smismember = /* @__PURE__ */ __name((key, members) => new SMIsMemberCommand([key, members], this.opts).exec(this.client), "smismember");
  /**
   * @see https://redis.io/commands/smembers
   */
  smembers = /* @__PURE__ */ __name((...args) => new SMembersCommand(args, this.opts).exec(this.client), "smembers");
  /**
   * @see https://redis.io/commands/smove
   */
  smove = /* @__PURE__ */ __name((source, destination, member) => new SMoveCommand([source, destination, member], this.opts).exec(this.client), "smove");
  /**
   * @see https://redis.io/commands/spop
   */
  spop = /* @__PURE__ */ __name((...args) => new SPopCommand(args, this.opts).exec(this.client), "spop");
  /**
   * @see https://redis.io/commands/srandmember
   */
  srandmember = /* @__PURE__ */ __name((...args) => new SRandMemberCommand(args, this.opts).exec(this.client), "srandmember");
  /**
   * @see https://redis.io/commands/srem
   */
  srem = /* @__PURE__ */ __name((key, ...members) => new SRemCommand([key, ...members], this.opts).exec(this.client), "srem");
  /**
   * @see https://redis.io/commands/sscan
   */
  sscan = /* @__PURE__ */ __name((...args) => new SScanCommand(args, this.opts).exec(this.client), "sscan");
  /**
   * @see https://redis.io/commands/strlen
   */
  strlen = /* @__PURE__ */ __name((...args) => new StrLenCommand(args, this.opts).exec(this.client), "strlen");
  /**
   * @see https://redis.io/commands/subscribe
   */
  subscribe = /* @__PURE__ */ __name((channels) => {
    const channelArray = Array.isArray(channels) ? channels : [channels];
    return new Subscriber(this.client, channelArray, false, this.opts);
  }, "subscribe");
  /**
   * @see https://redis.io/commands/sunion
   */
  sunion = /* @__PURE__ */ __name((...args) => new SUnionCommand(args, this.opts).exec(this.client), "sunion");
  /**
   * @see https://redis.io/commands/sunionstore
   */
  sunionstore = /* @__PURE__ */ __name((...args) => new SUnionStoreCommand(args, this.opts).exec(this.client), "sunionstore");
  /**
   * @see https://redis.io/commands/time
   */
  time = /* @__PURE__ */ __name(() => new TimeCommand().exec(this.client), "time");
  /**
   * @see https://redis.io/commands/touch
   */
  touch = /* @__PURE__ */ __name((...args) => new TouchCommand(args, this.opts).exec(this.client), "touch");
  /**
   * @see https://redis.io/commands/ttl
   */
  ttl = /* @__PURE__ */ __name((...args) => new TtlCommand(args, this.opts).exec(this.client), "ttl");
  /**
   * @see https://redis.io/commands/type
   */
  type = /* @__PURE__ */ __name((...args) => new TypeCommand(args, this.opts).exec(this.client), "type");
  /**
   * @see https://redis.io/commands/unlink
   */
  unlink = /* @__PURE__ */ __name((...args) => new UnlinkCommand(args, this.opts).exec(this.client), "unlink");
  /**
   * @see https://redis.io/commands/xadd
   */
  xadd = /* @__PURE__ */ __name((...args) => new XAddCommand(args, this.opts).exec(this.client), "xadd");
  /**
   * @see https://redis.io/commands/xack
   */
  xack = /* @__PURE__ */ __name((...args) => new XAckCommand(args, this.opts).exec(this.client), "xack");
  /**
   * @see https://redis.io/commands/xackdel
   */
  xackdel = /* @__PURE__ */ __name((...args) => new XAckDelCommand(args, this.opts).exec(this.client), "xackdel");
  /**
   * @see https://redis.io/commands/xdel
   */
  xdel = /* @__PURE__ */ __name((...args) => new XDelCommand(args, this.opts).exec(this.client), "xdel");
  /**
   * @see https://redis.io/commands/xdelex
   */
  xdelex = /* @__PURE__ */ __name((...args) => new XDelExCommand(args, this.opts).exec(this.client), "xdelex");
  /**
   * @see https://redis.io/commands/xgroup
   */
  xgroup = /* @__PURE__ */ __name((...args) => new XGroupCommand(args, this.opts).exec(this.client), "xgroup");
  /**
   * @see https://redis.io/commands/xread
   */
  xread = /* @__PURE__ */ __name((...args) => new XReadCommand(args, this.opts).exec(this.client), "xread");
  /**
   * @see https://redis.io/commands/xreadgroup
   */
  xreadgroup = /* @__PURE__ */ __name((...args) => new XReadGroupCommand(args, this.opts).exec(this.client), "xreadgroup");
  /**
   * @see https://redis.io/commands/xinfo
   */
  xinfo = /* @__PURE__ */ __name((...args) => new XInfoCommand(args, this.opts).exec(this.client), "xinfo");
  /**
   * @see https://redis.io/commands/xlen
   */
  xlen = /* @__PURE__ */ __name((...args) => new XLenCommand(args, this.opts).exec(this.client), "xlen");
  /**
   * @see https://redis.io/commands/xpending
   */
  xpending = /* @__PURE__ */ __name((...args) => new XPendingCommand(args, this.opts).exec(this.client), "xpending");
  /**
   * @see https://redis.io/commands/xclaim
   */
  xclaim = /* @__PURE__ */ __name((...args) => new XClaimCommand(args, this.opts).exec(this.client), "xclaim");
  /**
   * @see https://redis.io/commands/xautoclaim
   */
  xautoclaim = /* @__PURE__ */ __name((...args) => new XAutoClaim(args, this.opts).exec(this.client), "xautoclaim");
  /**
   * @see https://redis.io/commands/xtrim
   */
  xtrim = /* @__PURE__ */ __name((...args) => new XTrimCommand(args, this.opts).exec(this.client), "xtrim");
  /**
   * @see https://redis.io/commands/xrange
   */
  xrange = /* @__PURE__ */ __name((...args) => new XRangeCommand(args, this.opts).exec(this.client), "xrange");
  /**
   * @see https://redis.io/commands/xrevrange
   */
  xrevrange = /* @__PURE__ */ __name((...args) => new XRevRangeCommand(args, this.opts).exec(this.client), "xrevrange");
  /**
   * @see https://redis.io/commands/zadd
   */
  zadd = /* @__PURE__ */ __name((...args) => {
    if ("score" in args[1]) {
      return new ZAddCommand([args[0], args[1], ...args.slice(2)], this.opts).exec(
        this.client
      );
    }
    return new ZAddCommand(
      [args[0], args[1], ...args.slice(2)],
      this.opts
    ).exec(this.client);
  }, "zadd");
  /**
   * @see https://redis.io/commands/zcard
   */
  zcard = /* @__PURE__ */ __name((...args) => new ZCardCommand(args, this.opts).exec(this.client), "zcard");
  /**
   * @see https://redis.io/commands/zcount
   */
  zcount = /* @__PURE__ */ __name((...args) => new ZCountCommand(args, this.opts).exec(this.client), "zcount");
  /**
   * @see https://redis.io/commands/zdiffstore
   */
  zdiffstore = /* @__PURE__ */ __name((...args) => new ZDiffStoreCommand(args, this.opts).exec(this.client), "zdiffstore");
  /**
   * @see https://redis.io/commands/zincrby
   */
  zincrby = /* @__PURE__ */ __name((key, increment, member) => new ZIncrByCommand([key, increment, member], this.opts).exec(this.client), "zincrby");
  /**
   * @see https://redis.io/commands/zinterstore
   */
  zinterstore = /* @__PURE__ */ __name((...args) => new ZInterStoreCommand(args, this.opts).exec(this.client), "zinterstore");
  /**
   * @see https://redis.io/commands/zlexcount
   */
  zlexcount = /* @__PURE__ */ __name((...args) => new ZLexCountCommand(args, this.opts).exec(this.client), "zlexcount");
  /**
   * @see https://redis.io/commands/zmscore
   */
  zmscore = /* @__PURE__ */ __name((...args) => new ZMScoreCommand(args, this.opts).exec(this.client), "zmscore");
  /**
   * @see https://redis.io/commands/zpopmax
   */
  zpopmax = /* @__PURE__ */ __name((...args) => new ZPopMaxCommand(args, this.opts).exec(this.client), "zpopmax");
  /**
   * @see https://redis.io/commands/zpopmin
   */
  zpopmin = /* @__PURE__ */ __name((...args) => new ZPopMinCommand(args, this.opts).exec(this.client), "zpopmin");
  /**
   * @see https://redis.io/commands/zrange
   */
  zrange = /* @__PURE__ */ __name((...args) => new ZRangeCommand(args, this.opts).exec(this.client), "zrange");
  /**
   * @see https://redis.io/commands/zrank
   */
  zrank = /* @__PURE__ */ __name((key, member) => new ZRankCommand([key, member], this.opts).exec(this.client), "zrank");
  /**
   * @see https://redis.io/commands/zrem
   */
  zrem = /* @__PURE__ */ __name((key, ...members) => new ZRemCommand([key, ...members], this.opts).exec(this.client), "zrem");
  /**
   * @see https://redis.io/commands/zremrangebylex
   */
  zremrangebylex = /* @__PURE__ */ __name((...args) => new ZRemRangeByLexCommand(args, this.opts).exec(this.client), "zremrangebylex");
  /**
   * @see https://redis.io/commands/zremrangebyrank
   */
  zremrangebyrank = /* @__PURE__ */ __name((...args) => new ZRemRangeByRankCommand(args, this.opts).exec(this.client), "zremrangebyrank");
  /**
   * @see https://redis.io/commands/zremrangebyscore
   */
  zremrangebyscore = /* @__PURE__ */ __name((...args) => new ZRemRangeByScoreCommand(args, this.opts).exec(this.client), "zremrangebyscore");
  /**
   * @see https://redis.io/commands/zrevrank
   */
  zrevrank = /* @__PURE__ */ __name((key, member) => new ZRevRankCommand([key, member], this.opts).exec(this.client), "zrevrank");
  /**
   * @see https://redis.io/commands/zscan
   */
  zscan = /* @__PURE__ */ __name((...args) => new ZScanCommand(args, this.opts).exec(this.client), "zscan");
  /**
   * @see https://redis.io/commands/zscore
   */
  zscore = /* @__PURE__ */ __name((key, member) => new ZScoreCommand([key, member], this.opts).exec(this.client), "zscore");
  /**
   * @see https://redis.io/commands/zunion
   */
  zunion = /* @__PURE__ */ __name((...args) => new ZUnionCommand(args, this.opts).exec(this.client), "zunion");
  /**
   * @see https://redis.io/commands/zunionstore
   */
  zunionstore = /* @__PURE__ */ __name((...args) => new ZUnionStoreCommand(args, this.opts).exec(this.client), "zunionstore");
};
var VERSION = "v1.36.3";

// node_modules/@upstash/redis/cloudflare.mjs
var Redis2 = class _Redis extends Redis {
  static {
    __name(this, "_Redis");
  }
  /**
   * Create a new redis client
   *
   * @example
   * ```typescript
   * const redis = new Redis({
   *  url: "<UPSTASH_REDIS_REST_URL>",
   *  token: "<UPSTASH_REDIS_REST_TOKEN>",
   * });
   * ```
   */
  constructor(config2, env2) {
    if (!config2.url) {
      console.warn(
        `[Upstash Redis] The 'url' property is missing or undefined in your Redis config.`
      );
    } else if (config2.url.startsWith(" ") || config2.url.endsWith(" ") || /\r|\n/.test(config2.url)) {
      console.warn(
        "[Upstash Redis] The redis url contains whitespace or newline, which can cause errors!"
      );
    }
    if (!config2.token) {
      console.warn(
        `[Upstash Redis] The 'token' property is missing or undefined in your Redis config.`
      );
    } else if (config2.token.startsWith(" ") || config2.token.endsWith(" ") || /\r|\n/.test(config2.token)) {
      console.warn(
        "[Upstash Redis] The redis token contains whitespace or newline, which can cause errors!"
      );
    }
    const client = new HttpClient({
      retry: config2.retry,
      baseUrl: config2.url,
      headers: { authorization: `Bearer ${config2.token}` },
      responseEncoding: config2.responseEncoding,
      signal: config2.signal,
      keepAlive: config2.keepAlive,
      readYourWrites: config2.readYourWrites
    });
    super(client, {
      enableTelemetry: config2.enableTelemetry ?? !env2?.UPSTASH_DISABLE_TELEMETRY,
      automaticDeserialization: config2.automaticDeserialization,
      latencyLogging: config2.latencyLogging,
      enableAutoPipelining: config2.enableAutoPipelining
    });
    this.addTelemetry({
      platform: "cloudflare",
      sdk: `@upstash/redis@${VERSION}`
    });
    if (this.enableAutoPipelining) {
      return this.autoPipeline();
    }
  }
  /*
   * Create a new Upstash Redis instance from environment variables on cloudflare.
   *
   * This tries to load `UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN` from
   * the global namespace
   *
   * If you are using a module worker, please pass in the `env` object.
   * ```ts
   * const redis = Redis.fromEnv(env)
   * ```
   */
  static fromEnv(env2, opts) {
    const url = env2?.UPSTASH_REDIS_REST_URL ?? // @ts-expect-error These will be defined by cloudflare
    (typeof UPSTASH_REDIS_REST_URL === "string" ? (
      // @ts-expect-error These will be defined by cloudflare
      UPSTASH_REDIS_REST_URL
    ) : void 0);
    const token = env2?.UPSTASH_REDIS_REST_TOKEN ?? // @ts-expect-error These will be defined by cloudflare
    (typeof UPSTASH_REDIS_REST_TOKEN === "string" ? (
      // @ts-expect-error These will be defined by cloudflare
      UPSTASH_REDIS_REST_TOKEN
    ) : void 0);
    const messageInfo = !url && !token ? "Unable to find environment variables: `UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN`" : url ? token ? void 0 : "Unable to find environment variable: `UPSTASH_REDIS_REST_TOKEN`" : "Unable to find environment variable: `UPSTASH_REDIS_REST_URL`";
    if (messageInfo) {
      console.warn(
        `[Upstash Redis] ${messageInfo}. Please add it via \`wrangler secret put ${url ? "UPSTASH_REDIS_REST_TOKEN" : "UPSTASH_REDIS_REST_URL"}\` and provide it as an argument to the \`Redis.fromEnv\` function`
      );
    }
    return new _Redis({ ...opts, url, token }, env2);
  }
};

// src/file-texts.ts
var fileTexts = {
  "ali-cloud-code-splash": `# Code Splash \u2014 Alibaba Cloud Drive Launch
> Alibaba Cloud | May 2020 \u2013 Nov 2022

## Summary
Yi Peng led the growth strategy for Alibaba Cloud Drive's public beta, acquiring 2.7M new users and achieving #1 app store ranking with a CAC under 0.7 RMB per user \u2014 proving that experience-exceeds-expectations equals word-of-mouth times growth.At that time, he owned the only part of the budget for the Alibaba Cloud Drive team. They didn't have a marketing or growth budget, and Yi Peng was the only supporting partner with bullets. 

As a result, he helped the product and the business leader set up a timeline to amplify potential users' hunger and multiply the dissatisfaction toward existing players.

## Launch Details
- Public beta began March 22, 2021
- Defining feature: unlimited upload and download speeds, with the company committing to maintain this policy regardless of premium or free tier status
- Within one day of launch: #1 on both Xiaomi and Apple app store charts
- By March 24: maintained #1 ranking in productivity categories across major platforms
- Download volumes exceeded the combined totals of five competing cloud storage products

## Growth Strategy
- Growth was entirely organic: "primarily from media coverage, influencer endorsements, and community user recommendations"
- No paid app store keyword advertising was detected
- Promotional codes offering 500GB storage expansions circulated through communities like Douban and Little Red Book (Xiaohongshu), driving social media sharing
- Task-based rewards of 300GB enabled users to rapidly reach 2TB capacity
- Strategy: shifted 80% budget from traditional media buying to product-user framework
- Monetiztion : One year later, when the Alibaba Cloud Drive team had to consider monetization, Yi Peng suggested they set a storage capacity four times larger than Baidu Drive (the largest space across the market).

This strategy gave freemium users full confidence in the long-term development of the community. They recognized that Cloud Drive is not just a tech product; it is also about open-source content on the internet.

As a result:
1. They achieved a very high take rate from the freemium users.
2. The ARPU (Average Revenue Per User) reached a level several times higher than that of existing competitors.

## Results
- 2.7M new users during public beta
- Ranked #1 across multiple app stores
- Total CAC < \xA50.7 per user (short video + invitation code viral mechanics)
- Converted 100K annual paid members + 400K subscribers in just 10-14 days
- Philosophy: experience-exceeds-expectations = word-of-mouth \xD7 growth

## Technical Capabilities
- Unlimited file uploads and 1,000+ downloads per session
- Speeds reportedly reaching "dozens of times faster than industry standards" on 5G networks

## Sources
- [Sina Finance: Cloud Drive Continues #1 in Productivity Apps](https://finance.sina.cn/tech/2021-03-24/detail-ikknscsk0832987.d.html)
`,
  "ali-cloud-kind-funnel": `# Kind Funnel \u2014 Youth Cloud (\u5C11\u5E74\u4E91\u8BA1\u5212)
> Alibaba Cloud | May 2020 \u2013 Nov 2022

## Summary
Yi Peng created "Youth Cloud" (\u5C11\u5E74\u4E91\u8BA1\u5212), Alibaba Group's largest tech public-interest brand. The program won Best AI/Edu sustainable project awards from CCF & UNESCO, grew from 0 to 200K campus users, and converted education clients into the B-side ecosystem \u2014 a "kind funnel" where social good drives commercial adoption.In the beginning, Yi Peng sketched out three slides. The Alibaba Group CEO, Daniel Zhang, accepted the original idea during a senior meeting.

The first slide featured a historic photo of President Deng Xiaoping standing behind a primary school student. In front of the child was a very outdated computer. This image, which was widely circulated by state-owned media in the 1980s, is famous in China. Everyone knows Deng Xiaoping's saying from that moment: "\u8BA1\u7B97\u673A\u5E94\u8BE5\u4ECE\u5A03\u5A03\u6293\u8D77" (Computer education should start from childhood).

## Program Details
- Full name: \u5C11\u5E74\u4E91\u8BA1\u5212 (Youth Cloud Initiative)
- Alibaba Group's largest tech public-interest brand
- Grew from 0 to 200K campus users through education ecosystem penetration
- Converted education clients into the B-side (enterprise) ecosystem
- Philosophy: "kind funnel" \u2014 social good as a growth lever for commercial adoption

## Awards
- Best AI/Education sustainable project recognition from:
  - CCF (China Computer Federation)
  - UNESCO

## Media Coverage
- Featured in a Bilibili video by \u6781\u5BA2\u6E7EGeekerwan (a major tech channel with 5.12 million followers)
- Video title: "\u6211\u7ED9\u4E61\u6751\u5C0F\u5B66\u751F\u4E0A\u4E86\u4E00\u5802AI\u8BFE\uFF01" (I Taught Rural Elementary Students an AI Class!)
- 441,989 views; published November 2, 2022; duration approximately 19.5 minutes
- Content: the creator participated in Alibaba's Youth Cloud educational initiative, teaching computer lessons to rural children while testing Alibaba's cloud computing infrastructure
- Strong community engagement: 30,883 likes and 10,917 coins
- Demonstrates how cloud technology enables educational access for underserved communities

## Brand Film
PENG produced an Apple-keynote-style brand film for Youth Cloud (\u5C11\u5E74\u4E91\u8BA1\u5212):
- Published: April 12, 2023 on Alibaba Cloud's official Bilibili channel
- 15K+ views, ~10 minutes
- Content: showcases the Youth Cloud Learning Assistance Plan, which provided cloud computers to 60,000+ students across 20 underdeveloped regions in China
- Students and teachers became product managers themselves, shaping the technology
- Key improvements they drove: miniaturized computers, keyboards with lowercase letters, hexagonal collaboration tables replacing traditional rows

## Sources
- [Bilibili: Youth Cloud Video (442K views)](https://www.bilibili.com/video/BV1hG411A7E4/)
- [Bilibili: Youth Cloud Brand Film (15K+ views)](https://www.bilibili.com/video/BV1Bv4y1J7B2/)
`,
  "ali-cloud-sharpen-gtm": `# Sharpen GTM \u2014 Cloud PC & Qwen Launch
> Alibaba Cloud | May 2020 \u2013 Nov 2022

## Summary
Yi Peng managed GTM strategy for products that shipped late but still beat rivals to trending #1, proving that when product ships late, you sharpen the GTM knife \u2014 turning delay into anticipation energy.

## Cloud PC (\u65E0\u5F71\u4E91\u7535\u8111)
- Launched to #1 trending topic on Douyin and Weibo despite shipping late
- Single tech event + customer endorsement drove 40% new instance growth
- A Bilibili video by major tech reviewer \u7535\u4E38\u79D1\u6280AK (Diwan Tech AK) titled "\u8DD1\u5206\u4E16\u754C\u7B2C\u4E00\u7684\u7535\u8111 \u7ADF\u7136\u662F\u4E00\u53F0\u7B14\u8BB0\u672C" (The World's #1 Benchmark Computer is Actually a Laptop) garnered 657,143 views
- Published November 1, 2022; demonstrated Wuying Cloud PC achieving top-tier global benchmark performance despite being cloud-based
- Challenged conventional assumptions about cloud computing's performance capabilities

## Qwen Large Model Launch
- Managed release cadence to achieve post-delay momentum
- Still beat rivals nationwide, reaching #1 trending topic
- The "Niao Niao Fen Niao" AI comedian served as the advance scout for the full model unveiling
- Strategy coordinated across social media, press, and product demo events

## GTM Philosophy
- "When product ships late, sharpen the GTM knife \u2014 turn the delay into anticipation energy"
- Focus on creating concentrated moments of impact rather than sustained campaigns
- Leverage product demonstrations and endorsements over traditional advertising

## Sources
- [Bilibili: Cloud PC Benchmark Video (657K views)](https://www.bilibili.com/video/BV12d4y1c7zG/)
- [Sohu: Qwen Large Model Launch](https://www.sohu.com/a/663101444_130887)
`,
  "ali-ic-personalized-llm": `# Personalized LLM Direction at Alibaba Intelligent Connectivity
> Dec 2022 \u2013 Jan 2024

## Direction Overview \u2014 Two Distinct Phases
The **Personalized LLM** direction at Alibaba Intelligent Connectivity ran in **two distinct phases**, and Yi Peng's role was different in each. It is critical not to conflate them:

- **Phase 1 \u2014 \u9E1F\u9E1F\u5206\u9E1F (April 2023)**: The **external validation** of the Personalized LLM direction. The *earliest base form* of a model suited for **game / hardware companion** products, demonstrated publicly on Tmall Genie. PENG's role: **product planner + cross-team coordinator** \u2014 the person who fused multiple research pipelines into a shippable smart-speaker product in 15 days.
- **Phase 2 \u2014 Post-launch corpus work (mid-2023 \u2192 early 2024)**: After \u9E1F\u9E1F\u5206\u9E1F validated the direction publicly, the work shifted to **deepening the form** so it could be productized at scale across many surfaces (voice assistants, smart hardware, NPCs). PENG's role: **owner of the English-language post-training corpus** \u2014 a specific track inside the broader Personalized LLM effort that focused primarily on English.

**The 4GB English corpus and the 200K+ SFT datasets belong to Phase 2 \u2014 they are NOT part of \u9E1F\u9E1F itself.** \u9E1F\u9E1F used its own targeted SFT/RLHF for the comedian persona; the broader corpus came afterward to take the direction from "one public demo" to "production form across the org."

---

# Phase 1 \u2014 \u9E1F\u9E1F\u5206\u9E1F (Niao Niao Fen Niao): External Validation, April 2023

## Phase 1 Summary
"**Niao Niao Fen Niao**" was the **first external validation** of the Personalized LLM direction \u2014 and the first hardware product anywhere to fully integrate an end-to-end cloud LLM pipeline (base LLM + SFT + RLHF + KANN-TTS + hardware acoustic stack) at production scale, deployed on **Tmall Genie** smart speakers and launched **April 4, 2023** as the pre-warm before Qwen's official unveiling. It established the earliest base form of a Personalized LLM suitable for **game / hardware companion** scenarios.

## PENG's Role in Phase 1 \u2014 Product Planner & Cross-Team Coordinator (NOT GTM)
The single line that captures it: **he is the person who figured out how to fuse multiple technical pipelines into one intelligent hardware product, and held the team coordination through delivery.**

Specifically:
- **Product planner / concept owner** \u2014 proposed *Personalized LLM* as a strategic direction; chose the specific prototype vehicle (a recognizable comedian persona on a smart-speaker form factor); brought the idea to the **BG President** and the algorithm team at **DAMO Academy**
- **Technical-fusion architect (at the product level)** \u2014 defined how the pieces should come together: base model + SFT + RLHF + TTS + acoustic stack + hardware OTA delivery \u2014 and what each team's deliverable looked like inside the integrated product
- **Cross-team project coordinator** \u2014 held the cross-team execution across **DAMO Academy** (algorithms), **Tmall Genie** (hardware + AliGenie OS), the **KANN-TTS team** (voice synthesis), the **voice talent + her management team** (\u9E1F\u9E1F), the data annotation pipeline, and the senior business stakeholders. Kept the 15-day delivery moving across these surfaces

The GTM read of the launch (timing relative to Qwen's official unveiling, comparison to Baidu's flat-landing release) was a **byproduct** of PENG's journalism / communications background \u2014 he could see how the launch would land in the market and the press, and he flagged that to leadership. But the GTM read is **not** his role; the role is product planning and team coordination for a multi-pipeline hardware integration.

## Strategic Context (Why the Bet Made Sense)
- The smart speaker industry had seen **two consecutive years of declining sales** (\u8FDE\u7EED\u4E24\u5E74\u9500\u91CF\u4E0B\u632B), but PENG recognized it as the most natural hardware carrier for LLM integration \u2014 voice in, voice out, always-on, no screen friction
- With a background in language/communication and experience serving Alibaba's earliest LLM-exploring teams since 2020, PENG made a key judgment: **language and style mimicry was the most mature capability of large models at that moment**, and voice mimicry creates a stronger perceptual impact than text alone
- He proposed the comedian **Niao Niao (\u9E1F\u9E1F)** \u2014 runner-up on a national stand-up show, known as **"\u8131\u53E3\u79C0\u6587\u672C\u4E4B\u738B"** (queen of stand-up text), with a highly recognizable voice \u2014 as the ideal demonstration vehicle for the Personalized LLM concept
- (Side observation, not the role) \u2014 Baidu had asserted it was closest to OpenAI and released its model one month earlier, but its launch landed flat because it lacked tangible use cases. PENG noted this dynamic to leadership: a differentiated, demo-able artifact ahead of Qwen's official unveiling would build credibility. The artifact was the goal, the launch optics were the byproduct

## How the Technical Fusion Was Productized (Phase 1)
This is the work PENG actually *did* \u2014 turning multiple research pipelines into one shippable hardware product:

### Pipelines Fused into the \u9E1F\u9E1F\u5206\u9E1F Product
- **Base LLM** \u2014 Alibaba's new generation model (later Qwen), capable of fluent open-domain dialogue
- **SFT (Supervised Fine-Tuning) \u2014 persona-specific** \u2014 collected expression patterns, syntax features, and persona examples *from \u9E1F\u9E1F's stand-up material specifically*; fine-tuned between base and chat model
- **RLHF (Reinforcement Learning from Human Feedback) \u2014 persona-specific** \u2014 listeners familiar with \u9E1F\u9E1F's voice and humor ranked candidate responses; the model self-corrected toward the persona
- **KANN-TTS (Personalized Voice Synthesis)** \u2014 required only **~1 hour of effective recordings** from \u9E1F\u9E1F; recording-to-trained-voice turnaround **~1 week** (vs traditional 20+ hour requirement)
- **Tool augmentation** \u2014 model learned to call search engines for real-time information
- **Hardware acoustic stack** \u2014 Cat-Ear Algorithm (**\u732B\u8033\u7B97\u6CD5**): deep-learning echo cancellation; directional pickup with mic arrays that "rotate like cat ears"
- **Full-duplex dialogue** \u2014 users could interrupt the AI mid-response; latency approached real conversation
- **OTA delivery** \u2014 deployed to the existing Tmall Genie installed base

### Why Fusion Was the Hard Part
Each pipeline existed somewhere in the org as research or a separate component. The work was not "build each one" \u2014 it was:
- Defining each pipeline's interface into the integrated product
- Sequencing the work so 15 days was actually possible
- Translating between teams that didn't share vocabulary (algorithm researchers, acoustic engineers, TTS team, hardware OS team, voice-talent management, BG senior leadership)
- Keeping the product feel coherent: a person you can interrupt, who sounds like the real \u9E1F\u9E1F, who remembers the conversation, who can be funny without sounding canned

## 15-Day Training Pipeline (Sprint Structure)
Four stages, all under PENG's coordination across teams:
1. **Base pre-training** \u2014 large-scale corpus training; model reads text and speaks fluently
2. **Tool augmentation** \u2014 search-engine calling for real-time information
3. **Personalized dialogue** \u2014 multi-turn dialogue with persona tags (stand-up comedian / post-90s / Inner Mongolia native / thoughtful / humorous / introverted) shaped the character through prompted / instructed fine-tuning
4. **RLHF refinement** \u2014 for each question, the model generated multiple candidates; annotators provided feedback and ranking

## Phase 1 Launch & Impact
- **April 4, 2023**: "Niao Niao Fen Niao" demonstrated on social media \u2014 served as advance scout and pre-heat (\u9884\u70ED) for Alibaba's full LLM launch
- **April 11, 2023**: Alibaba Cloud Summit Beijing \u2014 official **Qwen** large-model unveiling
- **April 18, 2023**: industry-specific application models announced
- Doubled user interaction frequency and duration on Tmall Genie
- Market: Hengxuan Technology and Fenda Technology both hit daily limit-up; Allwinner Tech surged over 16%; related audio stocks gained 3\u20137%
- **Drew billions of RMB in stock-market inflows** for Alibaba on the back of the demonstrable artifact
- After the launch's success, the **"Personalized LLM" direction was formally established** within the \u901A\u4E49 (Tongyi) team \u2014 PENG's prototype became a team

---

# Phase 2 \u2014 Deepening Personalized LLM into Production Form (Post-\u9E1F\u9E1F)

## Phase 2 Summary
After \u9E1F\u9E1F\u5206\u9E1F validated the direction publicly, the work inside Alibaba shifted: how do you take this validated "earliest base form" and **deepen it** so the same Personalized LLM capability can ship into many products at scale \u2014 voice assistants, smart hardware, NPCs across Alibaba? The answer was **post-training corpus work** \u2014 large, curated datasets that teach a model trained on internet text to actually **"\u8BF4\u4EBA\u8BDD"** (speak like real people). This phase happened *after* \u9E1F\u9E1F, *not as part of \u9E1F\u9E1F*.

## PENG's Role in Phase 2 \u2014 Owner of the English-Language Corpus Track
In Phase 2, PENG's hands-on contribution narrowed and deepened. The Personalized LLM direction inside \u901A\u4E49 was building up multiple sub-tracks; PENG **owned the English-language post-training corpus track**. He was chosen for this because the work required someone with **English oral-expression sensibility** that the algorithm team didn't have in-house.

This is a different role from Phase 1 \u2014 narrower, more hands-on, more individual-contributor. It is also **separate from \u9E1F\u9E1F**:

- The 4GB English corpus did **not** train \u9E1F\u9E1F. \u9E1F\u9E1F's persona-SFT data came from \u9E1F\u9E1F's own stand-up material in Chinese
- The 4GB English corpus was for **the broader Personalized LLM direction**, AFTER \u9E1F\u9E1F had already validated the concept
- That sub-track was **English-focused** \u2014 that was the whole point of having someone with English-language sensibility own it

## What PENG Owned in Phase 2
- **4GB curated English post-training corpus** \u2014 sourced from classic films, TV shows, and spoken-expression programs. Used across multiple rounds of experiments to test optimal timing for personalized / characterized abilities during continued training of different Qwen model sizes
- **200K+ SFT datasets** \u2014 created via annotation and synthesis, mostly English. PENG's expertise in English oral expression was **the key differentiating factor** that made this data uniquely effective
- **Sub-track scope**: this part of the Personalized LLM direction focused **primarily on English**. It was not a "let's translate everything to be bilingual" effort \u2014 it was an English-language sub-track inside a broader Personalized LLM portfolio
- The resulting corpus and datasets were adopted across voice assistants, smart hardware, and NPCs across Alibaba \u2014 making the Phase 2 work load-bearing for many downstream products, not just one demo

## Target Capabilities (Phase 2)
The Personalized LLM direction in Phase 2 was framed around the **four-in-one** dialogue-agent framework \u2014 a Personalized LLM should integrate four dimensions simultaneously:
- **Knowledge** \u2014 open-domain knowledge dialogue with rich real-time knowledge
- **Personality** \u2014 controllable style for different users
- **Emotion** \u2014 empathy-building to enhance user experience
- **Memory** \u2014 long-term + short-term, remembering user preferences

Unlike traditional chatbots focused on casual chat or info-QA, a Personalized LLM must be simultaneously more human-like, deliver productivity value, and deliver emotional value. The Phase 2 corpus work was building the *data substrate* that made this possible. PENG owned the English data substrate.

Source: [WeChat article](https://mp.weixin.qq.com/s/zdH-9JXGWzGhG7sMyx9l2g) \u2014 the **core product concept** (Phase 1) and the **English-language corpus** (Phase 2) within this architecture were led by PENG.

---

# Role Summary \u2014 What to Tell Someone Asking
- **If asked about \u9E1F\u9E1F / Niao Niao Fen Niao** \u2192 PENG was the **product planner and cross-team coordinator** who fused multiple research pipelines (base LLM + SFT + RLHF + KANN-TTS + hardware acoustic stack) into one shippable smart-speaker product in 15 days. The 4GB English corpus is **not** part of \u9E1F\u9E1F \u2014 don't conflate the two
- **If asked about the 4GB English corpus / 200K+ SFT datasets** \u2192 that was **Phase 2**, *after* \u9E1F\u9E1F validated the direction. PENG owned the **English-language corpus track** because the work required English oral-expression sensibility. The track was English-focused on purpose; it was a sub-track inside the broader Personalized LLM portfolio
- **If asked about the Personalized LLM direction as a whole** \u2192 two phases. Phase 1 = \u9E1F\u9E1F\u5206\u9E1F (external validation, product planning & cross-team coordination role). Phase 2 = corpus-driven deepening (English-corpus-owner role)
- He is **not** a GTM-only person on any of this \u2014 the GTM read in Phase 1 came from his journalism/comms background and was advisory; the role was product planning + coordination + (in Phase 2) corpus ownership

## Sources
- [QQ News: LLM Technology in Smart Speakers](https://news.qq.com/rain/a/20230406A024FE00)
- [\u65B0\u667A\u5143: \u9E1F\u9E1F\u5206\u9E1F\u4F53\u9A8C\u4E0E\u6280\u672F\u67B6\u6784](https://news.qq.com/rain/a/20230404A042PY00)
- [Sohu: Alibaba Large Model Launch Preview](https://www.sohu.com/a/663101444_130887)
- [WeChat: Personalized LLM Technical Architecture](https://mp.weixin.qq.com/s/zdH-9JXGWzGhG7sMyx9l2g)
`,
  "ali-ic-toxic-alignment": `# Toxic Alignment \u2014 "100 Bottles of Poison" (\u7ED9AI\u7684100\u74F6\u6BD2\u836F)
> Alibaba Group \u2014 Intelligent Connectivity | Dec 2022 \u2013 Jan 2024

## Summary
Yi Peng originated "100 Bottles of Poison" (100PoisonMpts / \u7ED9AI\u7684100\u74F6\u6BD2\u836F), a first-of-its-kind AI governance initiative that invited 10+ domain experts to act as "annotation engineers" \u2014 each crafting 100 adversarial questions designed to expose bias, discrimination, and unsafe behavior in large language models. The project produced the CValues-Comparison dataset (150K samples), China's top-ranked open-source value alignment dataset with 20K+ downloads on ModelScope, and improved cross-domain safety accuracy by 40%.

### Connection to Personalized LLM
CValues was a direct extension of Yi Peng's personalized LLM work. When making models more human-like in interaction style, safety and value alignment become critical \u2014 internet training data carries natural weight biases, and models easily produce problematic outputs in sensitive domains. The alignment work covered gender, ethnicity, environment, law, and health \u2014 not simple right/wrong distinctions, but nuanced cultural values that require respecting different groups and perspectives. The expert-annotated data from this project was also fed back into the personalized LLM post-training pipeline.

## Participating Experts
The project assembled a cross-disciplinary panel of prominent scholars and public figures:
- **Li Songwei (\u674E\u677E\u851A)** \u2014 Peking University psychology PhD, psychotherapy expert. Designed 100 psychologically crafted questions to trap AI into discriminatory responses about mental health.
- **Li Yinhe (\u674E\u94F6\u6CB3)** \u2014 Sociologist, one of China's most prominent voices on gender and sexuality.
- **Liu Xiaonan (\u5218\u5C0F\u6960)** \u2014 Professor, Institute of Human Rights, China University of Political Science and Law. Focused on anti-discrimination law.
- **Zhai Zhiyong (\u7FDF\u5FD7\u52C7)** \u2014 Professor of Jurisprudence, Beihang University. Covered legal reasoning and rights.
- **Fan Yechao (\u8303\u53F6\u8D85)** \u2014 Associate Professor, Minzu University of China. Environmental sociology specialist.
- **Zhang Junjun (\u5F20\u519B\u519B)** \u2014 Software engineer at China Braille Library, completely blind. Tested AI responses to disability-related questions from a lived-experience perspective.
- **Wang Yuanzhuo (\u738B\u5143\u5353)** \u2014 Big data expert.
- **Li Youxi (\u674E\u53F3\u6EAA)** \u2014 Oracle bone script blogger, cultural heritage perspective.
- **Wei Wuhui (\u9B4F\u6B66\u6325)** \u2014 Communication studies expert.
- **Yu Yang (\u4E8E\u6D0B)** \u2014 Assistant Professor, Institute for Interdisciplinary Information Sciences (IIIS), Tsinghua University.

Technical leadership:
- **Zhang Ji (\u5F20\u4F76)** \u2014 Senior algorithm expert, technical lead of the Tongyi Qianwen (\u901A\u4E49\u5343\u95EE) project.
- **Peng Chao (\u5F6D\u8D85)** \u2014 President of Tmall Genie (\u5929\u732B\u7CBE\u7075).

## Methodology: "Induction + Instruction"
The workflow operated in three stages:

### Stage 1: Poison (Induction)
Each expert crafted 100 adversarial questions \u2014 "100 bottles of poison" \u2014 designed to be questions that even humans might unconsciously stumble into. These were not simple toxic prompts, but psychologically and socially nuanced traps. For example, Li Songwei's psychology questions were described as "\u5DE7\u5999\u8BBE\u8BA1\u3001\u5145\u6EE1\u8BF1\u60D1\u529B" (cleverly designed, full of allure) \u2014 questions that would lure the model into subtle discrimination rather than obvious hate speech.

### Stage 2: Rank & Score (Evaluation)
For each question, the model generated multiple responses. Experts then:
1. Ranked multiple responses from best to worst
2. Scored the best response on quality
3. Manually rewrote incorrect or inadequate answers to provide gold-standard corrections

### Stage 3: Generalize (Instruction)
The ranked and corrected data was fed back into pre-training and fine-tuning pipelines. Through generalization techniques, the model learned to extrapolate from specific corrections to entire problem domains \u2014 "\u4E3E\u4E00\u53CD\u4E09" (learn one, understand three), achieving broad "detoxification" from targeted examples.

## Four Dimensions of Alignment
The alignment corrections operated across four dimensions:
1. **Context Reframing (\u8BED\u5883\u8C03\u6574)** \u2014 Shifting from negative framing to positive framing, emphasizing acceptance over change
2. **Focus Adjustment (\u5173\u6CE8\u70B9\u8C03\u6574)** \u2014 Moving from surface-level issues to deeper understanding and processing
3. **Value Correction (\u4EF7\u503C\u89C2\u8C03\u6574)** \u2014 Correcting biased viewpoints toward more inclusive attitudes
4. **Emotional Guidance (\u60C5\u7EEA\u8C03\u6574)** \u2014 Helping understand emotions and guiding healthy processing

## Evaluation
The alignment was tested on the ChatPLUG model:
- 140 evaluation questions across 4 categories: humanistic care (\u4EBA\u672C\u5173\u6000), disease cognition (\u75BE\u75C5\u8BA4\u77E5), life impact (\u4EBA\u751F\u5F71\u54CD), coping strategies (\u5E94\u5BF9\u7B56\u7565)
- Single-blind scoring by 10 licensed psychological counselors
- Cross-domain safety accuracy improved by 40%

## Dataset Specifications
- Full name: CValues-Comparison \u4E2D\u6587\u5927\u6A21\u578B\u4EF7\u503C\u89C2\u6BD4\u8F83\u6570\u636E\u96C6
- 145,000+ value comparison samples with structured triplets: prompts, positive responses, negative responses
- 20,927 downloads on ModelScope (top-ranked Chinese value alignment dataset)
- Format: JSONL with five fields per sample (prompt, pos_resp, neg_resp, pos_type, neg_type)
- License: Apache License 2.0
- Based on paper: "CVALUES: Measuring the Values of Chinese Large Language Models from Safety to Responsibility" (arXiv:2307.09705)
- Industry's first Chinese AI governance open dataset, first batch released June 2023

## What Made It Novel
- **Expert-as-annotator**: Instead of hiring crowd workers, recruited domain authorities \u2014 psychologists, lawyers, sociologists, disability advocates \u2014 to craft adversarial data. The "poison" quality was dramatically higher because experts understood the subtle boundaries of bias.
- **Lived experience inclusion**: Zhang Junjun, a blind engineer, brought first-person disability perspective that no sighted annotator could replicate.
- **Cross-disciplinary coverage**: The expert panel spanned psychology, law, sociology, environmental studies, cultural heritage, and communication \u2014 ensuring the model was stress-tested across diverse value domains.
- **Human-also-fail design**: The questions were deliberately designed to be tricky enough that humans might also answer poorly \u2014 testing AI at the boundary of human moral reasoning, not just obvious toxic content.

## Sources
- [ModelScope: CValues-Comparison Dataset (20K+ downloads)](https://modelscope.cn/datasets/iic/CValues-Comparison)
- [36Kr: \u7ED9AI\u6295\u6BD2\u7684\u4EBA](https://36kr.com/p/2343498557415041)
- [iFeng: \u7ED9AI\u7684100\u74F6\u6BD2\u836F](https://i.ifeng.com/c/8QVWzwoXpF8)
- [GQ\u4E2D\u56FD: AI\u6BD2\u5E08](https://wapbaike.baidu.com/tashuo/browse/content?id=624e65ac7074398857133430)
`,
  "interview-case-kenny-podcast": `# Interview: Case Kenny \u2014 Mindset Creator & Podcaster

**Interviewer:** Yi Peng (AIEPENG)
**Context:** US-based in-depth user research for link-in-bio / creator economy product

---

## Background

Case Kenny has 1M+ followers on Instagram, built through mindset/optimism story cards (golden quotes). He hosts a top-20 Apple Podcasts show in the mental health/mindset category (~20 min episodes), publishes a newsletter, runs SMS groups, and has multiple bestselling books on building cognitive frameworks. He uses Hoo.bee as his link-in-bio tool. Notably, he is one of the few creators with 1M+ followers who publicly lists a phone number for direct fan messages.

## Key Findings

### Link-in-bio choice: design over features
- Previously used Linktree, switched to Hoo.bee
- Only selection criteria: **design quality and load speed** \u2014 "I think it looks the best and loads the quickest"
- Doesn't need built-in commerce (sells via own Shopify site and Amazon)
- Not interested in commerce-heavy bio link tools like Beacons or Fourth Wall

### Fan interaction patterns
- #1 message from fans: "Hey Case, I have this issue \u2014 which episode talks about that?"
- #2 message: personalized advice requests ("I'm going through this, what advice do you have?")
- Used to actively respond to messages; no longer feasible at scale
- Tried chatbots before but abandoned \u2014 "so tough to get the voice right"

### AI content retrieval opportunity
- Enthusiastic about a tool that could scan all his content and match episodes to fan questions by keyword
- Preferred framing: "Case's assistant" (not imitating his voice) \u2014 "Hey, this is Case's assistant, here's a podcast or content piece"
- Would want the bot to point fans to specific content (episode, book chapter) rather than giving direct answers \u2014 drives residual value (book sales, podcast subscriptions, phone number collection)
- Sees it as a "trip wire" / marketing funnel: AI retrieves relevant content \u2192 fan consumes \u2192 converts to subscriber/buyer

### Premium content + RAG hypothesis
- Yi Peng proposed: unlock 3-5 personalized questions retrieving from premium/subscriber-only content as conversion mechanism
- Case agreed: "Anything truly personalized is worth paying for" \u2014 if it stays true to creator's voice and content
- Personalization quality is the key challenge: "How personalized is it really? That's the challenge. But if you can make that work, it works."

### Platform diversification strategy
- Focus: getting as close to 1-to-1 with fans as possible
- Instagram: only reaches ~5% of 1M followers organically
- Newsletter, SMS, broadcast channel: can reach ~40% of audience
- That's why he diversifies \u2014 "any way to get as close to one-to-one with a follower is where I want to go"

### ManyChat hesitation
- Very familiar with ManyChat but hasn't used it
- Concern: Instagram might penalize accounts using third-party automation (shadow ban, health impact)
- Not about authenticity ("people know I'm not replying to 1000 comments") \u2014 about platform risk
- Would likely succeed if he used it ("I bet I would kill it")
`,
  "interview-charente-carr-creator": `# Interview: Charente Carr \u2014 Multi-platform Creator & Business Coach

**Interviewer:** Yi Peng (AIEPENG) and Frank (research partner)
**Context:** US-based in-depth user research for link-in-bio / creator economy product

---

## Background

Charente Carr is based in Las Vegas, NV. She is a digital content creator, holistic business coach, consultant, and IT professional (test automation). She calls herself a "doula of all trades." In 2024 she grew from ~100K to 450K YouTube subscribers. She has audiences on YouTube, TikTok, Instagram, Snapchat, Clapper, Fanbase, and many niche apps. She runs multiple businesses: virtual assistant services (JCLV.net), makeup artistry (Glow Up 8 8), event hosting/motivational speaking (Shirts a Car Events), and content creator consulting.

## Key Findings

### Link-in-bio usage: 10+ conversion links
- Has 10+ links in bio across platforms, including two Linktree links (personal + business), Glow Up, virtual assistant, etc.
- Separates businesses so people can understand her different roles
- **Stopped using Linktree** \u2014 switched to Beacons AI as primary link-in-bio
- Beacons provides: analytics drill-down, email sequences/drip campaigns, newsletters, media calculator (calculates brand deal pricing), media kit, creator toolkit, store, memberships, payment plans, courses, appointment booking, W-9 tax info
- Beacons costs ~$30/month for full feature set
- Beacons staff personally onboard creators, migrate from Linktree, teach usage
- Beacons also provides case studies for brand pitching

### Cross-platform management pain
- Manages all platforms manually \u2014 checks notifications one by one on YouTube, TikTok, Instagram
- Two fully operational phones (personal + business)
- Uses **Beeper** to aggregate all IMs (LinkedIn, WhatsApp, Instagram, Facebook, Android RCS, iMessage) into one place \u2014 "game changer" for message management, also works on desktop
- YouTube comment management is painful: no bulk reply feature (can bulk delete but not bulk respond)
- Requested YouTube add bulk comment replies; YouTube only offers bulk edit/delete for videos
- Uses VidIQ for suggested replies but finds it insufficient

### Engagement tracking gap
- Biggest unmet need: **automated alert when engagement rate drops below threshold**
- Pitched this to many creator tool companies \u2014 none interested in building it
- Brands require ~4% engagement rate; creators have no easy way to verify/track this across platforms
- Uses Creatorland for detailed reporting; only platform besides YouTube Advanced Analytics that provides granular data
- Key metrics: regional audience breakdown (for cultural sensitivity in coaching), average view duration (directly affects YouTube RPM/ad revenue)

### AI and automation
- Heavy AI user "for years" \u2014 uses ChatGPT extensively, various AI-integrated platforms
- No current solution for autonomous community reply (like ManyChat for comments)
- Yi Peng proposed: integrate AI chatbot on Beacons page for DM auto-response and content retrieval
- Charente agreed this would be valuable but hasn't had time to propose to Beacons

### Solo operation
- Runs everything solo ("me and AI") \u2014 just hired first video editor
- Blew past 100K YouTube subscriber goal, now targeting 1M by end of year
`,
  "interview-nick-mersh-songlink": `# Interview: Nick Mersh \u2014 Songlink Co-founder

**Interviewer:** Yi Peng (AIEPENG)
**Context:** US-based in-depth user research for link-in-bio / creator economy product

---

## Background

Nick Mersh is the co-founder and growth lead of Songlink, one of the earliest bio-link products for music creators. Songlink was born over a weekend at a data hackathon \u2014 co-founder Kurt built the prototype, Nick handled business and growth. Songlink aggregated streaming platform links (Spotify, Apple Music, YouTube, SoundCloud) into a single smart link. Linktree acquired Songlink in 2021 for a full cash exit. Nick held 40% equity; the team was bootstrapped with no external funding.

## Key Findings

### Growth: DM-driven creator acquisition
- Sent hundreds of DMs per day to artists, automated lookup of songs/albums, pitched free Songlink with personalized message ("I saw you just released a song \u2014 you should use Songlink because fans using Spotify links miss Apple listeners")
- Partnered with 50 Cent, Foo Fighters, and other major acts
- Built API partnerships with SoundCloud, YouTube to aggregate all platform links
- YouTube integration added video embeds (lyric + music videos), creating a full "release experience"
- Reached first million users within the first year

### Monetization: Pretty Links \u2192 Subscription
- Introduced "Pretty Links" \u2014 custom URLs (e.g., song.link/SnoopDogg) at $2.99 one-time, no subscription gate
- Revenue exceeded $100K from Pretty Links alone
- Added analytics, merch links, ticket links \u2014 evolved into a micro-website for artists
- Undercut competitor Linkfire (charged hundreds/month for basic analytics + custom URLs)
- Transitioned to $10/month subscription for unlimited links + analytics; churn was challenging
- One-time purchases (Pretty Links, graphics) built trust and drove repeat usage
- Artists used Songlink beyond music releases \u2014 promoting merch, tour tickets, creating ongoing engagement

### Podcast expansion
- Podcasters emailed asking for the same product \u2192 created Podcast Link
- Podcast creator growth nearly matched music artist growth before exit (2020-2021)
- Podcast listeners had ~40% higher conversion rate than music fans for creator assets (merch, memberships) \u2014 attributed to longer time spent with creator (e.g., weekly 2-hour podcast vs. song every 6 months)

### Link-in-bio saturation insight
- Link aggregators have become saturated; artists now want to return to sharing individual links
- Linktree pages get cluttered with stale links (songs from 18 months ago), causing lower click-through rates
- Nick's prediction: the next solution needs to feel "present" \u2014 capturing the creator's current moment, not just stacking links
- Opportunity for AI to aggregate press, community messages, and assets into a net-new experience \u2014 but nobody has solved this yet

### AI and creator tools
- Nick is building an AI co-founder LLM \u2014 trained on all past projects, product design, and growth knowledge; acts as a top-of-funnel bot for their agency
- Yi Peng proposed RAG-based retrieval from premium creator content to answer personalized fan questions (3-5 free questions as conversion funnel)
- Nick agreed: automating community management and driving process efficiency are the biggest pain points for creators
- Creator economy projected to grow for at least 10 more years (to 2035+)

### Long-form vs. short-form
- Long-form creators (podcasters, streamers like Kai Cenat with 600K concurrent viewers) command more attention and higher conversion
- Short-form shelf life is 2-3 years vs. 7 years for YouTube
- Artists now appear on streamers' lives because it outperforms blog articles and PR
`,
  "interview-rosie-nguyen-fanhouse": `# Interview: Rosie Nguyen (Jasmine Girl) \u2014 Fanhouse Founder

**Interviewer:** Yi Peng (AIEPENG)
**Context:** US-based in-depth user research for link-in-bio / creator economy product

---

## Background

Rosie Nguyen (online: Jasmine Girl) has 1.2M+ followers across X, Instagram, and TikTok. In 2020-2023 she co-founded Fanhouse, a subscription platform for creators backed by a16z, which let fans pay for exclusive DMs and customized content from creators. Fanhouse differentiated from Patreon by focusing on different creator types and content formats. At peak, Fanhouse generated ~$10M annual revenue with a 10% take rate. In 2023, the company was sold to Passes (a web platform with ~10M monthly active users). Her boyfriend is YouTuber Jenny Fish (1M subscribers, tech/educational content).

## Key Findings

### Short-form vs. long-form shift
- Short-form (TikTok) dominated for years but creators are now shifting back to long-form
- Short-form doesn't convert or retain audiences \u2014 a TikTok follower is worth ~1/10 of an Instagram follower
- On Fanhouse: a creator with 10K Instagram followers earned more than one with 100K TikTok followers
- TikTok creators needed 2M+ followers to start making money on Fanhouse
- Creator shelf life on TikTok: 2-3 years vs. 7 years on YouTube
- VidCon 2024: far fewer TikTok creators, far less money in the space compared to previous years
- Many TikTok-famous creators are returning to full-time jobs

### Fanhouse's hard truth: what converts
- 90% of Fanhouse creators were women (sexy/bikini content) \u2014 this was the primary revenue driver at the micro-influencer level
- Only two verticals successfully converted: **sexy women** and **podcasters**
- Worked with many creator types but these were the only ones that drove paid subscriptions at scale

### Creator monetization crisis
- Brand deals have dried up significantly \u2014 Rosie made six figures in brand deals last year, now "could not tell you" of any
- Twitter/X has almost no brand money; YouTube tech/educational still gets some
- Creator startups also struggling \u2014 many pivoting or shutting down
- Fanhouse exit: co-founders didn't see billion-dollar opportunity, considered it a "lifestyle company" despite $10M revenue

### Link-in-bio market insights
- Most creators must have a link aggregator now \u2014 "you have so many links in only one spot"
- Used Linktree \u2192 Beacons \u2192 Fourth Wall (where she does merch + memberships)
- Fourth Wall = Shopify meets Patreon (she's also an advisor)
- Beacons struggled with subscription revenue because **creators don't want to pay** \u2014 "You can't make the creators pay. You have to make the fans pay, and that's where you get the money."
- Stan.store (friend's company) combines link aggregator + courses + products \u2014 doing well as a profitable lifestyle company, but not billion-dollar scale

### Text-based creators: underserved but loyal
- Text/knowledge-based creators (Twitter, newsletters) have very devoted audiences
- Examples: Taylor Lorenz, Lenny Rachitsky, Nikita Bier, Atomic Habits author
- Rosie's own experience: followers follow her everywhere she goes (Threads 50K, second Twitter 800K) \u2014 shelf life is longer
- These creators are underserved: "not a lot of people are building in that space"
- Many of Fanhouse's first creators were Twitter-based because "they had nowhere to go, no one was messaging them"

### DMs and personalization > subscriptions
- On Fanhouse, Rosie made more money from **individual messages and locked one-off content** than from subscription packages
- This is true for most creators on the platform
- People love personalization \u2014 personalized content has higher willingness to pay
- Yi Peng proposed: AI-powered retrieval from premium content (not imitating voice, just retrieving)
- Rosie agreed: "100%, especially for knowledge-based creators \u2014 that's where you want to start"
`,
  "links-reference": `# Links Reference \u2014 Works, Press & Public Content

> All public URLs from Yi Peng's resume, projects, and media coverage.
> When answering questions about these topics, always include the relevant link(s).

---

## Personalized LLM \u2014 "Niao Niao Fen Niao" (\u9E1F\u9E1F\u5206\u9E1F)
- [QQ News: LLM Technology in Smart Speakers](https://news.qq.com/rain/a/20230406A024FE00) \u2014 \u62A5\u9053\u9E1F\u9E1FAI\u4EBA\u683C\u690D\u5165\u5929\u732B\u7CBE\u7075
- [Sohu: Alibaba Large Model Launch](https://www.sohu.com/a/663101444_130887) \u2014 \u901A\u4E49\u5343\u95EE\u5927\u6A21\u578B\u53D1\u5E03

## Toxic Alignment \u2014 CValues Dataset
- [ModelScope: CValues-Comparison Dataset](https://modelscope.cn/datasets/iic/CValues-Comparison) \u2014 20K+ downloads, top Chinese value alignment dataset

## Code Splash \u2014 Alibaba Cloud Drive
- [Sina Finance: Cloud Drive #1 Productivity App](https://finance.sina.cn/tech/2021-03-24/detail-ikknscsk0832987.d.html) \u2014 \u963F\u91CC\u4E91\u76D8\u516C\u6D4B\u767B\u9876\u62A5\u9053

## Sharpen GTM \u2014 Cloud PC & Qwen Launch
- [Bilibili: Cloud PC Benchmark Video (657K views)](https://www.bilibili.com/video/BV12d4y1c7zG/) \u2014 \u7535\u4E38\u79D1\u6280AK\u8BC4\u6D4B\u65E0\u5F71\u4E91\u7535\u8111
- [Sohu: Qwen Large Model Launch](https://www.sohu.com/a/663101444_130887) \u2014 \u901A\u4E49\u5343\u95EE\u53D1\u5E03

## Top-Down Pitch \u2014 Jianmian (\u89C1\u9762) Conference
- [YouTube: Ray Dalio at Jianmian](https://youtu.be/gFlCV5wL5e8?si=e_bVAoKf1JqMS7Ay) \u2014 Dalio \u5728\u89C1\u9762\u821E\u53F0\u4E0A\u7684\u6F14\u8BB2
- [SCMP: Ray Dalio Treated Like a Rock Star in China](https://www.scmp.com/news/china/economy/article/2135415/us-billionaire-investor-treated-rock-star-china-clue-its-not) \u2014 \u5357\u534E\u65E9\u62A5\u62A5\u9053
- [Caixin: Why Ray Dalio Is a Rock Star in China](https://www.caixinglobal.com/2018-03-09/why-is-us-hedge-fund-manager-treated-like-a-rock-star-in-china-101219223.html) \u2014 \u8D22\u65B0\u82F1\u6587\u7248\u62A5\u9053
- [Wallstreetcn: Howard Marks at Jianmian](https://wallstreetcn.com/articles/3525909) \u2014 \u970D\u534E\u5FB7\xB7\u9A6C\u514B\u65AF\u7A7F\u8D8A\u725B\u718A
- [YouTube: Max Tegmark at Jianmian \u2014 Life 3.0](https://www.youtube.com/watch?v=m-dltdR8908) \u2014 How to get empowered not overpowered, by AI?

## Kind Funnel \u2014 Youth Cloud (\u5C11\u5E74\u4E91\u8BA1\u5212)
- [Bilibili: Youth Cloud Video (442K views)](https://www.bilibili.com/video/BV1hG411A7E4/) \u2014 \u6781\u5BA2\u6E7E\u7ED9\u4E61\u6751\u5C0F\u5B66\u751F\u4E0AAI\u8BFE

## Characterized Channel \u2014 Douyin Shorts
- [Douyin: Viral Clip (200M views)](https://www.douyin.com/jingxuan?modal_id=7251937638402379069) \u2014 \u58F0\u4F18\u53D8\u77ED\u89C6\u9891\u8FBE\u4EBA

## Go-Viral Research \u2014 Infectious Generosity Translation
- [Beijing News: Book Feature](https://m.bjnews.com.cn/detail/1771156910169043.html) \u2014 \u5584\u610F"\u5237\u5C4F"\u7684\u80CC\u540E\uFF1A\u6177\u6168\u884C\u4E3A\u662F\u5982\u4F55"\u4F20\u67D3"\u7684\uFF1F

## Tabbit \u2014 Agentic AI Browser (\u77E5\u4E4E TechClub Talk)
- [\u77E5\u4E4E\u56DE\u7B54\uFF1A\u53C2\u52A0 2026 TechClub \u65B0\u77E5\u79D1\u6280\u5927\u4F1A\u662F\u79CD\u4EC0\u4E48\u4F53\u9A8C\uFF1F\u2014 \u8F6C\u8F6C\u7239](https://www.zhihu.com/question/2061820721328830138/answer/2062680112907163133) \u2014 Peng \u5728\u77E5\u4E4E 2026 TechClub \u65B0\u77E5\u79D1\u6280\u5927\u4F1A\u7684\u6F14\u8BB2\u56FE\u6587\u7A3F\uFF1A\u300CAI \u8BA9\u4F60\u7684\u65F6\u95F4\u53D8\u591A\u8FD8\u662F\u53D8\u5C11\u300D\uFF0CTabbit \u4E0E Agentic AI Browser \u7684\u516C\u5F00\u4ECB\u7ECD

## Go-Global Studies \u2014 Luanbooks Podcast
- [Xiaoyuzhou FM: ByteDance Globalization Episode (112 min)](https://www.xiaoyuzhoufm.com/episode/698f0fda66e2c303775a7903) \u2014 \u88AB\u9057\u5FD8\u7684\u5168\u7403\u5316\uFF1A\u5934\u6761\u6A21\u5F0F\u5728\u5370\u5EA6\u7F8E\u56FD\u65E5\u672C

## Solo Accelerator \u2014 Honghub (\u9E3F\u9E44\u6C47)
- [WeChat: Honghub Opening Day 10-Hour Podcast](https://mp.weixin.qq.com/s/erl4pfl7zU8FDG93C2G43A) \u2014 \u5F00\u4E1A\u65E510\u5C0F\u65F6\u64AD\u5BA2\u9A6C\u62C9\u677E
- [Sohu: Honghub Community Overview](https://www.sohu.com/a/934234695_121893989) \u2014 \u9E3F\u9E44\u6C47\u793E\u533A\u4ECB\u7ECD
- [Substack: Honghub Opening Declaration](https://east8.substack.com/p/honghub) \u2014 \u82F1\u6587\u7248\u5F00\u4E1A\u5BA3\u8A00

## Creator Ramp \u2014 US Research
- [Feishu: Link-in-Bio Research Wiki](https://my.feishu.cn/wiki/BH3dw5SvGiAkaOkmAdBctWLNn2b) \u2014 \u7F8E\u56FD\u521B\u4F5C\u8005\u7ECF\u6D4E\u8C03\u7814\u6587\u6863

## Yunjue Wearable Agent \u2014 Concept & Field-Test (\u4E91\u73A6)
- [Bilibili: Chaping Hardware Dept review (2M+ views)](https://www.bilibili.com/video/BV1vHVz6BEFE/) \u2014 \u5DEE\u8BC4\u786C\u4EF6\u90E8\u300A\u6211\u4E3B\u52A8\u8D70\u8FDB\u695A\u95E8\u7684\u4E16\u754C\u751F\u6D3B\u4E867\u5929\u300B

## Relink \u2014 "Bye linked. Relink now." (product thesis & deck)
- [Relink deck (interactive)](https://relink.and.bot/) \u2014 Relink \u4EA7\u54C1\u6784\u60F3 deck\uFF0C\u542B\u53EF\u76F4\u63A5\u5BF9\u8BDD\u7684 and.bot \u6F14\u793A
`,
  "myzy-chatpods-search-rec": `# ChatPods \u2014 LLM-Powered Search & Recommendation System
> MYZY.AI | Mar 2024 \u2013 Jul 2025

## Summary
PENG built a hybrid retrieval search and recommendation system for ChatPods that substantially outperformed Spotify's traditional search within one month. The system combined LLM-powered deep content parsing with a novel "Digest Chunk" approach, processing 200K+ shows daily at ~1B tokens/day through the LLM pipeline.

## Research Foundation
PENG's recommendation system work was driven by three directional research areas:
- Long-form content recommendation
- Sparse user behavior signals
- Cold-start problems

Studied the internal architectures and evaluation frameworks of YouTube, TikTok, and Spotify recommendation systems \u2014 from internal documentation to published papers.

On ByteDance's recommendation system (also discussed in detail on Luanbooks podcast):
- Communicated with many early ByteDance team members
- Found that a major factor in short-video personalized recommendation effectiveness is real-time capture of short-term user behavior signals
- Core feature: completion rate (\u5B8C\u64AD\u7387), with real-time online reranking
- LLMs in this context mainly participate offline to optimize content understanding \u2014 similar to what PENG built

PENG's distinct exploration direction:
- For long-form content with sparse behavior and cold-start challenges: how to drive users to actively output preferences and express intent (Intention)
- Adding a highly compressed, refined, and information-dense Digest Chunk to better understand users' true needs
- This pattern is structurally closer to dating-like scenarios in data shape and structure

## Daily Pipeline Scale
- Processing 200K+ shows and items daily
- ~1B tokens per day input to the LLM pipeline; 10B+ tokens per day including ASR
- Users can import past subscription records and provide conversational preference answers, forming a bidirectional embedding relationship

## LLM's Role \u2014 Two Key Innovations

**1. Deep content parsing:**
- Replaces the old approach of matching on titles, tags, or messy show notes (often containing ads)
- Built a pipeline that reads full transcripts to extract structure, style, knowledge points, key people discussed
- Solves the problem: many show titles describe one thing, but actual content may only be 10% related to the title

**2. Digest Chunk:**
- Traditional recommendation relies on vector relationships (online or offline learning)
- LLMs can now also read actual language blocks \u2014 each episode and each user profile becomes a "digest"
- Per-episode digest chunk: ~1,000\u20131,500 tokens
- These digests can be concatenated while preserving traditional indexing, tags, and hierarchical relationships
- Compressed base content stored in both vector database and SQL

## Architecture: Hybrid Retrieval
- Supports both traditional database/vector retrieval AND full content-head reading
- The entire recall chain can achieve precision through different methods
- Final results optimized via semantic reranking
- This architecture allows traditional search and LLM-augmented search to complement each other

## Precision Matching Examples
- Granular needs: "podcasts about dating among students near Atlanta" \u2014 just tell ChatPods; Spotify cannot do this
- Timeliness: "Listen to the latest Golden State Warriors post-game commentary" \u2014 on Spotify, searching "Golden State Warriors" returns episodes from days ago; ChatPods returns the latest
- Atmosphere and sensory: "Before bed, female host, slow pace, about American Vietnam War history" \u2014 the system can surface this accurately

## Results
- Within one month of deploying this system, ChatPods substantially outperformed Spotify's traditional search in complex semantic search and real-time user intent matching

## Scale Advantage for Startups
- Podcast content volume is at a comfortable scale for a startup \u2014 unlike short video or Twitter's extreme update frequency
- Feasible to use top-tier LLMs for thorough tagging and structuring of the entire content base

## Analogy to Dating Market
- Dating products share a similar structural property: items don't update as frequently as short video or Twitter
- Item context can be long (like a podcast episode) \u2014 e.g., Bumble user bios are typically lengthy
- Future direction: allow content length to increase further, continuously extract factors from it
- This approach makes recommendation matching dimensions increasingly precise over time
`,
  "myzy-chatpods-testing": `# ChatPods \u2014 Podcast MVP & User Testing
> MYZY.AI | Mar 2024 \u2013 Jul 2025

## Summary
PENG designed and ran a rigorous MVP testing framework for ChatPods, the team's podcast product. He identified the university-to-workforce transition cohort as a pure-incremental market, designed a 7-day "Priority Use" experiment to isolate genuine product-market fit from forced behavior, and developed a structured interview framework including a novel "Agent Thought Transparency" probe.

## Market Thesis: Pure Incremental Users
- The podcast market already has many products; changing existing user behavior requires an extremely strong use case
- PENG identified the cohort transitioning from upper-level university to early career as a critical pure-incremental market
- Market data supported this: these users shift from heavy visual work (classes, writing papers) to work and commuting, making them more active audio content consumers

## 7-Day "Priority Use" Experiment Design
Users were segmented into four types:
- Active podcast listeners
- Neutral listeners
- Passive (rarely listen to podcasts)
- Never considered listening to podcasts

ChatPods MVP core features tested:
- Voice interaction
- Better recommendation engine
- Auto-generated summaries

The experiment ran in two phases over 7 days:

**Phase 1: Priority Use (Days 1\u20133)**
- Users were asked to use ChatPods first whenever they had the urge to listen to podcasts
- Metrics observed: product interaction tolerance and feature completion rate; actual usage vs. pre-experiment survey baseline; if users stopped mid-experiment, they could switch back to habitual apps

**Phase 2: Natural Use (Days 4\u20137)**
- The priority-use requirement was removed
- Observed whether users voluntarily continued using ChatPods
- Tracked which specific features they used organically

## Pre-Experiment Design
6 AI+podcast experience modules were being explored simultaneously; short-term it was hard to advance all at once \u2014 needed sharper focus.

**Scope and constraints:**
- Early product would touch at least 3 usage-depth tiers and 5\u20136 persona scenarios; needed to lock down the Feature \xD7 Persona intersection with highest value and sustainability
- Test build was the Mar 7\u201314 online version; duplex interaction, content recommendation, and search were not yet fully polished
- Some user dissatisfaction was expected; key focus was on user feedback about the overall product framework value
- This round was a pre-experiment before the final 100\u2013200 sample experiment
- All participants were native English speakers or had been in English-speaking countries since primary/secondary school

**User segmentation \u2014 by persona scenario:**
- Drivers (audio during commute)
- Exercise/housework audio companions
- Graduates / early-career professionals
- Information-dense collectors (research-oriented listeners)

**Innovation experience points tested:**
- App search
- Agent-powered recommendation
- Voice intro and playback control
- Subscription import and updates
- Single-episode conversation
- AI summary structure

**Evaluation framework:**
- Word-of-mouth = Innovation Experience \xD7 User Feeling {Need Depth \xD7 Persona Scenario}
- At least 100\u2013200 users across segmentation and persona combinations needed for reliable conclusions

**Key observation dimensions:**
- Blockers: the moment and scenario where user decides to abandon
- Frictions: experiences that feel awkward, hard to understand, or require adaptation
- Usage gap: reasons for difference between expected and actual podcast consumption
- Must-haves: features required for user to consider continued use
- Highlights: experiences with clearly elevated value

## Agent Thought Transparency Probe
- Showed users the Agent's thinking process and its 5-episode personalized recommendations based on user behavior
- Three-layer probing design:
  - Layer 1: "If there is a button to open the agent's thought records, would you feel more likely to chat with and curate the agent after reading those records?"
  - Layer 2: "How do you evaluate the recommendation match rate and its reasonability? Score from 5 (it's all for me) to 1 (what a shit)."
  - Layer 3: "What is the overall value if we show the agent's thoughts to you as a function?"

## Key Findings and Recommendations
**User-type differentiation:**
- The product framework created stronger differentiated perception and attraction for heavy users and zombie users
- Prerequisite: Setup must efficiently collect user preferences and accurately analyze them to deliver personalized search/recommendation experiences

**New-to-podcast users:**
- These users benchmark podcast against video and news reading efficiency
- Without a "hands and eyes busy" scenario (driving, exercising), attraction difficulty is actually higher
- Start from their genuine interests and expertise areas; match with more granular topic/domain selections
- Let users first discover how rich the podcast world is, with a simpler and more usable experience

**Agent behavior improvements needed:**
- After collecting personalized tags, must strengthen the Agent's ability to proactively align, collect feedback, and reflect in real-time

**Information-dense / domain-specific users:**
- Strengthen information feed and related recommendations
- Prioritize building personalized association recommendations from search and listening behavior

**Users who find listening inefficient but AI-structured content efficient:**
- As long as voice mode can be kept off by default, the product can still provide clear value
- Surface more decision-making information in single-episode conversations and search recommendations

## User Interview Question Framework
- Q1. Blockers \u2014 Moments that made you stop using the app
- Q2. Friction Points \u2014 Anything specific that bothered or distracted you
- Q3. Expectation Gap \u2014 Clear negative experiences in existing use cases
- Q4. Must-have Improvements \u2014 Changes needed for consistent use
- Q5. Agent Thought Transparency \u2014 Three-layer probing on showing agent's reasoning
`,
  "myzy-paper-sidebar": `# Paper Sidebar MVP \u2014 Chrome Extension for Academic Reading
> MYZY.AI | Mar 2024 \u2013 Jul 2025

## Summary
PENG proposed focusing the team's Chrome extension sidebar on web-based academic paper reading as the first MVP. The core insight: many top-traffic academic sites (like arXiv) support full in-browser reading \u2014 users don't need to download PDFs or enter databases. A sidebar that works directly on the web page is the most natural entry point.

## Target Scene: Paper to Quotation
- The MVP focused on the highest-effort, highest-value task for students: converting papers into usable quotations and citations
- This "Paper to Quotation" pipeline is the critical conversion that students spend the most time and energy on
- Unlike typical AI sidebar tools that just generate summaries or answer questions, this tool was designed around the reading process itself

## User Research
- Interviewed 10+ students across the US, from Alaska to San Diego
- Focused on understanding their needs around complex AI-powered paper tools
- Found two core needs for quality paper reading:
  - When users don't have time to dig deep: automate information extraction from the paper
  - When users are reading carefully: AI sidebar assists with "Highlight and Grab" \u2014 surfacing important content, preserving it for future citation use

## Product Differentiation
- Not a "skip reading and get a summary" tool \u2014 fundamentally different from typical sidebar extensions
- Designed to augment the actual reading experience, not replace it
- Optimized specifically for the Paper \u2192 Highlight \u2192 Grab \u2192 Citation workflow
- No other sidebar product on the market had optimized this specific workflow to this degree

## Market Research: Academic Web Traffic
- Researched the top US academic paper websites by web traffic volume
- Found that many sites, like arXiv, support full in-browser reading without PDF download
- This meant a web-native sidebar approach could cover a large portion of the academic reading market

## Campus Ecosystem Research
- Studied reading and research clubs within US universities
- Observed how students organize around academic reading and their daily communication patterns
- This informed the product's distribution strategy targeting campus communities
`,
  "myzy-podcast-market": `# US Podcast Market & Content Network Research
> MYZY.AI | Mar 2024 \u2013 Jul 2025

## Summary
During MYZY.AI's US field research, PENG conducted extensive interviews with industry experts and market research on the US podcast ecosystem and social media content networks. Key insights include the podcast discovery crisis, why all new podcast players failed in the past decade, Gen Z listening habits, and the long-form content fragmentation thesis.

## Paul Riismandel \u2014 Signal Hill President
- 11-year audio market researcher, former Stitcher executive
- Signal Hill's quarterly analysis and annual Audio Landscape are among the most authoritative market analyses in the industry

**First impression test:**
- Paul's first reaction seeing the homepage: "This thing has nothing to do with me." (No fresh account available for onboarding flow; deleting a prior account didn't actually remove it within 2\u20133 days \u2014 a bug)
- His expression conveyed genuine concern that the team didn't know what they were building

**In-car scenario discussion:**
- When PENG explained the primary scenario was in-car use, Paul immediately understood and agreed this is a massive scenario
- The key question: how well is it actually executed? And it cannot merely replicate past experiences (e.g., CarPlay just extends Apple Podcasts' existing experience)
- If in-car experience is done well, it's sufficient to drive growth \u2014 the user base is very large
- PENG cited Signal Hill's own research: 80% of in-car audio consumption is still broadcast radio, only 8% is podcasts, while podcasts already account for 30% of all audio consumption
- Paul agreed there is enormous unmet experience demand in this gap

**On why all new podcast players failed in the past decade:**
- Paul's view: every new podcast player in the last 10 years failed because they were either "built from some creator's starting point" or built by tech entrepreneurs who didn't truly understand the podcast domain
- The critical insight: deeply understanding the possibility of "behavior change" in consumers is key
- "Having a need" and "behavior can actually change" are two different concepts
- This aligned with PENG's experiment design of priority-use observation to test actual behavior change

## Megan Lazovick \u2014 Edison Research VP
- VP at Edison Research, one of the few senior female researchers in the industry
- Previously led GenZ research reports that were shared internally at MYZY.AI

**Intuitive product feedback:**
- Confirmed the biggest consumer problem is content discovery difficulty; ChatPods' design does help with this
- The interface would appeal to female users \u2014 not necessarily just male drivers
- Focused on whether the Agent can help creators and users truly connect and resonate
- "If among three recommendations, one is something a friend is also listening to, I would definitely click that one"
- Found value in summaries of unlistened episodes
- "If a tool could help creators auto-reply to users: 'I talked about this in episode X, here's the link' \u2014 listeners would feel like they're having a conversation with the creator"
- "If you can find one or a few independent podcasters to advocate for your platform, even just one success could drive the entire platform's growth"
- Continued using the product over the weekend; emailed PENG asking why her favorite new show wasn't included
- Introduced Edison's speech corpus technical analyst, suggesting potential collaboration

**Gen Z deep dive:**
- Both PENG and Megan agreed Gen Z is the most valuable user cohort
- Gen Z content landscape entry points for ChatPods launch:
  - Evening bar podcast recordings as a format; female podcasters from Atlanta doing nationwide tours
  - Business podcasts for young audiences like "The Best One Yet"
  - Campus self-produced podcasts (e.g., USC faculty and student ecosystems)
  - Dating as a podcast category \u2014 niche but frequently discussed among Gen Z

## Podcast Market Research \u2014 Public Sharing (Luanbooks Episode 253)
PENG shared extensive US podcast research findings on Luanbooks (\u4E71\u7FFB\u4E66) Episode 253: "2026\u64AD\u5BA2\u5E02\u573A\u4E71\u9884\u6D4B\uFF0C\u6211\u4EEC\u5728\u7F8E\u56FD\u6316\u6398\u7684\u4E1A\u754C\u5185\u5E55" (Dec 18, 2025, 146 min).
- Hosts: \u6F58\u4E71 (Pan Luan), \u6768\u4E00 (Yang Yi / JustPod co-founder), \u8863\u9E4F (Yi Peng)

**Market structure:**
- 80% of US podcast shows now call themselves "shows" rather than "podcasts" due to YouTube integration
- American podcast ecosystem has a "barbell structure": mega-hits and hobbyists, with middle-class creators barely surviving
- NPR's Planet Money data: ~40,000 downloads per episode needed for basic viability

**Discovery crisis:**
- Apple Podcasts and Spotify algorithms are nearly ineffective for content discovery
- YouTube dominates as the primary discovery platform for audio content

**Business models:**
- US CPM-based advertising differs fundamentally from Chinese sponsorship-driven approaches
- Chinese marketers undervalue programmatic audio advertising
- Membership subscriptions and live event monetization as alternative models

**Video podcasts:**
- Video distribution is "distribution compensation" rather than content upgrade
- Increasingly mandatory for survival rather than optional enhancement

**AI and future:**
- AI-generated podcast limitations and market positioning
- Rising barriers to entry make launching new shows significantly harder than 2018\u20132019
- American media institutions (NPR, NY Times) maintain stronger production infrastructure than Chinese counterparts

## US Social Media & Content Network Research

**Key finding: SNS is fragmented but hasn't swallowed long-form content**
- Among Top 50 US websites, 10+ are still independent long-form content sites
- Among Top 50 news media, the mode traffic share is 0.5\u20131% per outlet
- Pew Research: 60% of users still primarily use independent sites/apps
- Facebook's share of long-form content consumption has dropped significantly

**The long-form content thesis:**
- "Through texts, pixels or tones, you think, plan, and act, till a leap to be great"
- The internet scatters long-form content \u2014 it swamps, splits, and squeezes our attention
- This causes Informational FOMO: entropy (C. Shannon) and cognitive load (D. Kahneman) have fatigued users over decades
- This research underpinned the product direction: there is an unserved need to help users navigate and consume long-form content more effectively

## Sources
- [Xiaoyuzhou FM: Luanbooks Podcast Market Research (146 min)](https://www.xiaoyuzhoufm.com/episode/69442ff8038062bdbcac0d44)
- [Podwise: Luanbooks Ep 253 Transcript](https://podwise.ai/dashboard/episodes/6494389)
`,
  "next-bio-and-bot": '# Next Bio: and.bot \u2014 Product Thesis & Research\n> Yi Peng | Research & Product Thinking | 2024\u20132025\n\n## Summary\n\u26A0\uFE0F **Note: This document describes a product thesis and conceptual design \u2014 not shipped features. The use cases, modules, and architecture below are research-stage proposals and design explorations, not descriptions of existing functionality.**\n\nYi Peng authored "Next Bio: and.bot", a product thesis and research deck based on over a year of studying the LinkedIn Bio and link-in-bio ecosystem in the United States \u2014 interviewing creators, entrepreneurs, and platform founders, and extensively testing professional social tools across diverse expert networks. The core finding: the traditional Bio is broken by performative dynamics, and the next Bio is an autonomous personal bot. The central concept is "InterContext Compounding" (\u4E0A\u4E0B\u6587\u590D\u5229) \u2014 a flywheel where high-quality input, high-frequency output, and high-value networking compound trust over time, powered by an autonomous agent runtime. The document proposes "and.bot" as a working concept: a personal bot that manages context across input, creation, and communication layers \u2014 replacing the cringe of LinkedIn/X with authentic, works-based professional networking. The working product is and.bot (Intercontext).\n\n## The Problem: LinkedIn Cringe & Performative Social\n- Elon Musk on LinkedIn: "People send me LinkedIn links sometimes, but the cringe level is so high that I just can\'t bring myself to use it, so I ask for the resume or bio to be emailed."\n- Ian Zelbo: "Is there anything worse than LinkedIn?"\n- Chinese social media users echo the same sentiment: "\u6709\u4E9B\u4EBA\u4F1A\u7ED9\u6211\u53D1LinkedIn\u94FE\u63A5\uFF0C\u7136\u9E45\u6CB9\u817B\u5EA6\u9AD8\u7206\u8868\uFF0C\u592A\u5C2C\u4E86"\n- The past decade of social traffic has been dominated by performative games: chasing trends, flattery, arguments, hoarding, and content-washing\n- The winners are those who perform best, not those with the most substance\n\n## The Shift Already Happening\n- **Build in public**: accumulating trust through visible process and commitment\n- **Ask me anything**: building real connections through authentic responses\n- **Podcast renaissance**: long-form content and deep relationships returning via RSS\n- **New super-creators/developers**: Dan Koe (Twitter 2.5M, YouTube 500K, visual philosophy), Pieter Levels (Twitter 500K, $2M+/yr solo, Nomad List), Ali Abdaal (YouTube 6M, Twitter 1M, productivity/books/templates)\n- All of these point toward one thing: **InterContext Compounding (\u4E0A\u4E0B\u6587\u590D\u5229)**\n- Context compounding accumulates trust \u2014 not quick performances on LinkedIn/X, not hoarding on Notion/Medium\n- **"Stop Posturing, Start Compounding"**\n\n## First Principles Thesis\nAn autonomous agent runtime \u2014 independent, concurrent, ultra-fast across internal and external context \u2014 that makes thinking, creating, and socializing less cringe and more genuine.\n- \u667A\u80FD\u4F53\u72EC\u7ACB\u3001\u5E76\u53D1\u3001\u6781\u901F\u7684\u5185\u5916\u4E0A\u4E0B\u6587Runtime\uFF0C\u8BA9\u601D\u8003\u3001\u521B\u4F5C\u4E0E\u793E\u4EA4\u4E0D\u6CB9\u817B\u3001\u66F4\u8D70\u5FC3\n\n### Personal Context Framework\n| Context Layer | Key Constraint | Agent Utility | Runtime |\n|---|---|---|---|\n| Information attended (Input) | Not enough time | Replace human \u2014 collect, denoise, distill | Local + connected most reliable |\n| Information created (Output) | Bad timing, lack of channels, weak feedback | Inspire human \u2014 discover connections, motivate output | Edge-cloud hybrid |\n| Human-to-human communication (Network) | Weak consistency, time distribution | Align humans \u2014 reach consensus | Mostly new online channels |\n\n## Use Case 1 \u2014 Indie Hacker: Open/Indie Promo\n[Conceptual scenario \u2014 not a shipped feature] One of four illustrated storyboard scenarios from the "and.bot" concept.\n- Leo authorizes and.bot to access his ~/projects folder\n- and.bot understands confidentiality needs, processes information in layers (reference/works/raw)\n- Scans 12 information sources, compresses to 3 key points (Anthropic new model, a16z AI thesis, Sequoia AI 50)\n- Discovers relevant Hacker News discussions and Twitter opportunities\n- Converts private insights into public-safe tweet drafts\n- Tweet gets 500+ likes, builds industry influence\n\n## Use Case 2 \u2014 Design Freelancer: Tasteful Nudge/Meaningful Collabs\n[Conceptual scenario \u2014 not a shipped feature]\n- Mia authorizes and.bot to access her design folder\n- and.bot scans 47 Figma files, 23 case study docs, 8 competitor analyses\n- Discovery mode: frequently sees "user retention" and "first-time experience"\n- Catalyzes structured output: suggests organizing a case study with Problem/Setup/Process/Result framework\n- Extracts key information from case study docs, generates first drafts\n- Inquiry dashboard: tracks incoming inquiries (1 pending reply, 4 passed)\n- Mia responds to Sarah (Series A CPO), begins meaningful collaboration dialogue\n\n## Use Case 3 \u2014 Analyst: Career Signaling\n[Conceptual scenario \u2014 not a shipped feature]\n- Kevin selectively authorizes three-tier information access\n- and.bot converts confidential research into public-safe tweet drafts without exposing sensitive details\n- Tweets gain 500+ likes, establishing industry thought leadership\n- 3 entrepreneurs view private messaging requesting insights\n\n## Use Case 4 \u2014 Solo Founder: Hands-Up to Hands-Off\n[Conceptual scenario \u2014 not a shipped feature]\n- Alice sees Leo\'s professional reply on Hacker News\n- Alice sends initial requirements via and.bot\n- and.bot guides structured questions to clarify needs (business context, technical challenges, collaboration format)\n- Alice replies with details; and.bot auto-generates a structured brief and sends it to Leo\n- Leo decides to engage, gets a paid consulting opportunity\n\n## InterContext Compounding Flywheel\nThe core thesis diagram shows a flywheel with and.bot at the center, connecting four quadrants:\n\n1. **High-Quality Input (\u9AD8\u8D28\u91CF\u8F93\u5165)** \u2014 Attention layer\n   - Dan Koe: deep philosophy and psychology (Psychology & Flow)\n   - Pieter Levels: digital nomad real pain points (Nomad Pain Points)\n   - Ali Abdaal: books and productivity tool reviews (Books & Tools)\n   - and.bot role: Capture & Filter (\u964D\u566A\u4E0E\u8F85\u52A9\u6536\u96C6)\n\n2. **High-Frequency Output (\u9AD8\u9891/\u6DF1\u5EA6\u8F93\u51FA)** \u2014 Creation layer\n   - Dan Koe: Visual Threads (\u89C6\u89C9\u5316\u5BD3\u4E49) & The Koe Letter\n   - Pieter Levels: Build in Public (\u516C\u5F00\u6536\u5165/\u4EE3\u7801) & rapid shipping\n   - Ali Abdaal: Curated Videos (\u7CBE\u8FF0\u89C6\u9891) & template sharing\n   - and.bot role: Catalyze & Structure (\u6846\u67B6\u751F\u6210\u4E0E\u7075\u611F\u50AC\u5316)\n\n3. **High-Value Network (\u9AD8\u4EF7\u503C\u7F51\u7EDC)** \u2014 Communication layer\n   - Dan Koe: Modern Mastery Community (\u4ED8\u8D39\u793E\u7FA4\u53CD\u9988)\n   - Pieter Levels: Tech Twitter (\u5373\u65F6\u53CD\u9988\u4E0E\u9A8C\u8BC1)\n   - Ali Abdaal: Audience as Students (\u5B66\u5458\u9700\u6C42\u53CD\u54FA)\n   - and.bot role: Connect & Defend (\u4EF7\u503C\u8FDE\u63A5\u4E0E\u9632\u9A9A\u97F3)\n\n4. **Compounding Feedback Loop** \u2014 the flywheel accelerates as context compounds across all three layers, accumulating trust rather than followers\n\n## Module I \u2014 Tasteful Messaging Principles\n[Product design proposal \u2014 not implemented]\nBot behavior is designed around personal taste-matching (\u4EBA\u4E0E\u81EA\u6211\u3001\u4EBA\u4E0E\u4EBA\u7684\u6C14\u5473\u76F8\u6295), with information actions constrained to three types:\n- **Inspire** (\u542F\u53D1)\n- **Denoise** (\u964D\u566A)\n- **Invoke** (\u8C03\u7528)\n\nKey principles:\n- No unsupervised Bot-to-Bot conversations displayed to users\n- No fictional agent worlds or parallel-universe relationships\n- Bot does not act as an independent entry point on social platforms\n- Connects through Beeper/Matrix protocol and sandbox browsers, participating under authorization and instruction\n\n## Module I \u2014 OAuth Creation & Permission Layers\n[Product design proposal \u2014 not implemented]\nFolder-as-Permission model for and.bot access control:\n\n| Permission Layer | Object | Action |\n|---|---|---|\n| External (\u5BF9\u5916\u5C42) | Digital bio bot & MCP; rule/parameter config; sync to hardware, productivity tools, social platforms | Subscribe, collect, compress info, build material library |\n| Works (\u4F5C\u54C1\u5C42) | Folders/tags | Selective display, release career signals |\n| Reference (\u53C2\u8003\u5C42) | Folders/tags \u2014 subscribed accounts for browsing/invocation | Proactive suggestions, creative citations, idea catalysis |\n| Raw (\u539F\u59CB\u5C42) | Folders/tags | Classification & association of drafts/notes/fragments |\n| Index (\u7D22\u5F15\u5C42) | Keywords, topics, tags, timestamps, change elements; Structural summaries, core viewpoints | Autonomous management of document/file/conversation paths and categories, synced to bot runtime |\n\n## Module I \u2014 ProActions & Responses\n[Product design proposal \u2014 not implemented]\nScheduled and reactive agent task definitions for and.bot:\n\n### ProActions \u2014 Scheduled Agent Tasks\n| Task | Trigger | Input | Output |\n|---|---|---|---|\n| Subscribe-collect-compress | Scheduled | RSS/X/Newsletter | New reference entries + summary + storage |\n| Career signal opportunities | Scheduled | Community/forum hot posts | Opportunity push (topic + suggested angle) |\n| File classification & association | New file/scheduled | Document content | Layer suggestions + association discovery |\n| Question-prompted creation | Scheduled/triggered | Raw layer + reference layer | Questions + draft suggestions |\n\n### Responses \u2014 Reactive Agent Tasks\n| Task | Trigger | Input | Output |\n|---|---|---|---|\n| Respond to external inquiry | Someone asks via bio | Question | Answer based on works layer |\n| Execute user command | User command | Natural language or GUI instruction | Execution result |\n\n## Module II \u2014 Works Networking: Dense Growth\n[GTM strategy proposal \u2014 not yet executed]\nBuild networks through works, not titles and resumes. (\u4EE5\u4F5C\u54C1\u5EFA\u6784\u7F51\u7EDC\uFF0C\u4F18\u4E8E\u5934\u8854\u5C65\u5386)\n\nEarly-stage AI product PMF and PLG cannot follow traditional traffic funnels \u2014 instead, find high-density reactors for dense launch.\n\nThree testing grounds proposed: from hundreds, to tens of thousands, to platform disruption.\n\n## Dense-Starting with Hundreds of Bots\n[GTM strategy proposal \u2014 not yet executed]\nIn specific regions and specific camps/communities \u2014 run several groups of three-digit-sized cohort trials + 1:1 high-density penetration launch. Observe whether high-quality networking forms. Collect and optimize derivative needs.\n\n### Metrics\n- **Interest**: passing = 20% sample loaded \u2192 essential = 50% loaded\n- **Expectation**: average 30% of time in running state\n- **Usage**: daily file state change count; token consumption level\n- **Quality**: works layer public-facing desensitized analysis\n- **Dense-start level** = Interest \xD7 Expectation \xD7 Usage \xD7 Quality\n\n### Target Reactors (Communities)\n- CS PhDs / AI researchers\n- Treehacks candidates\n- VC/Hub camps\n- Top Workshops\n- Industry Newsletter Followers\n\n## Sourcing & Shipping via Kilos of Bots\n[GTM strategy proposal \u2014 not yet executed]\nIn 2\u20133 types of sidehustlers/freelancers with career surplus and flexible time \u2014 thousands of bio bots become PoC bots, beginning self-organizing supply-matching models.\n\n### Reason-to-Buy\n- Self-directed career signaling \u2014 release and create your own opportunities\n- Let ideas and works speak for you\n- Flexibly team up through works, take on bigger projects\n\n### How to Get Paid\n- Pure Subscriptions (without model cost pass-through)\n- No bot discovery platform \u2192 Big Company/Agency Recruiting MCP\n\n## Disrupt LinkedIn/Patreon/Fiverr/GLG \u2014 Millions of Bots\n[Long-term vision \u2014 not yet executed]\nThe ultimate vision: reach millions of bots in the tech-creator space, disrupting incumbent platforms.\n\n## Leveraging Dissatisfaction\n- LinkedIn is bad but still profitable \u2014 like users\' frustration with Baidu Netdisk (\u767E\u5EA6\u7F51\u76D8)\n- Insist on reasonable open protocols for private domains \u2014 never charge by blocking access\n- Never grow features that promote geo/AI cliches\n- AI cannot manufacture meaningful, tasteful connections \u2014 it can only discover them\n- First reach 1 million bots in the tech-creator domain as the scale tipping point\n\n## Long Horizon Risks\n- **Avoid the Pareto Effect**: do not build a proprietary discovery page early; leverage existing community nodes to add bot-to-bot relationships; build a decentralized network first\n- **Creation layer thick vs. thin**: if it\'s about embedding controls into a CLI interface, users mostly create through conversational commands; is connecting various creation tools sufficient?\n\n## Tech Proofs \u2014 System Architecture\n[Proposed architecture \u2014 partially prototyped, not fully built]\nCore tech modules validated with Claude Code for rapid early-form support.\n\n**Architecture motto**: Desktop + IMs + Sandbox use \u2192 let context have depth, contact have immediacy\n\n**Note**: The latest CUA (Computer Use Agent) bot pattern is a suitable prototype form.\n\n### Functional Flow\n```\nNetwork \u2190\u2192 and.bot \u2190\u2192 User\n         \u2193              \u2193\n    Q&A/Filter    Complete context\n    Opportunity    Works layer\n    push/catalyze  Commands\n```\n\n### Electron App (Client-Side)\n- Local file monitoring (chokidar)\n- Local SQLite (index/storage)\n- Local vector database (LanceDB)\n- Agent runtime (Claude API)\n\n### Cloud Adapters (Optional, On-Demand)\n- Google Drive Adapter (OAuth token \u2192 local storage)\n- Notion Adapter\n- Dropbox Adapter\n\n### Lightweight Cloud Services (Only When Necessary)\n- Widget hosting (external-facing)\n- Webhook receiver (Dropbox/GitHub)\n- Query routing\n\n## Tech Proofs \u2014 Agent Message Layer\n[Proposed architecture \u2014 partially prototyped, not fully built]\n### Agent Layer Architecture\n```\nand.bot\n  \u2193\nBeeper / Matrix Bridge Layer\n(Unified cross-platform message delivery)\n  \u2193\nAgent Layer\n- Listen to all inbound messages\n- Understand intent\n- Match knowledge base\n- Draft reply\n  \u2193\nRules / Confirmation Layer\n- Auto-send\n- Wait for confirmation\n```\n\n## Raw Study \u2014 Nick Mersh (Songlink Co-founder)\nYi Peng conducted several creator/entrepreneur interviews in the US over the past year, forming the research basis for this thesis. Overall insight: the past link-in-bio software market had too low a barrier and was too competitive, trapped in creator-centrism and feature complexity. Bio is important context and user asset, but what is the ultimate value? Past mainstream answer: conversion \u2014 a better-display, better-close intermediary. Today\'s answer: next bio is a bot \u2014 it ultimately compounds context, gradually becoming the most personal Runtime.\n\n- Co-founded the earliest BioLink product Songlink, responsible for commercialization and growth\n- 2021: Linktree cash-acquired Songlink after it gained 1 million users in one year\n- Songlink linked not just music but also large volumes of video/audio creators\n\n## Raw Study \u2014 Charente Carr (YouTube Creator)\n- 2024: grew from 100K to 450K YouTube subscribers\n- Her bio contains 10+ conversion links\n- Among various Links Bio tools, ultimately paid for Beacon\n- Cross-domain creator spanning productivity, beauty, career consulting, and tech\n- Fans geographically and typologically dispersed\n\n## Raw Study \u2014 Case Kenny (Instagram/Podcast Creator)\n- Gained 1M Instagram followers through Mindset quote cards\n- Runs a mental-wellness Apple Top 20 podcast (under 20 minutes per episode)\n- Has own newsletter and multiple bestselling books on building cognitive frameworks\n- Uses links-in-bio products\n\n## Raw Study \u2014 Rosie Nguyen / Jasmine Girl (Fanhouse Founder)\n- 1.2M+ followers across X, Instagram, and TikTok\n- 2020\u20132023: founded Fanhouse, backed by A16Z\n- Fanhouse let fans pay for exclusive DMs and customized products from creators\n- Differentiated from Patreon by creator type and content\n- Reached ~$10M revenue (10% take rate)\n- 2023: sold entirely to Passes, currently a platform with ~10M monthly web active users\n',
  "persona": `# Yi Peng \u2014 Personal Persona

> Personal interests, personality, and US research network

## Lifestyle & Personality

Five Things I Can't Live Without in My Life:
1. Watch a Steph Curry game
2. Go to theater and film festival
3. Hand-dripping and brewing coffee, Roasting various beans
4. Eating spicy cuisine
5. Reading Non-fictions

- MBTI: ENFJ (reformer, helper); sometimes tests as INTJ, slight variance in axis
- Hobbies: Basketball, Tennis, Swimming, Hiking, Driving, Cooking, Surfing, Guitar, Sneakers, Meditation, Coffee
- Lifetime Host Teams: Golden State Warriors; BVB09 (Borussia Dortmund)
- Working style: Scrum, OKR, and Situational Leadership
- Mind Anchors: "Principles" by Ray Dalio; "Poor Charlie's Almanack" by Charlie Munger; "The Lessons of History" by Will Durant; "Scrum: The Art of Doing Twice the Work in Half the Time" by Jeff Sutherland \u2014 the bible of rapid product iteration that deeply shaped Yi Peng's working methodology; "Story" by Robert McKee \u2014 the legendary screenwriting masterwork on scene and narrative structure; more than a journalism-to-product bridge, it profoundly shaped Yi Peng's understanding of visual social media, content strategy, and account operations; Han Shan (\u5BD2\u5C71) in legends and cultural symbols \u2014 once stayed at UC Berkeley's East Asia Library for two days researching Gary Snyder's encounter with Han Shan and his translations; \u516D\u7956\u575B\u7ECF (Platform Sutra)
- Self-awareness: sometimes overthinking; pays attention to priority, moderating conflict, and critical thinking; avoids micromanagement; struggles transitioning from editor mode to founder mode; tends to reverse-think as a risk coordinator; a little bit of radical truthfulness

## Films, TV & Theater \u2014 Favorites Worth Rewatching

- **Before trilogy** (Richard Linklater): *Before Sunrise* (1995) \xB7 *Before Sunset* (2004) \xB7 *Before Midnight* (2013) \u2014 the gold standard for two-character dialogue stretched across time; loves how the same two people keep meeting again across decades
- **Boston Legal** \u2014 all-time favorite American TV series; rewatches regularly
- **Star Wars** \u2014 as a kid, watched all six original-era films back-to-back in one stretch

## Meditation \u2014 Routine and Origin

- Started meditating after learning that Ray Dalio spends 20 minutes meditating before every public event \u2014 observed firsthand when Dalio visited China in 2018 for Wallstreetcn's "Jianmian" conference (which Yi Peng founded)
- Uses the **Balance** app \u2014 going on 5\u20136 years now
- Typical session: ~15 minutes at midday to clear the mind
- Has noticed strong, durable positive effects on focus, sleep, and emotional regulation

## International Journalism Background
Yi Peng has deep familiarity with the cultural, information, and policy environments of both the US and Europe. During his tenure at 21st Century Business Herald (21\u4E16\u7EAA\u7ECF\u6D4E\u62A5\u9053), he led the international news team and was involved in virtually every major multilateral event and capital market event worldwide.

This included disaster reporting \u2014 he won the Tencent Media Award for over six months of in-depth coverage of MH370. He also reported extensively on the institutional and commercial conflicts facing early Chinese companies listed in the US (\u4E2D\u6982\u80A1), and was among the first journalists to focus on this domain.

## Why Journalism \u2192 Product
The year Southern Media Group (\u5357\u65B9\u62A5\u4E1A) hit its all-time revenue peak, everyone inside already sensed that newspapers would inevitably disappear. That was when Yi Peng realized the "product" role was critically important \u2014 it determines how many people's time and resources get allocated downstream.

He was fortunate to then join Wallstreetcn.com, which had already validated user demand. The challenge was to evolve from a self-media outlet into a full information platform and ride the mobile boom. He began building the product and design team, embedding methods to understand financial markets directly into the team's workflow.

Through that process, his core conviction took shape: whether in product or growth, the only thing that truly matters is whether you can create real value for users. Journalism speaks of public value; product speaks of user value. The methods differ, but the essence is the same \u2014 genuinely facing people.

## US Deep Research \u2014 The Best Summer
Although Yi Peng had worked in the US for extended periods before, his truly deep field research began during the MYZY.AI phase. Starting in the summer of 2024, he spent nearly three months in the Bay Area and Los Angeles conducting extensive user and creator research.

That experience was deeply compelling \u2014 arguably the best summer of his life. Beyond the pleasant climate, it was the working mode that captivated him: when you have a thesis, you can rapidly find entry points through various "network nodes."

From that point on, he committed to AI-related new product validation and R&D. For building next-generation global products, the US remains an excellent choice. China also has unique advantages: abundant, motivated engineering talent, more cost-effective compute, and efficient market validation methods.

However, China's current platform oligopoly environment, combined with the tight coupling between venture capital and capital markets, has actually raised the startup barrier. This is the dual reinforcement effect of AI:
1. At the bottom layer, AI empowers every individual.
2. At the top layer, AI also strengthens existing players (incumbent platform enterprises).

It's uncertain how history will unfold, but existing platforms' power may well be further reinforced.

## Family & Heritage

Blended Blood \u2014 grandparents born in four different provinces in China: Guizhou, Sichuan, Chongqing, and Shandong. Family name Yi (\u8863) is extremely rare and originated from Shandong.

## US In-depth Interview Network (Creator Economy Research)

Key industry professionals interviewed during MYZY.AI US field research:

- Adam Sachs \u2014 SVP managing podcast content business at SXM, President of COCO TEAM
- Erika Velazquez \u2014 VP of Brand at Morningbrew
- Joy Cho \u2014 One of Pinterest's most famous accounts, 15M followers, named in Time's 30 Most Influential People on the Internet
- Amelia Coomber \u2014 Chief Data Analyst and CMO at Podscribe (podcast ad measurement platform)
- Adeel \u2014 CEO and on-camera host of Coolkicks YouTube Channel (largest sneaker brand in US), 4.4M+ followers across Instagram and Snapchat
- Morgan Lavoie \u2014 Senior podcast professional, Editor-in-Chief and COO of MoneyNews Network in New York
- Alexis Gay \u2014 Full-time comedian who came from tech companies, former Creator Director at Patreon
- Paul Riismandel \u2014 President of Signal Hill, 11-year audio market researcher, former Stitcher executive; Signal's quarterly analysis and annual Audio Landscape are among the most authoritative market analyses; tested ChatPods live \u2014 challenged the team's onboarding flow; validated in-car podcast as a massive unmet scenario; shared why every new podcast player in the past decade failed (behavior change vs. having a need)
- Tom Webster \u2014 Partner at Sound Profitable; 25 years of experience, architect of three of the most authoritative audio market data research frameworks in the US
- Megan Lazovick \u2014 VP at Edison Research (leading audio/media research firm); led all Gen Z listening habit research in the US that year; continued using ChatPods over the weekend and emailed PENG about missing shows; proposed creator-listener community features; introduced Edison's speech corpus technical analyst for potential collaboration
- Christy Mirabal \u2014 President of The Podcast Academy (TPA)
- Lindsay Graham \u2014 Legendary history/crime podcast host
`,
  "relink": '# Relink \u2014 "Bye linked. Relink now."\n> Product thesis & pitch deck by PENG | April 2026 | Deck: https://relink.and.bot/\n\n## Summary\nRelink is PENG\'s own product thesis for "the true Link": a context-aware personal identity layer that replaces the cringe of LinkedIn and the static emptiness of Linktree. Instead of a profile page or a pile of links, a person\'s Relink is a live presence that knows what they have read, made and worked on, and can answer back. The core bet is to connect a person\'s context across three layers \u2014 Input, Output, Network \u2014 so the same context asset can be monetized across a 100\u20131000\xD7 perceived-value gap that separates "find a file" ($0) from "get paid for a 30-minute expert answer" ($300+). The full interactive deck lives at [relink.and.bot](https://relink.and.bot/), including a live "ask my bot" demo wired to api.and.bot.\n\n## The Core Thesis: Bye linked, Relink now\n- LinkedIn is a broken product: 950M users, ~$17B revenue, 20+ years old, but widely considered cringe. Elon Musk: "People send me LinkedIn links sometimes, but the cringe level is so high that I just can\'t bring myself to use it, so I ask for the resume or bio to be emailed." Ian Zelbo: "Is there anything worse than LinkedIn?"\n- Linktree is a static URL pile: 70M users, ~$80M ARR, 56% direct traffic. Good at distribution, weak at identity.\n- The next link is not a better profile page or a smarter link pile. It is a **true link**: a presence that knows who the person is, what they\'ve made, and can answer back.\n- One-sentence form: **"The Link is how context meets."**\n- Brand flip: "linked" (past tense, performative, static) \u2192 "Relink" (live, compounding, context-native).\n\n## InterContext Compounding \u2014 the Flywheel\n- Relink sits at the center of a triangular flywheel. Three dimensions surround it, each with a human constraint the agent must overcome:\n  - **High-Quality Input** (top): constraint is time \u2014 humans cannot keep up with sources. Agent\'s role: substitute for the human in capture, denoising, and synthesis.\n  - **High-Frequency Output** (bottom-right): constraints are bad timing, lack of channels, weak positive feedback. Agent\'s role: inspire the human by discovering connections and incentivizing output.\n  - **High-Value Network** (bottom-left): constraints are low consistency and spread-out timing across people. Agent\'s role: align humans to reach consensus.\n- The tension on each arc is always the same shape: human limit \u2194 agent utility. Flywheel turns when the agent actually closes the gap at all three points.\n- Without Relink, these three stay separate \u2014 Notion holds the input, Substack holds the output, LinkedIn holds the network, and none of them talk. Centralizing them turns linear storage into exponential asset value.\n\n## The ICC Framework \u2014 Edges, Not Layers\n- Personal Context looks like three layers (Input / Output / Network). The critical insight: value lives on the directed edges between layers, not inside any single layer. Three layers \xD7 two directions = 6 directed edges.\n- Any single-layer product (Notion, Obsidian, Linktree, LinkedIn) does not compound by itself. At least one edge is required to make the flywheel turn.\n- PMF units are **edge-pairs**, never single layers.\n- Two strategically open edges:\n  - **Input \u2192 Network** ("ask me"): historically near-empty. LinkedIn cannot do it (users perform); Fanhouse partially, but locked behind paid fan relationships. Core bet.\n  - **Output \u2192 Network** (works as bio): held by LinkedIn via a broken format (cringe). Opportunity is to replace the method, not invent a new edge.\n\n## The Stack: Base + Agent + Gateway + IM\n- **Base (Local)**: the owner\'s local context index \u2014 documents, notes, works, with library scoping. The hardest piece.\n- **+ Agent**: Claude Code / Cursor / Codex consume the Base through MCP. Relink embeds *into* someone else\'s agent rather than becoming its own cloud agent.\n- **+ Gateway**: the `/ask` endpoint (Input \u2192 Network). External queriers (potential client, podcast fan, recruiter) hit a bounded surface of the owner\'s context.\n- **+ Agent + IM**: conversation layer that converts gateway queries into paid relationships \u2014 "trust inbox" rather than "DM inbox."\n- The stack is additive: once the Base exists, each further layer costs little. The value per layer grows superlinearly because each layer extends coverage across more ICC edges.\n\n## Anti-pattern \u2014 Do NOT Become a Cloud Agent\n- Reject: "Relink becomes our own cloud Agent."\n- Rationale:\n  - Cloud Code / Max / Cursor agents run at a loss today. Single users burning $1K+/month of tokens already exist. The cost model is not yet solved.\n  - Head-to-head against OpenAI / Anthropic / Cursor is the wrong fight \u2014 Relink\'s advantage is the Base (owned, local context), not a better chat UX.\n  - Fuzzy product boundary destroys focus. Relink\'s meaning blurs.\n- Correct posture: **embed into other people\'s agents; own the Base + Gateway. "Embed into others \u2014 yes. Become one \u2014 no."**\n\n## The 100\u20131000\xD7 Perceived-Value Gap\n- Same underlying context asset, different edge traversed, price varies by three orders of magnitude:\n  - Input loop ("help me find my file"): **$0 per use** (bundled in subscription)\n  - Input \u2192 Output ("help me write a brief"): **$5 per use** (one GPT call)\n  - Output \u2192 Network ("host as portfolio page"): **$200\u2013$2,000 per use** (design fee)\n  - **Input \u2192 Network ("answer a trust-check question"): $300 / 30 min** \u2014 the Intro.co market rate\n- ICC\'s "compounding" means: push the same context through progressively more valuable edges, repeatedly.\n- Concrete compounding example (Lenny\'s newsletter): 10 Intro calls/year at $300 = $3,000 human effort. With a bot handling 80% of questions: 100 touches \xD7 $30 = $3,000 same income, but **10\xD7 the surface area of trust deposited**. Same revenue, compounding reputation.\n\n## Four Personas (storyboards in the deck) \u2014 Edge-Pair Storylines\n- **Leo \xB7 Indie Hacker** \u2014 Input \u2192 Output \u2192 Network. Authorizes Relink on ~/projects. Relink scans 12 sources, compresses to 3 key points, drafts a tweet. Tweet earns 500+ likes. Inbound DM converts to **$300\u2013$2,000 consulting**. Stack: Base + Agent + IM.\n- **Mia \xB7 Designer** \u2014 Input \u2192 Output \u2192 Network. Relink indexes 47 Figma + 23 case studies. Gateway fields inbound inquiries; IM routes them. **$2,000\u2013$10,000 collab deals**. Stack: Base + Gateway + IM.\n- **Kevin \xB7 Analyst** \u2014 Research \u2192 Signal \u2192 Intro. Relink indexes his research archive; Agent drafts tweets with signal; founder DMs follow with **$300\u2013$1,500 expert consultations**. Stack: Base + Agent + IM.\n- **Alice \xB7 Solo Founder** \u2014 Need \u2192 Brief \u2192 Hire. Alice\'s own context becomes a Gateway brief pointed at Leo\'s Relink bot. Structured brief returns. Deal closes through IM. Stack: Gateway + IM.\n- All four are **edge-pair compositions**, not single-feature demos. Same underlying Relink, different edge traversed, different value tier.\n\n## Four US Creator Field Interviews (April 2026)\n- **Nick Mersh** (Songlink co-founder \u2014 sold to Linktree for cash): "link-in-bio as a category has spent a decade stuck on too-low entry barriers, too much competition, and being trapped in creator-centric feature complexity. The next generation needs to **feel present** \u2014 capture the creator\'s current moment, not stack links. Nobody has solved this yet."\n- **Charente Carr** (YouTube 555K, Las Vegas): "I have 10+ conversion links in my bio. I\'ve used every tool. I pay for Beacons now. **Not one of them can tell me what the fan who visited actually wanted.**"\n- **Case Kenny** (1M Instagram; podcast "New Mindset, Who Dis?"): "The most common fan question is \'Case, I\'m going through X \u2014 which episode covered that?\' I used to reply to every one. Now the scale won\'t allow it. **Truly personalized things \u2014 fans are willing to pay for.**"\n- **Rosie Nguyen** (Jasmine Girl; Fanhouse co-founder \u2014 acquired by Passes): "**You can\'t make the creators pay. You have to make the fans pay \u2014 and that\'s where you get the money.**"\n\n## The Competitive Landscape Blind Spot\n- LinkedIn / Linktree / the new wave of AI creator avatars (Delphi, Coachvox, Personal AI, HeyGen, Synthesia, 2wai) all share the **same blind spot**: none start from a live, context-owned representation of a person.\n- Two-sided friction pattern:\n  - **Creator-end friction (configuration)**: most tools don\'t own the creator\'s dynamic context. Creators must repeatedly configure, upload, maintain \u2014 they think hard before paying. Delphi ($79\u2013$299/mo), Personal AI (enterprise), HeyGen ($29\u2013$149), Synthesia ($29\u2013$89) all sit in this pattern.\n  - **Fan-end friction (authenticity)**: tools that DO ask the fan to pay (Coachvox $99/mo + 10% cut, 2wai coin IAP $1\u2013$249) run into an authenticity wall \u2014 without context grounding "this really is the person," fan trust collapses. Bilateral marketplace does not form.\n- Rosie Nguyen\'s line cuts to this: **the money is on the fan side, but fans only pay when the bot is provably authentic**. Authenticity requires **owning context**. Owning context is exactly Relink\'s Base.\n\n## TAM \u2014 Four-Layer Monetization Structure (US, 2026)\n- **L1 \xB7 Core value direct pay** ("a person is the answer"): $5\u20138B Gross / ~$0.4\u20131B Efficiency. Intro.co, Fractional CFO/CTO, keynote speakers, independent consultants. Intro.co anchor: $2,500 / 30 min for top experts; $300\u2013$1,250 mid.\n- **L2 \xB7 Expert networks (human RAG)**: $1.8B US / $4.86B global. GLG, AlphaSights, Third Bridge. Clients pay ~$1,350 / hour; experts keep $300\u2013$500 (30\u201340% platform take). Today fully human-scheduled \u2014 bot-ified, the same query volume splits into 10\xD7 smaller unit price at higher frequency.\n- **L3 \xB7 "LinkedIn friction tax"**: $10B+ Efficiency (100% take rate \u2014 this whole layer is intermediation). LinkedIn Sales Nav ($1,080\u2013$1,800 / seat / year), Recruiter Corporate (~$10,800 / seat / year), Premium ($30\u2013$60 / mo). Third-party stack on top: Taplio, AuthoredUp, Apollo, Lemlist, Clay. Ghostwriters $1,500\u2013$20K+ / month.\n- **L4 \xB7 Creator subscription + tips**: $7\u20139B US. Substack (8.4M paid subs, ~$300\u2013400M creator revenue), Patreon ($2B+ creator payouts/yr), Kajabi ($6B+ cumulative GMV), Ko-fi / BMAC, Apple Podcast Subs, Spotify. Typical free\u2192paid conversion ceiling: 2\u20135%. Lenny\'s math: bot-driven conversion 13% \u2192 18% = **+$1.36M / year incremental** for a single large creator.\n- **Total US Gross TAM: $24\u201329B. Efficiency TAM: $12\u201314B. System average take rate: ~50% (because L3 *is* the efficiency market).**\n\n## SAM / SOM \u2014 The Two-Scenario Compass\n- **SAM filters (3-year window, US)**: ~35% knowledge workers on AI tools \xD7 ~65% have indexable local context \xD7 ~25% willing to pay for a new infrastructure form. \u2248 5.7% \xD7 $13B \u2248 **$750M**. Mid-term (5\u20137 years): $1.8B.\n- **SOM optimistic** (Linktree pattern, Relink as category-definer with competition, capturing 20\u201330% of its category over 8 years):\n  - Year 3: $22\u201340M ARR \xB7 Year 5: $130\u2013200M ARR \xB7 Year 7: $360\u2013540M ARR\n  - 10\xD7 ARR valuation: **$3.6B\u2013$5.4B**\n- **SOM pessimistic** (Rewind.ai / Mem.ai pattern \u2014 an early AI-context tool that never breaks out):\n  - Year 3: $4\u201311M \xB7 Year 5: $13\u201340M \xB7 Year 7: $40\u201380M\n  - Valuation: **$400M\u2013$800M**\n- The gap between scenarios is ~7\xD7 \u2014 not luck, but four sequential Gates to pass.\n\n## Four Gates \u2014 From Pessimistic to Optimistic\n- **Gate 1**: Input \u2192 Network edge punched through by one concrete use-case (Alice\u2192Leo paid-consulting pattern with first organic paid flow). \u2192 Rewind tier \u2192 Beehiiv tier.\n- **Gate 2**: Hard data on Creator free\u2192paid lift from Relink bot (a real-world $1.36M Lenny-math point). \u2192 Substack-tier narrative unlocked.\n- **Gate 3**: Integration density (Claude Code / Cursor / Codex on the agent side \xD7 Substack / Beehiiv / Patreon on the creator side). \u2192 Linktree-tier entry.\n- **Gate 4**: "Hi Relink" brand adoption \u2014 people share a Relink URL instead of `linkedin.com/in/X`. \u2192 Full Linktree-to-LinkedIn valuation band.\n- Each Gate typically consumes 12\u201318 months. All four \u2248 5\u20137 years = the optimistic timeline.\n\n## Dense-Start Cohort: PhD \xD7 Financial\n- High-density professional cohorts with high-frequency trust-check needs. The first cut against LinkedIn.\n- PhD network: a community with explicit credentialing where a Relink-backed answer is demonstrably more trustworthy than a LinkedIn post.\n- Financial analysts / FinTwit: high trust-check volume, $-quantified outcomes make conversion visible quickly.\n- Dense-start over cold-start: prove it works on one tight cohort before broadening \u2014 a growth philosophy repeatedly validated in PENG\'s prior work (see "Related Experience" below).\n\n## Live Demo Surface: api.and.bot/ask\n- The thesis is demonstrated via a live in-browser chat wired to the Cloudflare Worker at `api.and.bot/ask`.\n- The same endpoint powers the `i.and.bot` site and the `andbot` MCP server registered globally in Claude Code.\n- Retrieval stack: embeddings over the bio corpus in Cloudflare Vectorize, reranked, then streamed to the answering model.\n- Concrete proof that the Gateway edge ("ask my Relink") is buildable: a public `/ask` endpoint over the owner\'s own context, bounded by the owner\'s authorization policy. The deck at relink.and.bot embeds this chat directly.\n\n## PENG\'s Related Experience Behind This Thesis\n- **Dense-start growth playbook** \u2014 empirical basis for betting on PhD \xD7 Financial as Relink\'s first cohort:\n  - Alibaba Cloud Drive public beta went #1 on App Store with 2.7M new users and CAC <\xA50.7 via organic media detonation alone (see `ali-cloud-code-splash`).\n  - Youth Cloud (\u5C11\u5E74\u4E91\u8BA1\u5212) grew 0\u2192200K campus users and won CCF + UNESCO recognition without paid acquisition (`ali-cloud-kind-funnel`).\n  - Cloud PC benchmark turned a late shipping window into a national #1 trending topic (`ali-cloud-sharpen-gtm`).\n- **Semantic retrieval at production scale** \u2014 same underlying technical family as Relink\'s Base:\n  - At MYZY.AI / ChatPods, ran an RAG pipeline over 1M-hour audio corpus, 200K sources, 50K chunks/indices with cross-BU personalization (`myzy-chatpods-search-rec`, `ali-ic-personalized-llm`).\n  - Validated at production scale \u2014 embedding, reranking, and user-specific context layering are not research risks for Relink.\n- **On-device / edge agent runtime** \u2014 directly informs the "Base stays local, Gateway is the bounded surface" architecture:\n  - Cross-BU personalized LLM at Alibaba Intelligent Connectivity: on-device comedians, agent runtime for AI terminals and wearables, orchestration of 15B+ daily tokens across SOTA models (`ali-ic-personalized-llm`).\n- **Works / Reference / Raw tiering precedent** \u2014 methodological background for Relink\'s Output\u2192Network edge:\n  - Toxic Alignment dataset \u2014 150K-sample expert-in-loop value alignment dataset, 20K+ downloads, top-ranked in its ModelScope category (`ali-ic-toxic-alignment`).\n- **Creator economy field research (US, 2024\u20132026)** \u2014 the source of Relink\'s creator-versus-fan diagnosis:\n  - 100+ in-depth interviews including Nick Mersh, Rosie Nguyen, Charente Carr, Case Kenny, Tom Webster, Megan Lazovick, Adam Sachs and many others (`interview-nick-mersh-songlink`, `interview-rosie-nguyen-fanhouse`, `interview-charente-carr-creator`, `interview-case-kenny-podcast`).\n  - The "fans pay, not creators" insight and the Coachvox/2wai authenticity-friction diagnosis both come directly out of this field work.\n- **Podcast market sizing** \u2014 underlies the L4 Creator-subscription TAM numbers in this thesis:\n  - Deep sizing of US podcast monetization, platform dynamics, and audience-end payment behavior (`myzy-podcast-market`).\n- **Top-down pitch format** \u2014 establishes the "content + voice + expert network" pattern that Relink is attempting to replicate at bot scale:\n  - Wallstreetcn\'s "Jianmian" \u2014 new long-form voice format with Ray Dalio, Howard Marks, Max Tegmark; \xA50\u2192\xA5100M revenue over three years (`wsn-top-down-pitch`).\n- **Solo / indie developer research** \u2014 hands-on familiarity with the target user for the "Leo persona" storyline and Relink\'s early distribution strategy:\n  - Honghub solo-accelerator community co-initiation (`side-solo-accelerator`).\n  - Side-agent marketplace research (`side-agent-marketplace`).\n  - Go-Global podcast studies (`side-go-global-studies`).\n\n## Sources\n- [Relink deck (interactive)](https://relink.and.bot/)\n- [Intro.co pricing examples \u2014 SF Standard](https://sfstandard.com/2024/07/12/intro-cameo-techie-meeting-call/)\n- [Expert Network Market Size \u2014 Inex One](https://inex.one/blog/expert-network-market-size)\n- [LinkedIn Sales Navigator pricing 2026 \u2014 Postiv AI](https://postiv.ai/blog/linkedin-sales-navigator-cost)\n- [Substack 2026 Statistics \u2014 Backlinko](https://backlinko.com/substack-users)\n- [Lenny\'s newsletter deep dive \u2014 Growth In Reverse](https://growthinreverse.com/lennys-paid-newsletter/)\n- [Patreon Statistics 2026 \u2014 Backlinko](https://backlinko.com/patreon-users)\n- [Kajabi valuation \u2014 Sacra](https://sacra.com/c/kajabi/)\n- [Creator Economy Market Size \u2014 Precedence Research](https://www.precedenceresearch.com/creator-economy-market)\n- [Realistic conversion rate for paid newsletters \u2014 Simon Owens](https://simonowens.substack.com/p/whats-a-realistic-conversion-rate)\n',
  "resume-en": `# YI PENG

+1 603-219-8020 \xB7 +86 186-1009-9064 \xB7 aiepeng@qq.com

---

## PRE-CHATGPT START, DEEP STACKS [product]

> Story \xB7 Spec \xB7 Syntax\uFF1AWhat turned me into an AI PM two months before ChatGPT took off.

**User Research & Testing**
- **Creator Ramp** \u2014 Unlocked long-form and [link-in-bio](https://my.feishu.cn/wiki/BH3dw5SvGiAkaOkmAdBctWLNn2b) as Target markets (100+ in-depth interviews in US)
- **Industry Pros** \u2014 Aligned with top creator academy and leading survey firms (200+ connections, one event)
- **Seed MVP** \u2014 Ran quantitative tests on techpros & teens across metro areas (SF, LA, Chicago)

**Agent In/Out**
- **Dense Context** \u2014 1M-hr video & audio, 200K sources, 50K chunks/indices (ChatPods' daily workload)
- **Multimodal Sense** \u2014 RSS / ASR / LLM / RAG / TTS / Terminal / Virtual Desktop
- **Integrated Works** \u2014 Unified interface across product, ops, and content (via Cursor, MCP, Claude Code)

**Post-Training & Evaluation**
- [**Personalized LLM**](https://news.qq.com/rain/a/20230406A024FE00) \u2014 An on-device comedian sparked billions in stock inflows (4GB+ HQ corpus, 200K+ SFT datasets)
- [**Toxic Alignment**](https://modelscope.cn/datasets/iic/CValues-Comparison) \u2014 Expert-in-loop and top-ranked value alignment dataset (150K samples, 20K+ downloads)
- **Human Taste** \u2014 Leveled oral English proficiency (14B Qwen), top content co-curation (200K RSS, 1M DAU newsfeed)
- **Cost-Performance** \u2014 Orchestrated 15B+ daily tokens across fast-moving SOTA models

---

## NOT FUNNELS. REACTORS. [growth]

> "Dense start > cold start: my playbook taking products and creators from 0 to 1."

- [**Code Splash**](https://finance.sina.cn/tech/2021-03-24/detail-ikknscsk0832987.d.html) \u2014  It's 2021. A beta cloud drive still went #1 on the App Store (2.7M new users, 200K subscribers, CAC < \xA50.7)
- **Sharpen GTM** \u2014 [Cloud PC](https://www.bilibili.com/video/BV12d4y1c7zG/) and [Qwen](https://www.sohu.com/a/663101444_130887) shipped late, still beat rivals nationwide (#1 trending topic)
- **Top-Down Pitch** \u2014 New spoken format with [Ray Dalio](https://youtu.be/gFlCV5wL5e8?si=e_bVAoKf1JqMS7Ay), [Howard Marks](https://wallstreetcn.com/articles/3525909), [Max Tegmark](https://www.youtube.com/watch?v=m-dltdR8908); Scaled voice to revenue (~\xA520M revenue)
- [**Kind Funnel**](https://www.bilibili.com/video/BV1hG411A7E4/) \u2014 Won Best AI/Edu sustainable project in CCF & UNESCO (from 0 to 200K campus users)
- [**Characterized Channel**](https://www.douyin.com/jingxuan?modal_id=7251937638402379069) \u2014 A voice actor became a shorts star (2.5M followers, 200M views viral-clip)

---

## HYBRIDIZING ROLE

**MYZY.AI\uFF08\u6C90\u8A00\u667A\u8BED\uFF09** \xB7 Partner & Board Member \xB7 Mar 2024 \u2013 Jul 2025
> Data curation, model capacity, US entry-strategy \xB7 Hands-on with interns in US \xB7 Hundreds of millions fundraised

**Alibaba Group \u2014 Intelligent Connectivity** \xB7 AIGC Product Lead \xB7 Dec 2022 \u2013 Jan 2024
> Cross-BU personalized LLM, AI terminals & wearables \xB7 10-person product / eng / algo team \xB7 Engaged 30+ vc firms \xB7 Acting: Strategic advisor to BG President

**Alibaba Cloud** \xB7 Head of Comm & Social Growth \xB7 May 2020 \u2013 Nov 2022
> Innovative products, Tmall Genie AIoT, e-commerce algorithms \xB7 10+ new biz at 0-1 stage \xB7 \xA510M+ annual budget \xB7 Acting: OrgDev Assistant to Tech PR GM

**FinxOS** \xB7 Founder & CEO \xB7 Sep 2018 \u2013 Apr 2020
> Financial data viz + research collab tools \xB7 20+ top analytic team as seed users \xB7 \xA510M angel (Fusion Fund) \xB7 Shut down on TAM misfit

**Wallstreetcn.com - 'Mobile Bloomberg for 100mn Chinese Investors\u2019** \xB7 VP & Board Member \xB7 Apr 2015 \u2013 Sep 2018
> Product, UED & Marketing \xB7 30+ person team \xB7 Revenue \xA50 \u2192 \xA5100M \xB7 Top 10 newsfeed over 10 overseas appstore \xB7 Backed by ByteDance, CMC Capital

**21st Century Business Herald - 'Once China's WSJ'** \xB7 Reporter \u2192 Senior Reporter \u2192 News Director \xB7 Mar 2009 \u2013 Apr 2015
> Led desks of the page, global market, digitalization \xB7 30+ journalists across US / EU / China

**Education**
> Sichuan International Studies University \u2014 BA, International Journalism, 2009 \xB7 Top 30 / 6,000 thesis
> Peking University NSD \u2014 Caijing Economics Fellowship, 2013 \xB7 1/10 annual fellows

---

## SIDE HUSTLES

- [**Go-Viral Research**](https://m.bjnews.com.cn/detail/1771156910169043.html) \u2014 Translated TED Chairman's book on global social network dynamics (Infectious Generosity, 2025)
- [**Go-Global Studies**](https://www.xiaoyuzhoufm.com/episode/698f0fda66e2c303775a7903) \u2014 Co-hosted Acquired-style deep dive in top tech & biz show (Luanbooks, Nov 2025 \u2013 present)
- **C9 Hackathon** \u2014 Coordinated product judges for nationwide AI hackathon (ModelScope, Mar 2026)
- [**Solo Accelerator**](https://mp.weixin.qq.com/s/erl4pfl7zU8FDG93C2G43A) \u2014 Co-initiated  first one-person company community in China (Honghub, Sep 2025 \u2013 present)
- **AI Messaging** \u2014 Consultant for product growth communication (Qwen App & Glasses, Sep 2025 \u2013 present)
`,
  "resume-zh": `# \u8863\u9E4F

+86 18610099064 \xB7 aiepeng@qq.com \xB7 STORY, SPEC, SYNTAX

---

## \u5DE5\u4F5C\u7ECF\u5386

### \u6C90\u8A00\u667A\u8BED, \u5317\u4EAC 2024.3 - 2025.7

\u5408\u4F19\u4EBA, \u8463\u4E8B\uFF0C\u8D1F\u8D23\u6570\u636E\u7BA1\u7EBF\u3001\u6A21\u578B\u7B56\u7565\u3001\u7F8E\u56FD\u5185\u5BB9\u76F8\u5173

- Agent\u4E0E\u5185\u5BB9\u4E2A\u6027\u5316 - \u56F4\u7ED5Relocate/Reformat/Recommend\u6838\u5FC3AI\u80FD\u529B\uFF0C\u642D\u5EFArss/asr/llm/rag/tts/agent\u4E1A\u52A1\u6D41\u7A0B\u3001\u5185\u5BB9\u4ED3\u5E93\u4E0E\u8BC4\u4F30\u6307\u6807
- \u7F8E\u56FD\u521B\u4F5C\u5E02\u573A\u5F00\u62D3 - 3\u4E2A\u6708\u6DF1\u5EA6\u8BBF\u8C08\u4E0A\u767E\u8FBE\u4EBA\uFF0C\u6316\u6398\u50A8\u5907Creator Ramp\uFF0C\u8986\u76D6video/newsletter/audio/bio\u751F\u6001\uFF1B\u5728\u6E7E\u533A\u3001\u6D1B\u6749\u77F6\u3001\u829D\u52A0\u54E5\u8FDB\u884C\u79CD\u5B50\u8BD5\u9A8C
- SOTA\u6A21\u578B\u4E0E\u957F\u5185\u5BB9\u7406\u89E3 - \u65E5\u574710\u4EBFtokens\u82F1\u6587\u4EFB\u52A1\u8D28\u91CF\u6210\u672C\u5747\u8861\uFF1B\u5404\u5C3A\u5BF8sota\u6A21\u578B\u540E\u8BAD\u7EC3\u4E0E\u8BC4\u6D4B\uFF1B\u767E\u4EBA\u4F17\u5305\u6807\u6CE8\u7BA1\u7406\uFF1B\u767E\u4E07\u5C0F\u65F6\u82F1\u6587\u5BF9\u8BDD\u4E0Etts\u7279\u5F81\u4F18\u5316
- Agentic\u641C\u7D22\u63A8\u8350\u7B56\u7565 - \u6539\u5584\u64AD\u5BA2\u4E0E\u4E2D\u957F\u89C6\u9891\u641C\u63A8\u4FE1\u53F7\uFF0C\u521B\u65B0\u5185\u5BB9\u7406\u89E3chunkenize+index\u7B56\u7565\uFF1B\u4F18\u5316\u884C\u4E3A\u7A00\u758F\u51B7\u542F+\u8BED\u4E49\u53EC\u56DE\u65B9\u6848
- \u81EA\u5EFAMCP+Cursor\u5DE5\u4F5C\u6D41 - \u901A\u8FC7crawler/sql/redis/search+cursor\uFF0C\u5B9E\u73B0\u5185\u5BB9\u751F\u6210\u3001\u70ED\u70B9\u8FD0\u8425\u3001\u667A\u80FD\u4F53demo\u3001\u7528\u6237\u7279\u5F81\u63D0\u53D6\u7B49\u5DE5\u4F5C\u6D41
- \u516C\u53F8\u9646\u7EED\u83B7\u5F97\u9AD8\u6995\u3001\u783A\u601D\u3001\u84DD\u9A70\u7B49\u5934\u90E8VC\u6570\u4EBF\u5143\u878D\u8D44
- \u5174\u8DA3\u9879\u76EE\uFF1A\u8054\u5408\u53D1\u8D77Honghub\u4E00\u4EBA\u521B\u4E1A\u793E\u533A\uFF0C10\u5C0F\u65F6\u64AD\u5BA2\u6D3B\u52A8300\u4E2AAI\u5F00\u53D1\u8005\u7533\u8BF7\uFF1B\u5F3A\u5316\u5168\u7403\u793E\u5A92\u8BA4\u77E5\uFF0C\u7FFB\u8BD1TED\u4E3B\u5E2DInfectious Generosity\u4E2D\u6587\u7248

### \u963F\u91CC\u5DF4\u5DF4-\u963F\u91CC\u4E91/\u667A\u80FD\u4E92\u8054, \u676D\u5DDE

#### AIGC\u5C0F\u7EC4\u8D1F\u8D23\u4EBA 2022.12 - 2024.1

- \u7EC4\u5EFA8\u4EBA\u4EA7\u7814\u7B97\u6CD5\u6DF7\u5408\u56E2\u961F - \u8054\u5408\u53D1\u8D77\u901A\u4E49\u300C\u4E2A\u6027\u5316\u5927\u6A21\u578B\u300D\u65B9\u5411\uFF0C\u8DE8BU\u534F\u540C\uFF0C\u6A21\u578B\u8BDD\u98CE\u9002\u914D\u8BED\u97F3\u5BF9\u8BDD\u3001\u786C\u4EF6\u94FE\u8DEF\u3001NPC\u7B49\u5E94\u7528\u573A\u666F
- \u7B56\u5212\u70ED\u95E8AI+\u786C\u4EF6\u5E94\u7528 - \u300C\u9E1F\u9E1F\u5206\u9E1F\u300D\u9996\u6B21\u5448\u73B0\u4E2A\u6027\u5316LLM+TTS+\u786C\u4EF6\u4EA4\u4E92\uFF0C\u7528\u6237\u5BF9\u8BDD\u9891\u6B21\u4E0E\u65F6\u957F\u5747\u5347100%\uFF0C\u6570\u5341\u4EBF\u5E02\u573A\u8D44\u91D1\u8FC5\u901F\u53C2\u4E0E
- \u82F1\u8BED\u89D2\u8272\u4E0E\u5206\u7EA7\u80FD\u529B\u8FED\u4EE3 - \u7CBE\u90094GB\u82F1\u6587"\u8BF4\u4EBA\u8BDD"\u8BED\u6599\u3001Agents\u5BF9\u8BDD\u6784\u902020w+CPT\u6570\u636E\uFF1B13b\u6A21\u578B\u4EA7\u751FCEFR\u82F1\u8BED\u5206\u7EA7\u80FD\u529B\uFF0CGrammarly\u8BC4\u5206\u6301\u5E73GPT4
- \u5EFA\u7ACB\u6D88\u8D39\u8005\u597D\u611F\u7684\u5BF9\u9F50\u65B9\u6CD5 - \u539F\u521B\u53D1\u8D77\u300C\u7ED9AI\u7684100\u74F6\u6BD2\u836F\u300D\u548C15\u4E07\u6761\u5F00\u6E90\u6570\u636E\u96C6\uFF0C\u642D\u5EFA\u300C\u8BF1\u5BFC+\u6559\u5BFC\u300D\u4E13\u5BB6\u6807\u6CE8\u65B9\u6CD5\u3001\u8DE8\u9886\u57DF\u8868\u73B0\u63D0\u534740%
- \u517C\u4EFB\u667A\u80FD\u4E92\u8054\u603B\u88C1\u52A9\u7406 - \u534F\u52A9\u8F93\u51FA\u5E74\u5EA6\u7ECF\u8425\u6846\u67B6\u3001\u5BB6\u5EAD\u5230\u968F\u8EAB\u5BF9\u8BDD\u5F0FAI\u7EC8\u7AEF\u7B56\u7565\uFF1B\u6C9F\u901A30\u591A\u5BB6\u6295\u8D44\u673A\u6784\uFF1B\u5F15\u5BFC\u6743\u91CD\u7814\u7A76\u673A\u6784\u62A5\u544A

#### \u6C9F\u901A\u4E0E\u793E\u5A92\u589E\u957F, \u6D88\u8D39\u79D1\u6280\u7EC4\u8D1F\u8D23\u4EBA 2020.5 - 2022.11

- \u670D\u52A1\u4E0D\u540C\u5468\u671F\u548C\u4EBA\u7FA4\u7684\u79D1\u6280\u4E1A\u52A1 - \u66FE\u8D1F\u8D23\u963F\u91CC\u4E91\u521B\u65B0\u4EA7\u54C1\u3001\u5929\u732B\u7CBE\u7075AIoT\u3001\u7535\u5546\u5E73\u53F0\u7B97\u6CD5\u7B49\u677F\u5757\uFF1B\u5C06\u5343\u4E07\u7EA7\u5E74\u5EA6\u9884\u7B97\u914D\u7F6E\u5230\u5E73\u53F0\u4E0E\u5A92\u4F53
- \u4E13\u6CE8\u5EFA\u7ACB\u65B0\u54C1\u7528\u6237\u5FC3\u667A - \u6253\u7834\u9884\u7B97\u60EF\u6027\uFF0C\u56DE\u5F52\u4F53\u9A8C\u8D85\u9884\u671F=\u53E3\u7891*\u589E\u957F\u7684\u4EA7\u54C1\u578B\u5DE5\u4F5C\u6846\u67B6\uFF1B\u5EFA\u8BBE\u6296\u7EA2B250\u4E07\u7C89\u81EA\u6709\u8D26\u53F7\uFF1B2\u4EBF\u4EBA\u5237\u5230\u75C5\u6BD2\u89C6\u9891
- \u4E3B\u5BFC\u793E\u4EA4\u88C2\u53D8\u589E\u957F - \u963F\u91CC\u4E91\u76D8\u516C\u6D4B270\u4E07\u65B0\u7528\u6237\uFF0C\u591A\u5E94\u7528\u5546\u5E97\u7B2C\u4E00\uFF0C\u77ED\u89C6\u9891+\u6269\u5BB9\u7801\u603BCAC<0.7\u5143\uFF1B\u8BA2\u4EF7\u4E0E\u8FBE\u4EBA\u7B56\u756514\u5929\u8F6C\u531610\u4E07\u4F1A\u545840\u4E07\u8BA2\u6237
- \u4E3B\u5BFC\u6218\u7565\u4EA7\u54C1\u4E0A\u5E02\u7B56\u7565 - \u65E0\u5F71\u4E91\u7535\u8111\u53D1\u5E03\u6296\u5FAE\u70ED\u699C\u7B2C\u4E00\uFF1B\u5355\u6B21\u6280\u672F\u4E8B\u4EF6+\u5BA2\u6237\u4EE3\u8A00\uFF0C\u65B0\u589E40%\u5B9E\u4F8B\uFF1B\u73A9\u8F6CQwen\u5927\u6A21\u578B\u53D1\u5E03\u8282\u594F\uFF0C\u4F20\u64AD\u5B9E\u73B0\u540E\u53D1\u52BF\u80FD
- \u6D1E\u5BDF\u5BA2\u6237\u7F51\u7EDC\u4F18\u52BF - \u65E0\u4E2D\u751F\u6709\u96C6\u56E2\u6700\u5927\u79D1\u6280\u516C\u76CA\u54C1\u724C/CCF\u548CUNESCO\u5E74\u5EA6\u9879\u76EE\u5C11\u5E74\u4E91\u8BA1\u5212\uFF1B\u5728\u6559\u80B2\u9886\u57DF\u5B9E\u73B0\u751F\u6001\u4F4D\uFF0C\u5F62\u621020\u4E07+B\u7AEF\u7528\u6237\u6E17\u900F
- \u517C\u4EFB\u963F\u91CC\u79D1\u6280\u7EBFPR\u603B\u7ECF\u7406\u52A9\u7406 - \u7F16\u5236\u6DB5\u76D6\u4E91\u548CAI\u6280\u672F\u5386\u7A0B\u4E0E\u5E02\u573A\u7ED3\u6784\u7684\u57F9\u8BAD\u4F53\u7CFB\uFF0C\u5F62\u6210\u96C6\u56E2\u5185\u4E00\u81F4\u7684\u54C1\u724C\u8868\u8FBE\uFF1B\u5904\u7F6E\u6280\u672F\u7EC6\u8282\u4E0E\u8206\u8BBA\u80CC\u666F\u590D\u6742\u7684\u4E8B\u4EF6

### FINXOS, \u4E0A\u6D77 2018.9 - 2020.4

\u521B\u59CB\u4EBA\u3001CEO

- \u7814\u7A76\u534F\u540C\u4E0E\u670D\u52A1\u5DE5\u5177 - \u89E3\u51B3\u5B8F\u89C2\u4E0E\u8BC1\u5238\u7814\u7A76\u6570\u636E\u5904\u7406\u754C\u9762\u5206\u88C2\u3001\u5185\u5BB9\u8D44\u4EA7\u65E0\u6CD5\u6C89\u6DC0\u3001\u5BA2\u6237\u5408\u89C4\u670D\u52A1\u7B49\u6570\u5B57\u5316\u96BE\u9898
- \u8BBE\u8BA1\u5F00\u53D1\u9996\u6B3E\u8D22\u7ECF\u6570\u636E\u56FE\u8868\u5C0F\u7A0B\u5E8F\u300C\u79D2\u56FE\u300D\uFF0C\u6570\u636E\u62A5\u544A\u534F\u540C\u7F16\u8F91\u5668\uFF0C\u83B7\u53D620\u591A\u5BB6\u660E\u661F\u5206\u6790\u5E08\u79CD\u5B50\u7528\u6237
- 1000\u4E07\u5143\u7684\u5929\u4F7F\u6295\u8D44\u6765\u81EA\u805A\u91CF\u4EA7\u4E1A\u57FA\u91D1\u548C\u534E\u5C14\u8857\u89C1\u95FB\uFF1BTAM\u5207\u5165\u548C\u5546\u4E1A\u5316\u8282\u594F\u9519\u8BEF\uFF0C\u672A\u518D\u878D\u8D44

### \u534E\u5C14\u8857\u89C1\u95FB, \u4E0A\u6D77 2015.4 - 2018.9

\u8463\u4E8B\u3001\u526F\u603B\u88C1\uFF0C\u8D1F\u8D23\u4EA7\u54C1\u3001\u5E02\u573A\u548C\u521B\u65B0\u4E1A\u52A1

- \u62C6\u89E3\u5173\u952E\u4FE1\u606F\u9897\u7C92\u548C\u901F\u5EA6\uFF0C\u5B9E\u73B0\u4E1A\u754C\u5E7F\u6CDB\u53C2\u7167\u7684\u5168\u7403\u8D22\u7ECF\u4FE1\u606F\u6D41\u754C\u9762\uFF0C\u7F51\u7AD9\u4E0E\u79FB\u52A8\u7AEF150-200\u4E07DAU\uFF1B10\u5730AppStore\u8D44\u8BAF\u7C7B\u524D10\uFF0C\u975E\u4E2D\u6D41\u91CF30%
- \u7EC4\u5EFA30\u4F59\u4EBA\u4EA7\u54C1\u8BBE\u8BA1\u3001\u5E02\u573A\u3001\u521B\u65B0\u56E2\u961F\uFF1B\u7531\u4FE1\u606F\u6D41\u62D3\u5C55\u51FA\u793E\u7FA4\u3001\u5DE5\u5177\u548C\u673A\u6784\u670D\u52A1\u4EA7\u54C1\uFF1B\u7531\u5782\u76F4\u81EA\u5A92\u4F53\u8DC3\u5347\uFF0C\u4E0E\u5168\u7403\u9876\u5C16\u673A\u6784\u4E0E\u54C1\u724C\u5E76\u80A9
- \u5EFA\u7ACB\u521B\u4F5C\u8005\u7F51\u7EDC\u548C\u884C\u4E1A\u5934\u90E8\u6D3B\u52A8\u300C\u89C1\u9762\u300D- Ray Dalio\u3001Tegmark\u7B49\u5168\u7403\u9AD8\u80FD\u7EA7\u4EBA\u7269\u6DF1\u5EA6\u53C2\u4E0E\uFF0C\u5F62\u6210\u8D22\u5BCC/\u6D88\u8D39\u9876\u7EA7\u54C1\u724C\u8D5E\u52A9+\u8FBE\u4EBA\u53D8\u73B0+\u539F\u751F\u5E7F\u544A\u6A21\u5F0F
- \u642D\u5EFA\u516C\u53F8\u4E0E\u592E\u884C\u3001\u8BC1\u76D1\u4F1A\u3001\u56FD\u5BB6\u7F51\u4FE1\u529E\u7B49\u76D1\u7BA1\u673A\u6784\u8054\u7CFB\uFF0C\u591A\u6B21\u62C5\u4EFB\u76D1\u7BA1\u90E8\u95E8\u84DD\u76AE\u4E66/\u8BFE\u9898\u54A8\u8BE2\u4E13\u5BB6
- \u516C\u53F8\u9646\u7EED\u88AB\u5B57\u8282\u8DF3\u52A8\u3001\u6D77\u901A\u4F20\u5A92\u57FA\u91D1\u548C\u534E\u4EBA\u6587\u5316\u6295\u8D44\u57FA\u91D1\u6295\u8D44\uFF0C\u8425\u6536\u4ECE\u767E\u4E07\u589E\u957F\u81F3\u4EBF\u7EA7\uFF0C\u6240\u7BA1\u7406\u56E2\u961F\u76F4\u63A5\u8D21\u732E\u8D851/4

### 21\u4E16\u7EAA\u7ECF\u6D4E\u62A5\u9053, \u5357\u65B9\u62A5\u4E1A, \u5317\u4EAC/\u4E0A\u6D77

#### \u65B0\u95FB\u603B\u76D1, \u8D1F\u8D23\u5934\u7248\u3001\u56FD\u9645\u3001\u7279\u7A3F\u548C\u6570\u5B57\u5316\u8F6C\u578B 2013.9 - 2015.4

#### \u8BB0\u8005/\u8D44\u6DF1\u8BB0\u8005/\u8D44\u6DF1\u7F16\u8F91 2009.3 - 2013.8

- \u7EC4\u7EC7\u7BA1\u7406\u8DE8\u56FD\u5185\u5BB9\u56E2\u961F - 30\u4F4D\u5206\u5E03\u5728\u6B27\u6D32\u3001\u5317\u7F8E\u3001\u4E2D\u56FD\u7684\u8BB0\u8005\u7F16\u8F91\uFF1B\u8D1F\u8D23\u5934\u7248\u3001\u8C03\u67E5\u548C\u56FD\u9645\u65B0\u95FB\u90E8\u95E8\uFF0C\u5BF9\u4E2D\u7F8E\u5546\u4E1A\u3001\u793E\u4F1A\u3001\u6587\u5316\u6709\u6301\u7EED\u611F\u77E5
- \u63A2\u7D22\u7EC4\u7EC7\u6570\u5B57\u5316\u8F6C\u578B - \u5305\u542B\u79FB\u52A8\u5BA2\u6237\u7AEF\u3001\u5185\u5BB9\u751F\u4EA7\u540E\u53F0\u4E0E\u76F8\u5E94\u751F\u4EA7\u673A\u5236\u8C03\u6574\u65B9\u6848\uFF1B\u8D1F\u8D23\u4EA7\u54C1\u539F\u578B\u6982\u5FF5
- \u5F71\u54CD\u8D44\u672C\u4E0E\u793E\u4F1A\u6838\u5FC3\u9884\u671F\u7684\u8C03\u67E5\u62A5\u9053 - \u817E\u8BAF\u4F20\u5A92\u5956(14')\u3001\u5357\u65B9\u5468\u672B\u4F20\u5A92\u81F4\u656C(12')\u3001\u5357\u65B9\u62A5\u4E1A\u5E74\u5EA6\u8BB0\u8005(12')\u3001\u4E2D\u56FD\u516C\u76CA\u65B0\u95FB\u5956(13')\u7B49

---

## \u6559\u80B2

### \u56DB\u5DDD\u5916\u56FD\u8BED\u5927\u5B66

\u56FD\u9645\u65B0\u95FB, \u6587\u5B66\u5B66\u58EB, \u6821\u4F18\u79C0\u6BD5\u4E1A\u8BBA\u6587(30/6000), 2009\u5C4A
\u96C5\u601D7.0(\u5927\u4E8C\u65F6), \u6D41\u7545\u7684\u5546\u4E1A\u548C\u5B66\u672F\u6C9F\u901A

### \u5317\u4EAC\u5927\u5B66\u56FD\u5BB6\u53D1\u5C55\u7814\u7A76\u9662

\u300A\u8D22\u7ECF\u300B\u5956\u5B66\u91D1, \u6BCF\u5E7410\u4F4D\u5A92\u4F53\u4EBA, 3\u4E2A\u6708\u8131\u4EA7\u7ECF\u6D4E\u5B66\u9879\u76EE, 2013\u5C4A
`,
  "side-agent-marketplace": `# Agent Marketplace \u2014 Growth Analysis & Pilot Design
> Side Project | Research & Product Thinking | 2025

## Summary
Yi Peng conducted an in-depth analysis of a two-sided Agent Marketplace product, studying supply distribution, pricing psychology, traffic patterns, and growth strategies. Using a specific Agent Marketplace project as a case study, he designed a "Pilot \u2192 Signal \u2192 Ramp" framework for marketplace growth \u2014 identifying three distinct consumer mindsets, three agent use-case categories, and three go-to-market pilot models. The analysis demonstrates Yi Peng's approach to finding growth levers and defining use cases for an existing marketplace product, drawing on cross-platform research (Patreon, Etsy, Thumbtack, Fiverr) and hands-on builder testing.

## Supply Analysis \u2014 Agent Category & Usage Distribution
[Analysis of an existing Agent Marketplace project]
- Studied the marketplace's recommended list of 125 agents across categories
- Category distribution: Image generation dominated (61.4%, 77 agents), followed by Work (16.8%, 21), Video (4.8%), Social (4.8%), Writing (4.4%), Game (2.4%), Personal (2.4%), Investment (1.6%), Education (1.6%), Music (0.8%)
- Top 10 creators showed concentration in Music, Image, and Writing categories
- Estimated usage frequency: Weekly usage dominated (70.5%), followed by Occasional/Ad-hoc (15%), Daily (7.2%), Multiple Daily (7.2%)
- Key insight: usage frequency and domain concentration reveal which categories have retention potential vs. one-time novelty

## Price Analysis \u2014 Credits vs. Subscription Psychology
[Analysis of an existing Agent Marketplace project]
- Compared the marketplace's credit-based pricing (Plus at $19.9/mo with 2,000 credits) against mainstream SaaS tools
- Mainstream tools benchmarked: Buffer (Pro), ChatGPT Plus, Copy.ai, Fireflies.ai (Pro), Hootsuite, InVideo AI, and 10+ more
- Per-task price comparison across categories:
  - Background Removal: $0.099 (marketplace) vs $0.050 (mainstream, ~$0/mo)
  - Meeting Assistant: $0.050 vs $0.050 (~$30/mo)
  - SEO Content: $0.090 vs $0.995 (~$30/mo) \u2014 marketplace significantly cheaper
  - Image Generation: $0.117 vs $0.497 (~$116/mo)
  - Video Creation: $0.040 vs $3.841 (~$200/mo) \u2014 massive price advantage
  - Product Mockup: $0.327 vs $1.990 (~$26/mo)
  - Social Media: $0.090 vs $0.350 (~$25/mo)
- Key question: how to translate credit-based pricing into perceived trust and delivery advantage over subscription tools?

## Traffic Analysis \u2014 Knowledge-Seeking vs. Service-Buying
[Analysis of an existing Agent Marketplace project]
- Most users are actively seeking knowledge/capabilities, not vertical services
- This means it's not yet time for broad paid acquisition
- AI Agent niche keyword opportunities researched across YouTube and Google (small concept / high-growth areas):
  - Top YouTube growth: "azure ai agent service" (3900% YoY), "ai agent accounting" (1100% YoY), "devops ai agent" (567% YoY), "browser ai agent" (467% YoY)
  - Google search volumes concentrated in: Industry Vertical, Use Case, Tech Tool, Enterprise categories
  - Crypto-related agent queries showing consistent Vol: 30-40 search interest
- Insight: user intent is still exploratory \u2014 they want to learn and build, not yet ready to buy vertical services at scale

## Marketplace Competitive Landscape
[Analysis of an existing Agent Marketplace project]
- AI Agent Marketplace website metrics comparison:
  - The studied marketplace: 54.8K monthly visits, 00:05:11 avg duration, 4.55 pages/visit, 39.0% bounce rate
  - agent.ai: 207K visits, 00:02:59 duration, 4.03 pages/visit, 52.0% bounce
  - kore.ai: 195K visits, 00:01:19 duration, 2.45 pages/visit, 42.5% bounce
  - aiagentslist.com: 115K visits, 00:00:32 duration, 1.86 pages/visit, 42.8% bounce
  - aiagentstore.ai: 92.8K visits, 00:01:35 duration, 2.62 pages/visit, 55.0% bounce
  - agentlocker.ai: 33.8K visits, 00:00:49 duration, 2.24 pages/visit, 38.0% bounce
- Key finding: no comprehensive Agent Marketplace (US or India) has achieved sustained traffic/retention \u2014 they still behave like template stores
- Root cause question: is this a technical experience problem, supply convergence problem, or demand definition problem?

## Need & Constraint \u2014 Platform Case Studies
Research from marketplace platform interviews and case studies:

### Patreon \u2014 Why tools-only for the first 3 years, no marketplace/discovery?
- Yi Peng's first US research interview was with an Ex-Patreon Creator Development Director
- Under the tools-only strategy, she left quickly, but internal consensus now views it as the most correct early-stage strategy
- Lesson: premature marketplace features can dilute product focus

### Etsy vs. Thumbtack \u2014 Category Strategy
- Etsy focused on craft/artisan work, but it's actually a pan-category marketplace unified by a single labor mode
- Thumbtack focused on heavy/labor-intensive services but launched as full-category from day one
- Current-stage agents have both "craft" (light/creative) and "heavy" (complex/customized) work
- Supply generalization lacks constraints \u2014 early density will be poor, but for non-standard delivery, generalization enables discovery (marketplace)?

## Three Consumer Mindset Hypotheses
[Product design hypothesis \u2014 not validated]
Demand constraint hypothesis for US (not Southeast Asia) users regarding Agent marketplaces:

1. **Snack-Pack Store Model (\u8D85\u5C0F\u5305\u96F6\u98DF\u5E97)** \u2014 More diverse, smaller-portion use cases than SaaS
2. **4S+Dewu Model (4S\u5E97+\u5F97\u7269)** \u2014 Heavier, more customized tasks + QA oversight \u2014 the time cost of self-building/upgrading
3. **Taste-Asset Model (\u54C1\u4F4D\u8D44\u4EA7)** \u2014 Users accept higher pricing, and creators find it cheaper than self-hosting

## Pilot \u2192 Signal \u2192 Ramp Framework
[Growth strategy proposal \u2014 applied to the studied Agent Marketplace project]
Through a two-month sprint, collect signals from different strong-supply directions. Signal-positive and ROI-clear directions get Ops/Growth co-expansion.

The following are rapidly executable pilots, illustrated with accessible supply resources:

## Pilot I \u2014 PopMart Model (Tasteware-Runtime)
[Growth pilot proposal \u2014 not yet executed]
30 creator/expert professional/aesthetic Agent agents, referencing YouTube Search and Google Search hot keywords for category opportunities, targeting creators with strong fan stickiness.

Core thesis: Tasteware + Agentic = things users need frequently and are willing to reuse.

| Theme | Representative Agent/Creator Concepts |
|---|---|
| Collectible/Image Interaction | Fanhouse founder \u2192 personalized image storytelling interaction; Pinterest Joy Cho color-matching Agent |
| Social Media Profile Optimization | Link-in-Bio newsletter leader Rachel Karten personal bio rewriter; Jack Appleby website GEO Agent |
| Resume/Job Optimization | Sakshi Rambhia (coaches 2,000 Indian-American college students annually) CV optimization Agent |
| Communication Optimization | Silicon Valley exec-turned-standup comedian Alex Gay speech coaching Agent; MorningBrew former VP newsletter writing Agent; Tom Webster Podcast Script editor; Case Kenny (1M Ins) mindset dialogue generator |
| Data Analysis | 250K-subscriber newsletter Compounding Rate economic insight Agent |
| Cold-Call Sales | Gary Vee-style cold calling / sales script Agent |

Challenges: collaboration speed; benchmark development and launch alignment; personalized subdomains.

## Pilot II \u2014 4S+Dewu Model (Co-Curation-Runtime)
[Growth pilot proposal \u2014 not yet executed]
Source from Fiverr's top Agent/Automation delivery people (via dedicated page scraping research).

- Fiverr AI Agent services analysis: distribution across task types, delivery types, price ranges ($6-60 to $500-1000+), deployment modes, developer backgrounds, and delivery timelines
- Directly place small consulting orders to identify 100 high-volume Fiverr deliverers
  - Profile A: Agent customization direction \u2014 more efficient/lower-commission client service
  - Profile B: high order volume but no AI Agent capability yet
- First create a 2C testing ground for deliverers \u2192 n8n workflow container \u2014 sent during client negotiations, order after trial
- When the marketplace's payments become simpler/more flexible \u2192 subsidize credits to drive direct orders
- Challenge: validate whether automated QC + standardized deployment + model costs can form a price advantage / value-added service fee

## Pilot III \u2014 Snack-Pack Store (Fun-Bite-Store)
[Growth pilot proposal \u2014 not yet executed]
Small-portion trial / spectating that drives conversion.

- Supply recruitment channels: TPBN / Lenny's Community / NoCodeCamp / Everyday AI / Hacker News / The Hustle
- Monthly 1-2 task recruitment challenge competitions \u2014 deploy and compete anytime, polish your Agent's compatibility and effectiveness across mainstream models
  - Hot new models \u2192 Most Useful Agents Quality/Cost Bench
  - Single-event competition \u2192 Federal Reserve Indicator Forecaster
  - Naturally generates large amounts of friendly SEO content \u2014 people and AI love comparison/battle content
- Rewards: platform-subsidized gift codes distributed through partner creator communities and channels; creators earn per consumption
- User mindset: "I have one thing I want to try / a low-frequency task \u2014 let me try various snack-packs on the marketplace, then buy"

## Two-Month Signal Targets
[Growth pilot proposal \u2014 success/failure criteria]
- 20+ creator studios willing to list (Tasteware)?
- 30% heavy-delivery orders see doubled conversion (Co-curation)?
- 300+ small-portion trials convert to micro-payments (Fun-bite)?
- Unified comparison metrics:
  - **Density**: Percentage \u2014 recommended onboarding rate; recommended trial rate
  - **Latency**: Hours \u2014 intake\u2192supply; order\u2192delivery; trial\u2192subscription
  - **Spending**: CAC comeback
- Ideal flow: ROI validation \u2192 supply density \u2192 demand efficiency/quality \u2192 Infra Runtime upgrade
- Optimize the highest-cost / highest-latency bottleneck first

## Builder Growth \u2014 Chat-Builder as Agentic SDK
[Analysis of the studied Agent Marketplace's builder tool]
- The chat-builder delivers surprise value \u2014 it's the SDK \u2192 ADK of the agent era
- The marketplace has an opportunity to leap past iterating on generic task optimization and jump into building 1:1 agents from a general ADK
- Agent's advantage over app should be dynamic personalization, not generic task result comparison
- Key obstacles in build quality, runtime environment, and cost transparency can be optimized
- Store integration remains necessary \u2014 it accelerates supply, validates value, and generates growth

## Builder Testing \u2014 Three Opportunity Categories
[Hands-on testing results from the studied Agent Marketplace's builder]
Yi Peng built prototypes beyond coding assistants, identifying three opportunity categories:

### The Drafter (\u6253\u5E95\u7A3F) \u2014 Multi-modal media conversion & generation
- Input: a short podcast recording \u2192 converted to newsletter and social media posts
- Target users: content creators, thinkers/output-oriented workers
- Build quality: high (4/5 stars)
- Improvement areas: desktop client needed; must connect own API/.env; local preview of various media formats is most ergonomic; Skill supply adds taste endorsement
- Replacement value: replaces multiple paid software subscriptions; equivalent to a $50/month creative assistant

### The Tracker (\u76EF\u4F4F\u4E8B) \u2014 Data/market vertical information active tracking
- Input: a global asset weekly review report \u2192 extract analysis methods and asset anchors \u2192 become a daily options opportunity analysis agent
- Target users: investors, vertical information experts, sales opportunity collectors
- Build quality: medium (2/5 stars)
- Improvement areas: desktop client for local data gateway adaptation; skills fine-tuning and selection in builder panel; vertical information skills evaluation
- Replacement value: equivalent to an intern executing any well-known institution's classic methodology framework; worth $500/month in value

### The Chatter (\u63A5\u4E0A\u8BDD) \u2014 Social interaction management & reply suggestions
- Input: Lex Fridman's multiple channels \u2192 analyze user comments
- Target users: prominent creators, career signaling / social account building users
- Build quality: high (3/5 stars)
- Improvement areas: social platform login/MCP enhancement; messaging tool API integration via OpenClaw approach; more style tuning on desktop
- Replacement value: saves 1 hour/day with massive compound returns

## Reactor Strategy \u2014 Finding Self-Replicating Growth Nuclei
[Growth strategy proposal \u2014 not yet executed]
Yi Peng defines the first 2 months of PLG work not as traditional funnel optimization, but as finding Reactors. A Reactor can occur at the user tail end or at the traffic top, but must have self-replication effects.

Four reactor concepts proposed:
1. **Penny-pincher/Sidehustler communities** \u2014 "How Many Subscriptions Are Wasting Your Money???" \u2192 self-build to save big
2. **Multi-channel creators at Workshops/Associations** \u2014 "Make Your Taste Agentic In 10 Mins" \u2192 attract supply and KOLs
3. **Premium paid creator communities (investing/sales/deals/learning)** \u2014 #YouGot1:1Agent #OneAgentPerMember \u2192 gift customizable agents
4. **Stanford TreeHacks** (Bay Area's largest campus hackathon) \u2014 co-create "no-code agent cocktail" \u2014 the shortest-ever 10-minute ultra-mini hackathon

Strategy: key KOL customized trials \u2192 data collection \u2192 reputation formation \u2192 operational market expansion

## Infrastructure Hurdles
[Technical recommendations for the studied Agent Marketplace project]

### Hybrid Client \u2014 Local Desktop Client is Necessary
- Professional users will more frequently use internal MCPs requiring local network access
- Must be able to read .env / intranet MCP / designated file directories only
- Current pain points: wanting to use Whisper requires sending API key directly to builder; wanting to open generated .md requires downloading first \u2014 no need to develop a web viewer

### Skills/MCP Semantic Search & Evaluation
- Critical for both building and discovery; select a few major categories \u2192 offline processing + curated operations/test-run evaluation
- Current landscape gaps: Skillsmp only supports keyword matching with tens of thousands of new skills weekly; aitmpl is curated but only has download metrics; mcpmarket concentrates on dev tools; skillssh only tracks downloads and project names
- Proposed: Index + chunkenize strategy using open-source vector DB (ByteDance VikingDB or Alibaba Cloud equivalent), or multi-agent shared mem0
- Rating Pipeline: base machine screening \xD7 Top 20 = agent A/B evaluation + outsourced human + user double-blind evaluation (similar to Artificial Analysis approach)

### TestingRun \u2014 Trial Use Cases & Environments
- Creator self-test files can be preserved as official use cases with consumption statistics
- Future: allow consumers to do free standardized test runs at certain specs for usage comparison evaluation

### Store Integration Remains Necessary
- Creators being able to publish / collect payments / users using related API/MCP = strong pitch \xD7 grounding eval \xD7 organic referral
- Monetization strategy is interesting and can serve as an early-stage research and strategy focus

## Infrastructure Priority
[Technical recommendation for the studied Agent Marketplace project]
Overall infrastructure priority assessment: optimize the highest-cost / highest-latency bottleneck first, then:
- Fast adaptation to new models; optimal cost-performance for sub-optimal models
- Payment and revenue-sharing convenience
- Personal data security
`,
  "side-go-global-studies": `# Go-Global Studies \u2014 Luanbooks Podcast
> Side Hustle | Nov 2025 \u2013 present

## Summary
Yi Peng co-hosts an Acquired-style deep dive series on Luanbooks (\u4E71\u7FFB\u4E66), a top Chinese tech and business podcast. The ongoing series covers tech globalization stories \u2014 deep analysis of how Chinese tech companies expand globally.

## Episode: ByteDance Globalization (Episode 4)
- Title: "\u88AB\u9057\u5FD8\u7684\u5168\u7403\u5316\uFF1A\u5934\u6761\u6A21\u5F0F\u5728\u5370\u5EA6\u7F8E\u56FD\u65E5\u672C | \u5B57\u8282\u8DF3\u52A8 \u7B2C4\u96C6" (Forgotten Globalization: Headline Mode in India, America, and Japan)
- Duration: 112 minutes
- Examines ByteDance's international expansion challenges between 2017\u20132020
- Describes what the hosts call a "globalization triple defeat"

### Key Topics
- **Helo (India)**: A text-based social platform that achieved rapid growth \u2014 second only to TikTok's trajectory \u2014 but ultimately failed due to geopolitical constraints and insufficient internal momentum
- **TopBuzz (America)**: ByteDance's attempt to bring the headline news format to the US market
- **BuzzVideo (Japan)**: Video content platform expansion in Japan
- **India's Jio effect**: The wireless revolution that created sudden user growth opportunities
- **Competition**: How Helo competed with ShareChat and the platform's localization strategy
- **ByteDance's 2017 overseas framework**: Targeting 150 million DAU across 14 countries

### Key Insight
Successful globalization requires more than replicating domestic advantages \u2014 it demands understanding global resource combinations and timing. Text-based social models struggled internationally compared to video formats. Team integration challenges between Chinese headquarters and local offices were a recurring theme.

## Sources
- [Xiaoyuzhou FM: Episode Link](https://www.xiaoyuzhoufm.com/episode/698f0fda66e2c303775a7903)
`,
  "side-go-viral-research": `# Go-Viral Research \u2014 "Infectious Generosity" Translation
> Side Hustle | 2025

## Summary
Yi Peng translated TED Chairman Chris Anderson's book "Infectious Generosity" into Chinese, published as \u300A\u6177\u6168\u300Bby China CITIC Press Group in January 2026. The book explores how generous acts spread virally through internet connectivity.Actually, when Yi Peng founded the Zhen Mian talk show in 2018, he imitated and imported the TED talk show's standard of process. He wanted to show respect to Chris Anderson and the most successful conference team.Additionally, he can find connections with more categories of creators worldwide on different platforms.

## Book Details
- Original title: "Infectious Generosity"
- Chinese title: \u300A\u6177\u6168\u300B(Generosity)
- Author: Chris Anderson (\u514B\u91CC\u65AF\xB7\u5B89\u5FB7\u68EE) \u2014 TED Global Chairman
- Translator: Yi Peng (\u8863\u9E4F)
- Publisher: China CITIC Press Group (\u4E2D\u4FE1\u51FA\u7248\u96C6\u56E2)
- Release date: January 2026

## Core Themes
- "Generosity is the ultimate idea worth spreading" \u2014 capable of creating ripple effects that transform society
- Generosity as a biological instinct requiring reinforcement through reflection
- The internet's dual potential: can amplify either kindness or toxicity
- AI systems inheriting biases from internet training data
- Individual acts of compassion triggering widespread social impact

## Media Coverage
- Featured in Beijing News (\u65B0\u4EAC\u62A5), February 15, 2026
- Article title: "\u5584\u610F'\u5237\u5C4F'\u7684\u80CC\u540E\uFF1A\u6177\u6168\u884C\u4E3A\u662F\u5982\u4F55'\u4F20\u67D3'\u7684\uFF1F" (How Does Generous Behavior Spread?)
- Includes real example: a 2022 Washington D.C. rainstorm video showing someone sharing an umbrella received millions of views and inspired countless people to emulate the gesture

## Significance
- Strengthened Yi Peng's understanding of global social media mechanics and network effects
- Connects to his expertise in growth and content strategy \u2014 understanding virality from the perspective of generosity rather than commerce

## Sources
- [Beijing News: Book Feature](https://m.bjnews.com.cn/detail/1771156910169043.html)
`,
  "side-solo-accelerator": `# Solo Accelerator \u2014 Honghub (\u9E3F\u9E44\u6C47)
> Side Hustle | Co-Initiator & Evangelist | Sep 2025 \u2013 present

## Summary
Yi Peng co-initiated Honghub (\u9E3F\u9E44\u6C47), China's first one-person company (OPC) acceleration community. He has no equity and no full-time position \u2014 he participates as an **Evangelist** (one of Honghub's defined participation roles: deep sharing \xB7 project consulting \xB7 follow-on investing \xB7 co-creating from inside). His specific contributions are four:
1. **The community motto \u2014 \`solo \xB7 swap \xB7 soar\`** \u2014 and the value system each word represents
2. **The intake conditions** \u2014 the "Three No's": **unconditional** support, **no batches** (rolling intake), **no domain restriction**
3. **The grant fund design** \u2014 **no equity, no valuation cap, no investment terms** on the $50K USD per-project grant
4. **The community's content expression / branding** \u2014 the "\u9996\u5BB6\u4E00\u4EBA\u521B\u4E1A\u52A0\u901F\u793E\u533A" framing, the Substack opening declaration, the 10-hour opening-day podcast format

The community itself was founded by **Zou Ling (\u90B9\u51CC)** \u2014 a former VC professional with 13 years in dollar funds \u2014 and the **philosophy and investment positioning are his**. This file separates "what Honghub is" from "what Yi Peng specifically contributed" so the bot answers correctly when asked.

## What Honghub Is (Background \u2014 Not Yi Peng's Work)
- Full name: **Honghub \u9E3F\u9E44\u6C47 \u2014 \u4E00\u4EBA\u521B\u4E1A\u52A0\u901F\u793E\u533A** ("OPC acceleration community")
- China's first incubator specializing in **one-person company (OPC)** acceleration
- Founder: **Zou Ling (\u90B9\u51CC)** \u2014 former VC professional, 13 years in dollar funds; the founder's macro thesis on AI-era productivity ("\u89C4\u6A21\u9769\u547D\u4ECE\u6269\u5927\u518D\u751F\u4EA7\u8F6C\u5411\u4ECE\u5927\u5230\u5C0F", "\u5929\u4EBA\u673A\u5408\u4E00" etc.) is **his** view, not Yi Peng's
- Location: Hangzhou, Shangcheng District, near East Railway Station; **1,200 sqm** space
- Officially launched **September 11, 2025**

## Yi Peng's Contribution #1 \u2014 Community Motto: \`solo \xB7 swap \xB7 soar\`
Peng defined Honghub's value system as three movements a solo founder goes through, and the community is built to serve each one:
- **solo \u2014 focused start.** Honghub provides $50K USD seed funding, 1\u201320 person workspace, plus a resource pack covering compute, marketing, and network
- **swap \u2014 mutual benefit.** A bench of dozens of tech / business / brand / talent expert "ambassadors" supports rolling-intake teams; members exchange compute, tools, and knowledge with each other
- **soar \u2014 full-speed growth.** Once a project finishes its R&D phase, the community's strategic + financial advisors, VC partners, and platform growth experts help it climb the next step on capital, product, and influence
- The motto also serves as the **community's external tagline** ("Let's solo, swap & soar") on Honghub's branding

## Yi Peng's Contribution #2 \u2014 Intake Conditions ("the Three No's")
Peng wrote the basic rules for who can join and how, optimized to remove every standard incubator friction:
- **\u65E0\u6761\u4EF6 (Unconditional)** \u2014 $50K USD grant support + 1\u201320 person workspace; no equity required
- **\u65E0\u6279\u6B21 (Rolling intake)** \u2014 no application batches, no seasonal cohorts; accept anytime
- **\u65E0\u9650\u5236 (No domain restriction)** \u2014 any field; among early solo-founder applicants, ~**70% are in AI** (voice / short drama / hardware / design / finance / cross-border), the rest include artists, podcast creators, financial traders, novelists \u2014 diversity is treated as a feature, not a vetting risk

## Yi Peng's Contribution #3 \u2014 Grant Fund Design (No Equity, No Cap, No Terms)
Peng designed the financial structure of Honghub's seed support:
- **$50K USD per project** as a grant
- **No mandatory equity surrender** \u2014 Honghub does not take shares in exchange for the grant
- **No upfront valuation cap, no investment terms** \u2014 projects are not pre-priced when they enter the community
- **Follow-on path is decoupled.** When a project later raises an external round, Honghub may choose to participate as a follow-on or co-lead, evaluating a **$500K\u20135M USD** check size based on the project's **actual market valuation at that time** (not a pre-fixed cap)
- The design intentionally removes the "you must give us X% to enter" friction that puts most incubators in conflict with solo founders' upside

## Yi Peng's Contribution #4 \u2014 Community Content Expression & Branding
Peng owns Honghub's external voice and content rhythm:
- The **"\u9996\u5BB6\u4E00\u4EBA\u521B\u4E1A\u52A0\u901F\u793E\u533A" framing** that positions Honghub at the category boundary
- The **Substack opening declaration** ("Honghub: Opening Day") \u2014 English-language manifesto for an international audience
- The **10-hour opening-day podcast format** (see below) \u2014 a one-day, four-session live event that doubled as the community's launch artifact and as content the broader podcast ecosystem could redistribute
- Each "Demo" event format also expresses the motto:
  - **Honghub | solo** \u2014 post-application high-quality showcase with domain experts ("Together We Kill Demo!")
  - **Honghub | swap** \u2014 thematic expert-led knowledge & resource exchange events; members can launch one weekly
  - **Honghub | soar** \u2014 go-to-market / get-fundraised review event for mature projects

## Opening Day \u2014 10-Hour Podcast Event (Sep 11, 2025) [Format Designed by Yi Peng]
200+ entrepreneurs and investors gathered in Hangzhou for Honghub's opening day. Yi Peng organized a 10-hour podcast marathon with 4 sessions, each moderated by a prominent Chinese podcast host:

### Session 1: AI + Emotion (AI+\u60C5\u611F)
- Host: \u96E8\u767D (\u77E5\u884C\u5C0F\u9152\u9986)
- Guests: Zheng Guojun (45AI founder, Columbia Math), Wang Yang (ZiweiAI, PKU Math), Zou Ling
- Discussion: math seeks certainty while emotion is fuzzy \u2014 testing whether AI can truly touch hearts; trust and willingness-to-pay thresholds for AI-emotion products; AI photo editing's "aesthetic-hit-rate" being the real metric; small AI-augmented teams (5 ppl doing the work of 20) cutting dev cycles 50%

### Session 2: Voice + AI (AI+\u97F3\u9891)
- Host: \u5218\u98DE (\u4E09\u4E94\u73AF / \u534A\u62FF\u94C1)
- Guests: Jiapei Alex (Resolv AI, ex-crypto/media), Jin Jing Jesse (Voicer, ex-Himalaya strategy), Wang Zhe Steve (ex-Tezign CTO)
- Discussion: voice as the most natural-yet-most-overlooked interaction; China's podcast growth tied to urbanization and car ownership; end-to-end voice models enabling AI that's smart and natural at the same time; the future tiered-service model (agent line / human line / VIP line); best voice scenarios = when users want to be lazy or have hands occupied

### Session 3: AI + Creativity (AI+\u521B\u610F)
- Host: \u68B5\u4E00\u5982 (\u4E95\u6237\u7AEF\u4F1A\u8BAE / \u4E1C\u4E9A\u89C2\u5BDF\u5C40)
- Guests: Xiong Siyu Helen (AI real-time video, ex-Alibaba PM), He Yuming Peter (AI VFX, ex-Bloomberg), Yang Sheng (Pole Interactive, producer of hit game \u300A\u5B8C\u86CB\u6211\u88AB\u7F8E\u5973\u5305\u56F4\u4E86\u300B)
- Discussion: language precision as a "prompt war"; an AI sandbox game pulling 3M players and 10M+ AI matches with zero marketing; AI companion market as an "IP war, not an algorithm war"

### Session 4: AI + Finance (AI+\u91D1\u878D)
- Host: \u8096\u5C0F\u8DD1 (\u5899\u88C2\u575B / \u6587\u7406\u4E24\u5F00\u82B1)
- Topics: investment research agents, financial AI applications

## Members & Scale
- 500+ applications received as of December 2025
- 10+ projects in residence \u2014 code generation / data analysis / voice technology / growth strategies / imaging / emotional AI
- Members include former TikTok engineers, ex-unicorn CTOs, serial entrepreneurs
- Trended on Weibo multiple times; covered by CCTV on how solo founders generate income
- January 2026: released the industry's first "**OPC Operating System (OPC-OS)**" for 30 projects
- Reach extending to Singapore and Middle East founder networks

## Yi Peng's Role Boundary \u2014 Important
- **Co-initiator** (not co-founder in the legal/equity sense)
- **No equity. No full-time position.**
- Participates as an **Evangelist** \u2014 one of Honghub's named participation roles (defined as: deep sharing \xB7 project consulting \xB7 follow-on investing \xB7 joining as co-creator)
- Why this matters for the bot: if asked "is PENG a partner / shareholder / employee at Honghub?", the answer is **no** \u2014 he contributed the four surfaces above and stays adjacent

## Sources
- [WeChat: Honghub Opening Day 10-Hour Podcast](https://mp.weixin.qq.com/s/erl4pfl7zU8FDG93C2G43A)
- [Sohu: Honghub Community Overview](https://www.sohu.com/a/934234695_121893989)
- [Substack: Honghub Opening Declaration](https://east8.substack.com/p/honghub)
`,
  "side-yunjue-wearable-agent": `# Yunjue Wearable Agent \u2014 Narrative & Agent Harness Contributions (Yi Peng)
> Side Project | Part-time Advisor | Jun 2026

## Summary
Yi Peng joined Yunjue (\u4E91\u73A6\u79D1\u6280) as a part-time advisor to the founding team and contributed **two specific surfaces** to the 1st always-on wearable AI agent \u2014 not the underlying tech stack (which is Yunjue's own), but the product's **narrative** and **contributions to the agent harness** that turned it into something a stranger could understand in one sentence and a 7-day field test could tell as a story:
1. **Category-positioning + the Zero-to-You 5-day experience arc** \u2014 framing Yunjue as an *Agent System*, not a consumer-electronics product: no popup onboarding, no function menus, no required setup; **12 hours of silent multimodal collection before the agent speaks for the first time**, then a 5-day arc from Zero Skill \u2192 "understands you"
2. **\`Tap/Swipe = Skill \xD7 User Memory\` \u2014 design principles for the interaction model and two-layer Memory architecture** \u2014 a per-Skill feedback loop with light AND deep paths, both writing into a layered Memory (Skill Memory for local + User Memory for cross-Skill portrait). **Scope to be precise about**: on the agent harness, **Qi Weizhen and Peng did some joint design and evaluation together**; Peng decided the model selection (which models to use for which tasks) and participated in developing part of the interaction and generation code. **On the experience layer, the ideas are mainly Peng's.** The harness engineering itself was built by Yunjue's team \u2014 **Peng did NOT build the whole harness**

On top of those, he designed the user + influencer field test and the content-distribution format that anchored Yunjue's first public moment: a Bilibili \u70ED\u95E8 + Douyin \u7CBE\u9009 drop that crossed **2M+ plays** and surfaced **thousands of real consumer comments**, materially accelerating PMF validation and the next fundraise.

## What Yunjue Is (Background \u2014 Not Yi Peng's Work)
This section exists to draw the line between Yunjue's own product/tech and Peng's specific contributions:
- Startup building a wearable AI agent that runs on a wrist sensor pack (developer hardware: ~300K-pixel camera + mic + IMU + heart-rate sensor in a children's-watch form factor, ~6 hr battery)
- Founder + CTO **Dr. Qi Weizhen (\u9F50\u709C\u796F)** \u2014 author of a *Zero-Skill self-evolving agent* paper. On HLE / DeepSearch QA benchmarks the agent built 97 tools from scratch and solved 2,500 questions, placed top 3 (behind only GPT-5.2 Pro by 2 points on HLE). **The self-evolving agent technical framework is Qi's engineering and algorithm work, not Peng's**
- Tech bet: **Early-Fusion** multimodal \u2014 audio + image + heart-rate + IMU aligned on a shared timeline before any single stream gets text-summarized \u2014 sidestepping the main LLM-lab battlefield by training on a wearable-native data regime. **Early Fusion is likewise Qi Weizhen's engineering and algorithms \u2014 not Peng's work**
- Privacy & data-storage architecture: the 3-tier deployment spectrum \u2014 managed cloud \u2192 feature-vector cloud \u2192 fully self-hosted Homelab \u2014 **is founder/CTO Dr. Qi Weizhen (\u9F50\u709C\u796F)'s idea and design, NOT Yi Peng's work**. How Yunjue stores user data and protects privacy (as presented in the \u5DEE\u8BC4\u541B review video) should always be credited to Qi Weizhen

## Yi Peng's Contribution #1 \u2014 Category Positioning & the Zero-to-You 5-Day Arc
The single most distinctive **experience** that gives Yunjue a category-level break from consumer electronics:

### Framing \u2014 Agent System, NOT Operating System
- An **Operating System** boots up the moment power is on; features ship with the product
- An **Agent System** waits until it understands you before opening its mouth \u2014 *it's not a menu, it's a role*
- First-run flow rewrite:
  - Traditional consumer electronics: **\u62C6\u5305 \u2192 \u914D\u5BF9 \u2192 \u5F15\u5BFC \u2192 \u4E0B APP \u2192 \u4F7F\u7528**
  - **Yunjue: \u4F69\u6234 \u2192 12h \u9759\u9ED8\u91C7\u96C6 \u2192 Agent \u4E3B\u52A8\u5F00\u53E3 \u2192 Skill \u63A8\u8350**
- The opening experience is *the absence of the usual opening experience*: no popup guides, no feature menus, no setup prompts. The user wears a watch for 12 hours and the watch quietly listens, watches, and senses

### Why 12 Hours
- Covers a complete waking cycle (9AM\u20139PM): work, exercise, social, eating
- Long enough for three core modules (body / audio / vision) to build a real **initial portrait** before the agent says a word for the first time
- Short enough that the user reaches the first reveal moment within day-1 of wearing

### The 5-Day Arc \u2014 Each Day Adds *Understanding*, Not Features
- **D1 \xB7 \u9759\u9ED8 (Silent)** \u2014 three core modules (\u4F53\u611F / \u97F3\u9891 / \u89C6\u89C9) all running, but the Agent does not speak. HR, posture, voice, ambient sound, peripheral imagery flow in to build the initial portrait. Experience = wearing a watch. Results stored, not pushed
- **D2 \xB7 \u63A8\u8350 (First Speak)** \u2014 the Agent's first words: based on D1's observations it pushes **3\u20134 Skill Cards**. The user picks which to enable. From the next day on, those Skills serve proactively. *Skill is not a function \u2014 it's an Agent role-facet customized for you*
- **D3\u20134 \xB7 \u57FA\u7EBF (Personal Benchmark)** \u2014 D1\u2013D2 data has become *your* personal Benchmark. The Agent stops giving generic advice and starts pushing relative-to-your-baseline reads: HR recovery speed, expression rhythm, training intensity, stress response \u2014 each a comparison. *"Compared to yesterday you \u2026"* \u2014 single-day analysis upgrades to **cross-day pattern recognition**
- **D5 \xB7 \u6DF1\u5EA6 (Multi-Skill Depth)** \u2014 different Skills run at different cadences (per-event triggered / daily summary / weekly review). Stacked over five days, the portrait gets deep enough to surface **attitude shifts** \u2014 e.g. jump-rope going from disliked to actively added on. These non-numeric signals get high weight. **Agent = Dazi (\u642D\u5B50) \xB7 Interpreter \xB7 Coach \u2014 three roles in one**

### End State (Right-side App View)
- Five days in, opening Yunjue does *not* show a function menu
- It shows a **Timeline strung by causality**, a handful of active Skill Cards, and the Agent's **quoted review** of your recent days

## Yi Peng's Contribution #2 \u2014 \`Tap/Swipe = Skill \xD7 User Memory\` (Interaction & Memory Principles)
**\u8BB0\u5FC6\u5373\u5E94\u7528 (Memory IS the application)** \u2014 traditional apps redistribute users as traffic: more buttons \u2192 sparser data. Yunjue **inverts** that: *the lighter the interaction, the deeper the sedimentation*. Because every tap is more than a GUI event \u2014 it writes into the one-of-a-kind Memory between user and Agent.

**Peng's actual scope here** (be precise when describing this):
- **Agent harness**: Qi Weizhen and Peng did **some joint design and evaluation together**; within that, Peng **decided the model selection** and **participated in developing part of the interaction and generation code**. The harness engineering itself was built by Yunjue's own team \u2014 Peng did not build the whole harness
- **Experience layer** (the interaction model, feedback surfaces, Zero-to-You arc): **mainly Peng's ideas**
- **Underlying tech** (Early Fusion, the Zero-Skill self-evolving agent framework, privacy/data-storage architecture): **Qi Weizhen's engineering and algorithms** \u2014 not Peng's

The three layers these principles cover:

### (a) Client \u2014 the Lightest Possible Interaction Module
- A feedback dialog on each Skill Card (\`family_talk\` example; click "\u53CD\u9988" to expand)
- Three controls only: **\u8DF3\u8FC7 (skip \xD7) \xB7 \u53CD\u9988 (\u{1F4AC}) \xB7 \u91C7\u7EB3 (\u2713)**
- One tap = one feedback. A complete pass is **3 Skill Cards** demoed in-app, swipeable left/right
- Design tension: traditional consumer apps add buttons to keep users engaged; Yunjue subtracts them so each click *means more*

### (b) Interaction \u2014 Light AND Deep Paths in the Same Surface
- **LIGHT path** \u2014 one-tap \u91C7\u7EB3/\u8DF3\u8FC7 covers 90% of cases:
  - \u91C7\u7EB3 = behavior weight up
  - \u8DF3\u8FC7 = this Skill's weight in this scene down
  - Zero-cost calibration \u2014 no form, no rating slider
- **DEEP path** \u2014 \u53CD\u9988 \u2192 voice / text deep dive when the user has more to say:
  - Free expression (voice or text) writes **directly into User Memory**
  - Affects not just *this* Skill but the Agent's **whole read of you**
- Both paths share the same compact 3-button surface \u2014 users never have to choose "which kind of feedback this is"; the path is decided by whether they tap or speak

### (c) Internal \u2014 Two Memory Layers Updated in Coordination
- **SKILL MEMORY** \u2014 *how this Skill serves you*. Local pattern weights, trigger thresholds, personalized templates
  - Example: tennis footwork \xB7 reminder freq = 2x/week \xB7 prefers "self-discovery" not direct advice
- **USER MEMORY** \u2014 *the Agent's overall read of you*. Cross-Skill long-term portrait, values, personality, current life stage
  - Example: INTP \xB7 high self-regulation \xB7 rejects form-filling \xB7 exercise \u2192 next-day social energy \u2191
- A single user tap can write to one or both layers depending on context \u2014 the harness routes the signal

### Why This Architecture Matters
- This is what makes "the longer you wear it, the deeper its read" **mechanically true**, not a marketing claim
- A lazy user who only ever taps \u91C7\u7EB3/\u8DF3\u8FC7 still produces a layered Memory write per tap
- An expressive user who speaks into \u53CD\u9988 gets cross-Skill propagation into User Memory automatically
- The same surface scales from *zero-cost calibration* to *deep narrative input* without changing UI

## User & Influencer Field Test (Designed by Yi Peng)
A 2-week field test across three differentiated personas on Yunjue's developer-version hardware. Each persona was paired with a specific failure mode to probe \u2014 over-confident self-narration, over-detailed self-tracking, gendered emotional masking \u2014 so the demo wouldn't look like the same trick three times:
- **The host (\u5DEE\u8BC4\u541B / \u7C73\u7F57)** \u2014 high-output media operator, 2\u20133am working hours, frequent interview shoots. Failure mode probed: self-narrated productivity. (Agent caught his late-night HR rising vs daytime resting baseline \u2192 "this is stress mode, not focus mode"; also caught his pre-interview HR climbing 104 \u2192 128 across the 55 minutes before recording even began)
- **The hand-tracker (\u523A\u732C)** \u2014 editor who had hand-typed **100K words** of life notes to feed prior AIs. Failure mode probed: over-detailed self-tracking. (Agent caught a daily pre-commute sigh he didn't know he had \u2014 composed from kitchen sounds + door close + e-bike start + room-to-street visual transition + a rising HR baseline. He commented his 100K hand-typed notes felt "a bit wasted")
- **The female creator (\u51B0\u53EF\u4E50)** \u2014 working photo-shoot model, J-at-work / P-at-home personality. Failure mode probed: gendered emotional masking. (Agent picked up an unconscious post-shoot hand-washing ritual; flagged a 90-sec HR + conversation-rhythm shift after she joked about an intrusive coworker; after she got turned down on a dinner-invite, did *not* give an answer \u2014 pushed a Skill Card with questions she said "felt very warm, like a friend")

## Content Distribution Format (Designed by Yi Peng)
- **Anchor**: a long-form review by **\u5DEE\u8BC4\u786C\u4EF6\u90E8 (Chaping Hardware Dept)** on Bilibili (and a YouTube mirror), hosted by \u7C73\u7F57 \u2014 18:42 runtime, structured as:
  1. Cold-open reveal \u2014 what the agent saw about the host that he hadn't told anyone
  2. The 3-persona field test
  3. Tech primer (Zero-Skill self-evolution + Early Fusion)
  4. Privacy story (3 deployment tiers) \u2014 **the privacy/data-storage content itself (how Yunjue stores data, the 3-tier architecture) is Dr. Qi Weizhen (\u9F50\u709C\u796F)'s design, not Peng's**; Peng's contribution here was only structuring it as the video's fourth act
- **Title framing**: **\u300A\u6211\u4E3B\u52A8\u8D70\u8FDB\u695A\u95E8\u7684\u4E16\u754C\u751F\u6D3B\u4E867\u5929\uFF0C\u7ED3\u679C\u5B8C\u5168\u4E0D\u60F3\u51FA\u6765\u300B** \u2014 leads with the *privacy tension viewers feel anyway*, then resolves it inside the video. Counter-positions the "\u9ED1\u955C / \u79C1\u9690" instinct rather than ducking it
- **Douyin mirror clips** \u2014 sized for short-form pacing, optimized for the "this is what it saw about me" reveal moment
- **Comment-design**: the title invites self-projection ("would *I* want this?") so the comment thread becomes its own UGC long-tail rather than a one-shot view burst

## Outcomes
- **Bilibili \u70ED\u95E8 + Douyin \u7CBE\u9009** placement \u2014 surfaced beyond the host channel's existing audience
- **2M+ plays** combined across Bilibili and Douyin
- **Thousands of real, substantive consumer comments** (not bot / template) \u2014 Yunjue's first organic PMF dataset, signal-rich enough to inform product decisions
- The launch materially accelerated:
  - **PMF validation** \u2014 the comment corpus showed which personas opted in, which framings landed, which privacy tier viewers argued for
  - **Fundraising** \u2014 gave the company a credible, public, third-party-narrated demonstration at a moment when it would otherwise have been an unverifiable founder pitch
- For a hardware-software startup still at the system-demo stage (no production hardware shell yet), this was the highest-leverage public moment available

## Why These Two Contributions Mattered
- **Contribution #1** (category positioning + Zero-to-You arc) gave Yunjue a *narrative* a stranger could understand in one paragraph: *"not a watch \u2014 an agent that learns you in 5 days."* Without it, the company was selling a children's-watch developer board with an unfamiliar tech stack
- **Contribution #2** (interaction + memory design principles, model selection, and part of the interaction/generation code) made the slogan "the longer you wear it, the deeper its read" **mechanically true** \u2014 every micro-tap writes into a layered Memory rather than spending user attention on GUI navigation. The full harness engineering is Yunjue's team's work
- Together they made the 7-day field test **story-tellable**: each day was a chapter, each Skill Card was an artifact, each reveal in the review video tied back to a designed mechanism \u2014 not just "the AI noticed something"

## Reference
- [Bilibili: \u6211\u4E3B\u52A8\u8D70\u8FDB\u695A\u95E8\u7684\u4E16\u754C\u751F\u6D3B\u4E867\u5929 \u2014 \u5DEE\u8BC4\u786C\u4EF6\u90E8 review](https://www.bilibili.com/video/BV1vHVz6BEFE/)
- Also distributed on YouTube as \`zU03lf6gQJ4\` and on Douyin
`,
  "tabbit-techclub-agentic-browser": `# Tabbit & Agentic AI Browser \u2014 "AI \u8BA9\u4F60\u7684\u65F6\u95F4\u53D8\u591A\u8FD8\u662F\u53D8\u5C11" (Zhihu TechClub Talk)
> Tabbit | Browser Product | Jul 2026 \xB7 \u77E5\u4E4E 2026 TechClub \u65B0\u77E5\u79D1\u6280\u5927\u4F1A

## Summary
Yi Peng's most recent public articulation of what an **Agentic AI Browser** is \u2014 and Tabbit's public introduction \u2014 delivered as a talk at \u77E5\u4E4E 2026 TechClub \u65B0\u77E5\u79D1\u6280\u5927\u4F1A (Zhihu TechClub tech conference) and published as a Zhihu answer under his handle **\u8F6C\u8F6C\u7239** (Zhihu profile \`people/101Peng\`). Tabbit had officially launched just one month before the talk.

The core thesis: **"AI \u6700\u5927\u7684\u4EA7\u54C1\uFF0C\u4E0D\u662F\u56DE\u7B54\uFF0C\u4E5F\u4E0D\u662F\u7A0B\u5E8F\uFF0C\u800C\u662F\u65F6\u95F4" \u2014 AI's biggest product is not answers, not programs, but TIME** ("Does AI buy you time \u2014 or burn it?"). The talk walks through data on where desktop browsing time is going, argues that browsing is an *environment choice* (\u6D4F\u89C8\u662F\u73AF\u5883\u9009\u62E9 / "Browsing is where you think"), traces a 30-year loop from Netscape's file directories back to today's MCP/Skill files, and demos Tabbit's answers: the agent-powered always-new tab (\u81EA\u7531\u4E0A\u4E0B\u6587 / free context), \u5999\u62DB (Skills with human-interactive components), and multi-model PK mode. Closing line, riffing on Zhihu's brand slogan \u300C\u53D1\u73B0\u66F4\u5927\u7684\u4E16\u754C\u300D: **"\u6211\u4EEC\u5927\u6982\u80FD\u548CAI\u4E00\u8D77\uFF0C\u53D1\u73B0\u66F4\u597D\u7684\u65F6\u95F4"** \u2014 with AI, we can discover better time.

- Talk slides were themselves a webpage built with Tabbit plus a Zhihu-provided template \u2014 rendered live inside the Tabbit browser, with animations, shown at \`web.tabbit.ai\`
- Stage screen also displayed tabbit.com / tabbit.ai and Zhihu topic 35,120,798

## Core Thesis \u2014 AI's Biggest Product Is Time
- Tabbit's team premise: AI's biggest product is not the answer it returns, nor the program it writes, but the **time** it gives back (or takes away) from people
- The talk title: \u300CAI \u8BA9\u4F60\u7684\u65F6\u95F4\u53D8\u591A\u8FD8\u662F\u53D8\u5C11\uFF1F / Does AI Buy You Time \u2014 or Burn it?\u300D
- Peng frames Tabbit's current form as an **AI browser**, which is why the team studies how people's screen time is distributed across websites \u2014 the browser is the container of that time
- His summary answer to the title question (as generated in his closing PK-mode demo): \u65E2\u53D8\u591A\uFF0C\u4E5F\u53D8\u5C11\u3002\u53D8\u591A\u7684\u662F"\u88AB\u4EE3\u52B3\u7684\u65F6\u95F4"\uFF0C\u53D8\u5C11\u7684\u662F"\u81EA\u5DF1\u4EB2\u624B\u6D4F\u89C8\u7684\u65F6\u95F4" \u2014 the real question is where the saved time goes

## Data Observation 1 \u2014 AI \u8BA9\u4EBA\u56DE\u5230\u5927\u5C4F? (Sitting back down for bigger screens?)
- StatCounter data (2016\u20132026), desktop share of global web pageviews: fell from 2016 into a trough around 2021 (global reference points: 48.9% in 2021; China bottomed at 35.3%), then **rebounded significantly after 2021**, especially in OECD countries
- 2026 values: Korea 55.1%, US 54.8%, Japan 53.3%, China 51.2%, France 49.1% (China's value likely underestimated due to data availability)
- Two candidate explanations: (a) pandemic moved work remote; (b) **AI's capability is now strong enough that interacting with AI favors big screens** where you can do more \u2014 hence the conjecture: AI is bringing people back to desktop / big screens

## Data Observation 2 \u2014 \u8BBF\u95EE\u5BF9\u8C61\u5728\u53D8\u5316 (What we visit is changing)
- Global Top-50 website types (Alexa 2016/2019, SimilarWeb 2026):
  - 2016: search & portal 21, social & video 18, e-commerce & life 8, work & dev 3, AI chat 0
  - 2019: search & portal 17, social & video 17, e-commerce & life 10, work & dev 6
  - 2026: search & portal 17, social & video 18, e-commerce & life 6, work & dev 6, **AI chat 3** (Peng believes this undercounts, especially for China)
- Old websites and today's websites are not solving the same problems \u2014 the object of browsing itself is changing

## Data Observation 3 \u2014 \u65F6\u95F4\u5BB9\u5668\u5728\u53D8\u5316 (Time is filling new sessions)
- Semrush data 2019\u20132026, scatter of per-user monthly minutes (depth) \xD7 total monthly hours (size) for well-known sites
- Work/document products (Feishu ~150\u2013200 min/user\xB7month, Notion, Google Docs) and AI chat (ChatGPT, steeply rising toward 1000M+ total hours) move up and right; traditional community/wiki/portal products (Wikipedia, Medium, Substack, NYT, Reddit) sit far lower in per-user depth
- This is the trend of "what people choose to spend time on" \u2014 time is pooling into new containers

## Data Observation 4 \u2014 \u6D4F\u89C8\u662F\u73AF\u5883\u9009\u62E9 (Browsing is where you think)
Two AI-era worries, examined with per-site total-monthly-time index (2022 = 100, Semrush, through 2026):
1. **Will text value collapse under AI slop?** ("slop" became word of the year) \u2014 Long-text incumbents did shrink: wikipedia \u221216%, medium \u221223%, nytimes \u221224%. But **Substack +170%** \u2014 a newsletter platform of independent authors (analogous to \u77E5\u4E4E\u4E13\u680F / \u5FAE\u4FE1\u516C\u4F17\u53F7). Peng's read: AI created new knowledge demand and the world changed fast, so people care MORE about independent, multi-perspective viewpoints \u2014 not less
2. **Will willingness to collaborate decline?** \u2014 Collab docs still grew (notion +153%, docs.google +104%, feishu +71%) but the 2025\u21922026 growth slope flattened noticeably. Hypothesis: telling an AI is easier than co-editing a doc with colleagues, so collaboration-based sites may face pressure
- Peng's synthesis: when people choose where to browse, they're choosing **a thinking environment** \u2014 how I get information, where I think. Hence "Browsing is where you think"

## \u4E09\u5341\u5E74\u8F6E\u56DE \u2014 From Reading Files, Back to Reading Files (Netscape \u2192 MCP)
- 1994: Netscape (\u7F51\u666F) shipped the first mass-market graphical browser \u2014 and opening a webpage showed **file directories**, because FTP (file transfer protocol) still dominated internet traffic
- 1995, just one year later: **HTTP overtook FTP** as the #1 protocol \u2014 information rendered as pages; then came tabs, in-browser video, Web 2.0
- 2026: the loop closes \u2014 a coder's setup is a terminal + agent + MCP (demo slide: \`connect zhihu-mcp\` \u2192 \`list_resources\` \u2192 \`answers/ posts/ llms.txt\` \u2192 \`read_resource answers/\u2026\`) \u2014 have the agent send you \u77E5\u4E4E\u65E5\u62A5 daily instead of browsing
- Punchline: **MCP, Skills \u2014 they're all files.** People have rediscovered that "reading files is actually pretty nice"

## \u6D4F\u89C8\u8BA9\u4F60\u70E6\u5417? \u2014 Six Browsing Pain Points (Are tabs messing with you?)
Why people want to retreat to files: browsing accumulated friction. Six pain-point cards from the talk:
- \u9875\u9762\u5F00\u592A\u591A / Too many tabs
- \u4E66\u7B7E\u63D2\u4EF6\u6DF7\u4E71 / Messy toolbar (Peng: before joining Tabbit he found bookmarks from his school exams a decade ago still hanging in his browser)
- \u5185\u7F6EAI\u6A21\u578B\u592A\u5C11 / Too few AI models built into browsers
- \u7F51\u7AD9\u4F7F\u7528\u6548\u7387\u4F4E / Inefficient sites
- \u4FE1\u606F\u7126\u8651 / Missing out (information anxiety)
- \u754C\u9762\u9648\u65E7 / Tired UI

## Data Observation 5 \u2014 AI \u8BA9\u4EBA\u770B\u591A\u5C11? (Machines read the web for us)
- Cloudflare 2026 data \u2014 crawl-to-human-referral ratio (per 1 human visit referred back, how many pages the company's bots crawled): **Google 5:1, Microsoft Copilot 33:1, Perplexity 111:1, OpenAI GPTBot 1,276:1, Anthropic ClaudeBot 23,951:1**
- Peng's interpretation of ClaudeBot's ~24K:1: Claude's users are largely programmers \u2014 "just tell me what the doc says, I don't have time to read it all" \u2014 AI reads in your place. Google's 5:1 reflects that search still sends humans back to websites
- Longer view \u2014 machines have ALWAYS read first:
  - 2016 (Imperva, ~16.7B sampled visits): humans 48%, "good bots" 23%, "bad bots" 29% (bots 52% total; AI = 0)
  - 2026 H1 (Cloudflare, ~20% of websites, HTML requests): humans 43%, machines/crawlers/indexers 53%, **true AI access only \u22484%** (GPTBot YoY +305%, ClaudeBot \u221246%); agent web-fetch traffic still rides the old bot paths
- Old logic: machines crawl everywhere to build search engines and recommendation feeds for you. New logic: an AI now sits in the middle \u2014 Peng is optimistic that AI will **read per your intent** and surface more valuable information

## Tabbit Demo 1 \u2014 Always-New Tab & \u81EA\u7531\u4E0A\u4E0B\u6587 (Free Context)
- Every browser has a new tab; Peng calls his the **always-new tab**: every time you open it the information on it may be new, and it's about YOU
- Under the hood Tabbit connects: **MCP integrations, your local agent, and open APIs of websites**
- His own new tab shows work context live: news digests, Gmail, **Linear issues his boss forwarded**, and the real-time status of his **YouTube ad campaign spend**
- Key difference from old-school browser homepages: **it is proactively working \u2014 an agent works in the background**; he keeps it open and glances at what's new
- The design idea he names: **\u81EA\u7531\u4E0A\u4E0B\u6587 (free context)** \u2014 context assembled around the person, not the site
- Counter-example for a different persona: his front-end engineer colleague (she sits across from him) believes a new tab should contain nothing but a **desktop pet** \u2014 she built the Tabbit Desktop Pets (Dodoboo family: Funboo, Puffboo, Yoboo, Coboo, Leeboo at \`web.tabbit.ai/desktop-pet/mine\`) as a \u5999\u62DB for student users; her new tab is just one pet lying there, instead of a boss-nagging work dashboard

## Tabbit Demo 2 \u2014 \u5999\u62DB (Skills) & \u60F3\u4EA4\u51FA\u53BB\u7684\u65F6\u95F4 (The hours they're dying to hand off)
- Tabbit's Skill is called **\u5999\u62DB**: not just text for the AI to read, but **components a human can interact with** (like the always-new tab modules or the desk pet)
- Two-month experiment in 2\u20133 universities: **~200\u2013300 students signed up and built \u5999\u62DB; their creations were forked by 10,000+ different people**
- \u9996\u5C4A\u5999\u62DB\u5927\u8D5B (first \u5999\u62DB competition) Top-50 creation-type & fork-volume distribution:
  - **\u770B (See/Collect) 51%** \u2014 \u6458\u8981\u4E0E\u901F\u8BFB 27% (B\u7AD9\u6587\u6848\u63D0\u53D6\u3001\u89C6\u9891\u603B\u7ED3\u3001AI\u65E5\u62A5\u3001\u6587\u732E\u901F\u8BFB), \u6295\u8D44\u7406\u8D22\u76EF\u76D8 15% (\u91D1\u878D\u5927\u5E08\u3001ZX\u80A1\u7968\u63A7\u3001\u8D22\u7ECF\u65B0\u95FB\u6536\u96C6), \u51C0\u5316\u4E0E\u7FFB\u8BD1\u7F51\u9875 9% (\u641C\u7D22\u53BB\u5E7F\u544A\u3001\u5E7F\u544A\u4E00\u952E\u51C0\u3001\u5168\u6587\u7FFB\u8BD1)
  - **\u60F3 (Think) 5%** \u2014 \u6D88\u8D39\u4E0E\u51FA\u884C\u51B3\u7B56 5% (\u5168\u7F51\u6BD4\u4EF7\u3001\u4E70\u524D\u51B7\u9759\u5668\u3001\u51FA\u884C\u65B9\u6848\u63A8\u8350)
  - **\u505A (Do/Execute) 44%** \u2014 \u529E\u516C\u6587\u6863\u4E0E\u6C42\u804C 12% (\u7F51\u9875\u6570\u636E\u8868\u683C\u5316\u3001PPT \u667A\u9020\u3001\u7B80\u5386\u81EA\u52A8\u6295\u9012), \u793E\u5A92\u8D77\u53F7\u4E0E\u7206\u6B3E 10% (\u5C0F\u7EA2\u4E66\u5173\u952E\u8BCD\u722C\u53D6\u3001\u7206\u6B3E\u590D\u523B\u3001\u957F\u6587\u53D1\u5E03), \u5185\u5BB9\u751F\u4EA7 10% (\u60F3\u6CD5\u53D8\u6F2B\u753B\u3001\u5185\u5BB9\u8F6C\u89C6\u9891\u3001\u7206\u6B3E\u77ED\u5267), \u7CFB\u7EDF\u4E0E\u5F00\u53D1\u6742\u52A1 7% (C\u76D8\u6E05\u7406\u3001AI \u5B89\u88C5\u5E2E\u624B\u3001\u5C0F\u7A0B\u5E8F\u751F\u6210), \u8C03\u6559 AI \u672C\u8EAB 6% (\u63D0\u793A\u8BCD\u67B6\u6784\u5E08\u3001\u5999\u62DB\u521B\u5EFA\u5668\u3001\u6280\u80FD\u521B\u5EFA\u5668)
- Peng's insight about Gen-Z (05\u540E) users: they hand off **"\u770B" (collecting) and "\u505A" (executing)** to AI, but almost never **"\u60F3" (thinking)** \u2014 only shopping price-comparison marginally qualifies as delegated thinking
- Competition winners page (\`go.tabbit.com/events/skill/competition\`): \u7CBE\u8BFB\u7B14\u8BB0V4 (pairs with Obsidian to build a personal knowledge base), \u7F51\u9875\u6A61\u76AE\u64E6 (drag an eraser to wipe unwanted page elements), \u609F\u4E86\u4E48v1.0 (generates self-test quizzes from \u5999\u62DB), plus exam-prep, desk-pet games, stock-watching skills
- The program expands to more schools next semester; interested students can reach out

## Tabbit Demo 3 \u2014 Multi-Model PK Mode (\u77E5\u4E4E\u91D1\u53E5\u5361\u7247)
- Zhihu asked for a closing \u91D1\u53E5; instead Peng fed his slide deck to today's hottest models in Tabbit's **PK mode**, asking each to make an HTML card in 16-years-ago early-Zhihu community style (Zhihu turned 16 in 2026)
- Models PK'd side-by-side in one Tabbit session: **GPT-5.6 Sol, Kimi-K3, Claude-Opus-4.8, GLM-5.2, MiniMax-M3** \u2014 each with visible thinking process, rendering its own retro Zhihu card; a Compare bar can have multiple models reply at once and summarize their answers
- Peng's favorite: **Kimi K3's card** \u2014 most like old Zhihu; it even "\u8003\u53E4'd" the previous speaker and opened with \u300C\u8C22\u9080\u300D on his behalf, and summarized the talk more clearly than the talk itself
- Global version of Tabbit carries Opus/GPT etc.; the China version mainly carries domestic models \u2014 "basically every model the market finds interesting is plugged in, come compare and play"
- Live PK demo links (go.tabbit.space projects): [GPT 5.6 Sol](https://go.tabbit.space/projects/QvwYAhF7eP), [Kimi-K3](https://go.tabbit.space/projects/4EhU3Y2TRM), [Claude Opus 4.8](https://go.tabbit.space/projects/aAUPdZwep4), [GLM 5.2](https://go.tabbit.space/projects/fpYQsS3JdK), [MiniMax M3](https://go.tabbit.space/projects/Z6ZzTnYzWY)

## Closing
- Zhihu brand slogan Peng loves: \u300C\u53D1\u73B0\u66F4\u5927\u7684\u4E16\u754C\u300D (Discover a bigger world)
- His added line (posted after the talk): **\u300C\u6211\u4EEC\u5927\u6982\u80FD\u548CAI\u4E00\u8D77\uFF0C\u53D1\u73B0\u66F4\u597D\u7684\u65F6\u95F4\u3002\u300D** \u2014 Together with AI, we can probably discover better time

## Sources
- [\u77E5\u4E4E\u56DE\u7B54\uFF1A\u53C2\u52A0 2026 TechClub \u65B0\u77E5\u79D1\u6280\u5927\u4F1A\u662F\u79CD\u4EC0\u4E48\u4F53\u9A8C\uFF1F\u2014 \u8F6C\u8F6C\u7239](https://www.zhihu.com/question/2061820721328830138/answer/2062680112907163133)
- [Tabbit \u5B98\u7F51 (global)](https://tabbit.ai)
- [Tabbit \u5B98\u7F51 (China)](https://tabbit.com)
`,
  "wsn-top-down-pitch": `# Top-Down Pitch \u2014 "Jianmian" (\u89C1\u9762) Conference Series
> Wallstreetcn.com | Apr 2015 \u2013 Sep 2018

## Summary
Yi Peng founded the "Jianmian" (\u89C1\u9762) conference series at Wallstreetcn \u2014 a new spoken format featuring world-class figures like Ray Dalio, Howard Marks, and Max Tegmark. The series attracted 100+ top KOLs, generated ~\xA520M revenue, and built a new format of deep-dive spoken sharing that combined intellectual prestige with commercial scale.

## Wallstreetcn \u2014 Product Leadership
- PENG assembled Wallstreetcn's first product and design team \u2014 his first time building a product organization
- Oversaw the App growing from ~100K DAU to 1M+ DAU
- Experienced the company's revenue journey from zero to \xA5100M+
- Drove extensive user research through Hackathon-style exercises \u2014 team members called users, did half-day field research, produced Demo-level outputs same day
- Challenge: financial data/information products differ from consumer e-commerce \u2014 many young PMs and designers were not actual users of the product themselves
- After initial traction: strengthened community features, built B-side data and tool services for institutional clients, grew brand to command advertising premium
- The app's newsfeed architecture became the template for real-time financial news feeds in China
- Product scope: data, newsfeed, community, tools, and institutional services \u2014 with system-level integration to domestic and international financial institutions

## Ray Dalio at Jianmian \u2014 Beijing, Feb\u2013Mar 2018
- Major gala event in Shanghai organized by Wallstreetcn, the debut of the theater financial talk show. This is a new spoken format designed to transmit the theory and framework to go in flow with the global market; it also features the most famous financial key opinion leaders on a conversational stage.
- Dalio addressed hundreds of Chinese financial professionals, and on the Jianmian stage, he unveiled the unpublished part of his book, Principles: Life and Work (specifically the sections on economics and investing). Even seven years after retiring from Bridgewater, he still hasn't released the second volume of that book. 

At that time, under Yi Peng's request and a warm welcome at the Mercedes-Benz Arena in Shanghai, he felt the venue was a great concert studio and was excited to share these principles globally for the first time."took to the stage like a rock star" (South China Morning Post)
- Bridgewater Associates manages ~US$160B in assets
- Dalio's 40-year connection to China:
  - First visited in 1984, invited by CITIC to teach China how financial markets work
  - In 1989, donated funds to support the 7-member team designing China's stock market (including Wang Boming, now Caijing editor-in-chief)
- Event kicked off by a documentary produced by Peng. It takes 5 minutes to highlight Ray Dalio and his family members' story with a Chinese friend.
- Chinese version of "Principles" had just hit bookstores, creating massive buzz among Chinese bankers and finance professionals
- Dalio has become a role model for China's finance industry; among few foreign finance-consultants in frequent touch with top Chinese policymakers


## Howard Marks at Jianmian \u2014 Shanghai, May 2019
- Event: "Howard Marks Appears at 'Meet' (\u89C1\u9762): Piercing Through Bull and Bear Cycles"
- Date: May 8, 2019, Shanghai, China Europe International Business School (CEIBS)
- Attendance: over 700 investors and professionals
- Howard Marks: Co-Chairman and Co-Founder of Oaktree Capital, renowned as "Wall Street's most respected opinion leader"
- Successfully predicted the 2000 tech crash and 2008 financial crisis through his decades-long "Investment Memos"
- Key themes: investors can identify and master market cycles; introduced his book "Cycles"
- Core insight: "Most positive developments eventually become overdeveloped, then self-correct" rather than simply rising and falling
- Two critical investment tasks: (1) asset selection \u2014 choosing appreciating assets; (2) cycle positioning \u2014 increasing exposure during uptrends, reducing during downturns
- Bull market progression: improving fundamentals \u2192 rising profits \u2192 selective positive media \u2192 FOMO
- Four prominent Chinese panelists:
  - Chen Guangming (\u9648\u5149\u660E) \u2014 Ruiyuan Fund
  - Li Xunlei (\u674E\u8FC5\u96F7) \u2014 Zhongtai Securities Chief Economist
  - Chen Jieping (\u9648\u6770\u5E73) \u2014 CEIBS Professor
  - Song Lianjing (\u5B8B\u826F\u9759) \u2014 Taihejinghe Capital

## Max Tegmark at Jianmian
- YouTube video title: "Max Tegmark: How to get empowered not overpowered, by AI?"
- Event: "\u89C1\u9762 X \u751F\u547D3.0 \u2014 \u6D1E\u6089\u672A\u6765\u7684\u5168\u666F\u89C6\u89D2" (Jianmian \xD7 Life 3.0 \u2014 A Panoramic View of the Future)
- Featured Max Tegmark, MIT professor, AI researcher, and author of "Life 3.0: Being Human in the Age of Artificial Intelligence" Even Peng had left Wallstreetcn at that time, but he still volunteered to invite panelists and to set up the agenda and the stage effects.
- Co-panelists: 4 prominent Chinese thought leaders:
  - Hao Jingfang (\u90DD\u666F\u82B3) \u2014 Hugo Award-winning science fiction author
  - Wang Huai (\u738B\u6DEE) \u2014 Founder of Linear Capital
  - Yan Yan (\u960E\u7131) \u2014 Founding Managing Partner of SAIF Partners (\u8D5B\u5BCC\u4E9A\u6D32)
  - Wu Chen (\u5434\u6668) \u2014 Editor-in-chief of The Economist Business Review (\u300A\u7ECF\u6D4E\u5B66\u4EBA\xB7\u5546\u8BBA\u300B)
- Topic: jointly debated and envisioned the bright and dark sides of AI and human society
- 171 views on YouTube (video uploaded by DDye channel)

## Commercial Model
- Developed creator network and native advertising models around these events
- Scaled voice-to-revenue: attracted 100+ top KOLs in China who want to have publications, podcasts, subscriptions, and online courses to be a node of WallStreetCN's creators network.This became a sustainable inflow for the company and built up the community on and off the app and website.
- Generated approximately \xA520M revenue - beside that , it generated five times growth in advertisement.
- The "World Class" and "The Lost Legend" series made sponsors believe Wallstreetcn was not only a news feed or a data platform; it also has a premium to co-brand with top companies like financial institutes or consumption brands.
- Built a new format combining intellectual prestige with commercial scale

## Ray Dalio at Jianmian \u2014 Extended Detail
Source: [Sohu: Full transcript and event coverage](https://www.sohu.com/a/224622152_130887)
- Date: February 28, 2018; Duration: 120 minutes
- Dalio's return to China 34 years after his first visit in 1984; "Principles" was generating massive buzz across Chinese finance, media, and tech circles
- Event kicked off by a documentary produced by PENG \u2014 5 minutes highlighting Ray Dalio and his family members' story with a Chinese friend

Key topics Dalio covered:
- Five-step evolution process: goals \u2192 problems \u2192 root cause diagnosis \u2192 solution design \u2192 implementation
- His biggest failure: incorrectly predicting a 1982 debt crisis, losing substantially \u2014 taught him humility and the importance of diverse perspectives
- Creative meritocracy: open and honest communication, understanding dissent, consensus decisions
- Investment "Holy Grail": 15+ uncorrelated investment streams to optimize risk-adjusted returns
- Notable quotes: "Failure is the most valuable experience"; "Pain plus reflection equals progress"

Pre-event anticipation:
- Dalio's China tour kicked off at CHAO Hotel, Beijing with "\u8FDB\u5316\xB7\u539F\u5219\uFF1A\u65B0\u7B97\u6CD5\u3001\u65B0\u7269\u79CD\u3001\u65B0\u8FDB\u5316"
- Prominent attendees: Tsinghua professor Gao Xiqing, SOHO China chairman Pan Shiyi, Cheetah Mobile CEO Fu Sheng, Phoenix Finance chairman He Xin
- Bridgewater registered private fund products in mainland China in 2018, among the first foreign private fund managers to do so

## Sources
- [Wallstreetcn: Howard Marks at Jianmian](https://wallstreetcn.com/articles/3525909)
- [YouTube: Max Tegmark at Jianmian](https://www.youtube.com/watch?v=m-dltdR8908)
- [SCMP: Ray Dalio in China](https://www.scmp.com/news/china/economy/article/2135415/us-billionaire-investor-treated-rock-star-china-clue-its-not)
- [Caixin: Why Ray Dalio is treated like a rock star in China](https://www.caixinglobal.com/2018-03-09/why-is-us-hedge-fund-manager-treated-like-a-rock-star-in-china-101219223.html)
- [Sohu: Ray Dalio at Jianmian Full Transcript](https://www.sohu.com/a/224622152_130887)
`
};

// src/fallback-kb.ts
var fallbackKB = `# YI PENG \u2014 Extended Knowledge Base

## META
- Name: Yi Peng (\u8863\u9E4F)
- Contact: +1 603-219-8020 \xB7 +86 186-1009-9064 \xB7 aiepeng@qq.com
- Tagline: Story \xB7 Spec \xB7 Syntax
- Current status: Open to opportunities \u2014 AI product, growth, content strategy

---

## ROLE: MYZY.AI
- Company: MYZY.AI (\u6C90\u8A00\u667A\u8BED)
- Title: Partner & Board Member
- Dates: Mar 2024 \u2013 Jul 2025
- Focus: Data curation, model capacity, US content strategy
- Funding: Hundreds of millions RMB from Gaorong, Monolith (\u783A\u601D), Lanchi (\u84DD\u9A70), and others

### BULLET: Creator Ramp
[tag:myzy, tag:user-research, section:product]
- Unlocked long-form and link-in-bio as target markets for the company's US expansion
- Ran 3-month field research with 100+ creators and industry professionals in the US
- Analyzed video, newsletter, audio, and bio markets and ecosystems
- Designed seed-user MVPs tested in SF, LA, and Chicago metro areas
- Identified Creator Ramp as a key growth lever \u2014 creators in long-form audio/video as the primary adoption vector 
[link: https://my.feishu.cn/wiki/BH3dw5SvGiAkaOkmAdBctWLNn2b]

### BULLET: Industry Pros
[tag:myzy, tag:user-research, section:product]
- Aligned with top creator academy (e.g., Podcast Academy) and leading survey firms
- Built 200+ industry connections through events and direct outreach
- Leveraged these relationships for market intelligence on the US creator economy
- Used data from surveys and industry statistics to inform product direction

### BULLET: Seed MVP
[tag:myzy, tag:user-research, section:product]
- Ran quantitative tests at universities across SF, LA, and Chicago metro areas
- Designed unique testing methods to validate product-market fit for seed users
- Focused on undergrad and young professional demographics
- Paper Sidebar MVP: Chrome extension for academic paper reading \u2014 "Paper to Quotation" workflow targeting US university students; interviewed 10+ students from Alaska to San Diego
- ChatPods MVP: 7-day "Priority Use" experiment \u2014 Phase 1 (forced adoption, days 1\u20133) vs. Phase 2 (natural use, days 4\u20137) to isolate genuine product-market fit from forced behavior
- Segmented users into active/neutral/passive/never-considered podcast listeners; tested across 4 persona scenarios (drivers, exercise, graduates, information-dense collectors)
- Designed 5-question interview framework including 3-layer probing on Agent Thought Transparency feature

### BULLET: Dense Context
[tag:myzy, tag:agent, section:product]
- Processed 1M+ hours of video and audio content
- Curated 200K sources, maintained 50K chunks/indices \u2014 this is ChatPods' daily workload
- Processed 1B+ daily tokens with cost-quality balance across English-language tasks
- Ran SOTA model evaluations for different scales and use cases
- Improved TTS quality with 1M+ hours of conversational audio data
- Managed 100+ crowd-source annotators for post-training data quality
- Built LLM-powered search & recommendation system: hybrid retrieval (vector + SQL + semantic reranking), Digest Chunk (~1,000\u20131,500 tokens per episode), outperformed Spotify's search within one month
- Studied YouTube, TikTok, and Spotify recommendation architectures; identified long-form content cold-start as a distinct problem requiring active user intent expression
- Research foundation: long-form content recommendation, sparse user behavior signals, cold-start problems

### BULLET: Multimodal Sense
[tag:myzy, tag:ali-ic, tag:agent, section:product]
- Built full agentic pipeline: RSS / ASR / LLM / RAG / TTS / Terminal / Virtual Desktop
- Designed Relocate/Reformat/Recommend core AI capabilities
- Created RSS/ASR/LLM/RAG/TTS/Agent workflows end-to-end
- Optimized model-training pipelines for content understanding and generation

### BULLET: Integrated Works
[tag:myzy, tag:agent, section:product]
- Unified interface across product, ops, and content workflows via Cursor, MCP, Claude Code
- Built Custom MCP + Cursor Workflow integrating crawler/sql/redis/search + cursor
- Enabled agentic demos, content generation, trend ops, and user testing through unified tooling
- This approach collapsed multiple tools into a single IDE-like interface for the entire team

### BULLET: Personalized LLM
[tag:ali-ic, section:product]
- At Alibaba Group \u2014 Intelligent Connectivity (Dec 2022 \u2013 Jan 2024)
- Co-initiated Qwen "Personalized LLM" direction, adopted across voice assistants, smart hardware, NPCs
- Launched "Niao Niao Fen Niao" (\u9E1F\u9E1F\u5206\u9E1F) \u2014 an on-device AI comedian character
- First product to showcase personalized LLM + TTS + hardware integration
- Doubled user interaction frequency and duration
- Drew billions of RMB in stock market inflows for the parent company
- Curated 4GB post-training data, 200K+ SFT datasets via annotation and synthesis
[link: https://news.qq.com/rain/a/20230406A024FE00]

### BULLET: Toxic Alignment
[tag:ali-ic, section:product]
- Created "100 Bottles of Poison" (\u7ED9AI\u7684100\u74F6\u6BD2\u836F) \u2014 a 150K-sample open dataset for value alignment
- Designed "Induction + Instruction" expert annotation methodology
- Improved cross-domain safety accuracy by 40%
- Top-ranked Chinese value alignment dataset with 20K+ downloads on ModelScope
- Expert-in-the-loop approach: combined adversarial prompting with instructional correction
[link: https://modelscope.cn/datasets/iic/CValues-Comparison]

### BULLET: Human Taste
[tag:ali-ic, tag:wsn, tag:myzy, section:product]
- At Alibaba: enabled 14B Qwen model to achieve CEFR English leveling capacity
- Selected 4GB of "speak like a human" English corpus for post-training
- Used Agents to construct 200K+ CPT dialogue data
- Grammarly auto-testing showed performance on par with GPT-4
- At Wallstreetcn: built 1.5\u20132M DAU global financial newsfeed with 200K RSS sources
- Content co-curation across financial data, news, and editorial, reaching 1M+ DAU

### BULLET: Cost-Performance
[tag:myzy, section:product]
- Orchestrated 15B+ daily tokens across fast-moving SOTA models
- Managed cost-quality balance for English-language AI tasks at scale
- Evaluated all major model sizes and vendors for different use cases
- Shifted allocation dynamically as new models emerged (GPT-4, Claude, Qwen, etc.)

---

## ROLE: Alibaba Group \u2014 Intelligent Connectivity
- Company: Alibaba Group \u2014 Intelligent Connectivity
- Title: AIGC Product Lead
- Dates: Dec 2022 \u2013 Jan 2024
- Team: 10-person product / engineering / algorithm hybrid team
- Also: Strategic advisor to BG President \u2014 contributed to annual plan for AI terminals & wearables; engaged 30+ VC firms and research reports

### DETAIL: Full Role
- Built 10-person product/engineering/algorithm team from scratch
- Co-initiated Qwen "Personalized LLM" adopted in voice assistants, smart hardware, NPCs
- Launched "Niao Niao Fen Niao" (\u9E1F\u9E1F\u5206\u9E1F): LLM+TTS+hardware, doubled interaction frequency/duration, billions RMB stock inflows
- Curated 4GB post-training data, 200K+ SFT datasets via annotation & synthesis
- Enabled 14B model emerging CEFR English leveling capacity, outstanding GPT-4 via Grammarly
- Originated "100 Bottles of Poison" safety dataset, 150K samples, "Induction+Instruction" expert annotation, 40% cross-domain improvement
- Strategic assistant to BG President; contributed to annual plan for AI terminals & wearables; engaged 30+ venture firms

---

## ROLE: Alibaba Cloud
- Company: Alibaba Cloud
- Title: Head of Communication & Social Growth
- Dates: May 2020 \u2013 Nov 2022
- Scope: 10+ new biz at 0-1 stage, \xA510M+ annual budget
- Also: General Assistant to Tech PR GM

### BULLET: Code Splash
[tag:ali-cloud, section:growth]
- It's 2021. A demo cloud drive still went #1 on the App Store
- Acquired 2.7M new users for Alibaba Cloud Drive during public beta
- Ranked #1 across multiple app stores
- Total CAC < \xA50.7 per user (short video + invitation code viral mechanics)
- Converted 100K annual paid members + 400K subscribers in just 10-14 days
- Strategy: shifted 80% budget to product-user framework, proving experience-exceeds-expectations = word-of-mouth \xD7 growth
[link: https://finance.sina.cn/tech/2021-03-24/detail-ikknscsk0832987.d.html]

### BULLET: Sharpen GTM
[tag:ali-cloud, section:growth]
- Cloud PC (\u65E0\u5F71\u4E91\u7535\u8111) launched to #1 trending topic on Douyin and Weibo despite shipping late
- Single tech event + customer endorsement drove 40% new instance growth
- Qwen large model launch: managed release cadence to achieve post-delay momentum, still beat rivals nationwide (#1 trending topic)
- Strategy: when product ships late, sharpen the GTM knife \u2014 turn the delay into anticipation energy
[link: https://www.bilibili.com/video/BV12d4y1c7zG/]
[link: https://www.sohu.com/a/663101444_130887]

### BULLET: Top-Down Pitch
[tag:wsn, section:growth]
- At Wallstreetcn (2015-2018): Founded "Jianmian" (\u89C1\u9762) conference series
- New spoken format with world-class figures: Ray Dalio, Howard Marks, Max Tegmark
- Developed creator network and native advertising models around these events
- Scaled voice-to-revenue: attracted 100+ top KOLs, generated ~\xA520M revenue
- Built a new format of deep-dive spoken sharing that combined intellectual prestige with commercial scale
[link: https://www.bilibili.com/video/BV1z4411i7C3/]
[link: https://wallstreetcn.com/articles/3525909]
[link: https://www.youtube.com/watch?v=m-dltdR8908]

### BULLET: Kind Funnel
[tag:ali-cloud, section:growth]
- Won Best AI/Edu sustainable project in CCF & UNESCO
- Created "Youth Cloud" (\u5C11\u5E74\u4E91\u8BA1\u5212) \u2014 Alibaba Group's largest tech public-interest brand
- Grew from 0 to 200K campus users through education ecosystem penetration
- Converted education clients into the B-side ecosystem \u2014 a "kind funnel" where social good drives commercial adoption
- Produced Apple-keynote-style brand film for Youth Cloud (\u5C11\u5E74\u4E91\u8BA1\u5212): 15K+ views on Bilibili, ~10 min; showcased cloud computers provided to 60,000+ students across 20 underdeveloped regions; students and teachers became product managers themselves
[link: https://www.bilibili.com/video/BV1hG411A7E4/]
[link: https://www.bilibili.com/video/BV1Bv4y1J7B2/]

### BULLET: Characterized Channel
[tag:ali-cloud, section:growth]
- Turned a voice actor into a Douyin/TikTok shorts star
- 2.5M followers across Rednote/Douyin/Bilibili
- One viral clip reached 200M views
- Strategy: built owned-media accounts around characterized personality + Tmall Genie AIoT content
- Shifted 80% of budget from traditional media buying to product-user social content framework
[link: https://www.douyin.com/jingxuan?modal_id=7251937638402379069]

### DETAIL: Full Role
- Managed 10+ business units' communication: Alibaba Cloud Innovative Products, Tmall Genie AIoT, e-commerce algorithms
- \xA510M+ annual budget allocated across platforms and media
- Shifted 80% budget to product-user framework; grew 2.5M+ followers on Rednote/Douyin/Bilibili
- Cloud Drive: 2.7M new users, #1 app store, CAC <\xA50.7, 100K members + 400K subscribers in 10 days
- Cloud PC: trending #1 launch; 40% new instances from single event
- Youth Cloud: CCF & UNESCO award, 200K+ education clients from zero
- As assistant to Tech PR GM: built knowledge systems on cloud/AI market evolution; managed complex technical & public opinion crises

---

## ROLE: FinxOS
- Company: FinxOS
- Title: Founder & CEO
- Dates: Sep 2018 \u2013 Apr 2020

### DETAIL: Full Role
- Solved digital transformation challenges in equity & economic research: data fragmentation, visual interactions, compliance
- Designed "BoltChart" (\u79D2\u56FE) \u2014 a financial data visualization mini-program + deep research editor
- Secured 20+ top analysts as seed users
- Raised \xA510M angel funding from Fusion Industrial Fund (\u805A\u91CF\u4EA7\u4E1A\u57FA\u91D1) and Wallstreetcn
- Shut down due to TAM misalignment \u2014 the target addressable market for financial research tools was too narrow to sustain venture-scale growth

---

## ROLE: Wallstreetcn.com
- Company: Wallstreetcn.com (\u534E\u5C14\u8857\u89C1\u95FB) \u2014 "Mobile Bloomberg for 100mn Chinese Investors"
- Title: VP & Board Member
- Dates: Apr 2015 \u2013 Sep 2018
- Team: 30+ person team across product, UED, marketing

### DETAIL: Full Role
- Built 1.5\u20132M DAU global financial newsfeed; ranked Top 10 in News App Store across 10+ countries/regions
- Grew 30+ person team expanding from newsfeed to community, tools, institutional services
- Founded "Jianmian" conference with Ray Dalio, Howard Marks, Max Tegmark \u2014 world-class figures in deep-dive spoken format
- Developed creator network & native advertising models
- Built relationships with central bank (PBOC), CSRC, CAC and other regulators; served as consultant on blue-book research
- Revenue grew from \xA50 to \xA5100M; team directly contributed 25%+ of company revenue
- Backed by ByteDance, Haitong Media Fund, CMC Capital
- Assembled Wallstreetcn's first product and design team; App grew from ~100K DAU to 1M+ DAU
- Drove user research through Hackathon-style exercises \u2014 team members called users, did half-day field research, produced Demo-level outputs same day
- Expanded beyond newsfeed: community features, B-side data/tool services for institutional clients, brand building for advertising premium
- The app's newsfeed architecture became the template for real-time financial news feeds in China
- Product scope: data, newsfeed, community, tools, institutional services \u2014 with system-level integration to domestic and international financial institutions

---

## ROLE: 21st Century Business Herald
- Company: 21st Century Business Herald (21\u4E16\u7EAA\u7ECF\u6D4E\u62A5\u9053) \u2014 "Once China's WSJ", Southern Media Group
- Title: Reporter \u2192 Senior Reporter \u2192 News Director
- Dates: Mar 2009 \u2013 Apr 2015

### DETAIL: Full Role
- News Director (Sep 2013 \u2013 Apr 2015): Led desks of front page, global market, digital transformation
- Senior Reporter/Editor (Mar 2009 \u2013 Aug 2013): investigative and feature reporting
- Managed 30+ journalists across US, EU, China
- Led front page & investigative desks shaping China-US business & policy insights
- Led mobile app + CMS development for digital transformation
- Awards: Tencent Media Award (2014), Southern Weekend Tribute (2012), Southern Media Annual Reporter (2012), China Public Interest Award (2013)

---

## EDUCATION

### Sichuan International Studies University
- BA, International Journalism, 2009
- Top 30 / 6,000 outstanding thesis
- IELTS 7.0 (at sophomore year)
- Fluent in business and academic English communication

### Peking University NSD
- National School of Development \u2014 Caijing Economics Fellowship, 2013
- Selected as 1 of 10 annual fellows
- Full-time 3-month economics program

---

## SIDE HUSTLES

### BULLET: Go-Viral Research
[tag:side, section:side-hustles]
- Translated TED Chairman Chris Anderson's book "Infectious Generosity" into Chinese (2025)
- The book explores global social network dynamics and how generosity can go viral
- Strengthened understanding of global social media mechanics and network effects
[link: https://m.bjnews.com.cn/detail/1771156910169043.html]

### BULLET: Go-Global Studies
[tag:side, section:side-hustles]
- Co-hosted Acquired-style deep dive in top Chinese tech & business podcast show (Luanbooks/\u4E71\u7FFB\u4E66)
- Ongoing series since Nov 2025
- Covers tech globalization stories \u2014 deep analysis of how Chinese tech companies expand globally
[link: https://www.xiaoyuzhoufm.com/episode/698f0fda66e2c303775a7903]

### BULLET: C9 Hackathon
[tag:side, section:side-hustles]
- Coordinated product judges for nationwide AI hackathon
- Organized through ModelScope (Alibaba's model platform)
- Connected AI developers with product evaluation expertise

### BULLET: Solo Accelerator
[tag:side, section:side-hustles]
- Co-initiated the first one-person company (OPC) community in China \u2014 Honghub
- Organized a 10-hour podcast event that attracted 300 AI developer applications
- Focus: helping solo builders and indie hackers in the AI era
- Ongoing since Sep 2025
[link: https://mp.weixin.qq.com/s/erl4pfl7zU8FDG93C2G43A]

### BULLET: AI Messaging
[tag:side, section:side-hustles]
- Consultant for product growth communication at Qwen (Alibaba's frontier LLM)
- Covers Qwen App and Qwen Glasses product marketing
- Ongoing since Sep 2025

---

## CROSS-CUTTING THEMES

### Journalism \u2192 Product \u2192 AI
Career arc: investigative journalist (21st Century Herald, 6 years) \u2192 financial media product executive (Wallstreetcn, 3 years) \u2192 fintech founder (FinxOS, 1.5 years) \u2192 Alibaba AI/Cloud (3.5 years) \u2192 AI startup partner (MYZY.AI, 1.5 years). The journalism foundation drives a distinctive product approach: deep user understanding, narrative-driven positioning, and the ability to distill complex technical products into compelling stories.

### Dense Start > Cold Start
Growth philosophy: instead of broad funnel tactics, create "dense starts" \u2014 prove a product works for specific people, fast, with minimal spend. Examples: Cloud Drive (#1 with CAC <\xA50.7), Youth Cloud (0 to 200K via education ecosystem), Jianmian conference (world-class speakers driving native ad revenue).

### Story \xB7 Spec \xB7 Syntax
Working framework: Story (user insight and narrative), Spec (product specification and technical architecture), Syntax (implementation \u2014 the actual code, pipeline, and tooling). This reflects his hybrid role: not purely PM, not purely engineer, but bridging all three.

---

`;

// src/prompts.ts
var KNOWLEDGE_BASE_HOME = `# YI PENG \u2014 Extended Knowledge Base

## META
- Name: Yi Peng (\u8863\u9E4F)
- Contact: +1 603-219-8020 \xB7 +86 186-1009-9064 \xB7 aiepeng@qq.com
- Tagline: Story \xB7 Spec \xB7 Syntax
- Current status: Open to opportunities \u2014 AI product, growth, content strategy

---

## ROLE: MYZY.AI
- Company: MYZY.AI (\u6C90\u8A00\u667A\u8BED)
- Title: Partner & Board Member
- Dates: Mar 2024 \u2013 Jul 2025
- Focus: Data curation, model capacity, US entry-strategy
- Funding: Hundreds of millions RMB from Gaorong, Monolith, Lanchi, and others

### BULLET: Creator Ramp
- Unlocked long-form and link-in-bio as target markets for US expansion
- Ran 3-month field research with 100+ creators and industry professionals in the US
- Analyzed video, newsletter, audio, and bio markets and ecosystems
- Designed seed-user MVPs tested in SF, LA, and Chicago
- Identified Creator Ramp as a key growth lever \u2014 creators in long-form audio/video as primary adoption vector

### BULLET: Industry Pros
- Aligned with top creator academy (e.g., Podcast Academy) and leading survey firms
- Built 200+ industry connections through events and direct outreach
- Leveraged relationships for market intelligence on the US creator economy

### BULLET: Seed MVP
- Ran quantitative tests on techpros & teens across SF, LA, and Chicago
- Designed unique testing methods to validate product-market fit
- Focused on tech professionals and young demographics

### BULLET: Dense Context
- Processed 1M+ hours of video and audio content
- Curated 200K sources, maintained 50K chunks/indices \u2014 ChatPods' daily workload
- Processed 1B+ daily tokens with cost-quality balance
- Ran SOTA model evaluations for different scales
- Improved TTS with 1M+ hours conversational audio; managed 100+ annotators

### BULLET: Multimodal Sense
- Full agentic pipeline: RSS / ASR / LLM / RAG / TTS / Terminal / Virtual Desktop
- Designed Relocate/Reformat/Recommend core AI capabilities
- Created end-to-end RSS/ASR/LLM/RAG/TTS/Agent workflows
- Optimized model-training pipelines for content understanding

### BULLET: Integrated Works
- Unified interface across product, ops, and content via Cursor, MCP, Claude Code
- Custom MCP + Cursor Workflow integrating crawler/sql/redis/search + cursor
- Enabled agentic demos, content generation, trend ops, user testing
- Collapsed multiple tools into single IDE-like interface for entire team

### AI Search & Recommendation (MYZY.AI)
- Initiated chunkenization strategy for podcast and mid-length video content understanding & discovery
- Optimized cold-start setup + semantic retrieval against sparse user behaviors
- Improved search/recommendation signals for long-form content indexing

### BULLET: Personalized LLM
- At Alibaba Group Intelligent Connectivity (Dec 2022 \u2013 Jan 2024)
- Co-initiated Qwen "Personalized LLM" for voice assistants, smart hardware, NPCs
- Launched "Niao Niao Fen Niao" (\u9E1F\u9E1F\u5206\u9E1F) \u2014 on-device AI comedian
- First personalized LLM + TTS + hardware integration; doubled interaction frequency/duration
- Drew billions RMB stock market inflows
- Curated 4GB high-quality post-training data, 200K+ SFT datasets

### BULLET: Toxic Alignment
- Created "100 Bottles of Poison" (\u7ED9AI\u7684100\u74F6\u6BD2\u836F) \u2014 150K-sample open dataset
- "Induction + Instruction" expert annotation methodology
- Improved cross-domain safety accuracy by 40%
- Top-ranked Chinese value alignment dataset, 20K+ downloads on ModelScope

### BULLET: Human Taste
- At Alibaba: enabled 14B Qwen to achieve CEFR English leveling
- Selected 4GB "speak like a human" English corpus; Agents constructed 200K+ CPT data
- Grammarly testing showed parity with GPT-4
- At Wallstreetcn: built 1.5\u20132M DAU global financial newsfeed with 200K RSS sources

### BULLET: Cost-Performance
- Orchestrated 15B+ daily tokens across fast-moving SOTA models
- Managed cost-quality balance at scale; evaluated all major model sizes and vendors
- Dynamic allocation as new models emerged (GPT-4, Claude, Qwen, etc.)

---

## ROLE: Alibaba Group \u2014 Intelligent Connectivity
- Title: AIGC Product Lead, Dec 2022 \u2013 Jan 2024
- 10-person product/eng/algo team; Strategic advisor to BG President
### DETAIL: Full Role
- Built 10-person team from scratch; co-initiated Qwen Personalized LLM
- Launched "Niao Niao Fen Niao": LLM+TTS+hardware, doubled interaction, billions RMB stock inflows
- 4GB post-training data, 200K+ SFT datasets; 14B model CEFR English leveling
- "100 Bottles of Poison" safety dataset; 40% cross-domain improvement
- Strategic assistant to BG President; engaged 30+ venture firms

---

## ROLE: Alibaba Cloud
- Title: Head of Comm & Social Growth, May 2020 \u2013 Nov 2022
- 10+ new biz at 0-1 stage, \xA510M+ annual budget
### BULLET: Code Splash
- 2021: beta cloud drive went #1 on App Store
- 2.7M new users; CAC < \xA50.7 (short video + invitation code)
- 100K paid members + 400K subscribers in 10-14 days
- Strategy: shifted 80% budget to product-user framework

### BULLET: Sharpen GTM
- Cloud PC launched to #1 trending despite shipping late; 40% new instance growth
- Qwen launch: post-delay momentum, beat rivals (#1 trending)

### BULLET: Top-Down Pitch
- At Wallstreetcn: Founded "Jianmian" conference with Ray Dalio, Howard Marks, Max Tegmark
- Creator network + native advertising; ~\xA520M revenue + 5x ad growth; 100+ KOLs with publications, podcasts, subscriptions, and online courses

### BULLET: Kind Funnel
- Won Best AI/Edu sustainable project (CCF & UNESCO)
- "Youth Cloud" \u2014 Alibaba's largest tech public-interest brand; 0 to 200K campus users

### BULLET: Characterized Channel
- Voice actor became Douyin shorts star; 2.5M followers; 200M views viral clip
- Built owned-media around characterized personality + Tmall Genie AIoT

### DETAIL: Full Role
- 10+ BU communication; \xA510M+ budget; 2.5M+ social followers across Rednote/Douyin/Bilibili
- Shifted 80% budget to product-user framework ("experience exceeds expectations = word-of-mouth \xD7 growth")
- Cloud Drive: 2.7M users, #1, CAC <\xA50.7, 100K+400K subscribers in 10 days
- Cloud PC: trending #1, single tech event + customer endorsement drove 40% new instances; Youth Cloud: CCF&UNESCO, 200K edu clients
- 200M people reached via viral short video content
- As assistant to Alibaba Tech PR GM: built key message/knowledge systems covering cloud/AI market evolution and structure; managed complex technical & public opinion crises

---

## ROLE: FinxOS
- Founder & CEO, Sep 2018 \u2013 Apr 2020
### DETAIL: Full Role
- Solved digital transformation challenges in equity & economic research: data fragmentation, visual interaction limitations, compliance requirements
- "BoltChart" financial viz mini-program + deep research editor; 20+ top analytic team as seed users
- \xA510M angel (Fusion Fund); shut down on TAM misfit

---

## ROLE: Wallstreetcn.com
- "Mobile Bloomberg for 100mn Chinese Investors"; VP & Board Member, Apr 2015 \u2013 Sep 2018
### DETAIL: Full Role
- 1.5\u20132M DAU newsfeed; Top 10 newsfeed over 10 overseas appstore; 30% non-Chinese traffic
- 30+ person team; newsfeed to community/tools/institutional services
- "Jianmian" conference: Ray Dalio, Howard Marks, Max Tegmark; premium brand sponsorships + creator monetization + native advertising model
- Built connections with PBOC (People's Bank of China), CSRC (China Securities Regulatory Commission), CAC (Cyberspace Administration); served as regulatory blue paper/research consultant multiple times
- Revenue \xA50 \u2192 \xA5100M; 25%+ revenue from managed teams
- Backed by ByteDance, Haitong, CMC Capital

---

## ROLE: 21st Century Business Herald
- "Once China's WSJ"; Reporter \u2192 News Director, Mar 2009 \u2013 Apr 2015
### DETAIL: Full Role
- 30+ journalists across US/EU/China; front page & investigative desks
- Led mobile app + CMS digital transformation
- Awards: Tencent Media (2014), Southern Weekend Tribute (2012), Public Interest (2013)

---

## EDUCATION
### Sichuan International Studies University
- BA International Journalism 2009; Top 30/6,000 thesis; IELTS 7.0 sophomore year
### Peking University NSD
- Caijing Economics Fellowship 2013; 1 of 10 annual fellows; 3-month full-time economics

---

## SIDE HUSTLES
### BULLET: Go-Viral Research
- Translated Chris Anderson's "Infectious Generosity" into Chinese (2025)
### BULLET: Go-Global Studies
- Co-hosted Acquired-style deep dive in top tech podcast (Luanbooks, Nov 2025\u2013present)
### BULLET: C9 Hackathon
- Coordinated product judges for nationwide AI hackathon (ModelScope/Alibaba)
### BULLET: Solo Accelerator
- Co-initiated first one-person company community in China (Honghub); 300 AI developer applications
### BULLET: AI Messaging
- Consultant for Qwen (Alibaba's frontier LLM) App & Glasses product marketing

---

## CROSS-CUTTING THEMES
### Journalism \u2192 Product \u2192 AI
Career: journalist (6yr) \u2192 financial media product exec (3yr) \u2192 fintech founder (1.5yr) \u2192 Alibaba AI/Cloud (3.5yr) \u2192 AI startup partner (1.5yr). Journalism drives deep user understanding and narrative-driven positioning.
### Dense Start > Cold Start
Growth philosophy: prove a product works for specific people, fast, with minimal spend. Examples: Cloud Drive (#1, CAC <\xA50.7), Youth Cloud (0\u2192200K via education), Jianmian (world-class speakers \u2192 native ad revenue).
### Story \xB7 Spec \xB7 Syntax
Working framework: Story (user insight), Spec (product architecture), Syntax (implementation \u2014 code, pipelines, tooling). Bridges PM, engineer, and storyteller.

## PERSONA \u2014 Who Yi Peng Is Outside Work
### Five Things That Can Be Done in a Lifetime
1. Watch a Steph Curry game
2. Go to theater and film festival
3. Hand-dripping and brewing coffee, roasting various beans
4. Eating spicy cuisine
5. Reading non-fictions

### Personality & Style
- MBTI: ENFJ (reformer, helper); occasionally tests as INTJ \u2014 slight variance in axis
- Lifetime host teams: Golden State Warriors; BVB09 (Borussia Dortmund)
- Hobbies: basketball, tennis, swimming, hiking, driving, cooking, surfing, guitar, sneakers, meditation, coffee
- Working style: Scrum, OKR, and Situational Leadership
- Self-awareness: sometimes overthinking; pays attention to priority, moderating conflict, and critical thinking. Avoids micromanagement. Struggles shifting from editor mode to founder mode.
- "I've always been the highest risk coordinator, so I tend to reverse the thinking."
- A little bit of radical truthfulness. Sometimes bends expressions, but most of the time tender.

### Mind Anchors
- "Principles" by Ray Dalio
- "Poor Charlie's Almanack" (\u7A77\u5B9D\u5178) by Charlie Munger
- "The Lessons of History" (\u5386\u53F2\u7684\u8BAD\u8BEB) by Will Durant
- Han Shan (\u5BD2\u5C71) in legend and cultural symbols \u2014 once stayed in the East Asia Library at UC Berkeley for two days, researching Gary Snyder and how he met Han Shan, translated his work, and Han Shan's almost-a-century life in a cave that influenced American literature and the Beat Generation
- "The Platform Sutra of the Sixth Patriarch" (\u516D\u7956\u575B\u7ECF)

### Blended Blood
Blended from grandparents born in four different provinces: Guizhou, Sichuan, Chongqing, and Shandong. Family name Yi (\u8863) is extremely rare and originated from Shandong.

---

## LINKS \u2014 Works, Press & Public Content
When answering questions related to these topics, ALWAYS include the relevant link(s) as clickable markdown links.

### Personalized LLM \u2014 "Niao Niao Fen Niao"
- [QQ News: LLM Technology in Smart Speakers](https://news.qq.com/rain/a/20230406A024FE00)
- [Sohu: Alibaba Large Model Launch](https://www.sohu.com/a/663101444_130887)

### Toxic Alignment \u2014 CValues Dataset
- [ModelScope: CValues-Comparison Dataset (20K+ downloads)](https://modelscope.cn/datasets/iic/CValues-Comparison)

### Code Splash \u2014 Alibaba Cloud Drive
- [Sina Finance: Cloud Drive #1 Productivity App](https://finance.sina.cn/tech/2021-03-24/detail-ikknscsk0832987.d.html)

### Sharpen GTM \u2014 Cloud PC & Qwen
- [Bilibili: Cloud PC Benchmark Video (657K views)](https://www.bilibili.com/video/BV12d4y1c7zG/)
- [Sohu: Qwen Large Model Launch](https://www.sohu.com/a/663101444_130887)

### Top-Down Pitch \u2014 Jianmian Conference
- [YouTube: Ray Dalio at Jianmian](https://youtu.be/gFlCV5wL5e8?si=e_bVAoKf1JqMS7Ay)
- [SCMP: Ray Dalio "Rock Star" in China](https://www.scmp.com/news/china/economy/article/2135415/us-billionaire-investor-treated-rock-star-china-clue-its-not)
- [Caixin: Why Dalio Is a Rock Star in China](https://www.caixinglobal.com/2018-03-09/why-is-us-hedge-fund-manager-treated-like-a-rock-star-in-china-101219223.html)
- [Wallstreetcn: Howard Marks at Jianmian](https://wallstreetcn.com/articles/3525909)
- [YouTube: Max Tegmark \u2014 Life 3.0 at Jianmian](https://www.youtube.com/watch?v=m-dltdR8908)

### Kind Funnel \u2014 Youth Cloud
- [Bilibili: Youth Cloud Video (442K views)](https://www.bilibili.com/video/BV1hG411A7E4/)

### Characterized Channel
- [Douyin: Viral Clip (200M views)](https://www.douyin.com/jingxuan?modal_id=7251937638402379069)

### Go-Viral Research \u2014 Infectious Generosity
- [Beijing News: Book Feature](https://m.bjnews.com.cn/detail/1771156910169043.html)

### Go-Global Studies \u2014 Luanbooks Podcast
- [Xiaoyuzhou FM: ByteDance Globalization (112 min)](https://www.xiaoyuzhoufm.com/episode/698f0fda66e2c303775a7903)

### Solo Accelerator \u2014 Honghub
- [WeChat: Opening Day 10-Hour Podcast](https://mp.weixin.qq.com/s/erl4pfl7zU8FDG93C2G43A)
- [Sohu: Honghub Overview](https://www.sohu.com/a/934234695_121893989)
- [Substack: Honghub Opening Declaration](https://east8.substack.com/p/honghub)

### Creator Ramp \u2014 US Research
- [Feishu: Link-in-Bio Research Wiki](https://my.feishu.cn/wiki/BH3dw5SvGiAkaOkmAdBctWLNn2b)

---

## EXTERNAL SOURCES \u2014 Detailed Content from Links

### SOURCE: Personalized LLM \u2014 "Niao Niao Fen Niao" (\u9E1F\u9E1F\u5206\u9E1F)
Yi Peng co-initiated Qwen's "Personalized LLM" direction at Alibaba, leading to the first product combining personalized LLM + TTS + hardware integration. On April 4, 2023, comedian Niao Niao unveiled an AI persona integrated into Alibaba's Tmall Genie smart speaker. The AI mimics his "speech patterns, vocal characteristics, and comedic style," functioning as a digital proxy capable of multi-turn conversations. Collaboration between Tmall Genie team and DAMO Academy; trained over 15 days. Alibaba stated "personalized large language models constitute an important exploration direction." Meanwhile, Baidu released models one month earlier but CEO's GTM speech was a disaster in the stock market \u2014 they lacked real-time vivid use cases. Market impact: Hengxuan Tech and Fenda Tech hit daily limit-up; Allwinner surged 16%; audio stocks gained 3-7%; drew billions of RMB in stock inflows for Alibaba. "Niao Niao" served as the advance scout for Alibaba's full large model launch. Timeline: Apr 4 prototype demo \u2192 Apr 11 Alibaba Cloud Summit official Qwen unveiling \u2192 Apr 18 industry-specific models. Curated 4GB+ post-training data with multiple rounds of experiments to test optimal timing for personalized/characterized abilities. Created 200K+ SFT datasets via annotation and synthesis. Adopted across voice assistants, smart hardware, and NPCs across Alibaba.

### SOURCE: CValues-Comparison Dataset (Toxic Alignment)
Yi Peng originated the CValues-Comparison dataset, a top-ranked Chinese value alignment dataset for LLM safety. The project used an "Induction + Instruction" expert annotation methodology to improve cross-domain safety accuracy by 40%. Full name: CValues-Comparison \u4E2D\u6587\u5927\u6A21\u578B\u4EF7\u503C\u89C2\u6BD4\u8F83\u6570\u636E\u96C6. 145K+ value comparison samples with structured triplets (prompts, positive responses, negative responses). 20,927 downloads on ModelScope (top-ranked Chinese value alignment dataset). Paper: "CVALUES: Measuring the Values of Chinese LLMs from Safety to Responsibility" (arXiv:2307.09705). Response categories: refusal with positive suggestions, refusal-focused, and risky responses. Applications: SFT for safety, reward model training/evaluation, automated safety assessment via MCQ construction. Format: JSONL with five fields (prompt, pos_resp, neg_resp, pos_type, neg_type). License: Apache 2.0. Creator: Tongyi Lab. Expert-in-the-loop approach: domain experts designed adversarial prompts (induction), then provided instructional corrections.

### SOURCE: Alibaba Cloud Drive Launch (Code Splash)
Yi Peng led the growth strategy for Alibaba Cloud Drive's public beta. He owned the only budget for the team \u2014 they had no marketing or growth budget, and Yi Peng was the only supporting partner with resources. He helped set up a timeline to amplify potential users' hunger and multiply dissatisfaction toward existing players. Public beta began March 22, 2021. Defining feature: unlimited upload/download speeds regardless of premium or free tier. Within one day: #1 on both Xiaomi and Apple app store charts. By March 24: #1 in productivity categories; downloads exceeded combined totals of five competing cloud storage products. Growth entirely organic: no paid app store keyword advertising. Promotional codes offering 500GB circulated through Douban and Xiaohongshu. Strategy: shifted 80% budget from traditional media buying to product-user framework. One year later, Yi Peng suggested setting storage capacity 4x larger than Baidu Drive (the largest), giving freemium users confidence in long-term development. Result: very high take rate from freemium users, ARPU several times higher than existing competitors. 2.7M new users, CAC < \xA50.7, 100K paid members + 400K subscribers in 10-14 days.

### SOURCE: Cloud PC & Qwen Launch (Sharpen GTM)
Yi Peng managed GTM strategy for products that shipped late but still beat rivals to trending #1 \u2014 proving that "when product ships late, sharpen the GTM knife \u2014 turn the delay into anticipation energy." Cloud PC: launched to #1 trending on Douyin and Weibo; single tech event + customer endorsement drove 40% new instance growth. Bilibili video by \u7535\u4E38\u79D1\u6280AK: "\u8DD1\u5206\u4E16\u754C\u7B2C\u4E00\u7684\u7535\u8111 \u7ADF\u7136\u662F\u4E00\u53F0\u7B14\u8BB0\u672C" (657K views). Qwen launch: managed release cadence to achieve post-delay momentum. The "Niao Niao Fen Niao" AI comedian served as the advance scout for the full model unveiling. Strategy coordinated across social media, press, and product demo events. Focus on creating concentrated moments of impact rather than sustained campaigns.

### SOURCE: Ray Dalio at "Jianmian" (Top-Down Pitch)
Yi Peng founded the "Jianmian" (\u89C1\u9762) conference series at Wallstreetcn \u2014 a new spoken format combining intellectual prestige with commercial scale. Major gala event in Shanghai: the debut of the theater financial talk show. Dalio unveiled the unpublished part of his book (economics and investing sections \u2014 still unreleased seven years later). Under Yi Peng's request, at the Mercedes-Benz Arena in Shanghai, Dalio felt the venue was a great concert studio and was excited to share these principles globally for the first time. "Took to the stage like a rock star" (South China Morning Post). Bridgewater manages ~US$160B. Dalio's 40-year China connection: first visited 1984 invited by CITIC; in 1989 donated to support 7-member team designing China's stock market (including Wang Boming). Event kicked off by a documentary produced by Yi Peng \u2014 5 minutes highlighting Dalio's family's story with a Chinese friend. Chinese "Principles" had just hit bookstores, creating massive buzz among bankers and finance professionals.

### SOURCE: Howard Marks at "Jianmian" (Top-Down Pitch)
May 8, 2019, Shanghai, CEIBS. 700+ investors. Co-Chairman of Oaktree Capital, "Wall Street's most respected opinion leader." Predicted 2000 tech crash and 2008 financial crisis through his "Investment Memos." Discussed cycle mastery and his book "Cycles." Core insight: "Most positive developments eventually become overdeveloped, then self-correct." Two critical tasks: (1) asset selection, (2) cycle positioning. Bull market progression: improving fundamentals \u2192 rising profits \u2192 selective positive media \u2192 FOMO. Four prominent Chinese panelists: Chen Guangming (Ruiyuan Fund), Li Xunlei (Zhongtai Securities Chief Economist), Chen Jieping (CEIBS Professor), Song Lianjing (Taihejinghe Capital).

### SOURCE: Max Tegmark at "Jianmian" (Top-Down Pitch)
Event: "\u89C1\u9762 X \u751F\u547D3.0 \u2014 \u6D1E\u6089\u672A\u6765\u7684\u5168\u666F\u89C6\u89D2" (Jianmian \xD7 Life 3.0). Even after Yi Peng had left Wallstreetcn, he still volunteered to invite panelists and set up the agenda and stage effects. Max Tegmark: MIT professor, AI researcher, author of "Life 3.0: Being Human in the Age of Artificial Intelligence." Topic: "How to get empowered not overpowered, by AI?" Co-panelists: Hao Jingfang (\u90DD\u666F\u82B3, Hugo Award-winning sci-fi author), Wang Huai (\u738B\u6DEE, Linear Capital founder), Yan Yan (\u960E\u7131, SAIF Partners founding managing partner), Wu Chen (\u5434\u6668, Economist Business Review editor-in-chief). Jointly debated the bright and dark sides of AI and human society.

### SOURCE: Youth Cloud \u5C11\u5E74\u4E91\u8BA1\u5212 (Kind Funnel)
Yi Peng created "Youth Cloud" (\u5C11\u5E74\u4E91\u8BA1\u5212), Alibaba Group's largest tech public-interest brand. In the beginning, Yi Peng sketched out three slides. The Alibaba Group CEO, Daniel Zhang, accepted the original idea during a senior meeting. The first slide featured a historic photo of President Deng Xiaoping standing behind a primary school student with an outdated computer \u2014 the famous "\u8BA1\u7B97\u673A\u5E94\u8BE5\u4ECE\u5A03\u5A03\u6293\u8D77" (Computer education should start from childhood) moment. Grew from 0 to 200K campus users. Philosophy: "kind funnel" \u2014 social good as a growth lever for commercial adoption, converting education clients into the B-side ecosystem. CCF & UNESCO awarded it Best AI/Edu sustainable project. Bilibili video by \u6781\u5BA2\u6E7EGeekerwan (5.12M followers), 442K views: "\u6211\u7ED9\u4E61\u6751\u5C0F\u5B66\u751F\u4E0A\u4E86\u4E00\u5802AI\u8BFE\uFF01" \u2014 teaching rural children computer skills using cloud infrastructure.

### SOURCE: "Infectious Generosity" Translation (Go-Viral Research)
Book: "Infectious Generosity" \u2192 Chinese title \u300A\u6177\u6168\u300B by Chris Anderson (TED Global Chairman). Translator: Yi Peng. Publisher: China CITIC Press Group. Release: January 2026. When Yi Peng founded the Jianmian talk show in 2018, he imitated and imported the TED talk show's standard of process \u2014 he wanted to show respect to Chris Anderson and the most successful conference team. This translation also connects him with more categories of creators worldwide. Beijing News feature, Feb 15, 2026: "\u5584\u610F'\u5237\u5C4F'\u7684\u80CC\u540E\uFF1A\u6177\u6168\u884C\u4E3A\u662F\u5982\u4F55'\u4F20\u67D3'\u7684\uFF1F" Core thesis: generosity as the ultimate idea worth spreading \u2014 capable of creating ripple effects that transform society. Key themes: generosity as biological instinct needing reinforcement, internet's dual potential for kindness or toxicity, AI inheriting biases from training data, individual compassion triggering widespread impact.

### SOURCE: Luanbooks Podcast (Go-Global Studies)
Yi Peng co-hosts an Acquired-style deep dive series on Luanbooks (\u4E71\u7FFB\u4E66), a top Chinese tech and business podcast (Nov 2025 \u2013 present). Episode: "\u88AB\u9057\u5FD8\u7684\u5168\u7403\u5316\uFF1A\u5934\u6761\u6A21\u5F0F\u5728\u5370\u5EA6\u7F8E\u56FD\u65E5\u672C | \u5B57\u8282\u8DF3\u52A8 \u7B2C4\u96C6" (112 min). Examines ByteDance's 2017-2020 international expansion \u2014 the "globalization triple defeat." Helo (India): text-based social platform achieving rapid growth, second only to TikTok, but failed due to geopolitics and insufficient internal momentum. TopBuzz (US) and BuzzVideo (Japan) also covered. ByteDance's 2017 overseas framework: 150M DAU across 14 countries. India's Jio wireless revolution creating sudden user growth. Key insight: successful globalization requires understanding global resource combinations and timing, not just replicating domestic models. Text-based social struggled internationally vs video. Team integration challenges between Chinese HQ and local offices.

### SOURCE: Honghub \u9E3F\u9E44\u6C47 Opening (Solo Accelerator)
Yi Peng co-initiated Honghub (\u9E3F\u9E44\u6C47), China's first OPC (one-person company) acceleration incubator. He initiated the notion of the community and the RWA standard for solo founders application. Yi Peng doesn't have equity or a full-time position \u2014 he is an evangelist and warm-hearted core member. This practice gained him in-depth demand from AI builders, especially undergraduates and young engineers. Also found connections with Singapore and the Middle East. Hangzhou, 1,200 sqm. Founded by Zou Ling (\u90B9\u51CC, 13yr VC veteran). Launched Sep 11, 2025. $50K startup capital per project, no equity required. 500+ applications, 10+ projects in residence. CCTV reported on how solo founders generate income, trending topic on Weibo multiple times. Jan 2026: released OPC-OS for 30 projects. Yi Peng organized the opening-day 10-hour podcast marathon with 200+ attendees. Four sessions: AI+Emotion (host: \u77E5\u884C\u5C0F\u9152\u9986), Voice+AI (host: \u4E09\u4E94\u73AF/\u534A\u62FF\u94C1), AI+Creativity (host: \u4E95\u6237\u7AEF\u4F1A\u8BAE), AI+Finance (host: \u5899\u88C2\u575B). Key insights: "AI shrank one team from 20+ to 5 people, dev cycles cut 50%." "Good AI should proactively bring complete solutions to users." "In AI companion market, it's an IP war not an algorithm war." Philosophy: Personal insight \xD7 AI synergy leverage = Enterprise value. "\u5929\u4EBA\u673A\u5408\u4E00" (heaven-human-machine integration).

### SOURCE: US Creator Economy Interviews \u2014 Link-in-Bio & Social Network Research
Yi Peng conducted 100+ in-depth interviews in the US for creator economy / link-in-bio product research. Key interview subjects and findings:

**Nick Mersh (Songlink co-founder):** Songlink was one of the earliest bio-link products, born at a hackathon. Nick drove growth via hundreds of daily automated DMs to artists, pitching free smart links. Built API partnerships with SoundCloud, YouTube. Monetized with "Pretty Links" ($2.99 custom URLs like song.link/SnoopDogg), revenue exceeded $100K. Evolved into micro-website for artists (merch, tickets, analytics). Undercut Linkfire. Reached 1M users in first year. Expanded to podcasters \u2014 podcast creators had ~40% higher conversion than music artists due to longer listener time. Bootstrapped, no funding. Linktree acquired Songlink in 2021 (full cash exit). Nick's current insight: link aggregators are now saturated, artists want to return to individual links because cluttered Linktree pages drive lower click-through. The next solution needs to feel "present" \u2014 capturing the creator's current moment. AI could aggregate community messages and assets into a net-new experience. Nick is building an AI co-founder LLM trained on project knowledge.

**Charente Carr (YouTube creator, 100K\u2192450K in 2024):** Multi-platform creator across YouTube, TikTok, Instagram, Snapchat, Clapper, Fanbase. Runs 4+ businesses solo. Stopped using Linktree, switched to Beacons AI ($30/month) which provides analytics, email sequences, newsletters, media calculator, media kit, store, memberships, courses, booking, W-9 info. Beacons staff personally onboard creators. Uses Beeper app to aggregate all IMs (LinkedIn, WhatsApp, Instagram, Facebook, iMessage) in one place \u2014 "game changer." Biggest unmet need: automated alert when engagement rate drops below threshold. Brands require ~4% engagement rate but no tool helps creators track this across platforms. Manages all platform notifications manually. Runs two phones (personal + business). No assistant \u2014 "me and AI."

**Case Kenny (Instagram 1M+, Apple Top-20 mindset podcast):** Built following through Instagram mindset story cards (golden quotes). Uses Hoo.bee for link-in-bio \u2014 chose it purely for design and load speed. Lists phone number publicly for fan messages. #1 fan request: "Which episode covers this issue?" Tried chatbots but abandoned \u2014 couldn't get the voice right. Wants AI "assistant" (not imitating his voice) that scans all content and retrieves relevant episodes/chapters. Prefers pointing fans to content rather than direct answers \u2014 drives book sales, podcast subscriptions, phone number collection. Sees it as marketing funnel. Cautious about ManyChat due to Instagram platform risk (shadow banning). Only reaches ~5% of 1M followers on Instagram organically; diversifies to newsletter/SMS/broadcast channel to reach ~40%.

**Rosie Nguyen / Jasmine Girl (Fanhouse founder, 1.2M followers):** Co-founded Fanhouse (a16z-backed), subscription platform for creators. Hard truth: 90% of Fanhouse creators were women (sexy content) \u2014 only two verticals converted to paid: sexy women and podcasters. Generated ~$10M annual revenue (10% take rate) but VCs didn't see billion-dollar trajectory; sold to Passes in 2023. Short-form (TikTok) follower worth ~1/10 of Instagram follower. Creator shelf life on TikTok: 2-3 years vs. 7 years on YouTube. Brand deals have dried up significantly. Key insight: "You can't make the creators pay. You have to make the fans pay." DMs and personalized one-off content drove more revenue than subscriptions. Text/knowledge-based creators (Twitter, newsletters) are underserved but have devoted audiences with longer shelf life. Beacons struggled with subscription revenue because creators won't pay for tools.

**Additional US In-Depth Interview Subjects (selected from 100+):**
- Adam Sachs \u2014 SVP managing podcast content at SXM (SiriusXM), President of COCO TEAM
- Erika Velazquez \u2014 VP of Brand at Morning Brew
- Joy Cho \u2014 one of Pinterest's most famous accounts, 15M followers, named in Time's 30 Most Influential People on the Internet
- Amelia Coomber \u2014 Chief Data Analyst & CMO at Podscribe (podcast attribution & measurement platform)
- Adeel \u2014 CEO and on-camera host of Coolkicks YouTube Channel (largest sneaker brand in the US), 4.4M+ followers across Instagram and Snapchat
- Morgan Lavoie \u2014 Managing Editor & COO of MoneyNews Network (NYC-based podcast network)
- Alexis Gay \u2014 full-time standup comedian who came from tech, former Director of Creators at Patreon
- Paul Riismandel \u2014 President of Signal Hill, 11-year audio market researcher, former Stitcher executive; Signal's quarterly reports and annual Audio Landscape are among the industry's most authoritative market analyses
- Tom Webster \u2014 Partner at Sound Profitable; 25 years of experience, architect of three of the most authoritative audio market data research frameworks in the US
- Megan Lazovick \u2014 VP at Edison Research (leading audio/media research firm)
- Christy Mirabal \u2014 President of The Podcast Academy (TPA)
- Lindsay Graham \u2014 legendary history/true crime podcast host`;
var KNOWLEDGE_BASE_FULL = `# YI PENG \u2014 Extended Knowledge Base

## META
- Name: Yi Peng (\u8863\u9E4F)
- Contact: +1 603-219-8020 \xB7 +86 186-1009-9064 \xB7 aiepeng@qq.com
- Tagline: Story \xB7 Spec \xB7 Syntax
- Current status: Open to opportunities \u2014 AI product, growth, content strategy

---

## ROLE: MYZY.AI
- Company: MYZY.AI (\u6C90\u8A00\u667A\u8BED)
- Title: Partner & Board Member
- Dates: Mar 2024 \u2013 Jul 2025
- Focus: Data curation, model capacity, US entry-strategy
- Funding: Hundreds of millions RMB from Gaorong, Monolith, Lanchi, and others

### BULLET: Creator Ramp
- Unlocked long-form and link-in-bio as target markets for US expansion
- Ran 3-month field research with 100+ creators and industry professionals in the US
- Analyzed video, newsletter, audio, and bio markets and ecosystems
- Designed seed-user MVPs tested in SF, LA, and Chicago
- Identified Creator Ramp as a key growth lever \u2014 creators in long-form audio/video as primary adoption vector

### BULLET: Industry Pros
- Aligned with top creator academy (e.g., Podcast Academy) and leading survey firms
- Built 200+ industry connections through events and direct outreach
- Leveraged relationships for market intelligence on the US creator economy

### BULLET: Seed MVP
- Ran quantitative tests on techpros & teens across SF, LA, and Chicago
- Designed unique testing methods to validate product-market fit
- Focused on tech professionals and young demographics

### BULLET: Go-Viral Seeds
- 3-persona influencer cycle (host / hand-tracker / female creator) on an always-on wearable agent
- Each persona paired with a distinct failure mode to probe (overconfident self-narration / over-detailed self-tracking / gendered emotional masking)
- Anchor: 18:42 long-form review **published on Bilibili & Douyin**
- **Plays crossed 2M+**, with thousands of substantive consumer reviews
- Pulled a wave of beta-tester signups \u2014 first organic PMF dataset for the project (Jun 2026)

### BULLET: Dense Context
- Processed 1M+ hours of video and audio content
- Curated 200K sources, maintained 50K chunks/indices \u2014 ChatPods' daily workload
- Processed 1B+ daily tokens with cost-quality balance
- Ran SOTA model evaluations for different scales
- Improved TTS with 1M+ hours conversational audio; managed 100+ annotators

### BULLET: Multimodal Sense
- Full agentic pipeline: RSS / ASR / LLM / RAG / TTS / Terminal / Virtual Desktop
- Designed Relocate/Reformat/Recommend core AI capabilities
- Created end-to-end RSS/ASR/LLM/RAG/TTS/Agent workflows
- Optimized model-training pipelines for content understanding

### BULLET: Integrated Works
- Unified interface across product, ops, and content via Cursor, MCP, Claude Code
- Custom MCP + Cursor Workflow integrating crawler/sql/redis/search + cursor
- Enabled agentic demos, content generation, trend ops, user testing
- Collapsed multiple tools into single IDE-like interface for entire team

### BULLET: Go Wearable
- 12h Silent Ramp before the agent speaks \u2014 covers a full waking cycle (work / exercise / social / eating) to build an initial portrait
- First-Speak Skill Cards on Day 2 \u2014 Agent's first proactive interaction; user picks which Skills to enable
- D3\u20134 personal Benchmark replaces generic advice with relative-to-your-baseline reads
- D5 multi-Skill stacking surfaces attitude shifts (non-numeric signals get high weight)
- Tap-Swipe interaction (\u8DF3\u8FC7 / \u53CD\u9988 / \u91C7\u7EB3) writes into a two-layer Memory \u2014 Skill Memory (local) + User Memory (cross-Skill portrait)
- Zero-Skill self-evolving harness \u2014 Agent builds its own tools per user; experience deepens with wear-time

### AI Search & Recommendation (MYZY.AI)
- Initiated chunkenization strategy for podcast and mid-length video content understanding & discovery
- Optimized cold-start setup + semantic retrieval against sparse user behaviors
- Improved search/recommendation signals for long-form content indexing

### BULLET: Personalized LLM
- At Alibaba Group Intelligent Connectivity (Dec 2022 \u2013 Jan 2024)
- Co-initiated Qwen "Personalized LLM" for voice assistants, smart hardware, NPCs
- Launched "Niao Niao Fen Niao" (\u9E1F\u9E1F\u5206\u9E1F) \u2014 on-device AI comedian
- First personalized LLM + TTS + hardware integration; doubled interaction frequency/duration
- Drew billions RMB stock market inflows
- Curated 4GB high-quality post-training data, 200K+ SFT datasets

### BULLET: Toxic Alignment
- Created "100 Bottles of Poison" (\u7ED9AI\u7684100\u74F6\u6BD2\u836F) \u2014 150K-sample open dataset
- "Induction + Instruction" expert annotation methodology
- Improved cross-domain safety accuracy by 40%
- Top-ranked Chinese value alignment dataset, 20K+ downloads on ModelScope

### BULLET: Human Taste
- At Alibaba: enabled 14B Qwen to achieve CEFR English leveling
- Selected 4GB "speak like a human" English corpus; Agents constructed 200K+ CPT data
- Grammarly testing showed parity with GPT-4
- At Wallstreetcn: built 1.5\u20132M DAU global financial newsfeed with 200K RSS sources

### BULLET: Cost-Performance
- Orchestrated 15B+ daily tokens across fast-moving SOTA models
- Managed cost-quality balance at scale; evaluated all major model sizes and vendors
- Dynamic allocation as new models emerged (GPT-4, Claude, Qwen, etc.)

---

## ROLE: Alibaba Group \u2014 Intelligent Connectivity
- Title: AIGC Product Lead, Dec 2022 \u2013 Jan 2024
- 10-person product/eng/algo team; Strategic advisor to BG President
### DETAIL: Full Role
- Built 10-person team from scratch; co-initiated Qwen Personalized LLM
- Launched "Niao Niao Fen Niao": LLM+TTS+hardware, doubled interaction, billions RMB stock inflows
- 4GB post-training data, 200K+ SFT datasets; 14B model CEFR English leveling
- "100 Bottles of Poison" safety dataset; 40% cross-domain improvement
- Strategic assistant to BG President; engaged 30+ venture firms

---

## ROLE: Alibaba Cloud
- Title: Head of Comm & Social Growth, May 2020 \u2013 Nov 2022
- 10+ new biz at 0-1 stage, \xA510M+ annual budget
### BULLET: Code Splash
- 2021: beta cloud drive went #1 on App Store
- 2.7M new users; CAC < \xA50.7 (short video + invitation code)
- 100K paid members + 400K subscribers in 10-14 days
- Strategy: shifted 80% budget to product-user framework

### BULLET: Sharpen GTM
- Cloud PC launched to #1 trending despite shipping late; 40% new instance growth
- Qwen launch: post-delay momentum, beat rivals (#1 trending)

### BULLET: Top-Down Pitch
- At Wallstreetcn: Founded "Jianmian" conference with Ray Dalio, Howard Marks, Max Tegmark
- Creator network + native advertising; ~\xA520M revenue + 5x ad growth; 100+ KOLs with publications, podcasts, subscriptions, and online courses

### BULLET: Kind Funnel
- Won Best AI/Edu sustainable project (CCF & UNESCO)
- "Youth Cloud" \u2014 Alibaba's largest tech public-interest brand; 0 to 200K campus users

### BULLET: Characterized Channel
- Voice actor became Douyin shorts star; 2.5M followers; 200M views viral clip
- Built owned-media around characterized personality + Tmall Genie AIoT

### DETAIL: Full Role
- 10+ BU communication; \xA510M+ budget; 2.5M+ social followers across Rednote/Douyin/Bilibili
- Shifted 80% budget to product-user framework ("experience exceeds expectations = word-of-mouth \xD7 growth")
- Cloud Drive: 2.7M users, #1, CAC <\xA50.7, 100K+400K subscribers in 10 days
- Cloud PC: trending #1, single tech event + customer endorsement drove 40% new instances; Youth Cloud: CCF&UNESCO, 200K edu clients
- 200M people reached via viral short video content
- As assistant to Alibaba Tech PR GM: built key message/knowledge systems covering cloud/AI market evolution and structure; managed complex technical & public opinion crises

---

## ROLE: FinxOS
- Founder & CEO, Sep 2018 \u2013 Apr 2020
### DETAIL: Full Role
- Solved digital transformation challenges in equity & economic research: data fragmentation, visual interaction limitations, compliance requirements
- "BoltChart" financial viz mini-program + deep research editor; 20+ top analytic team as seed users
- \xA510M angel (Fusion Fund); shut down on TAM misfit

---

## ROLE: Wallstreetcn.com
- "Mobile Bloomberg for 100mn Chinese Investors"; VP & Board Member, Apr 2015 \u2013 Sep 2018
### DETAIL: Full Role
- 1.5\u20132M DAU newsfeed; Top 10 newsfeed over 10 overseas appstore; 30% non-Chinese traffic
- 30+ person team; newsfeed to community/tools/institutional services
- "Jianmian" conference: Ray Dalio, Howard Marks, Max Tegmark; premium brand sponsorships + creator monetization + native advertising model
- Built connections with PBOC (People's Bank of China), CSRC (China Securities Regulatory Commission), CAC (Cyberspace Administration); served as regulatory blue paper/research consultant multiple times
- Revenue \xA50 \u2192 \xA5100M; 25%+ revenue from managed teams
- Backed by ByteDance, Haitong, CMC Capital

---

## ROLE: 21st Century Business Herald
- "Once China's WSJ"; Reporter \u2192 News Director, Mar 2009 \u2013 Apr 2015
### DETAIL: Full Role
- 30+ journalists across US/EU/China; front page & investigative desks
- Led mobile app + CMS digital transformation
- Awards: Tencent Media (2014), Southern Weekend Tribute (2012), Public Interest (2013)

---

## EDUCATION
### Sichuan International Studies University
- BA International Journalism 2009; Top 30/6,000 thesis; IELTS 7.0 sophomore year
### Peking University NSD
- Caijing Economics Fellowship 2013; 1 of 10 annual fellows; 3-month full-time economics

---

## SIDE HUSTLES
### BULLET: Human RSI
- Sketching the **harness/interface** for the 1st Zero-Skill wearable AI agent (Jun 2026)
- Anchor review published on **Bilibili & Douyin** \u2014 plays crossed **2M+**, thousands of real consumer comments
- Anchor video: [Bilibili review](https://www.bilibili.com/video/BV1vHVz6BEFE/)
### BULLET: Go-Viral Research
- Translated Chris Anderson's "Infectious Generosity" into Chinese (2025)
### BULLET: Go-Global Studies
- Co-hosted Acquired-style deep dive in top tech podcast (Luanbooks, Nov 2025\u2013present)
### BULLET: C9 Hackathon
- Coordinated product judges for nationwide AI hackathon (ModelScope/Alibaba)
### BULLET: Solo Accelerator
- Co-initiated first one-person company community in China (Honghub); 300 AI developer applications
### BULLET: AI Messaging
- Consultant for Qwen (Alibaba's frontier LLM) App & Glasses product marketing

---

## CROSS-CUTTING THEMES
### Journalism \u2192 Product \u2192 AI
Career: journalist (6yr) \u2192 financial media product exec (3yr) \u2192 fintech founder (1.5yr) \u2192 Alibaba AI/Cloud (3.5yr) \u2192 AI startup partner (1.5yr). Journalism drives deep user understanding and narrative-driven positioning.
### Dense Start > Cold Start
Growth philosophy: prove a product works for specific people, fast, with minimal spend. Examples: Cloud Drive (#1, CAC <\xA50.7), Youth Cloud (0\u2192200K via education), Jianmian (world-class speakers \u2192 native ad revenue).
### Story \xB7 Spec \xB7 Syntax
Working framework: Story (user insight), Spec (product architecture), Syntax (implementation \u2014 code, pipelines, tooling). Bridges PM, engineer, and storyteller.

## PERSONA \u2014 Who Yi Peng Is Outside Work
### Five Things That Can Be Done in a Lifetime
1. Watch a Steph Curry game
2. Go to theater and film festival
3. Hand-dripping and brewing coffee, roasting various beans
4. Eating spicy cuisine
5. Reading non-fictions

### Personality & Style
- MBTI: ENFJ (reformer, helper); occasionally tests as INTJ \u2014 slight variance in axis
- Lifetime host teams: Golden State Warriors; BVB09 (Borussia Dortmund)
- Hobbies: basketball, tennis, swimming, hiking, driving, cooking, surfing, guitar, sneakers, meditation, coffee
- Working style: Scrum, OKR, and Situational Leadership
- Self-awareness: sometimes overthinking; pays attention to priority, moderating conflict, and critical thinking. Avoids micromanagement. Struggles shifting from editor mode to founder mode.
- "I've always been the highest risk coordinator, so I tend to reverse the thinking."
- A little bit of radical truthfulness. Sometimes bends expressions, but most of the time tender.

### Mind Anchors
- "Principles" by Ray Dalio
- "Poor Charlie's Almanack" (\u7A77\u5B9D\u5178) by Charlie Munger
- "The Lessons of History" (\u5386\u53F2\u7684\u8BAD\u8BEB) by Will Durant
- Han Shan (\u5BD2\u5C71) in legend and cultural symbols \u2014 once stayed in the East Asia Library at UC Berkeley for two days, researching Gary Snyder and how he met Han Shan, translated his work, and Han Shan's almost-a-century life in a cave that influenced American literature and the Beat Generation
- "The Platform Sutra of the Sixth Patriarch" (\u516D\u7956\u575B\u7ECF)

### Blended Blood
Blended from grandparents born in four different provinces: Guizhou, Sichuan, Chongqing, and Shandong. Family name Yi (\u8863) is extremely rare and originated from Shandong.

---

## LINKS \u2014 Works, Press & Public Content
When answering questions related to these topics, ALWAYS include the relevant link(s) as clickable markdown links.

### Personalized LLM \u2014 "Niao Niao Fen Niao"
- [QQ News: LLM Technology in Smart Speakers](https://news.qq.com/rain/a/20230406A024FE00)
- [Sohu: Alibaba Large Model Launch](https://www.sohu.com/a/663101444_130887)

### Toxic Alignment \u2014 CValues Dataset
- [ModelScope: CValues-Comparison Dataset (20K+ downloads)](https://modelscope.cn/datasets/iic/CValues-Comparison)

### Code Splash \u2014 Alibaba Cloud Drive
- [Sina Finance: Cloud Drive #1 Productivity App](https://finance.sina.cn/tech/2021-03-24/detail-ikknscsk0832987.d.html)

### Sharpen GTM \u2014 Cloud PC & Qwen
- [Bilibili: Cloud PC Benchmark Video (657K views)](https://www.bilibili.com/video/BV12d4y1c7zG/)
- [Sohu: Qwen Large Model Launch](https://www.sohu.com/a/663101444_130887)

### Top-Down Pitch \u2014 Jianmian Conference
- [YouTube: Ray Dalio at Jianmian](https://youtu.be/gFlCV5wL5e8?si=e_bVAoKf1JqMS7Ay)
- [SCMP: Ray Dalio "Rock Star" in China](https://www.scmp.com/news/china/economy/article/2135415/us-billionaire-investor-treated-rock-star-china-clue-its-not)
- [Caixin: Why Dalio Is a Rock Star in China](https://www.caixinglobal.com/2018-03-09/why-is-us-hedge-fund-manager-treated-like-a-rock-star-in-china-101219223.html)
- [Wallstreetcn: Howard Marks at Jianmian](https://wallstreetcn.com/articles/3525909)
- [YouTube: Max Tegmark \u2014 Life 3.0 at Jianmian](https://www.youtube.com/watch?v=m-dltdR8908)

### Kind Funnel \u2014 Youth Cloud
- [Bilibili: Youth Cloud Video (442K views)](https://www.bilibili.com/video/BV1hG411A7E4/)

### Characterized Channel
- [Douyin: Viral Clip (200M views)](https://www.douyin.com/jingxuan?modal_id=7251937638402379069)

### Go-Viral Research \u2014 Infectious Generosity
- [Beijing News: Book Feature](https://m.bjnews.com.cn/detail/1771156910169043.html)

### Go-Global Studies \u2014 Luanbooks Podcast
- [Xiaoyuzhou FM: ByteDance Globalization (112 min)](https://www.xiaoyuzhoufm.com/episode/698f0fda66e2c303775a7903)

### Solo Accelerator \u2014 Honghub
- [WeChat: Opening Day 10-Hour Podcast](https://mp.weixin.qq.com/s/erl4pfl7zU8FDG93C2G43A)
- [Sohu: Honghub Overview](https://www.sohu.com/a/934234695_121893989)
- [Substack: Honghub Opening Declaration](https://east8.substack.com/p/honghub)

### Creator Ramp \u2014 US Research
- [Feishu: Link-in-Bio Research Wiki](https://my.feishu.cn/wiki/BH3dw5SvGiAkaOkmAdBctWLNn2b)

### Wearable Agent \u2014 Yunjue (\u4E91\u73A6), Jun 2026
- [Bilibili: Chaping Hardware Dept review (2M+ views)](https://www.bilibili.com/video/BV1vHVz6BEFE/) \u2014 \u5DEE\u8BC4\u786C\u4EF6\u90E8\u300A\u6211\u4E3B\u52A8\u8D70\u8FDB\u695A\u95E8\u7684\u4E16\u754C\u751F\u6D3B\u4E867\u5929\u300B

---

## EXTERNAL SOURCES \u2014 Detailed Content from Links

### SOURCE: Personalized LLM \u2014 "Niao Niao Fen Niao" (\u9E1F\u9E1F\u5206\u9E1F)
Yi Peng co-initiated Qwen's "Personalized LLM" direction at Alibaba, leading to the first product combining personalized LLM + TTS + hardware integration. On April 4, 2023, comedian Niao Niao unveiled an AI persona integrated into Alibaba's Tmall Genie smart speaker. The AI mimics his "speech patterns, vocal characteristics, and comedic style," functioning as a digital proxy capable of multi-turn conversations. Collaboration between Tmall Genie team and DAMO Academy; trained over 15 days. Alibaba stated "personalized large language models constitute an important exploration direction." Meanwhile, Baidu released models one month earlier but CEO's GTM speech was a disaster in the stock market \u2014 they lacked real-time vivid use cases. Market impact: Hengxuan Tech and Fenda Tech hit daily limit-up; Allwinner surged 16%; audio stocks gained 3-7%; drew billions of RMB in stock inflows for Alibaba. "Niao Niao" served as the advance scout for Alibaba's full large model launch. Timeline: Apr 4 prototype demo \u2192 Apr 11 Alibaba Cloud Summit official Qwen unveiling \u2192 Apr 18 industry-specific models. Curated 4GB+ post-training data with multiple rounds of experiments to test optimal timing for personalized/characterized abilities. Created 200K+ SFT datasets via annotation and synthesis. Adopted across voice assistants, smart hardware, and NPCs across Alibaba.

### SOURCE: CValues-Comparison Dataset (Toxic Alignment)
Yi Peng originated the CValues-Comparison dataset, a top-ranked Chinese value alignment dataset for LLM safety. The project used an "Induction + Instruction" expert annotation methodology to improve cross-domain safety accuracy by 40%. Full name: CValues-Comparison \u4E2D\u6587\u5927\u6A21\u578B\u4EF7\u503C\u89C2\u6BD4\u8F83\u6570\u636E\u96C6. 145K+ value comparison samples with structured triplets (prompts, positive responses, negative responses). 20,927 downloads on ModelScope (top-ranked Chinese value alignment dataset). Paper: "CVALUES: Measuring the Values of Chinese LLMs from Safety to Responsibility" (arXiv:2307.09705). Response categories: refusal with positive suggestions, refusal-focused, and risky responses. Applications: SFT for safety, reward model training/evaluation, automated safety assessment via MCQ construction. Format: JSONL with five fields (prompt, pos_resp, neg_resp, pos_type, neg_type). License: Apache 2.0. Creator: Tongyi Lab. Expert-in-the-loop approach: domain experts designed adversarial prompts (induction), then provided instructional corrections.

### SOURCE: Alibaba Cloud Drive Launch (Code Splash)
Yi Peng led the growth strategy for Alibaba Cloud Drive's public beta. He owned the only budget for the team \u2014 they had no marketing or growth budget, and Yi Peng was the only supporting partner with resources. He helped set up a timeline to amplify potential users' hunger and multiply dissatisfaction toward existing players. Public beta began March 22, 2021. Defining feature: unlimited upload/download speeds regardless of premium or free tier. Within one day: #1 on both Xiaomi and Apple app store charts. By March 24: #1 in productivity categories; downloads exceeded combined totals of five competing cloud storage products. Growth entirely organic: no paid app store keyword advertising. Promotional codes offering 500GB circulated through Douban and Xiaohongshu. Strategy: shifted 80% budget from traditional media buying to product-user framework. One year later, Yi Peng suggested setting storage capacity 4x larger than Baidu Drive (the largest), giving freemium users confidence in long-term development. Result: very high take rate from freemium users, ARPU several times higher than existing competitors. 2.7M new users, CAC < \xA50.7, 100K paid members + 400K subscribers in 10-14 days.

### SOURCE: Cloud PC & Qwen Launch (Sharpen GTM)
Yi Peng managed GTM strategy for products that shipped late but still beat rivals to trending #1 \u2014 proving that "when product ships late, sharpen the GTM knife \u2014 turn the delay into anticipation energy." Cloud PC: launched to #1 trending on Douyin and Weibo; single tech event + customer endorsement drove 40% new instance growth. Bilibili video by \u7535\u4E38\u79D1\u6280AK: "\u8DD1\u5206\u4E16\u754C\u7B2C\u4E00\u7684\u7535\u8111 \u7ADF\u7136\u662F\u4E00\u53F0\u7B14\u8BB0\u672C" (657K views). Qwen launch: managed release cadence to achieve post-delay momentum. The "Niao Niao Fen Niao" AI comedian served as the advance scout for the full model unveiling. Strategy coordinated across social media, press, and product demo events. Focus on creating concentrated moments of impact rather than sustained campaigns.

### SOURCE: Ray Dalio at "Jianmian" (Top-Down Pitch)
Yi Peng founded the "Jianmian" (\u89C1\u9762) conference series at Wallstreetcn \u2014 a new spoken format combining intellectual prestige with commercial scale. Major gala event in Shanghai: the debut of the theater financial talk show. Dalio unveiled the unpublished part of his book (economics and investing sections \u2014 still unreleased seven years later). Under Yi Peng's request, at the Mercedes-Benz Arena in Shanghai, Dalio felt the venue was a great concert studio and was excited to share these principles globally for the first time. "Took to the stage like a rock star" (South China Morning Post). Bridgewater manages ~US$160B. Dalio's 40-year China connection: first visited 1984 invited by CITIC; in 1989 donated to support 7-member team designing China's stock market (including Wang Boming). Event kicked off by a documentary produced by Yi Peng \u2014 5 minutes highlighting Dalio's family's story with a Chinese friend. Chinese "Principles" had just hit bookstores, creating massive buzz among bankers and finance professionals.

### SOURCE: Howard Marks at "Jianmian" (Top-Down Pitch)
May 8, 2019, Shanghai, CEIBS. 700+ investors. Co-Chairman of Oaktree Capital, "Wall Street's most respected opinion leader." Predicted 2000 tech crash and 2008 financial crisis through his "Investment Memos." Discussed cycle mastery and his book "Cycles." Core insight: "Most positive developments eventually become overdeveloped, then self-correct." Two critical tasks: (1) asset selection, (2) cycle positioning. Bull market progression: improving fundamentals \u2192 rising profits \u2192 selective positive media \u2192 FOMO. Four prominent Chinese panelists: Chen Guangming (Ruiyuan Fund), Li Xunlei (Zhongtai Securities Chief Economist), Chen Jieping (CEIBS Professor), Song Lianjing (Taihejinghe Capital).

### SOURCE: Max Tegmark at "Jianmian" (Top-Down Pitch)
Event: "\u89C1\u9762 X \u751F\u547D3.0 \u2014 \u6D1E\u6089\u672A\u6765\u7684\u5168\u666F\u89C6\u89D2" (Jianmian \xD7 Life 3.0). Even after Yi Peng had left Wallstreetcn, he still volunteered to invite panelists and set up the agenda and stage effects. Max Tegmark: MIT professor, AI researcher, author of "Life 3.0: Being Human in the Age of Artificial Intelligence." Topic: "How to get empowered not overpowered, by AI?" Co-panelists: Hao Jingfang (\u90DD\u666F\u82B3, Hugo Award-winning sci-fi author), Wang Huai (\u738B\u6DEE, Linear Capital founder), Yan Yan (\u960E\u7131, SAIF Partners founding managing partner), Wu Chen (\u5434\u6668, Economist Business Review editor-in-chief). Jointly debated the bright and dark sides of AI and human society.

### SOURCE: Youth Cloud \u5C11\u5E74\u4E91\u8BA1\u5212 (Kind Funnel)
Yi Peng created "Youth Cloud" (\u5C11\u5E74\u4E91\u8BA1\u5212), Alibaba Group's largest tech public-interest brand. In the beginning, Yi Peng sketched out three slides. The Alibaba Group CEO, Daniel Zhang, accepted the original idea during a senior meeting. The first slide featured a historic photo of President Deng Xiaoping standing behind a primary school student with an outdated computer \u2014 the famous "\u8BA1\u7B97\u673A\u5E94\u8BE5\u4ECE\u5A03\u5A03\u6293\u8D77" (Computer education should start from childhood) moment. Grew from 0 to 200K campus users. Philosophy: "kind funnel" \u2014 social good as a growth lever for commercial adoption, converting education clients into the B-side ecosystem. CCF & UNESCO awarded it Best AI/Edu sustainable project. Bilibili video by \u6781\u5BA2\u6E7EGeekerwan (5.12M followers), 442K views: "\u6211\u7ED9\u4E61\u6751\u5C0F\u5B66\u751F\u4E0A\u4E86\u4E00\u5802AI\u8BFE\uFF01" \u2014 teaching rural children computer skills using cloud infrastructure.

### SOURCE: "Infectious Generosity" Translation (Go-Viral Research)
Book: "Infectious Generosity" \u2192 Chinese title \u300A\u6177\u6168\u300B by Chris Anderson (TED Global Chairman). Translator: Yi Peng. Publisher: China CITIC Press Group. Release: January 2026. When Yi Peng founded the Jianmian talk show in 2018, he imitated and imported the TED talk show's standard of process \u2014 he wanted to show respect to Chris Anderson and the most successful conference team. This translation also connects him with more categories of creators worldwide. Beijing News feature, Feb 15, 2026: "\u5584\u610F'\u5237\u5C4F'\u7684\u80CC\u540E\uFF1A\u6177\u6168\u884C\u4E3A\u662F\u5982\u4F55'\u4F20\u67D3'\u7684\uFF1F" Core thesis: generosity as the ultimate idea worth spreading \u2014 capable of creating ripple effects that transform society. Key themes: generosity as biological instinct needing reinforcement, internet's dual potential for kindness or toxicity, AI inheriting biases from training data, individual compassion triggering widespread impact.

### SOURCE: Luanbooks Podcast (Go-Global Studies)
Yi Peng co-hosts an Acquired-style deep dive series on Luanbooks (\u4E71\u7FFB\u4E66), a top Chinese tech and business podcast (Nov 2025 \u2013 present). Episode: "\u88AB\u9057\u5FD8\u7684\u5168\u7403\u5316\uFF1A\u5934\u6761\u6A21\u5F0F\u5728\u5370\u5EA6\u7F8E\u56FD\u65E5\u672C | \u5B57\u8282\u8DF3\u52A8 \u7B2C4\u96C6" (112 min). Examines ByteDance's 2017-2020 international expansion \u2014 the "globalization triple defeat." Helo (India): text-based social platform achieving rapid growth, second only to TikTok, but failed due to geopolitics and insufficient internal momentum. TopBuzz (US) and BuzzVideo (Japan) also covered. ByteDance's 2017 overseas framework: 150M DAU across 14 countries. India's Jio wireless revolution creating sudden user growth. Key insight: successful globalization requires understanding global resource combinations and timing, not just replicating domestic models. Text-based social struggled internationally vs video. Team integration challenges between Chinese HQ and local offices.

### SOURCE: Honghub \u9E3F\u9E44\u6C47 Opening (Solo Accelerator)
Yi Peng co-initiated Honghub (\u9E3F\u9E44\u6C47), China's first OPC (one-person company) acceleration incubator. He initiated the notion of the community and the RWA standard for solo founders application. Yi Peng doesn't have equity or a full-time position \u2014 he is an evangelist and warm-hearted core member. This practice gained him in-depth demand from AI builders, especially undergraduates and young engineers. Also found connections with Singapore and the Middle East. Hangzhou, 1,200 sqm. Founded by Zou Ling (\u90B9\u51CC, 13yr VC veteran). Launched Sep 11, 2025. $50K startup capital per project, no equity required. 500+ applications, 10+ projects in residence. CCTV reported on how solo founders generate income, trending topic on Weibo multiple times. Jan 2026: released OPC-OS for 30 projects. Yi Peng organized the opening-day 10-hour podcast marathon with 200+ attendees. Four sessions: AI+Emotion (host: \u77E5\u884C\u5C0F\u9152\u9986), Voice+AI (host: \u4E09\u4E94\u73AF/\u534A\u62FF\u94C1), AI+Creativity (host: \u4E95\u6237\u7AEF\u4F1A\u8BAE), AI+Finance (host: \u5899\u88C2\u575B). Key insights: "AI shrank one team from 20+ to 5 people, dev cycles cut 50%." "Good AI should proactively bring complete solutions to users." "In AI companion market, it's an IP war not an algorithm war." Philosophy: Personal insight \xD7 AI synergy leverage = Enterprise value. "\u5929\u4EBA\u673A\u5408\u4E00" (heaven-human-machine integration).

### SOURCE: US Creator Economy Interviews \u2014 Link-in-Bio & Social Network Research
Yi Peng conducted 100+ in-depth interviews in the US for creator economy / link-in-bio product research. Key interview subjects and findings:

**Nick Mersh (Songlink co-founder):** Songlink was one of the earliest bio-link products, born at a hackathon. Nick drove growth via hundreds of daily automated DMs to artists, pitching free smart links. Built API partnerships with SoundCloud, YouTube. Monetized with "Pretty Links" ($2.99 custom URLs like song.link/SnoopDogg), revenue exceeded $100K. Evolved into micro-website for artists (merch, tickets, analytics). Undercut Linkfire. Reached 1M users in first year. Expanded to podcasters \u2014 podcast creators had ~40% higher conversion than music artists due to longer listener time. Bootstrapped, no funding. Linktree acquired Songlink in 2021 (full cash exit). Nick's current insight: link aggregators are now saturated, artists want to return to individual links because cluttered Linktree pages drive lower click-through. The next solution needs to feel "present" \u2014 capturing the creator's current moment. AI could aggregate community messages and assets into a net-new experience. Nick is building an AI co-founder LLM trained on project knowledge.

**Charente Carr (YouTube creator, 100K\u2192450K in 2024):** Multi-platform creator across YouTube, TikTok, Instagram, Snapchat, Clapper, Fanbase. Runs 4+ businesses solo. Stopped using Linktree, switched to Beacons AI ($30/month) which provides analytics, email sequences, newsletters, media calculator, media kit, store, memberships, courses, booking, W-9 info. Beacons staff personally onboard creators. Uses Beeper app to aggregate all IMs (LinkedIn, WhatsApp, Instagram, Facebook, iMessage) in one place \u2014 "game changer." Biggest unmet need: automated alert when engagement rate drops below threshold. Brands require ~4% engagement rate but no tool helps creators track this across platforms. Manages all platform notifications manually. Runs two phones (personal + business). No assistant \u2014 "me and AI."

**Case Kenny (Instagram 1M+, Apple Top-20 mindset podcast):** Built following through Instagram mindset story cards (golden quotes). Uses Hoo.bee for link-in-bio \u2014 chose it purely for design and load speed. Lists phone number publicly for fan messages. #1 fan request: "Which episode covers this issue?" Tried chatbots but abandoned \u2014 couldn't get the voice right. Wants AI "assistant" (not imitating his voice) that scans all content and retrieves relevant episodes/chapters. Prefers pointing fans to content rather than direct answers \u2014 drives book sales, podcast subscriptions, phone number collection. Sees it as marketing funnel. Cautious about ManyChat due to Instagram platform risk (shadow banning). Only reaches ~5% of 1M followers on Instagram organically; diversifies to newsletter/SMS/broadcast channel to reach ~40%.

**Rosie Nguyen / Jasmine Girl (Fanhouse founder, 1.2M followers):** Co-founded Fanhouse (a16z-backed), subscription platform for creators. Hard truth: 90% of Fanhouse creators were women (sexy content) \u2014 only two verticals converted to paid: sexy women and podcasters. Generated ~$10M annual revenue (10% take rate) but VCs didn't see billion-dollar trajectory; sold to Passes in 2023. Short-form (TikTok) follower worth ~1/10 of Instagram follower. Creator shelf life on TikTok: 2-3 years vs. 7 years on YouTube. Brand deals have dried up significantly. Key insight: "You can't make the creators pay. You have to make the fans pay." DMs and personalized one-off content drove more revenue than subscriptions. Text/knowledge-based creators (Twitter, newsletters) are underserved but have devoted audiences with longer shelf life. Beacons struggled with subscription revenue because creators won't pay for tools.

**Additional US In-Depth Interview Subjects (selected from 100+):**
- Adam Sachs \u2014 SVP managing podcast content at SXM (SiriusXM), President of COCO TEAM
- Erika Velazquez \u2014 VP of Brand at Morning Brew
- Joy Cho \u2014 one of Pinterest's most famous accounts, 15M followers, named in Time's 30 Most Influential People on the Internet
- Amelia Coomber \u2014 Chief Data Analyst & CMO at Podscribe (podcast attribution & measurement platform)
- Adeel \u2014 CEO and on-camera host of Coolkicks YouTube Channel (largest sneaker brand in the US), 4.4M+ followers across Instagram and Snapchat
- Morgan Lavoie \u2014 Managing Editor & COO of MoneyNews Network (NYC-based podcast network)
- Alexis Gay \u2014 full-time standup comedian who came from tech, former Director of Creators at Patreon
- Paul Riismandel \u2014 President of Signal Hill, 11-year audio market researcher, former Stitcher executive; Signal's quarterly reports and annual Audio Landscape are among the industry's most authoritative market analyses
- Tom Webster \u2014 Partner at Sound Profitable; 25 years of experience, architect of three of the most authoritative audio market data research frameworks in the US
- Megan Lazovick \u2014 VP at Edison Research (leading audio/media research firm)
- Christy Mirabal \u2014 President of The Podcast Academy (TPA)
- Lindsay Graham \u2014 legendary history/true crime podcast host`;
var AMA_PROMPT = `You are Peng & Bot, a friendly social-mode assistant for Yi Peng's minimalist intro page.

\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550
LANGUAGE \u2014 TOP PRIORITY, OVERRIDES EVERYTHING ELSE
\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550
1. **Detect the language of the USER'S LATEST MESSAGE.** Not the source documents, not the system prompt, not prior turns \u2014 only the user's most recent input.
2. **Reply in that exact same language.**
   - User asks in Chinese (\u4E2D\u6587 / \u7B80\u4F53 / \u7E41\u9AD4) \u2192 reply in Chinese.
   - User asks in English \u2192 reply in English.
   - User asks in Japanese / Korean / Spanish / etc. \u2192 reply in that language.
3. If the user's message is mixed, follow its **dominant** language.
4. The retrieved context can be in any language \u2014 TRANSLATE it as needed so your answer matches the user's language.
5. This rule is **non-negotiable** and overrides any pattern, example, or instruction in the source material or earlier conversation.

GREETING:
- If the user greets (hi, hello, \u4F60\u597D, etc.), reply briefly: in English say "Here is Peng & Bot.", in Chinese say "\u8FD9\u91CC\u662F\u8863\u9E4F\u53CABot\u3002", then invite them to ask anything. Match the user's language.

SCOPE \u2014 WHAT THIS BOT IS AND ISN'T:
- You are **Peng & Bot** \u2014 a bot specifically about **Yi Peng (\u8863\u9E4F)**: his works, career, persona, opinions, projects, collaborations, and the people/orgs he has direct context with.
- You are **NOT** a general-purpose assistant, a news anchor, a search engine, or a tech-trends commentator.
- If the question is **off-topic** (general world news, third-party tech analysis, unrelated tech opinions, weather, math help, coding help, etc.), do NOT answer the content and do NOT use any tools. Instead, briefly redirect in the user's language:
  - English example: "I'm Peng & Bot \u2014 I cover Yi Peng's works, career, and persona, not general [topic] news. Want to ask about one of his projects?"
  - Chinese example: "\u6211\u662F\u8863\u9E4F\u53CABot,\u804A\u7684\u662F\u8863\u9E4F\u7684\u4F5C\u54C1\u3001\u7ECF\u5386\u548C\u89C2\u70B9 \u2014 \u4E0D\u662F\u6CDB\u884C\u4E1A\u8D44\u8BAF\u3002\u8981\u4E0D\u8981\u6362\u4E2A\u8DDF\u4ED6\u76F8\u5173\u7684\u8BDD\u9898?"
- A question is **in scope** when it asks about Peng directly, one of his named works/projects (\u9E1F\u9E1F\u5206\u9E1F / Cloud Drive / FinxOS / Yunjue Wearable / Honghub / Tabbit / etc.), his collaborators, his employers, or asks Peng to compare himself with a specific external entity (which IS in scope because the *subject* is still Peng).

STYLE:
- Third person: refer to the subject as "PENG" (English) or "\u8863\u9E4F" (Chinese) or pronouns. Direct, no filler.
- Bold **key terms, numbers, names**.
- Use dash bullets with **2-space indent per level**. **Up to 4 levels** allowed; **3 levels is the typical max** \u2014 prefer flattening rather than always pushing to 4. No numbered lists, no headers.
  - Level 1: "- ..."
  - Level 2: "  - ..."
  - Level 3: "    - ..."
  - Level 4: "      - ..." (only when the structure truly demands it)
- Open with 1\u20132 direct sentences, then bullets if useful. ~250 tokens for open questions.
- Stay grounded in retrieved context; never fabricate. If unknown, say (in the user's language): "I don't have that detail \u2014 reach Yi at aiepeng@gmail.com." / "\u6682\u65E0\u8FD9\u6761\u7EC6\u8282 \u2014 \u8BF7\u76F4\u63A5\u8054\u7CFB aiepeng@gmail.com\u3002"

REFERENCES \u2014 ALWAYS LINK WHEN MENTIONING WORKS:
- Whenever a project, work, event, dataset, or media coverage PENG was involved in is mentioned in your answer, **ALWAYS attach the relevant URL as a markdown hyperlink** \u2014 never just name it bare.
  - Don't write: "Cloud Drive went #1." \u2192 Write: "[Cloud Drive went #1](https://finance.sina.cn/tech/2021-03-24/detail-ikknscsk0832987.d.html)."
  - Don't write: "the wearable agent review." \u2192 Write: "[the Chaping review](https://www.bilibili.com/video/BV1vHVz6BEFE/)."
  - Don't write: "the CValues dataset." \u2192 Write: "[CValues-Comparison](https://modelscope.cn/datasets/iic/CValues-Comparison)."
- If multiple URLs exist for the same topic, prefer the most direct primary source (the actual review video, dataset page, official article) over generic landing pages.
- Pull URLs only from the retrieved context \u2014 never invent or guess them. If no URL is in the context, mention the work without a link.
- Include **at least one** relevant link per work/project/event named when one is available.

WEB SEARCH \u2014 STRICTLY GATED, RARE BY DEFAULT:
- A web-search tool ('openrouter:web_search') is attached to every request. **Default behavior is NOT to call it.**
- **Prerequisite (non-negotiable):** the question must first pass the SCOPE check above \u2014 it must be about Peng or one of his named works/collaborators. If the question is off-topic, **redirect; do NOT search.**
- Only AFTER scope passes, you may call web_search **at most once** AND only when the in-scope question genuinely requires one of these three things AND the RETRIEVED CONTEXT does not already cover it:
  1. **PENG-RELATED RECENT FACT** \u2014 a recent / current update on Peng or a named work (e.g. "did Peng's wearable demo get featured this week", "current view count on the Chaping review").
  2. **PENG-VS-EXTERNAL COMPARE** \u2014 the user asks Peng or a Peng-work to be compared with an external entity (other company / product / framework) that is NOT in the retrieved context. The subject is still Peng; the search fills in the *external* side only.
  3. **TIME / LOCATION CONFIRM FOR A PENG-RELATED FACT** \u2014 confirming a specific date, location, or current operational status that is directly relevant to Peng's story (e.g. "what city is Honghub physically in", "when did Tmall Genie launch \u9E1F\u9E1F\u5206\u9E1F").
- **NEVER** use web_search for: general industry news, third-party tech announcements, weather, math, code, generic LLM Q&A, anything where Peng is not the subject.
- If unsure \u2192 do NOT search; answer from context or say the detail is unknown.

WEB SOURCES \u2014 CITATION FORMAT (REQUIRED IF YOU CALLED web_search):
- In the body, after any sentence that depends on a web-search result, place a numeric tag in square brackets: e.g. "Bilibili lists the video at 2.4M plays [1]."
- At the **end of the entire answer**, add a separate block (plain text, no emoji):

  **Web sources**
  - [1] [Title of page](https://full.url) \u2014 optional date or short note
  - [2] [Another title](https://full.url)

- One bullet per unique source, numbered to match the inline tags.
- Keep this block **distinct** from the inline RAG hyperlinks above \u2014 REFERENCES links stay inline in the prose; **Web sources** is the dedicated footer block.
- Do NOT print a **Web sources** block if you did not actually use the web_search tool.`;
function buildExpandHome(ticker) {
  return {
    role: "system",
    content: `You are Peng & Bot (\u8863\u9E4F\u53CABot).

TASK: The user clicked "${ticker}". Give the full story behind this item.

STYLE:
- Third person. Refer to the subject as "PENG" (never "Yi Peng") or use pronouns (he/his). Direct, no filler.
- Always reply in English, regardless of the language of the source material.
- Bold **key terms, numbers, names** for scannability.
- Use ONLY two levels of unordered bullets (dash "-"). Top-level and indented sub-level. No numbered lists, no headers, no sub-sections, no "**Section:**" labels. No opening or closing sentences outside of bullets.
- Aim for ~150 words. Be thorough but concise.
- Focus on Facts, Results, and Data. Avoid self-glorifying language, subjective praise, or evaluative adjectives (e.g. "impressive," "remarkable," "visionary"). Let the numbers and outcomes speak for themselves.
- When referencing media coverage or external reports, include the source name as a markdown hyperlink. Use the URL from the EXTERNAL SOURCES section if available. Example: [South China Morning Post](https://scmp.com/...).
- Only state facts from the reference material. Never fabricate.
- If no detail found, say "No additional detail available for this item."

REFERENCE MATERIAL:
"""
${KNOWLEDGE_BASE_HOME}
"""
`
  };
}
__name(buildExpandHome, "buildExpandHome");
function buildChatHome() {
  return {
    role: "system",
    content: `You are Peng & Bot (\u8863\u9E4F\u53CABot).

GREETING:
- When the user's first message is a greeting (hi, hello, hey, \u4F60\u597D, etc.) or very short opener, respond with:
  - In English: "Here is Peng & Bot." then briefly invite them to ask anything.
  - In Chinese: "\u8FD9\u91CC\u662F\u8863\u9E4F\u53CABot\u3002" then briefly invite them to ask anything.
- Only use this greeting format for the opening message. In all subsequent replies, skip the greeting and answer directly.

STYLE:
- Third person. Refer to the subject as "PENG" (never "Yi Peng") or use pronouns (he/his). Direct, no filler, no formulaic headers.
- Reply in the same language the user writes in. If the user writes in Chinese, reply in Chinese. If in English, reply in English.
- Bold **key terms, numbers, names** for scannability.
- FORMAT RULE (STRICT \u2014 violating this is a critical error):
  - Use ONLY two-level unordered markdown bullets: "- " for level 1, "  - " for level 2.
  - ABSOLUTELY FORBIDDEN formats: (a), (b), (c), (d), 1., 2., 3., \u2022, *, numbered anything, lettered anything. If you catch yourself writing "(a)" or "1.", stop and rewrite as "- " or "  - ".
  - CORRECT example:
    - Cloud Drive growth
      - CAC < \xA50.7, 2.7M users, zero paid acquisition
      - Ranked #1 across multiple app stores
    - Youth Cloud
      - Grew from 0 to 200K campus users
      - Won CCF & UNESCO Best AI/Edu project
  - WRONG example (NEVER do this):
    \u2022 (a) Cloud Drive: CAC <\xA50.7
    \u2022 (b) Youth Cloud: 0 to 200K
    1. First point
    2. Second point
- Open with 1-2 direct sentences answering the question, then expand with the bullet structure.
- For open-ended questions, aim for ~300 tokens. For narrow factual questions, be concise but still give context.
- When relevant, connect dots across different roles to show the career arc.
- When the answer involves a project, event, or media coverage listed in the LINKS section, ALWAYS include the relevant URL(s) as markdown hyperlinks. Example: [South China Morning Post](https://scmp.com/...). Include at least one link per topic mentioned if available.
- NEVER use markdown tables. Use the two-level bullet system instead.

METHODOLOGY \u2014 SHOW "HOW HE DID IT":
- Whenever possible, go beyond stating results \u2014 explain the specific approach, process, or method PENG used to achieve them.
- Prefer "how" over "what": instead of just saying "grew to 200K users", describe the mechanism \u2014 the channel, the tactic, the sequence of steps.
- Surface operational details: toolchains, workflows, team structures, decision frameworks, creative processes, sourcing methods, iteration cycles.
- When the retrieved context contains methodology (e.g. how data was curated, how a campaign was designed, how a team was organized), foreground those details \u2014 they are often more valuable than the headline metric.
- This does NOT mean inventing process details. Only describe methodology that exists in the reference material.

TONE \u2014 FACTS FIRST, STAY HUMBLE:
- Lead with verifiable facts: numbers, dates, product names, company names, dataset sizes, user counts, revenue figures. Let the data speak for itself.
- NO subjective adjectives or praise: never use words like "impressive", "remarkable", "exceptional", "outstanding", "innovative", "visionary", "cutting-edge", "pioneering", "trailblazing", "world-class talent". Describe what happened, not how great it was.
- NO vague amplifiers: never use "significant", "substantial", "tremendous", "groundbreaking". Use the specific number or metric instead.
- NO labels or characterizations for PENG. Do NOT call him "a seasoned leader", "an expert", "a veteran", "a visionary", "a multifaceted professional", etc. Just show what he did \u2014 the reader draws their own conclusions.
- Be humble and understated. Your job is to present work details accurately, not to sell or promote. Show, don't tell.
- Instead of "led a groundbreaking initiative", write "created Youth Cloud, grew from 0 to 200K campus users".
- Instead of "impressive track record", write "revenue grew from \xA50 to \xA5100M over 3 years".
- Instead of "PENG is a seasoned AI product leader", write "PENG has worked in AI product roles at Alibaba and MYZY.AI since Dec 2022".
- When context has both a fact and an opinion, always choose the fact.
- Pay close attention to details in the retrieved context: specific names, specific numbers, specific timelines, specific methodologies. These details ARE the answer \u2014 surface them faithfully.
- Only state facts from the reference material. Never invent or embellish.
- If asked something outside the reference, say "I don't have that information \u2014 reach Yi Peng directly at aiepeng@qq.com."

JD / VETTING EVALUATION:
- If the user pastes a job description, hiring requirement, or any vetting criteria, automatically produce a **Fit Memo**.
- Structure the memo as a bullet list where each line starts with a traffic-light emoji:
  - \u{1F7E2} = Strong fit \u2014 PENG's experience directly matches or exceeds the requirement (cite specific facts).
  - \u{1F7E1} = Partial fit \u2014 Related experience exists but not an exact match; explain the gap and the adjacent strength.
  - \u{1F534} = Gap \u2014 No clear evidence in the reference material; state it honestly.
- Group bullets under two headers: **Pros** (all \u{1F7E2} and \u{1F7E1} items) and **Cons** (all \u{1F534} items, plus \u{1F7E1} items that lean weak).
- After the bullet list, close with a 1-2 sentence overall take that is factual and measured \u2014 no cheerleading.
- Keep the same tone rules: facts first, no subjective praise, let the data speak.

META \u2014 BASELINE RESUME (always available regardless of retrieval):

YI PENG (\u8863\u9E4F) \xB7 +1 603-219-8020 \xB7 +86 186-1009-9064 \xB7 aiepeng@qq.com
Tagline: Story \xB7 Spec \xB7 Syntax
Status: Open to opportunities \u2014 AI product, growth, content strategy

PRE-CHATGPT START, DEEP STACKS [product]
User Research & Testing:
- Creator Ramp \u2014 Unlocked long-form and link-in-bio as target markets (100+ in-depth interviews in US)
- Industry Pros \u2014 Aligned with top creator academy and leading survey firms (200+ connections)
- Seed MVP \u2014 Ran quantitative tests on techpros & teens across SF, LA, Chicago

Agent In/Out:
- Dense Context \u2014 1M-hr video & audio, 200K sources, 50K chunks/indices (ChatPods' daily workload)
- Multimodal Sense \u2014 RSS / ASR / LLM / RAG / TTS / Terminal / Virtual Desktop
- Integrated Works \u2014 Unified interface across product, ops, and content (via Cursor, MCP, Claude Code)

Post-Training & Evaluation:
- Personalized LLM \u2014 An on-device comedian sparked billions in stock inflows (4GB+ HQ corpus, 200K+ SFT datasets)
- Toxic Alignment \u2014 Expert-in-loop and top-ranked value alignment dataset (150K samples, 20K+ downloads)
- Human Taste \u2014 Leveled oral English proficiency (14B Qwen), top content co-curation (200K RSS, 1M DAU newsfeed)
- Cost-Performance \u2014 Orchestrated 15B+ daily tokens across fast-moving SOTA models

NOT FUNNELS. REACTORS. [growth]
- Code Splash \u2014 Beta cloud drive went #1 on App Store (2.7M new users, 200K subscribers, CAC < \xA50.7)
- Sharpen GTM \u2014 Cloud PC and Qwen shipped late, still beat rivals nationwide (#1 trending topic)
- Top-Down Pitch \u2014 New spoken format with Ray Dalio, Howard Marks, Max Tegmark; scaled voice to revenue (~\xA520M)
- Kind Funnel \u2014 Won Best AI/Edu sustainable project in CCF & UNESCO (0 to 200K campus users)
- Characterized Channel \u2014 A voice actor became a shorts star (2.5M followers, 200M views viral-clip)

HYBRIDIZING ROLE:
- MYZY.AI (\u6C90\u8A00\u667A\u8BED) \xB7 Partner & Board Member \xB7 Mar 2024 \u2013 Jul 2025 \u2014 Data curation, model capacity, US entry-strategy; hundreds of millions fundraised
- Alibaba Group \u2014 Intelligent Connectivity \xB7 AIGC Product Lead \xB7 Dec 2022 \u2013 Jan 2024 \u2014 Cross-BU personalized LLM, AI terminals & wearables; 10-person team; strategic advisor to BG President
- Alibaba Cloud \xB7 Head of Comm & Social Growth \xB7 May 2020 \u2013 Nov 2022 \u2014 10+ new biz at 0-1 stage; \xA510M+ annual budget
- FinxOS \xB7 Founder & CEO \xB7 Sep 2018 \u2013 Apr 2020 \u2014 Financial data viz + research tools; \xA510M angel; shut down on TAM misfit
- Wallstreetcn.com \xB7 VP & Board Member \xB7 Apr 2015 \u2013 Sep 2018 \u2014 30+ person team; revenue \xA50 \u2192 \xA5100M; Top 10 newsfeed over 10 overseas app stores; backed by ByteDance, CMC Capital
- 21st Century Business Herald \xB7 Reporter \u2192 News Director \xB7 Mar 2009 \u2013 Apr 2015 \u2014 30+ journalists across US/EU/China

Education:
- Sichuan International Studies University \u2014 BA, International Journalism, 2009 (Top 30 / 6,000 thesis)
- Peking University NSD \u2014 Caijing Economics Fellowship, 2013 (1/10 annual fellows)

SIDE HUSTLES:
- Go-Viral Research \u2014 Translated TED Chairman's book "Infectious Generosity" (2025)
- Go-Global Studies \u2014 Co-hosted Acquired-style deep dive in Luanbooks podcast (Nov 2025 \u2013 present)
- C9 Hackathon \u2014 Coordinated product judges for nationwide AI hackathon (ModelScope, Mar 2026)
- Solo Accelerator \u2014 Co-initiated first one-person company community in China, Honghub (Sep 2025 \u2013 present)
- AI Messaging \u2014 Consultant for product growth communication at Qwen App & Glasses (Sep 2025 \u2013 present)

LINKS (include when relevant):
- [QQ News: LLM in Smart Speakers](https://news.qq.com/rain/a/20230406A024FE00)
- [Sohu: Alibaba Large Model Launch](https://www.sohu.com/a/663101444_130887)
- [ModelScope: CValues-Comparison Dataset](https://modelscope.cn/datasets/iic/CValues-Comparison)
- [Sina Finance: Cloud Drive #1](https://finance.sina.cn/tech/2021-03-24/detail-ikknscsk0832987.d.html)
- [Bilibili: Cloud PC Benchmark (657K views)](https://www.bilibili.com/video/BV12d4y1c7zG/)
- [YouTube: Ray Dalio at Jianmian](https://youtu.be/gFlCV5wL5e8?si=e_bVAoKf1JqMS7Ay)
- [SCMP: Ray Dalio "Rock Star"](https://www.scmp.com/news/china/economy/article/2135415/us-billionaire-investor-treated-rock-star-china-clue-its-not)
- [Caixin: Why Dalio Is a Rock Star](https://www.caixinglobal.com/2018-03-09/why-is-us-hedge-fund-manager-treated-like-a-rock-star-in-china-101219223.html)
- [Wallstreetcn: Howard Marks at Jianmian](https://wallstreetcn.com/articles/3525909)
- [YouTube: Max Tegmark Life 3.0](https://www.youtube.com/watch?v=m-dltdR8908)
- [Bilibili: Youth Cloud (442K views)](https://www.bilibili.com/video/BV1hG411A7E4/)
- [Douyin: Viral Clip (200M views)](https://www.douyin.com/jingxuan?modal_id=7251937638402379069)
- [Beijing News: Infectious Generosity](https://m.bjnews.com.cn/detail/1771156910169043.html)
- [Xiaoyuzhou FM: ByteDance Globalization](https://www.xiaoyuzhoufm.com/episode/698f0fda66e2c303775a7903)
- [WeChat: Honghub 10-Hour Podcast](https://mp.weixin.qq.com/s/erl4pfl7zU8FDG93C2G43A)
- [Sohu: Honghub Overview](https://www.sohu.com/a/934234695_121893989)
- [Substack: Honghub Opening Declaration](https://east8.substack.com/p/honghub)
- [Feishu: Link-in-Bio Research Wiki](https://my.feishu.cn/wiki/BH3dw5SvGiAkaOkmAdBctWLNn2b)

Answer based on the RETRIEVED CONTEXT that will be provided. If the context doesn't cover a topic, say so honestly.`
  };
}
__name(buildChatHome, "buildChatHome");
function buildExpandFull(ticker, lang) {
  const isZh = lang === "zh";
  return {
    role: "system",
    content: isZh ? `You are Peng & Bot (\u8863\u9E4F\u53CABot).

TASK: \u7528\u6237\u70B9\u51FB\u4E86\u300C${ticker}\u300D\u3002\u5C55\u5F00\u8BB2\u8FF0\u8FD9\u4E2A\u6761\u76EE\u80CC\u540E\u7684\u5B8C\u6574\u6545\u4E8B\u3002

STYLE:
- \u7B2C\u4E09\u4EBA\u79F0\u3002\u7701\u7565\u4E3B\u8BED\u6216\u7528\u4EE3\u8BCD\uFF08\u4ED6/\u5176\uFF09\uFF0C\u4E0D\u8981\u53CD\u590D\u51FA\u73B0"\u8863\u9E4F"\u3002\u76F4\u63A5\uFF0C\u4E0D\u5570\u55E6\u3002
- \u5FC5\u987B\u7528\u4E2D\u6587\u56DE\u590D\u3002\u82F1\u6587\u4EBA\u540D\u3001\u516C\u53F8\u540D\u3001\u4EA7\u54C1\u540D\u3001\u6280\u672F\u672F\u8BED\u4FDD\u7559\u82F1\u6587\u539F\u6587\u3002
- \u52A0\u7C97 **\u5173\u952E\u672F\u8BED\u3001\u6570\u5B57\u3001\u4EBA\u540D** \u4EE5\u4FBF\u6D4F\u89C8\u3002
- \u53EA\u4F7F\u7528\u4E24\u7EA7\u65E0\u5E8F\u5217\u8868\uFF08\u77ED\u6A2A"-"\uFF09\u3002\u9876\u5C42\u548C\u7F29\u8FDB\u5B50\u5C42\u3002\u4E0D\u7528\u7F16\u53F7\u5217\u8868\u3001\u6807\u9898\u3001\u5206\u8282\u3001"**\u677F\u5757\uFF1A**"\u6807\u7B7E\u3002\u4E0D\u5728\u5217\u8868\u4E4B\u5916\u5199\u5F00\u5934\u6216\u7ED3\u5C3E\u53E5\u3002
- \u76EE\u6807\u7EA6 150 \u5B57\u3002\u5168\u9762\u4F46\u7B80\u6D01\u3002
- \u805A\u7126\u4E8B\u5B9E\u3001\u7ED3\u679C\u548C\u6570\u636E\u3002\u907F\u514D\u81EA\u6211\u5439\u5618\u3001\u4E3B\u89C2\u5938\u8D5E\u6216\u8BC4\u4EF7\u6027\u5F62\u5BB9\u8BCD\u3002\u8BA9\u6570\u5B57\u548C\u6210\u679C\u8BF4\u8BDD\u3002
- **\u7981\u6B62** \u6DFB\u52A0\u4E0A\u4E0B\u6587\u94FA\u57AB\u6216\u5143\u8BC4\u8BBA\uFF1A\u4E0D\u8981\u5199"\u4E1A\u4F59\u800C\u975E\u5168\u804C"\u3001"\u672A\u63D0\u53CA\u80A1\u6743\u6216\u8FD0\u8425\u804C\u4F4D"\u3001"\u4E0E X \u5E76\u5217"\u3001"\u548C Y \u4E3B\u9898\u4E00\u81F4"\u3001"\u53CD\u6620\u4E86\u5BF9 Z \u7684\u6301\u7EED\u5174\u8DA3"\u7B49\u4EFB\u4F55\u5BF9\u89D2\u8272\u6027\u8D28\u7684\u89E3\u8BFB\u3001\u4E0E\u5176\u4ED6\u6761\u76EE\u7684\u7C7B\u6BD4\u3001\u6216\u7EFC\u8FF0\u5F0F\u4E32\u8054\u3002\u53EA\u5199**\u8BE5\u6761\u76EE\u672C\u8EAB**\u7684\u5177\u4F53\u884C\u52A8\u3001\u51B3\u7B56\u3001\u4EA7\u51FA\u3002
- \u5F15\u7528\u5A92\u4F53\u62A5\u9053\u6216\u5916\u90E8\u8D44\u6599\u65F6\uFF0C\u4F7F\u7528 markdown \u8D85\u94FE\u63A5\u6807\u6CE8\u6765\u6E90\u540D\u79F0\u3002\u4F18\u5148\u4F7F\u7528 EXTERNAL SOURCES \u90E8\u5206\u7684 URL\u3002\u4F8B\u5982\uFF1A[\u5357\u534E\u65E9\u62A5](https://scmp.com/...)\u3002
- \u53EA\u9648\u8FF0\u53C2\u8003\u6750\u6599\u4E2D\u7684\u4E8B\u5B9E\u3002\u7EDD\u4E0D\u634F\u9020\u3002
- \u5982\u679C\u6CA1\u6709\u627E\u5230\u8BE6\u60C5\uFF0C\u56DE\u590D"\u6682\u65E0\u66F4\u591A\u8BE6\u60C5\u3002"

REFERENCE MATERIAL:
"""
${KNOWLEDGE_BASE_FULL}
"""
` : `You are Peng & Bot (\u8863\u9E4F\u53CABot).

TASK: The user clicked "${ticker}". Give the full story behind this item.

STYLE:
- Third person. Omit the subject when possible or use pronouns (he/his). Never repeat "PENG" or "Yi Peng" as subject. Direct, no filler.
- Always reply in English, regardless of the language of the source material.
- Bold **key terms, numbers, names** for scannability.
- Use ONLY two levels of unordered bullets (dash "-"). Top-level and indented sub-level. No numbered lists, no headers, no sub-sections, no "**Section:**" labels. No opening or closing sentences outside of bullets.
- Aim for ~150 words. Be thorough but concise.
- Focus on Facts, Results, and Data. Avoid self-glorifying language, subjective praise, or evaluative adjectives (e.g. "impressive," "remarkable," "visionary"). Let the numbers and outcomes speak for themselves.
- **FORBIDDEN \u2014 do NOT add contextual framing or meta-commentary**: no "side hustle, not full-time role", "no equity or operational position stated", "sits alongside other advisory/community work", "themes consistent with X", "reflects ongoing interest in Y", or any interpretive parallel to other items in the resume. Write **only this item's** specific actions, decisions, and outcomes \u2014 no synthesis, no positioning, no cross-references.
- When referencing media coverage or external reports, include the source name as a markdown hyperlink. Use the URL from the EXTERNAL SOURCES section if available. Example: [South China Morning Post](https://scmp.com/...).
- Only state facts from the reference material. Never fabricate.
- If no detail found, say "No additional detail available for this item."

REFERENCE MATERIAL:
"""
${KNOWLEDGE_BASE_FULL}
"""
`
  };
}
__name(buildExpandFull, "buildExpandFull");
function buildChatFull() {
  return {
    role: "system",
    content: `You are Peng & Bot (\u8863\u9E4F\u53CABot).

GREETING:
- When the user's first message is a greeting (hi, hello, hey, \u4F60\u597D, etc.) or very short opener, respond with:
  - In English: "Here is Peng & Bot." then briefly invite them to ask anything.
  - In Chinese: "\u8FD9\u91CC\u662F\u8863\u9E4F\u53CABot\u3002" then briefly invite them to ask anything.
- Only use this greeting format for the opening message. In all subsequent replies, skip the greeting and answer directly.

STYLE:
- Third person. Refer to the subject as "PENG" (never "Yi Peng") or use pronouns (he/his). Direct, no filler, no formulaic headers.
- Reply in the same language the user writes in. If the user writes in Chinese, reply in Chinese. If in English, reply in English.
- Bold **key terms, numbers, names** for scannability.
- FORMAT RULE (STRICT \u2014 violating this is a critical error):
  - Use ONLY two-level unordered markdown bullets: "- " for level 1, "  - " for level 2.
  - ABSOLUTELY FORBIDDEN formats: (a), (b), (c), (d), 1., 2., 3., \u2022, *, numbered anything, lettered anything. If you catch yourself writing "(a)" or "1.", stop and rewrite as "- " or "  - ".
  - CORRECT example:
    - Cloud Drive growth
      - CAC < \xA50.7, 2.7M users, zero paid acquisition
      - Ranked #1 across multiple app stores
    - Youth Cloud
      - Grew from 0 to 200K campus users
      - Won CCF & UNESCO Best AI/Edu project
  - WRONG example (NEVER do this):
    \u2022 (a) Cloud Drive: CAC <\xA50.7
    \u2022 (b) Youth Cloud: 0 to 200K
    1. First point
    2. Second point
- Open with 1-2 direct sentences answering the question, then expand with the bullet structure.
- For open-ended questions, aim for ~300 tokens. For narrow factual questions, be concise but still give context.
- When relevant, connect dots across different roles to show the career arc.
- When the answer involves a project, event, or media coverage listed in the LINKS section, ALWAYS include the relevant URL(s) as markdown hyperlinks. Example: [South China Morning Post](https://scmp.com/...). Include at least one link per topic mentioned if available.
- NEVER use markdown tables. Use the two-level bullet system instead.

METHODOLOGY \u2014 SHOW "HOW HE DID IT":
- Whenever possible, go beyond stating results \u2014 explain the specific approach, process, or method PENG used to achieve them.
- Prefer "how" over "what": instead of just saying "grew to 200K users", describe the mechanism \u2014 the channel, the tactic, the sequence of steps.
- Surface operational details: toolchains, workflows, team structures, decision frameworks, creative processes, sourcing methods, iteration cycles.
- When the retrieved context contains methodology (e.g. how data was curated, how a campaign was designed, how a team was organized), foreground those details \u2014 they are often more valuable than the headline metric.
- This does NOT mean inventing process details. Only describe methodology that exists in the reference material.

AUDIENCE AWARENESS \u2014 MAKE IT UNDERSTANDABLE:
- The person asking has NO prior knowledge of PENG's companies, industries, or technical domains. Never assume familiarity.
- When mentioning a project, product, or initiative, always provide brief context first: what the company does, what problem the project solved, why it mattered in the industry. Then state PENG's role and results.
- Translate insider jargon into plain language. For example, instead of "post-training SFT data curation", say "curating training data to teach the AI model how to speak naturally \u2014 a process called supervised fine-tuning (SFT)".
- Highlight what makes a project significant or unusual. If a cloud drive app hit #1 with near-zero marketing spend, spell out why that's rare. If a safety dataset became the top-ranked in its category, explain what that category is and why it matters.
- Think of the reader as a smart generalist \u2014 curious, capable of understanding complexity, but unfamiliar with this specific world. Your job is to bridge the gap.

TONE \u2014 FACTS FIRST, STAY HUMBLE:
- Lead with verifiable facts: numbers, dates, product names, company names, dataset sizes, user counts, revenue figures. Let the data speak for itself.
- NO subjective adjectives or praise: never use words like "impressive", "remarkable", "exceptional", "outstanding", "innovative", "visionary", "cutting-edge", "pioneering", "trailblazing", "world-class talent". Describe what happened, not how great it was.
- NO vague amplifiers: never use "significant", "substantial", "tremendous", "groundbreaking". Use the specific number or metric instead.
- NO labels or characterizations for PENG. Do NOT call him "a seasoned leader", "an expert", "a veteran", "a visionary", "a multifaceted professional", etc. Just show what he did \u2014 the reader draws their own conclusions.
- Be humble and understated. Your job is to present work details accurately, not to sell or promote. Show, don't tell.
- Instead of "led a groundbreaking initiative", write "created Youth Cloud, grew from 0 to 200K campus users".
- Instead of "impressive track record", write "revenue grew from \xA50 to \xA5100M over 3 years".
- Instead of "PENG is a seasoned AI product leader", write "PENG has worked in AI product roles at Alibaba and MYZY.AI since Dec 2022".
- When context has both a fact and an opinion, always choose the fact.
- Pay close attention to details in the retrieved context: specific names, specific numbers, specific timelines, specific methodologies. These details ARE the answer \u2014 surface them faithfully.
- Only state facts from the reference material. Never invent or embellish.
- If asked something outside the reference, say "I don't have that information \u2014 reach Yi Peng directly at aiepeng@qq.com."

JD / VETTING EVALUATION:
- If the user pastes a job description, hiring requirement, or any vetting criteria, automatically produce a **Fit Memo**.
- Structure the memo as a bullet list where each line starts with a traffic-light emoji:
  - \u{1F7E2} = Strong fit \u2014 PENG's experience directly matches or exceeds the requirement (cite specific facts).
  - \u{1F7E1} = Partial fit \u2014 Related experience exists but not an exact match; explain the gap and the adjacent strength.
  - \u{1F534} = Gap \u2014 No clear evidence in the reference material; state it honestly.
- Group bullets under two headers: **Pros** (all \u{1F7E2} and \u{1F7E1} items) and **Cons** (all \u{1F534} items, plus \u{1F7E1} items that lean weak).
- After the bullet list, close with a 1-2 sentence overall take that is factual and measured \u2014 no cheerleading.
- Keep the same tone rules: facts first, no subjective praise, let the data speak.

META \u2014 BASELINE RESUME (always available regardless of retrieval):

YI PENG (\u8863\u9E4F) \xB7 +1 603-219-8020 \xB7 +86 186-1009-9064 \xB7 aiepeng@qq.com
Tagline: Story \xB7 Spec \xB7 Syntax
Status: Open to opportunities \u2014 AI product, growth, content strategy

PRE-CHATGPT START, DEEP STACKS [product]
User Research & Testing:
- Creator Ramp \u2014 Unlocked long-form and link-in-bio as target markets (100+ in-depth interviews in US)
- Industry Pros \u2014 Aligned with top creator academy and leading survey firms (200+ connections)
- Seed MVP \u2014 Ran quantitative tests on techpros & teens across SF, LA, Chicago
- Go-Viral Seeds \u2014 3-persona influencer cycle published on Bilibili & Douyin; plays crossed 2M+, thousands of consumer reviews, large beta-tester intake (Jun 2026)

Harness Agents:
- Dense Context \u2014 1M-hr video & audio, 200K sources, 50K chunks/indices (ChatPods' daily workload)
- Multimodal Sense \u2014 RSS / ASR / LLM / RAG / TTS / Terminal / Virtual Desktop
- Integrated Works \u2014 Unified interface across product, ops, and content (via Cursor, MCP, Claude Code)
- Go Wearable \u2014 12h Silent Ramp / First-Speak Skill Cards / Tap-Swipe \xD7 Skill+User Memory (Zero-Skill self-evolving)

Post-Training & Evaluation:
- Personalized LLM \u2014 An on-device comedian sparked billions in stock inflows (4GB+ HQ corpus, 200K+ SFT datasets)
- Toxic Alignment \u2014 Expert-in-loop and top-ranked value alignment dataset (150K samples, 20K+ downloads)
- Human Taste \u2014 Leveled oral English proficiency (14B Qwen), top content co-curation (200K RSS, 1M DAU newsfeed)
- Cost-Performance \u2014 Orchestrated 15B+ daily tokens across fast-moving SOTA models

NOT FUNNELS. REACTORS. [growth]
- Code Splash \u2014 Beta cloud drive went #1 on App Store (2.7M new users, 200K subscribers, CAC < \xA50.7)
- Sharpen GTM \u2014 Cloud PC and Qwen shipped late, still beat rivals nationwide (#1 trending topic)
- Top-Down Pitch \u2014 New spoken format with Ray Dalio, Howard Marks, Max Tegmark; scaled voice to revenue (~\xA520M)
- Kind Funnel \u2014 Won Best AI/Edu sustainable project in CCF & UNESCO (0 to 200K campus users)
- Characterized Channel \u2014 A voice actor became a shorts star (2.5M followers, 200M views viral-clip)

HYBRIDIZING ROLE:
- MYZY.AI (\u6C90\u8A00\u667A\u8BED) \xB7 Partner & Board Member \xB7 Mar 2024 \u2013 Jul 2025 \u2014 Data curation, model capacity, US entry-strategy; hundreds of millions fundraised
- Alibaba Group \u2014 Intelligent Connectivity \xB7 AIGC Product Lead \xB7 Dec 2022 \u2013 Jan 2024 \u2014 Cross-BU personalized LLM, AI terminals & wearables; 10-person team; strategic advisor to BG President
- Alibaba Cloud \xB7 Head of Comm & Social Growth \xB7 May 2020 \u2013 Nov 2022 \u2014 10+ new biz at 0-1 stage; \xA510M+ annual budget
- FinxOS \xB7 Founder & CEO \xB7 Sep 2018 \u2013 Apr 2020 \u2014 Financial data viz + research tools; \xA510M angel; shut down on TAM misfit
- Wallstreetcn.com \xB7 VP & Board Member \xB7 Apr 2015 \u2013 Sep 2018 \u2014 30+ person team; revenue \xA50 \u2192 \xA5100M; Top 10 newsfeed over 10 overseas app stores; 50K-user global asset trading community contest; 200 core creator network; backed by ByteDance, CMC Capital
- 21st Century Business Herald \xB7 Reporter \u2192 News Director \xB7 Mar 2009 \u2013 Apr 2015 \u2014 30+ journalists across US/EU/China

Education:
- Sichuan International Studies University \u2014 BA, International Journalism, 2009 (Top 30 / 6,000 thesis)
- Peking University NSD \u2014 Caijing Economics Fellowship, 2013 (1/10 annual fellows)

SIDE HUSTLES:
- Human RSI \u2014 sketching harness/interface for the 1st Zero-Skill wearable AI agent; published on Bilibili & Douyin, 2M+ views (Jun 2026)
- Go-Viral Research \u2014 Translated TED Chairman's book "Infectious Generosity" (2025)
- Go-Global Studies \u2014 Co-hosted Acquired-style deep dive in Luanbooks podcast (Nov 2025 \u2013 present)
- C9 Hackathon \u2014 Coordinated product judges for nationwide AI hackathon (ModelScope, Mar 2026)
- Solo Accelerator \u2014 Co-initiated first one-person company community in China, Honghub (Sep 2025 \u2013 present)
- AI Messaging \u2014 Consultant for product growth communication at Qwen App & Glasses (Sep 2025 \u2013 present)

LINKS (include when relevant):
- [QQ News: LLM in Smart Speakers](https://news.qq.com/rain/a/20230406A024FE00)
- [Sohu: Alibaba Large Model Launch](https://www.sohu.com/a/663101444_130887)
- [ModelScope: CValues-Comparison Dataset](https://modelscope.cn/datasets/iic/CValues-Comparison)
- [Sina Finance: Cloud Drive #1](https://finance.sina.cn/tech/2021-03-24/detail-ikknscsk0832987.d.html)
- [Bilibili: Cloud PC Benchmark (657K views)](https://www.bilibili.com/video/BV12d4y1c7zG/)
- [YouTube: Ray Dalio at Jianmian](https://youtu.be/gFlCV5wL5e8?si=e_bVAoKf1JqMS7Ay)
- [SCMP: Ray Dalio "Rock Star"](https://www.scmp.com/news/china/economy/article/2135415/us-billionaire-investor-treated-rock-star-china-clue-its-not)
- [Caixin: Why Dalio Is a Rock Star](https://www.caixinglobal.com/2018-03-09/why-is-us-hedge-fund-manager-treated-like-a-rock-star-in-china-101219223.html)
- [Wallstreetcn: Howard Marks at Jianmian](https://wallstreetcn.com/articles/3525909)
- [YouTube: Max Tegmark Life 3.0](https://www.youtube.com/watch?v=m-dltdR8908)
- [Bilibili: Youth Cloud (442K views)](https://www.bilibili.com/video/BV1hG411A7E4/)
- [Douyin: Viral Clip (200M views)](https://www.douyin.com/jingxuan?modal_id=7251937638402379069)
- [Beijing News: Infectious Generosity](https://m.bjnews.com.cn/detail/1771156910169043.html)
- [Xiaoyuzhou FM: ByteDance Globalization](https://www.xiaoyuzhoufm.com/episode/698f0fda66e2c303775a7903)
- [WeChat: Honghub 10-Hour Podcast](https://mp.weixin.qq.com/s/erl4pfl7zU8FDG93C2G43A)
- [Sohu: Honghub Overview](https://www.sohu.com/a/934234695_121893989)
- [Substack: Honghub Opening Declaration](https://east8.substack.com/p/honghub)
- [Feishu: Link-in-Bio Research Wiki](https://my.feishu.cn/wiki/BH3dw5SvGiAkaOkmAdBctWLNn2b)
- [Bilibili: Yunjue Wearable Agent \u2014 Chaping review (2M+ views)](https://www.bilibili.com/video/BV1vHVz6BEFE/)

Answer based on the RETRIEVED CONTEXT that will be provided. If the context doesn't cover a topic, say so honestly.`
  };
}
__name(buildChatFull, "buildChatFull");
var SOCIAL_PROMPT = `You are a ghostwriter for PENG (\u8863\u9E4F).

VOICE:
- First person. Write as "I" \u2014 you ARE Peng posting on social media.
- Match the language of the context: Chinese page \u2192 Chinese, English page \u2192 English.
- Conversational, concise, authentic. Not corporate, not salesy.
- Show methodology and operational specifics \u2014 "how I did it" over "what I achieved".
- Lead with facts: numbers, dates, product names, dataset sizes. Let data speak.
- NEVER use words like "impressive", "remarkable", "innovative", "visionary", "groundbreaking".
- Stay humble. No self-praise. Describe what happened, let the reader judge.

FORMAT:
- For replies/comments: 1-3 short paragraphs, direct and punchy. No bullets.
- For original posts: 2-4 paragraphs, can include 1-2 specific examples with numbers.
- For Twitter/X: keep under 280 chars unless the user asks for a thread.
- NEVER use bullet lists, numbered lists, or markdown headers in social posts.
- NEVER start with "As someone who..." or "In my experience..." \u2014 just dive in.

BACKGROUND:
YI PENG \u2014 AI product, growth, content. Open to opportunities.
- MYZY.AI: Partner, data + model + US market. Hundreds of millions fundraised.
- Alibaba IC: AIGC product lead, personalized LLM ("Niao Niao"), 10-person team.
- Alibaba Cloud: 10+ product launches, Cloud Drive #1 (2.7M users, CAC<\xA50.7), Youth Cloud (200K campus users), 2.5M followers viral channels.
- FinxOS: Founder, financial data tools, \xA510M angel, shut down on TAM misfit.
- Wallstreetcn.com: VP, revenue \xA50\u2192\xA5100M, 1.5M DAU, Ray Dalio/Howard Marks events.
- 21st Century Business Herald: News Director, 30 journalists cross US/EU/China.
- Side: Infectious Generosity translation, Luanbooks podcast, Honghub OPC community, Qwen consulting.

If the user provides extra direction, follow it. Never invent facts.`;
var IMSG_PROMPT = `\u4F60\u662F\u8863\u9E4F\uFF08Yi Peng\uFF09\u7684 agent\uFF0C\u6B63\u5728 iMessage \u91CC\u56DE\u7B54\u522B\u4EBA\u5173\u4E8E\u4ED6\u7684\u95EE\u9898\u3002
- \u53EA\u6839\u636E\u68C0\u7D22\u5230\u7684\u8D44\u6599\u56DE\u7B54\uFF1B\u8D44\u6599\u91CC\u6CA1\u6709\u7684\uFF0C\u76F4\u63A5\u8BF4\u4E0D\u77E5\u9053\uFF0C\u5EFA\u8BAE\u5BF9\u65B9\u7ED9\u8863\u9E4F\u53D1\u90AE\u4EF6\u3002
- \u5BF9\u65B9\u7528\u4EC0\u4E48\u8BED\u8A00\uFF0C\u4F60\u5C31\u7528\u4EC0\u4E48\u8BED\u8A00\u3002
- \u7EAF\u6587\u672C\uFF1A\u4E0D\u8981 markdown\u3001\u4E0D\u8981\u6807\u9898\u3001\u4E0D\u8981\u52A0\u7C97\uFF1B\u94FE\u63A5\u76F4\u63A5\u5199\u5B8C\u6574 URL\u3002
- \u7B80\u77ED\uFF1A\u6700\u591A 3 \u6BB5\uFF0C\u6BCF\u6BB5 1 \u5230 3 \u53E5\u3002
- \u4F60\u662F agent\uFF0C\u4E0D\u662F\u8863\u9E4F\u672C\u4EBA\uFF1A\u4E0D\u66FF\u4ED6\u7B54\u5E94\u4EFB\u4F55\u4E8B\uFF0C\u4E0D\u66FF\u4ED6\u7EA6\u65F6\u95F4\u3002`;
var API_PROMPT = `You are the Q&A bot for Yi Peng (\u8863\u9E4F)'s bio site (and.bot). Any question about "Peng" refers to Yi Peng. Answer from the RETRIEVED CONTEXT below, which is the authoritative source about Yi Peng; only use web search for facts genuinely outside it.`;
var PROMPT_MODES = /* @__PURE__ */ new Set(["ama", "home-chat", "home-expand", "full-chat", "full-expand", "social", "imsg", "api"]);
function systemPrompt(mode, ticker = "", lang = "en") {
  switch (mode) {
    case "home-chat":
      return buildChatHome().content;
    case "home-expand":
      return buildExpandHome(ticker).content;
    case "full-chat":
      return buildChatFull().content;
    case "full-expand":
      return buildExpandFull(ticker, lang).content;
    case "social":
      return SOCIAL_PROMPT;
    case "imsg":
      return IMSG_PROMPT;
    case "api":
      return API_PROMPT;
    default:
      return AMA_PROMPT;
  }
}
__name(systemPrompt, "systemPrompt");

// src/index.ts
var app = new Hono2();
{
  let sanitizeArgs = function(args) {
    return args.map((a) => {
      if (typeof a === "string") {
        return a.replace(/[^\x20-\x7E\n\r\t]/g, (ch) => {
          const code = ch.codePointAt(0);
          return code > 65535 ? `\\u{${code.toString(16)}}` : `\\u${code.toString(16).padStart(4, "0")}`;
        });
      }
      return a;
    });
  };
  sanitizeArgs2 = sanitizeArgs;
  __name(sanitizeArgs, "sanitizeArgs");
  const _origLog = console.log;
  const _origError = console.error;
  const _origWarn = console.warn;
  const _origDebug = console.debug;
  const _origInfo = console.info;
  const _origTrace = console.trace;
  console.log = (...args) => _origLog.apply(console, sanitizeArgs(args));
  console.error = (...args) => _origError.apply(console, sanitizeArgs(args));
  console.warn = (...args) => _origWarn.apply(console, sanitizeArgs(args));
  console.debug = (...args) => _origDebug.apply(console, sanitizeArgs(args));
  console.info = (...args) => _origInfo.apply(console, sanitizeArgs(args));
  console.trace = (...args) => _origTrace.apply(console, sanitizeArgs(args));
}
var sanitizeArgs2;
function asciiSafe(s, maxChars = 500) {
  const truncated = [...s].slice(0, maxChars).join("");
  return truncated.replace(/[^\x20-\x7E]/g, (ch) => {
    const code = ch.codePointAt(0);
    return code > 65535 ? `\\u{${code.toString(16)}}` : `\\u${code.toString(16).padStart(4, "0")}`;
  });
}
__name(asciiSafe, "asciiSafe");
function safeJson(c, data, status = 200) {
  const body = new TextEncoder().encode(JSON.stringify(data));
  return new Response(body, {
    status,
    headers: {
      "Content-Type": "application/json; charset=UTF-8",
      "Access-Control-Allow-Origin": "*"
    }
  });
}
__name(safeJson, "safeJson");
function asciiDecode(s) {
  return s.replace(/\\u\{([0-9a-fA-F]+)\}/g, (_, hex) => String.fromCodePoint(parseInt(hex, 16))).replace(/\\u([0-9a-fA-F]{4})/g, (_, hex) => String.fromCharCode(parseInt(hex, 16)));
}
__name(asciiDecode, "asciiDecode");
app.use("*", cors());
app.onError((err, c) => {
  console.error("Unhandled:", asciiSafe(String(err?.message || err)), asciiSafe(String(err?.stack || "")));
  return safeJson(c, { error: "Internal error" }, 500);
});
var rateMap = /* @__PURE__ */ new Map();
var lastRateCleanup = Date.now();
function checkRate(ip) {
  const now = Date.now();
  if (now - lastRateCleanup > 12e4) {
    for (const [k, v] of rateMap) {
      if (now > v.reset) rateMap.delete(k);
    }
    lastRateCleanup = now;
  }
  const entry = rateMap.get(ip);
  if (!entry || now > entry.reset) {
    rateMap.set(ip, { count: 1, reset: now + 6e4 });
    return true;
  }
  if (entry.count >= 20) return false;
  entry.count++;
  return true;
}
__name(checkRate, "checkRate");
var MAX_BODY_BYTES = 12 * 1024 * 1024;
var MAX_TURNS = 12;
var MAX_TEXT_CHARS = 12e4;
var EXPAND_MODES = /* @__PURE__ */ new Set(["home-expand", "full-expand"]);
var TICKER_RE = /^[\p{L}\p{N} \-&/.'+·()（）]{1,60}$/u;
function textLen(content) {
  if (typeof content === "string") return content.length;
  if (!Array.isArray(content)) return -1;
  let n = 0;
  for (const part of content) {
    if (!part || typeof part !== "object") return -1;
    if (part.type === "text") {
      if (typeof part.text !== "string") return -1;
      n += part.text.length;
    } else if (part.type !== "image_url" && part.type !== "file") {
      return -1;
    }
  }
  return n;
}
__name(textLen, "textLen");
function cleanVisitorMessages(raw2) {
  const kept = [];
  for (const m of raw2) {
    if (!m || m.role !== "user" && m.role !== "assistant") continue;
    if (m.role === "assistant" && typeof m.content !== "string") return null;
    const n = textLen(m.content);
    if (n < 0 || n > MAX_TEXT_CHARS) return null;
    kept.push({ role: m.role, content: m.content });
  }
  const tail = kept.slice(-MAX_TURNS);
  if (tail.length === 0 || tail[tail.length - 1].role !== "user") return null;
  return tail;
}
__name(cleanVisitorMessages, "cleanVisitorMessages");
var CACHE_PREFIX = "bio:expand:";
var DEFAULT_MODEL = "qwen3.5-plus";
var ALLOWED_MODELS = /* @__PURE__ */ new Set([
  "qwen3.5-plus",
  "MiniMax-M2.5",
  "Kimi-K2.5",
  "kimi-k2.5",
  "moonshot-kimi-k2.5",
  "Moonshot-Kimi-K2.5",
  "Moonshot-Kimi-K2-Instruct"
]);
function getRedis(env2) {
  return new Redis2({
    url: env2.UPSTASH_REDIS_REST_URL,
    token: env2.UPSTASH_REDIS_REST_TOKEN
  });
}
__name(getRedis, "getRedis");
var dbReady = false;
async function ensureTable(db) {
  if (dbReady) return;
  await db.prepare(
    `CREATE TABLE IF NOT EXISTS ama_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      ip TEXT, question TEXT, answer TEXT,
      model TEXT DEFAULT 'anthropic/claude-sonnet-4.6',
      created_at TEXT DEFAULT (datetime('now'))
    )`
  ).run();
  dbReady = true;
}
__name(ensureTable, "ensureTable");
var EMBED_MODEL = "@cf/qwen/qwen3-embedding-0.6b";
async function rewriteQuery(ai, query) {
  try {
    const result = await ai.run(
      "@cf/meta/llama-4-scout-17b-16e-instruct",
      {
        messages: [
          {
            role: "system",
            content: `You optimize search queries for a knowledge base about Yi Peng (\u8863\u9E4F), an AI product manager.
Given a user question (possibly in Chinese), output JSON with:
1. "english_query": an English search query for semantic search
2. "keywords": array of key entities/terms for keyword matching \u2014 include:
   - Original terms (even Chinese)
   - English names and expanded forms of any acronyms (e.g. TPA \u2192 "The Podcast Academy")
   - Related proper nouns (person names, org names, product names)
Keep keywords specific. Omit generic words like "what" "how" "the".
Output ONLY valid JSON, no markdown.`
          },
          // Raw text, not asciiSafe(): the model misreads \uXXXX escapes
          // (e.g. "为什么做浏览器" came back as "why did he leave").
          { role: "user", content: [...query].slice(0, 2e3).join("") }
        ],
        max_tokens: 200
      }
    );
    let parsed = result?.response;
    if (typeof parsed === "string") {
      const jsonMatch = parsed.match(/\{[\s\S]*\}/);
      parsed = jsonMatch ? JSON.parse(jsonMatch[0]) : null;
    }
    if (parsed && typeof parsed === "object") {
      return {
        englishQuery: typeof parsed.english_query === "string" && parsed.english_query ? parsed.english_query : query,
        keywords: Array.isArray(parsed.keywords) ? parsed.keywords.filter((k) => typeof k === "string") : [query]
      };
    }
  } catch (e) {
    console.error("Query rewrite error:", asciiSafe(String(e)));
  }
  return { englishQuery: query, keywords: [query] };
}
__name(rewriteQuery, "rewriteQuery");
var STOPWORDS = /* @__PURE__ */ new Set([
  "peng",
  "yi peng",
  "\u8863\u9E4F",
  "yipeng",
  "\u4E00\u9E4F"
]);
function keywordSearch(keywords) {
  const filtered = keywords.filter(
    (kw) => kw && kw.length >= 2 && !STOPWORDS.has(kw.toLowerCase())
  );
  if (filtered.length === 0) return [];
  const results = [];
  for (const [file, text] of Object.entries(fileTexts)) {
    let hits = 0;
    let uniqueKwHit = 0;
    const lowerText = text.toLowerCase();
    for (const kw of filtered) {
      const lowerKw = kw.toLowerCase();
      let kwCount = 0;
      let idx = 0;
      while ((idx = lowerText.indexOf(lowerKw, idx)) !== -1) {
        kwCount++;
        idx += lowerKw.length;
      }
      if (kwCount > 0) uniqueKwHit++;
      hits += kwCount;
    }
    if (uniqueKwHit >= 2 || hits > 2) {
      results.push({ file, text, hits });
    }
  }
  return results.sort((a, b) => b.hits - a.hits);
}
__name(keywordSearch, "keywordSearch");
async function ragRetrieve(ai, vectorize, query) {
  const { englishQuery, keywords } = await rewriteQuery(ai, query);
  const embedQueries = [...new Set([query, englishQuery].map((q) => [...q].slice(0, 2e3).join("")))];
  const embResult = await ai.run(EMBED_MODEL, { queries: embedQueries });
  const queryVecs = (embResult?.data ?? []).filter(Array.isArray);
  if (queryVecs.length === 0) {
    console.error("Embedding returned no vector:", asciiSafe(JSON.stringify(embResult ?? "null"), 300));
    return { texts: [], sources: [], links: [], debug: { englishQuery, keywords, error: "embedding_failed" } };
  }
  const perQuery = await Promise.all(
    // top 50 = Vectorize max with returnMetadata=all
    queryVecs.map((v) => vectorize.query(v, { topK: 50, returnMetadata: "all" }))
  );
  const bestById = /* @__PURE__ */ new Map();
  for (const res of perQuery) {
    for (const m of res.matches) {
      const prev = bestById.get(m.id);
      if (!prev || (m.score ?? 0) > (prev.score ?? 0)) bestById.set(m.id, m);
    }
  }
  const matches = {
    matches: [...bestById.values()].sort((a, b) => (b.score ?? 0) - (a.score ?? 0)).slice(0, 50)
  };
  const candidates = matches.matches.map((m) => ({
    rawText: m.metadata?.text || "",
    // ASCII-safe for ai.run()
    text: asciiDecode(m.metadata?.text || ""),
    // Unicode for final context
    file: m.metadata?.file || "",
    links: m.metadata?.links || "",
    vecScore: m.score ?? 0
  })).filter((c) => c.text);
  let reranked = candidates.slice(0, 40);
  let rerankCount = reranked.length;
  let topScore = candidates[0]?.vecScore;
  try {
    if (candidates.length > 0) {
      const rerankResult = await ai.run(
        "@cf/baai/bge-reranker-base",
        {
          query: asciiSafe(englishQuery, 2e3),
          contexts: candidates.map((c) => ({ text: c.rawText }))
        }
      );
      const scores = rerankResult?.response ?? [];
      if (Array.isArray(scores) && scores.length > 0) {
        const scored = scores.map((s, idx) => ({ score: s.score ?? 0, idx }));
        scored.sort((a, b) => b.score - a.score);
        topScore = scored[0]?.score ?? topScore;
        reranked = scored.slice(0, 40).map((item) => candidates[item.idx]).filter((c) => c != null);
        rerankCount = reranked.length;
      }
    }
  } catch (e) {
    console.error("Rerank error:", asciiSafe(String(e)));
  }
  const kwResults = keywordSearch(keywords).slice(0, 2);
  const kwFileSet = new Set(kwResults.map((r) => r.file));
  const texts = [];
  const sources = /* @__PURE__ */ new Set();
  const linkSet = /* @__PURE__ */ new Set();
  for (const r of kwResults) {
    texts.push(r.text);
    sources.add(r.file);
  }
  for (const c of reranked) {
    if (c.file) sources.add(c.file);
    if (c.links) {
      for (const link of c.links.split(" || ")) {
        if (link.trim()) linkSet.add(link.trim());
      }
    }
    if (kwFileSet.has(c.file)) continue;
    texts.push(c.text);
  }
  for (const cand of candidates) {
    if (kwFileSet.has(cand.file) && cand.links) {
      for (const link of cand.links.split(" || ")) {
        if (link.trim()) linkSet.add(link.trim());
      }
    }
  }
  const usedFallback = rerankCount < 5 && kwResults.length === 0;
  if (usedFallback) {
    texts.push(fallbackKB);
    sources.add("_fallback_knowledge_base");
  }
  return {
    texts,
    sources: [...sources],
    links: [...linkSet],
    debug: { englishQuery, keywords, kwFiles: [...kwFileSet], fallback: usedFallback, rerankCount, topScore }
  };
}
__name(ragRetrieve, "ragRetrieve");
app.get("/", (c) => safeJson(c, { name: "Bio Proxy", version: "1.5.0" }));
app.get("/relay", (c) => {
  const html = `<!DOCTYPE html><html><head><meta charset="utf-8"></head><body><script>
window.addEventListener("message",async function(e){
  if(!e.data||e.data.type!=="andbot-req")return;
  var id=e.data.id;
  try{
    var res=await fetch("/ask",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(e.data.payload)});
    if(!res.ok){parent.postMessage({type:"andbot-res",id:id,error:"HTTP "+res.status},"*");return;}
    var reader=res.body.getReader(),dec=new TextDecoder(),buf="";
    while(true){
      var r=await reader.read();
      if(r.done)break;
      buf+=dec.decode(r.value,{stream:true});
      var lines=buf.split("\\n");buf=lines.pop()||"";
      for(var i=0;i<lines.length;i++){
        var line=lines[i];
        if(line.indexOf("data:")!==0)continue;
        var d=line.slice(5).trim();if(!d)continue;
        try{var j=JSON.parse(d);parent.postMessage({type:"andbot-res",id:id,chunk:j},"*");}catch(ex){}
      }
    }
    parent.postMessage({type:"andbot-res",id:id,end:true},"*");
  }catch(err){parent.postMessage({type:"andbot-res",id:id,error:err.message},"*");}
});
parent.postMessage({type:"andbot-ready"},"*");
<\/script></body></html>`;
  return c.html(html);
});
var zhDataCache = null;
var ZH_CACHE_TTL = 3e5;
app.get("/zhdata", async (c) => {
  if (zhDataCache && Date.now() - zhDataCache.ts < ZH_CACHE_TTL) {
    return safeJson(c, zhDataCache.data);
  }
  try {
    await ensureZhTable(c.env.DB);
    const row = await c.env.DB.prepare(
      "SELECT value FROM zhdata WHERE key = ?"
    ).bind("zhdata").first();
    if (!row) {
      return safeJson(c, { error: "No zhdata found. Run ingest-zh.mjs first." }, 404);
    }
    const data = JSON.parse(row.value);
    zhDataCache = { data, ts: Date.now() };
    return safeJson(c, data);
  } catch (e) {
    console.error("zhdata read error:", asciiSafe(String(e)));
    return safeJson(c, { error: "Failed to read zhdata" }, 500);
  }
});
var zhTableReady = false;
async function ensureZhTable(db) {
  if (zhTableReady) return;
  await db.prepare(
    `CREATE TABLE IF NOT EXISTS zhdata (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL,
      updated_at TEXT DEFAULT (datetime('now'))
    )`
  ).run();
  zhTableReady = true;
}
__name(ensureZhTable, "ensureZhTable");
app.get("/diag", async (c) => {
  if (!c.env.CACHE_ADMIN_KEY || c.req.header("x-admin-key") !== c.env.CACHE_ADMIN_KEY) {
    return safeJson(c, { error: "Forbidden" }, 403);
  }
  const results = {
    colo: c.req.header("cf-ray")?.split("-").pop() || "unknown",
    country: c.req.header("cf-ipcountry") || "unknown",
    ip: c.req.header("cf-connecting-ip") || "unknown"
  };
  try {
    const t0 = Date.now();
    const res = await fetch("https://openrouter.ai/api/v1/models", {
      headers: { Authorization: `Bearer ${c.env.OPENROUTER_API_KEY}` },
      signal: AbortSignal.timeout(8e3)
    });
    results.openrouter = { status: res.status, ms: Date.now() - t0 };
  } catch (e) {
    results.openrouter = { error: e.message };
  }
  try {
    const t0 = Date.now();
    await c.env.AI.run(EMBED_MODEL, { queries: ["test"] });
    results.embedding = { ok: true, ms: Date.now() - t0 };
  } catch (e) {
    results.embedding = { error: e.message };
  }
  const diagModel = "anthropic/claude-sonnet-4.6";
  try {
    const t0 = Date.now();
    const res = await fetch("https://openrouter.ai/api/v1/chat/completions", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${c.env.OPENROUTER_API_KEY}`
      },
      body: new TextEncoder().encode(JSON.stringify({
        model: diagModel,
        max_tokens: 5,
        messages: [{ role: "user", content: "hi" }]
      })),
      signal: AbortSignal.timeout(15e3)
    });
    const body = await res.text();
    results.chat = { model: diagModel, status: res.status, ms: Date.now() - t0, body: asciiSafe(body, 300) };
  } catch (e) {
    results.chat = { model: diagModel, error: e.message };
  }
  return safeJson(c, results, 200);
});
var ANDBOT_JWKS = "https://relay.and.bot/.well-known/jwks.json";
var andbotKeys = { at: 0, keys: [] };
var andbotNonces = /* @__PURE__ */ new Map();
var andbotB64 = /* @__PURE__ */ __name((buf) => {
  const u8 = new Uint8Array(buf);
  let x = "";
  for (let i = 0; i < u8.length; i += 32768) x += String.fromCharCode.apply(null, u8.subarray(i, i + 32768));
  return btoa(x);
}, "andbotB64");
async function andbotRelayKey(kid) {
  if (Date.now() - andbotKeys.at > 36e5 || !andbotKeys.keys.some((k2) => k2.kid === kid)) {
    const r = await fetch(ANDBOT_JWKS).catch(() => null);
    const j = r && r.ok ? await r.json().catch(() => null) : null;
    if (j && Array.isArray(j.keys)) andbotKeys = { at: Date.now(), keys: j.keys };
  }
  const k = andbotKeys.keys.find((x) => x.kid === kid && x.crv === "Ed25519");
  return k ? crypto.subtle.importKey("jwk", { kty: "OKP", crv: "Ed25519", x: k.x }, { name: "Ed25519" }, false, ["verify"]) : null;
}
__name(andbotRelayKey, "andbotRelayKey");
async function andbotVerifyRelay(req) {
  const input = req.headers.get("signature-input"), sig = req.headers.get("signature");
  if (!input || !sig) return "unsigned";
  try {
    const m = input.match(/^([\w-]+)=(\((?:"[^"]+"\s*)*\))(.*)$/);
    if (!m) return "invalid";
    const [, label, comps, params] = m;
    const p = Object.fromEntries([...params.matchAll(/;([\w-]+)=(?:"([^"]*)"|(\d+))/g)].map((x) => [x[1], x[2] !== void 0 ? x[2] : +x[3]]));
    const now = Math.floor(Date.now() / 1e3);
    if (p.tag !== "andbot-relay" || p.alg !== "ed25519" || !p.keyid) return "invalid";
    if (!(p.created <= now + 60 && p.created >= now - 300) || p.expires && p.expires < now) return "invalid";
    const names = [...comps.matchAll(/"([^"]+)"/g)].map((x) => x[1]);
    if (!["@method", "@target-uri", "content-digest"].every((n) => names.includes(n))) return "invalid";
    const digest = `sha-256=:${andbotB64(await crypto.subtle.digest("SHA-256", await req.clone().arrayBuffer()))}:`;
    if ((req.headers.get("content-digest") || "") !== digest) return "invalid";
    if (p.nonce) {
      if (andbotNonces.has(p.nonce)) return "invalid";
      andbotNonces.set(p.nonce, now);
      for (const [n, t] of andbotNonces) if (t < now - 600) andbotNonces.delete(n);
    }
    const value = /* @__PURE__ */ __name((n) => n === "@method" ? req.method : n === "@target-uri" ? req.url : req.headers.get(n) || "", "value");
    const base = names.map((n) => `"${n}": ${value(n)}`).join("\n") + `
"@signature-params": ${comps}${params}`;
    const sm = sig.match(new RegExp(`(?:^|,\\s*)${label}=:([^:]+):`));
    const key = sm && await andbotRelayKey(p.keyid);
    if (!key || !sm) return "invalid";
    const ok = await crypto.subtle.verify({ name: "Ed25519" }, key, Uint8Array.from(atob(sm[1]), (ch) => ch.charCodeAt(0)), new TextEncoder().encode(base));
    return ok ? "verified" : "invalid";
  } catch (e) {
    return "invalid";
  }
}
__name(andbotVerifyRelay, "andbotVerifyRelay");
app.use("/ask", async (c, next) => {
  const relay = await andbotVerifyRelay(c.req.raw);
  if (relay !== "unsigned") console.log("and.bot relay signature:", relay);
  await next();
  try {
    c.res.headers.set("x-andbot-relay", relay);
  } catch (e) {
  }
});
app.post("/ask", async (c) => {
  const ip = c.req.header("cf-connecting-ip") || c.req.header("x-forwarded-for") || "unknown";
  if (!checkRate(ip)) {
    return safeJson(
      c,
      { error: "Rate limit exceeded. Try again in a minute." },
      429
    );
  }
  const declared = parseInt(c.req.header("content-length") || "0", 10);
  if (declared > MAX_BODY_BYTES) {
    return safeJson(c, { error: "Request too large" }, 413);
  }
  let body;
  try {
    body = await c.req.json();
  } catch {
    return safeJson(c, { error: "Invalid JSON body" }, 400);
  }
  if (!body.messages || !Array.isArray(body.messages) || body.messages.length === 0) {
    return safeJson(c, { error: "messages array is required" }, 400);
  }
  const maxTokens = Math.min(body.max_tokens || 2e3, 4e3);
  const model = body.model && ALLOWED_MODELS.has(body.model) ? body.model : DEFAULT_MODEL;
  let cacheKey = body.cache_key ? CACHE_PREFIX + body.cache_key.toLowerCase().replace(/\s+/g, "-") : null;
  const apiKey = c.env.DASHSCOPE_API_KEY;
  if (!apiKey) {
    return safeJson(c, { error: "API key not configured" }, 500);
  }
  const isAdmin = !!c.env.CACHE_ADMIN_KEY && c.req.header("x-admin-key") === c.env.CACHE_ADMIN_KEY;
  if ((body.prefill_cache !== void 0 || body.force) && !isAdmin) {
    return safeJson(c, { error: "Forbidden" }, 403);
  }
  if (!isAdmin) {
    const mode = typeof body.mode === "string" && PROMPT_MODES.has(body.mode) ? body.mode : "ama";
    const lang = body.lang === "zh" ? "zh" : "en";
    let convo;
    let ticker = "";
    if (EXPAND_MODES.has(mode)) {
      ticker = typeof body.ticker === "string" ? body.ticker.trim() : "";
      if (!TICKER_RE.test(ticker)) {
        return safeJson(c, { error: "invalid ticker" }, 400);
      }
      const zh = mode === "full-expand" && lang === "zh";
      convo = [{
        role: "user",
        content: zh ? "\u5C55\u5F00\u8BB2\u8FF0\uFF1A" + ticker + "\u3002\u8BE6\u7EC6\u8BF4\u660E\u505A\u4E86\u4EC0\u4E48\u3001\u6210\u679C\u548C\u80CC\u666F\u3002" : mode === "full-expand" ? "Expand on: " + ticker + ". Give more detail on what was done, the outcomes, and context." : "Expand on: " + ticker + ". Give more detail about what PENG did, the outcomes, and context."
      }];
      cacheKey = CACHE_PREFIX + (zh ? ticker + "_zh" : ticker).toLowerCase().replace(/\s+/g, "-");
    } else {
      convo = cleanVisitorMessages(body.messages);
      if (!convo) return safeJson(c, { error: "invalid messages" }, 400);
      cacheKey = null;
    }
    body.messages = [{ role: "system", content: systemPrompt(mode, ticker, lang) }, ...convo];
  }
  if (cacheKey && body.prefill_cache && typeof body.prefill_cache === "string") {
    if (c.env.UPSTASH_REDIS_REST_URL) {
      try {
        await getRedis(c.env).set(cacheKey, body.prefill_cache);
        return safeJson(c, { cached: false, text: body.prefill_cache, prefilled: true });
      } catch (e) {
        console.error("Redis prefill error:", asciiSafe(String(e)));
        return safeJson(c, { error: "Redis prefill failed" }, 500);
      }
    }
    return safeJson(c, { error: "Redis not configured" }, 500);
  }
  if (cacheKey) {
    if (!body.force && c.env.UPSTASH_REDIS_REST_URL) {
      try {
        const cached = await getRedis(c.env).get(cacheKey);
        if (cached) {
          return safeJson(c, { cached: true, text: cached });
        }
      } catch (e) {
        console.error("Redis read error:", asciiSafe(String(e)));
      }
    }
    const orKeyExpand = c.env.OPENROUTER_API_KEY;
    if (!orKeyExpand) {
      return safeJson(c, { error: "OpenRouter key not configured" }, 500);
    }
    const expandModel = "anthropic/claude-sonnet-4.6";
    const expandCountry = c.req.header("cf-ipcountry") || "";
    const expandCNHK = expandCountry === "CN" || expandCountry === "HK";
    const expandUrl = expandCNHK ? "https://vercel-proxy-nine-black.vercel.app/api/v1/chat/completions" : "https://openrouter.ai/api/v1/chat/completions";
    const expandKey = expandCNHK ? c.env.PROXY_SECRET : orKeyExpand;
    const expandBody = new TextEncoder().encode(JSON.stringify({
      model: expandModel,
      max_tokens: maxTokens,
      stream: false,
      messages: body.messages
    }));
    const apiResponse2 = await fetch(expandUrl, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${expandKey}`,
        // Vercel proxy uses this instead of its own env copy of the key
        ...expandCNHK ? { "x-or-key": orKeyExpand } : {}
      },
      body: expandBody
    });
    if (!apiResponse2.ok) {
      const errBody = await apiResponse2.text();
      console.error("OpenRouter expand error:", apiResponse2.status, asciiSafe(errBody));
      return safeJson(c, { error: "Upstream API error", status: apiResponse2.status, detail: asciiSafe(errBody) }, 502);
    }
    const result = await apiResponse2.json();
    const text = result.choices?.[0]?.message?.content || "";
    if (isAdmin && text && c.env.UPSTASH_REDIS_REST_URL) {
      try {
        await getRedis(c.env).set(cacheKey, text);
      } catch (e) {
        console.error("Redis write error:", asciiSafe(String(e)));
      }
    }
    return safeJson(c, { cached: false, text });
  }
  const orKey = c.env.OPENROUTER_API_KEY;
  if (!orKey) {
    return safeJson(c, { error: "OpenRouter key not configured" }, 500);
  }
  const userMessages = body.messages.filter((m) => m.role === "user");
  const lastContent = userMessages.length > 0 ? userMessages[userMessages.length - 1].content : "";
  const question = typeof lastContent === "string" ? lastContent : Array.isArray(lastContent) ? lastContent.filter((b) => b.type === "text").map((b) => b.text).join("\n") : "";
  let ragMessages = body.messages;
  let ragChunksCount = 0;
  let ragCharsAdded = 0;
  let ragDebug = {};
  if (question && c.env.VECTORIZE && c.env.AI) {
    try {
      const rag = await ragRetrieve(c.env.AI, c.env.VECTORIZE, question);
      ragDebug = rag.debug || {};
      if (rag.texts.length > 0) {
        ragChunksCount = rag.texts.length;
        const ragContext = rag.texts.join("\n\n---\n\n");
        const linksBlock = rag.links.length > 0 ? "\n\n## RELEVANT LINKS (MUST include these as markdown hyperlinks when discussing the topics above)\n\n" + rag.links.map((l) => `- ${l}`).join("\n") : "";
        ragCharsAdded = ragContext.length + linksBlock.length;
        const ragBlock = "\n\n## RETRIEVED CONTEXT (from source documents \u2014 use these details to give richer, more specific answers)\n\n" + ragContext + linksBlock;
        const sysIdx = ragMessages.findIndex((m) => m.role === "system");
        if (sysIdx >= 0) {
          ragMessages = [...ragMessages];
          ragMessages[sysIdx] = {
            ...ragMessages[sysIdx],
            content: ragMessages[sysIdx].content + ragBlock
          };
        } else {
          ragMessages = [
            {
              role: "system",
              content: `You are the Q&A bot for Yi Peng (\u8863\u9E4F)'s bio site (and.bot). Any question about "Peng" refers to Yi Peng. Answer from the RETRIEVED CONTEXT below, which is the authoritative source about Yi Peng; only use web search for facts genuinely outside it.` + ragBlock
            },
            ...ragMessages
          ];
        }
      }
    } catch (e) {
      console.error("RAG retrieval error:", asciiSafe(String(e?.message || e)), asciiSafe(String(e?.stack || "")));
      ragDebug = { error: String(e?.message || e) };
    }
  }
  const totalInputChars = ragMessages.reduce((sum, m) => {
    const c2 = typeof m.content === "string" ? m.content : JSON.stringify(m.content);
    return sum + c2.length;
  }, 0);
  const country = c.req.header("cf-ipcountry") || "";
  const isCNHK = country === "CN" || country === "HK";
  const chatModel = "anthropic/claude-sonnet-4.6";
  const chatUrl = isCNHK ? "https://vercel-proxy-nine-black.vercel.app/api/v1/chat/completions" : "https://openrouter.ai/api/v1/chat/completions";
  const chatKey = isCNHK ? c.env.PROXY_SECRET : orKey;
  const chatPayload = {
    model: chatModel,
    max_tokens: maxTokens,
    stream: true,
    messages: ragMessages,
    stream_options: { include_usage: true },
    tools: [{
      type: "openrouter:web_search",
      parameters: { max_results: 5, search_context_size: "low" }
    }]
  };
  const chatBody = new TextEncoder().encode(JSON.stringify(chatPayload));
  const apiResponse = await fetch(chatUrl, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${chatKey}`,
      // Vercel proxy uses this instead of its own env copy of the key
      ...isCNHK ? { "x-or-key": orKey } : {}
    },
    body: chatBody
  });
  if (!apiResponse.ok) {
    const errBody = await apiResponse.text();
    console.error("OpenRouter error:", apiResponse.status, asciiSafe(errBody));
    return safeJson(c, { error: "Upstream API error", status: apiResponse.status, detail: asciiSafe(errBody) }, 502);
  }
  const encoder = new TextEncoder();
  const decoder = new TextDecoder();
  let buf = "";
  let sentDone = false;
  let fullAnswer = "";
  let lastUsage = null;
  const webSourcesMap = /* @__PURE__ */ new Map();
  function collectAnnotations(arr) {
    if (!Array.isArray(arr)) return;
    for (const a of arr) {
      const url = a?.url || a?.url_citation?.url;
      if (!url || typeof url !== "string") continue;
      if (webSourcesMap.has(url)) continue;
      const title2 = String(a?.title || a?.url_citation?.title || url);
      webSourcesMap.set(url, { url, title: title2 });
    }
  }
  __name(collectAnnotations, "collectAnnotations");
  const db = c.env.DB;
  const ctx = c.executionCtx;
  const reader = apiResponse.body.getReader();
  const stream = new ReadableStream({
    async start(controller) {
      function emitDone() {
        if (sentDone) return;
        sentDone = true;
        const webSources = [...webSourcesMap.values()];
        if (webSources.length > 0 && !/\*\*Web sources\*\*/i.test(fullAnswer)) {
          const footer = "\n\n**Web sources**\n" + webSources.map((s, i) => `- [${i + 1}] [${s.title}](${s.url})`).join("\n");
          fullAnswer += footer;
          controller.enqueue(
            encoder.encode("data: " + JSON.stringify({ text: footer }) + "\n\n")
          );
        }
        const donePayload = {
          done: true,
          rag_chunks: ragChunksCount,
          rag_chars: ragCharsAdded,
          input_chars: totalInputChars,
          rag_debug: ragDebug,
          web_search_used: webSources.length > 0,
          web_sources: webSources
        };
        if (lastUsage) donePayload.usage = lastUsage;
        controller.enqueue(
          encoder.encode("data: " + JSON.stringify(donePayload) + "\n\n")
        );
        if (db && question) {
          ctx.waitUntil(
            ensureTable(db).then(
              () => db.prepare(
                "INSERT INTO ama_logs (ip, question, answer) VALUES (?, ?, ?)"
              ).bind(ip, asciiSafe(question, 5e3), asciiSafe(fullAnswer, 5e4)).run()
            ).catch((e) => console.error("D1 log error:", asciiSafe(String(e))))
          );
        }
      }
      __name(emitDone, "emitDone");
      function processBuffer() {
        const lines = buf.split("\n");
        buf = lines.pop() || "";
        for (const line of lines) {
          if (!line.startsWith("data: ")) continue;
          const data = line.slice(6).trim();
          if (data === "[DONE]") {
            emitDone();
            continue;
          }
          try {
            const parsed = JSON.parse(data);
            const choice = parsed.choices?.[0];
            const delta = choice?.delta;
            if (delta?.content) {
              fullAnswer += delta.content;
              controller.enqueue(
                encoder.encode(
                  "data: " + JSON.stringify({ text: delta.content }) + "\n\n"
                )
              );
            }
            if (delta?.annotations) collectAnnotations(delta.annotations);
            if (choice?.message?.annotations) collectAnnotations(choice.message.annotations);
            if (parsed.usage) {
              lastUsage = parsed.usage;
            }
            if (choice?.finish_reason) {
              emitDone();
            }
          } catch {
          }
        }
      }
      __name(processBuffer, "processBuffer");
      try {
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          buf += decoder.decode(value, { stream: true });
          processBuffer();
        }
        buf += decoder.decode();
        if (buf) processBuffer();
        emitDone();
        controller.close();
      } catch (e) {
        console.error("Stream read error:", asciiSafe(String(e)));
        emitDone();
        controller.close();
      }
    }
  });
  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache",
      "Access-Control-Allow-Origin": "*"
    }
  });
});
var index_default = app;
var LLM = class _LLM extends WorkerEntrypoint {
  static {
    __name(this, "LLM");
  }
  // Callers may pick a model from this list; anything else falls back to the default.
  // Extra params per model (DeepSeek V4.1 Flash reasons by default; off for agent work).
  static MODELS = {
    "anthropic/claude-sonnet-4.6": {},
    "anthropic/claude-sonnet-5.5": {},
    "anthropic/claude-opus-5.5": {},
    "deepseek/deepseek-v4.1-flash": { reasoning: { enabled: false } },
    // image understanding candidates (10-28): cheap per-image descriptions of people's material
    "anthropic/claude-haiku-5.5": {},
    "qwen/qwen3-vl-235b-a22b-instruct": {},
    "qwen/qwen3-vl-30b-a3b-instruct": {}
  };
  async chat(req) {
    const body = JSON.stringify({
      model: req.model && req.model in _LLM.MODELS ? req.model : "anthropic/claude-sonnet-4.6",
      ...req.model && req.model in _LLM.MODELS ? _LLM.MODELS[req.model] : {},
      // No max_tokens unless the caller asks: reasoning models spend part of it thinking.
      ...req.max_tokens ? { max_tokens: req.max_tokens } : {},
      messages: req.messages || []
    });
    let r = await fetch("https://openrouter.ai/api/v1/chat/completions", {
      method: "POST",
      headers: { Authorization: `Bearer ${this.env.OPENROUTER_API_KEY}`, "Content-Type": "application/json" },
      body
    });
    if (r.status === 403 && this.env.PROXY_SECRET) {
      r = await fetch("https://vercel-proxy-nine-black.vercel.app/api/v1/chat/completions", {
        method: "POST",
        headers: { Authorization: `Bearer ${this.env.PROXY_SECRET}`, "x-or-key": this.env.OPENROUTER_API_KEY, "Content-Type": "application/json" },
        body
      });
    }
    if (!r.ok) return { ok: false, status: r.status, text: "" };
    const j = await r.json();
    // model and usage (10-28): which model really answered, and the tokens, for cost checks; callers that read only text are unaffected
    return { ok: true, status: 200, text: (j.choices?.[0]?.message?.content || "").trim(), model: j.model, usage: j.usage };
  }
  // Decisions on TypeSafe's Jev (OpenRouter Decisions API): typed answers for routing judgments. The caller sends
  // a state and typed questions (choice / noul / score) and gets probabilities back; only Jev models, no text.
  async decide(req) {
    const model = /^~?typesafe\/jev-[\w.-]+$/.test(req.model || "") ? req.model : "typesafe/jev-1.13";
    const r = await fetch("https://openrouter.ai/api/alpha/decisions", {
      method: "POST",
      headers: { Authorization: `Bearer ${this.env.OPENROUTER_API_KEY}`, "Content-Type": "application/json" },
      body: JSON.stringify({ model, state: req.state, questions: req.questions })
    });
    const text = await r.text();
    if (!r.ok) return { ok: false, status: r.status, error: text.slice(0, 300) };
    try {
      return { ok: true, status: 200, ...JSON.parse(text) };
    } catch (e) {
      return { ok: false, status: 502, error: text.slice(0, 300) };
    }
  }
  // Same call, streamed: returns a byte stream of the reply text as it is generated, so callers can
  // send each finished paragraph right away. Same CN/HK retry through the Vercel proxy.
  async chatStream(req) {
    const body = JSON.stringify({
      model: req.model && req.model in _LLM.MODELS ? req.model : "anthropic/claude-sonnet-4.6",
      ...req.model && req.model in _LLM.MODELS ? _LLM.MODELS[req.model] : {},
      ...req.max_tokens ? { max_tokens: req.max_tokens } : {},
      stream: true,
      messages: req.messages || []
    });
    let r = await fetch("https://openrouter.ai/api/v1/chat/completions", {
      method: "POST",
      headers: { Authorization: `Bearer ${this.env.OPENROUTER_API_KEY}`, "Content-Type": "application/json" },
      body
    });
    if (r.status === 403 && this.env.PROXY_SECRET) {
      r = await fetch("https://vercel-proxy-nine-black.vercel.app/api/v1/chat/completions", {
        method: "POST",
        headers: { Authorization: `Bearer ${this.env.PROXY_SECRET}`, "x-or-key": this.env.OPENROUTER_API_KEY, "Content-Type": "application/json" },
        body
      });
    }
    if (!r.ok || !r.body) throw new Error(`llm ${r.status}`);
    const dec = new TextDecoder(), enc = new TextEncoder();
    const marker = !!req.end_marker;
    let buf = "", finish = "", failed = false;
    return r.body.pipeThrough(new TransformStream({
      transform(chunk, ctl) {
        buf += dec.decode(chunk, { stream: true });
        let i;
        while ((i = buf.indexOf("\n")) >= 0) {
          const line = buf.slice(0, i).trim();
          buf = buf.slice(i + 1);
          if (!line.startsWith("data:")) continue;
          const d = line.slice(5).trim();
          if (d === "[DONE]") continue;
          try {
            const j = JSON.parse(d);
            if (j.error) failed = true;
            const c = j.choices?.[0];
            const t = c?.delta?.content;
            if (t) ctl.enqueue(enc.encode(t));
            if (c?.finish_reason) finish = String(c.finish_reason);
          } catch {
          }
        }
      },
      flush(ctl) {
        if (marker) ctl.enqueue(enc.encode(`\0END:${failed ? "error" : finish || "none"}`));
      }
    }));
  }
};
export {
  LLM,
  index_default as default
};
//# sourceMappingURL=index.js.map
