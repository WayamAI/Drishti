const ALLOWED_HOSTS = new Set(["docs.google.com", "drive.google.com"]);
const MAX_LENGTH = 2048;

export const GOOGLE_DOCS_URL_ERROR =
  "Only Google Docs or Drive links (https://docs.google.com/... or https://drive.google.com/...) are allowed";

export function isAllowedGoogleDocsUrl(value: string | null | undefined): value is string {
  if (typeof value !== "string") return false;
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > MAX_LENGTH) return false;

  try {
    const url = new URL(trimmed);
    return (
      url.protocol === "https:" &&
      ALLOWED_HOSTS.has(url.hostname) &&
      url.username === "" &&
      url.password === "" &&
      url.port === ""
    );
  } catch {
    return false;
  }
}