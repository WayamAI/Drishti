import { describe, expect, it } from "vitest";
import { sanitizeRedirectPath } from "@/lib/safeRedirect";

describe("sanitizeRedirectPath", () => {
  it.each(["/risks", "/", "/phi-flow?band=EXTREME"])("allows same-origin paths: %s", value => {
    expect(sanitizeRedirectPath(value)).toBe(value);
  });

  it.each([
    "//evil.example",
    "/\\evil.example",
    "https://evil.example",
    "evil.example",
    "",
  ])("falls back to / for unsafe or non-path values: %s", value => {
    expect(sanitizeRedirectPath(value)).toBe("/");
  });

  it("falls back to / for non-strings", () => {
    expect(sanitizeRedirectPath(null)).toBe("/");
    expect(sanitizeRedirectPath(undefined)).toBe("/");
  });
});
