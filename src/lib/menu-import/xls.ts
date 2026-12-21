/**
 * Minimal reader for legacy Excel 97–2003 (.xls, BIFF8) workbooks: cell text and
 * numbers only. Formulas are never evaluated; their cached results are used.
 */
import * as CFB from "cfb";

export class XlsError extends Error {}

const R = {
  BOF: 0x0809, EOF: 0x000a, BOUNDSHEET: 0x0085, SST: 0x00fc, CONTINUE: 0x003c, FILEPASS: 0x002f,
  LABELSST: 0x00fd, LABEL: 0x0204, NUMBER: 0x0203, RK: 0x027e, MULRK: 0x00bd, FORMULA: 0x0006, STRING: 0x0207, BOOLERR: 0x0205,
};
const MAX_CELLS = 400_000;

interface Rec { type: number; data: Buffer; offset: number }

function records(stream: Buffer, start = 0): Rec[] {
  const out: Rec[] = [];
  let p = start;
  while (p + 4 <= stream.length) {
    const type = stream.readUInt16LE(p);
    const len = stream.readUInt16LE(p + 2);
    if (p + 4 + len > stream.length) break;
    out.push({ type, data: stream.subarray(p + 4, p + 4 + len), offset: p });
    p += 4 + len;
    if (type === R.EOF && start > 0) break;
  }
  return out;
}

/** Reads strings from a record and its CONTINUE records (character data may switch width at boundaries). */
class SegReader {
  private seg = 0;
  private pos = 0;
  constructor(private segs: Buffer[]) {}
  private ensure() {
    while (this.seg < this.segs.length && this.pos >= this.segs[this.seg].length) {
      this.seg++;
      this.pos = 0;
    }
    if (this.seg >= this.segs.length) throw new XlsError("Unexpected end of string table");
  }
  u8() { this.ensure(); return this.segs[this.seg][this.pos++]; }
  u16() { return this.u8() | (this.u8() << 8); }
  u32() { return (this.u16() | (this.u16() << 16)) >>> 0; }
  skip(n: number) { for (let i = 0; i < n; i++) this.u8(); }
  chars(cch: number, high: boolean): string {
    let s = "";
    let left = cch;
    while (left > 0) {
      this.ensure();
      const buf = this.segs[this.seg];
      const width = high ? 2 : 1;
      const avail = Math.floor((buf.length - this.pos) / width);
      const n = Math.min(left, avail);
      if (n > 0) {
        s += high ? buf.subarray(this.pos, this.pos + n * 2).toString("utf16le") : buf.subarray(this.pos, this.pos + n).toString("latin1");
        this.pos += n * width;
        left -= n;
      }
      if (left > 0) {
        // Continue record: first byte is a new grbit with the character width.
        this.seg++;
        this.pos = 0;
        if (this.seg >= this.segs.length) throw new XlsError("Unexpected end of string table");
        high = (this.segs[this.seg][this.pos++] & 1) === 1;
      }
    }
    return s;
  }
  richString(): string {
    const cch = this.u16();
    const flags = this.u8();
    const runs = flags & 0x8 ? this.u16() : 0;
    const ext = flags & 0x4 ? this.u32() : 0;
    const s = this.chars(cch, (flags & 1) === 1);
    this.skip(runs * 4 + ext);
    return s;
  }
}

function shortString(d: Buffer, p: number): string {
  const cch = d[p];
  const high = d[p + 1] & 1;
  return high ? d.subarray(p + 2, p + 2 + cch * 2).toString("utf16le") : d.subarray(p + 2, p + 2 + cch).toString("latin1");
}
function unicodeString(d: Buffer, p: number): string {
  const cch = d.readUInt16LE(p);
  const high = d[p + 2] & 1;
  return high ? d.subarray(p + 3, p + 3 + cch * 2).toString("utf16le") : d.subarray(p + 3, p + 3 + cch).toString("latin1");
}
function rk(v: number): number {
  let n: number;
  if (v & 2) n = v >> 2;
  else {
    const b = Buffer.alloc(8);
    b.writeUInt32LE(v & 0xfffffffc, 4);
    n = b.readDoubleLE(0);
  }
  return v & 1 ? n / 100 : n;
}
const num = (n: number) => (Number.isInteger(n) ? String(n) : String(Math.round(n * 1e6) / 1e6));

export interface XlsSheet { name: string; rows: string[][] }

export function readXls(buf: Buffer): XlsSheet[] {
  let cfb: CFB.CFB$Container;
  try {
    cfb = CFB.read(buf, { type: "buffer" });
  } catch {
    throw new XlsError("This .xls file is damaged");
  }
  if (CFB.find(cfb, "EncryptedPackage")) throw new XlsError("Password-protected files are not supported. Remove the password and try again.");
  const entry = CFB.find(cfb, "Workbook") ?? CFB.find(cfb, "Book");
  if (!entry?.content) throw new XlsError("This is not an Excel workbook");
  if (entry.name === "Book") throw new XlsError("This .xls file is from Excel 95 or older. Open it in Excel and save as .xlsx.");
  const stream = Buffer.from(entry.content as Uint8Array);

  const globals = records(stream);
  const sheets: { name: string; pos: number }[] = [];
  const sst: string[] = [];
  for (let i = 0; i < globals.length; i++) {
    const r = globals[i];
    if (r.type === R.FILEPASS) throw new XlsError("Password-protected files are not supported. Remove the password and try again.");
    if (r.type === R.BOUNDSHEET && r.data[5] === 0) sheets.push({ pos: r.data.readUInt32LE(0), name: shortString(r.data, 6) });
    if (r.type === R.SST) {
      const segs = [r.data];
      for (let j = i + 1; j < globals.length && globals[j].type === R.CONTINUE; j++) segs.push(globals[j].data);
      const rd = new SegReader(segs);
      rd.u32();
      const unique = rd.u32();
      for (let k = 0; k < unique; k++) sst.push(rd.richString());
    }
    if (r.type === R.EOF) break;
  }

  let cells = 0;
  return sheets.map(({ name, pos }) => {
    const grid: string[][] = [];
    const put = (row: number, col: number, val: string) => {
      if (++cells > MAX_CELLS) throw new XlsError("This workbook has too many cells");
      if (row > 20000 || col > 255) return;
      (grid[row] ??= [])[col] = val;
    };
    let pendingFormula: [number, number] | null = null;
    for (const r of records(stream, pos)) {
      const d = r.data;
      switch (r.type) {
        case R.LABELSST: put(d.readUInt16LE(0), d.readUInt16LE(2), sst[d.readUInt32LE(6)] ?? ""); break;
        case R.LABEL: put(d.readUInt16LE(0), d.readUInt16LE(2), unicodeString(d, 6)); break;
        case R.NUMBER: put(d.readUInt16LE(0), d.readUInt16LE(2), num(d.readDoubleLE(6))); break;
        case R.RK: put(d.readUInt16LE(0), d.readUInt16LE(2), num(rk(d.readUInt32LE(6)))); break;
        case R.MULRK: {
          const row = d.readUInt16LE(0);
          const first = d.readUInt16LE(2);
          const n = (d.length - 6) / 6;
          for (let k = 0; k < n; k++) put(row, first + k, num(rk(d.readUInt32LE(4 + k * 6 + 2))));
          break;
        }
        case R.FORMULA: {
          const row = d.readUInt16LE(0);
          const col = d.readUInt16LE(2);
          if (d.readUInt16LE(12) === 0xffff) {
            const t = d[6];
            if (t === 0) pendingFormula = [row, col];
            else if (t === 1) put(row, col, d[8] ? "TRUE" : "FALSE");
          } else put(row, col, num(d.readDoubleLE(6)));
          break;
        }
        case R.STRING:
          if (pendingFormula) put(pendingFormula[0], pendingFormula[1], unicodeString(d, 0));
          pendingFormula = null;
          break;
        case R.BOOLERR: if (d[7] === 0) put(d.readUInt16LE(0), d.readUInt16LE(2), d[6] ? "TRUE" : "FALSE"); break;
      }
    }
    const rows: string[][] = [];
    for (let i = 0; i < grid.length; i++) rows.push(Array.from(grid[i] ?? [], (c) => (c ?? "").trim()));
    return { name, rows };
  });
}
