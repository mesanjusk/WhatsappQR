/**
 * Inspects a .xlsx (zip) central directory before any decompression, to reject
 * zip bombs, macro-enabled workbooks and encrypted or malformed archives.
 */
export const ZIP_LIMITS = { maxEntries: 2000, maxTotalUncompressed: 80 * 1024 * 1024, maxEntryUncompressed: 50 * 1024 * 1024, maxRatio: 200 };

export function inspectXlsxZip(buf: Buffer): string | null {
  if (buf.length < 22 || buf.readUInt32LE(0) !== 0x04034b50) return "This is not a valid .xlsx file";
  // End of central directory record: search backwards (comment may follow, max 64 KB).
  let eocd = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 22 - 0xffff); i--) {
    if (buf.readUInt32LE(i) === 0x06054b50) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) return "This .xlsx file is damaged";
  const entries = buf.readUInt16LE(eocd + 10);
  const cdSize = buf.readUInt32LE(eocd + 12);
  const cdOffset = buf.readUInt32LE(eocd + 16);
  if (entries === 0xffff || cdOffset === 0xffffffff) return "This .xlsx file uses an unsupported zip format";
  if (entries > ZIP_LIMITS.maxEntries) return "This .xlsx file has too many parts";
  if (cdOffset + cdSize > buf.length) return "This .xlsx file is damaged";
  let p = cdOffset;
  let total = 0;
  let hasWorkbook = false;
  for (let n = 0; n < entries; n++) {
    if (p + 46 > buf.length || buf.readUInt32LE(p) !== 0x02014b50) return "This .xlsx file is damaged";
    const flags = buf.readUInt16LE(p + 8);
    const compressed = buf.readUInt32LE(p + 20);
    const size = buf.readUInt32LE(p + 24);
    const nameLen = buf.readUInt16LE(p + 28);
    const extraLen = buf.readUInt16LE(p + 30);
    const commentLen = buf.readUInt16LE(p + 32);
    const name = buf.subarray(p + 46, p + 46 + nameLen).toString("utf8");
    if (flags & 0x1) return "Password-protected files are not supported. Remove the password and try again.";
    if (size === 0xffffffff || compressed === 0xffffffff) return "This .xlsx file uses an unsupported zip format";
    if (/vbaProject\.bin$/i.test(name) || /\.(bin|exe|dll|js|vbs)$/i.test(name) && !/^xl\/(printerSettings|embeddings)\//i.test(name))
      return "Files with macros or scripts are not allowed. Save the workbook as a normal .xlsx file.";
    if (name === "xl/workbook.xml") hasWorkbook = true;
    if (size > ZIP_LIMITS.maxEntryUncompressed) return "This .xlsx file is too large when unpacked";
    if (size > 1024 * 1024 && compressed > 0 && size / compressed > ZIP_LIMITS.maxRatio) return "This .xlsx file looks like a zip bomb and was rejected";
    total += size;
    if (total > ZIP_LIMITS.maxTotalUncompressed) return "This .xlsx file is too large when unpacked";
    p += 46 + nameLen + extraLen + commentLen;
  }
  if (!hasWorkbook) return "This is not an Excel workbook";
  return null;
}
