export function csvBlob(rows: readonly (readonly unknown[])[]): Blob {
  const content = rows.map(row => row.map(value => {
    const text = value == null ? "" : String(value);
    return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
  }).join(",")).join("\r\n");
  return new Blob([`${content}\r\n`], { type: "text/csv;charset=utf-8" });
}