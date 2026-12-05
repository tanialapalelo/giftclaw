import * as React from "react";

// React's taint APIs only exist in the experimental react-server build, which
// Next.js uses when `experimental.taint` is on (see next.config.ts). Outside
// that build (unit tests, client bundles) they are undefined, so this wrapper
// becomes a no-op instead of crashing.
//
// Only object-reference tainting is offered, on purpose. Unique-value tainting
// (experimental_taintUniqueValue) is process-wide and keyed by the string
// value, not by request or audience. Tainting the giver's friend id while
// serving a receiver would make the giver's own dashboard fail with a 500 for
// as long as that object stays alive. It is only safe for values no page may
// ever send, such as API keys. Keep private ids off receiver pages by
// selecting only the fields they need.
type TaintApi = {
  experimental_taintObjectReference?: (message: string, object: object) => void;
};

const taintApi = React as unknown as TaintApi;

export function taintObjectReference(message: string, object: object) {
  taintApi.experimental_taintObjectReference?.(message, object);
}
