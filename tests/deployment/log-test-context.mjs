// Older extraction fixtures remove imports before evaluating a method. Supply
// the same logging dependencies as the production module, without stubbing them.
import * as logging from '../../relink-relay/live/observability.js';
Object.assign(globalThis, logging, {
  boundarySpan: logging.logSpan,
  projectLog: logging.createLogger('fixture', 'extracted-method'),
});
