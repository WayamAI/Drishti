import { describe, expect, it } from "vitest";
import { isAllowedGoogleDocsUrl } from "@/lib/googleDocsUrl";

describe("isAllowedGoogleDocsUrl", () => {
  it.each([
    "https://docs.google.com/document/d/abc/edit",
    "https://drive.google.com/drive/folders/abc",
  ])("allows exact Google Docs/Drive hosts: %s", value => {
    expect(isAllowedGoogleDocsUrl(value)).toBe(true);
  });

  it.each([
    "http://docs.google.com/document/d/abc/edit",
    "https://docs.google.com.evil.com/document/d/abc",
    "https://docs.google.com@evil.com/document/d/abc",
    "https://user:pass@docs.google.com/document/d/abc",
    "https://docs.google.com:8443/document/d/abc",
    "javascript:alert(1)",
    "not a URL",
    `https://docs.google.com/${"a".repeat(2048)}`,
  ])("rejects unsafe or invalid URLs: %s", value => {
    expect(isAllowedGoogleDocsUrl(value)).toBe(false);
  });

  it("rejects empty values and non-strings", () => {
    expect(isAllowedGoogleDocsUrl("")).toBe(false);
    expect(isAllowedGoogleDocsUrl(null)).toBe(false);
    expect(isAllowedGoogleDocsUrl(undefined)).toBe(false);
  });
});