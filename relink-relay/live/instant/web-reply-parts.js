// Each part of a web reply is recorded in the thread as it is emitted to the page.
export function webReplyParts(emit, record) {
  return async (value, extra) => {
    record(value);
    return extra ? emit(value, extra) : emit(value);
  };
}
