import { describe, expect, it } from "vitest";

import * as taint from "@/lib/taint";

describe("lib/taint", () => {
  it("does not offer unique-value tainting", () => {
    // React keeps unique-value taints per process, keyed by the string. Using
    // it on the giver's friend id made the giver's dashboard return 500 right
    // after a receiver opened the play page. If this fails, read the comment
    // in lib/taint.ts before adding it back.
    expect(Object.keys(taint)).toEqual(["taintObjectReference"]);
  });

  it("is a harmless no-op outside the react-server build", () => {
    // Unit tests run without Next's experimental React, where the taint API
    // is undefined. The wrapper must not throw there.
    expect(() => taint.taintObjectReference("message", {})).not.toThrow();
  });
});
