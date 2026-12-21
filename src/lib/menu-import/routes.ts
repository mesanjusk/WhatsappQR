import "server-only";
import type { NextRequest } from "next/server";
import { body, route } from "../api";
import { audit } from "../audit";
import { toCsv } from "../csv";
import { oid } from "../db";
import { env } from "../env";
import { forbidden, HttpError, notFound } from "../errors";
import { revalidateMenu } from "../public-menu";
import { rateLimit } from "../ratelimit";
import { cols } from "../db";
import type { TenantContext } from "../auth/guards";
import { autoMap, MAX_IMPORT_FILE_BYTES, MAX_IMPORT_FILES } from "./fields";
import { commitImport, commitSchema, getImport, importInputSchema, listImports, planImport, publicImport, undoImport } from "./engine";
import { buildMenuWorkbook, loadMenu, menuCsv, menuRows, menuToJson, menuWorkbookData, SAMPLE, sampleJson } from "./export";
import { decodeUpload, parseImport } from "./parse";
import { attachFilePhoto, processLinkPhotos, skipMissingFiles } from "./photos";
import { MAX_UPLOAD_BYTES } from "../storage";
import { z } from "zod";

const photoAction = z.discriminatedUnion("action", [
  z.object({ action: z.literal("links") }),
  z.object({ action: z.literal("skip"), names: z.array(z.string().max(200)).max(5000) }),
]);

export type Need = "read" | "import" | "owner";
type Ctx = { params: Promise<Record<string, string>> };
/** Resolves the restaurant being worked on, from the session (dashboard) or the admin URL (super admin). */
export type Resolve = (ctx: Ctx, need: Need) => Promise<TenantContext>;

const XLSX = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
const file = (data: string | Buffer, type: string, name: string) =>
  new Response(typeof data === "string" ? data : new Uint8Array(data), {
    headers: { "Content-Type": type, "Content-Disposition": `attachment; filename="${name.replace(/[^\w.-]/g, "-")}"`, "Cache-Control": "no-store" },
  });
const fmt = (req: NextRequest) => {
  const f = req.nextUrl.searchParams.get("format") ?? "xlsx";
  if (!["xlsx", "csv", "json"].includes(f)) throw new HttpError(400, "Format must be xlsx, csv or json");
  return f as "xlsx" | "csv" | "json";
};
const assertImport = (t: TenantContext) => {
  // A super admin may import for any restaurant; restaurant users need the feature in their plan.
  if (!t.limits.importExport && t.user.role !== "SUPER_ADMIN") throw forbidden("Menu import is not included in this restaurant's plan");
};
async function importIdOf(ctx: Ctx) {
  const id = oid((await ctx.params).importId);
  if (!id) throw notFound("Import not found");
  return id;
}

export function importRoutes(resolve: Resolve) {
  return {
    parse: route<Ctx>(async (req, ctx) => {
      const t = await resolve(ctx, "import");
      assertImport(t);
      await rateLimit(`import-parse:${t.user._id.toHexString()}`, 60, 3600);
      const len = Number(req.headers.get("content-length") || 0);
      if (len > MAX_IMPORT_FILES * MAX_IMPORT_FILE_BYTES + 64 * 1024) throw new HttpError(413, "The upload is too large");
      const form = await req.formData().catch(() => null);
      const files = (form?.getAll("files") ?? []).filter((f): f is File => f instanceof File);
      if (!files.length) throw new HttpError(400, "Choose a file to import");
      if (files.length > MAX_IMPORT_FILES) throw new HttpError(400, `Upload at most ${MAX_IMPORT_FILES} files at a time`);
      const decoded = [];
      for (const f of files) {
        if (f.size > MAX_IMPORT_FILE_BYTES) throw new HttpError(400, `${f.name} is larger than 10 MB`);
        decoded.push(decodeUpload(f.name, Buffer.from(await f.arrayBuffer())));
      }
      const parsed = await parseImport(decoded);
      return { ...parsed, mapping: autoMap(parsed.headers), restaurant: t.restaurant.name };
    }),

    preview: route<Ctx>(async (req, ctx) => {
      const t = await resolve(ctx, "import");
      assertImport(t);
      const input = await body(req, importInputSchema);
      const plan = await planImport(t, input);
      return {
        restaurant: t.restaurant.name,
        canReplace: t.isOwner,
        summary: plan.summary,
        rows: plan.rows,
        newCategories: plan.newCategories,
        newSubcategories: plan.newSubcategories,
        limitError: plan.limitError,
        photos: plan.photos,
      };
    }),

    commit: route<Ctx>(async (req, ctx) => {
      const t = await resolve(ctx, "import");
      assertImport(t);
      await rateLimit(`import-commit:${t.user._id.toHexString()}`, 30, 3600);
      const input = await body(req, commitSchema);
      const result = await commitImport(t, input);
      await revalidateMenu(t.restaurantId);
      if (!result.replayed) await audit(t.user, "menu.import", { restaurantId: t.restaurantId, entityId: result.importId, meta: { mode: input.mode, fileName: input.fileName, ...result.totals } });
      return result;
    }),

    history: route<Ctx>(async (_req, ctx) => {
      const t = await resolve(ctx, "read");
      return { restaurant: t.restaurant.name, canUndo: t.isOwner, imports: await listImports(t) };
    }),

    /** Live progress of an import that is being saved, looked up by the key the browser chose. */
    progress: route<Ctx>(async (req, ctx) => {
      const t = await resolve(ctx, "read");
      const key = req.nextUrl.searchParams.get("key") ?? "";
      if (!/^[\w-]{8,64}$/.test(key)) throw new HttpError(400, "Invalid import key");
      const { menuImports } = await cols();
      const d = await menuImports.findOne({ restaurantId: t.restaurantId, key }, { projection: { status: 1, progress: 1 } });
      return d ? { found: true, status: d.status, progress: d.progress } : { found: false };
    }),

    historyItem: route<Ctx>(async (_req, ctx) => {
      const t = await resolve(ctx, "read");
      return publicImport(await getImport(t, await importIdOf(ctx)), t.restaurant.name);
    }),

    errors: route<Ctx>(async (_req, ctx) => {
      const t = await resolve(ctx, "read");
      const d = await getImport(t, await importIdOf(ctx));
      const rows: (string | number)[][] = [["Row", "Category", "Item Name", "Result", "Message"], ...d.issues.map((i) => [i.row, i.category, i.name, i.status, i.message])];
      const failedPhotos = (d.photos ?? []).filter((p) => p.status === "failed");
      if (failedPhotos.length) {
        const { menuItems } = await cols();
        const names = new Map((await menuItems.find({ _id: { $in: failedPhotos.map((p) => p.itemId) } }, { projection: { name: 1 } }).toArray()).map((x) => [x._id.toHexString(), x.name]));
        for (const p of failedPhotos) rows.push(["", "", names.get(p.itemId.toHexString()) ?? "", "photo not saved", `${p.ref}: ${p.error ?? "failed"}`]);
      }
      return file(toCsv(rows), "text/csv; charset=utf-8", `import-report-${d.createdAt.toISOString().slice(0, 10)}.csv`);
    }),

    /**
     * Saves the import's dish photos: a multipart upload (fields "name" and "file") for a photo file named in the
     * import, {action: "links"} to download the next few linked photos, or {action: "skip", names} for files not chosen.
     */
    photos: route<Ctx>(async (req, ctx) => {
      const t = await resolve(ctx, "import");
      const id = await importIdOf(ctx);
      await rateLimit(`import-photos:${t.user._id.toHexString()}`, 2000, 3600);
      if ((req.headers.get("content-type") ?? "").startsWith("multipart/form-data")) {
        const len = Number(req.headers.get("content-length") || 0);
        if (len > MAX_UPLOAD_BYTES + 64 * 1024) throw new HttpError(413, "Each photo must be 5 MB or smaller");
        const form = await req.formData().catch(() => null);
        const f = form?.get("file");
        const name = String(form?.get("name") ?? "");
        if (!(f instanceof File) || !name) throw new HttpError(400, "Choose a photo");
        const res = await attachFilePhoto(t, id, name, Buffer.from(await f.arrayBuffer()));
        await revalidateMenu(t.restaurantId);
        return res;
      }
      const a = await body(req, photoAction);
      const res = a.action === "links" ? await processLinkPhotos(t, id) : await skipMissingFiles(t, id, a.names);
      await revalidateMenu(t.restaurantId);
      return res;
    }),

    undo: route<Ctx>(async (_req, ctx) => {
      const t = await resolve(ctx, "owner");
      if (t.readOnlyReason) throw forbidden(t.readOnlyReason);
      const id = await importIdOf(ctx);
      const result = await undoImport(t, id, t.user.name);
      await revalidateMenu(t.restaurantId);
      await audit(t.user, "menu.import_undo", { restaurantId: t.restaurantId, entityId: id, meta: result });
      return result;
    }),

    backup: route<Ctx>(async (_req, ctx) => {
      const t = await resolve(ctx, "owner");
      const id = await importIdOf(ctx);
      const { menuImportBackups } = await cols();
      const b = await menuImportBackups.findOne({ importId: id, restaurantId: t.restaurantId });
      if (!b) throw notFound("No backup for this import");
      return file(b.data, "application/json", `${t.restaurant.slug}-menu-before-import-${b.createdAt.toISOString().slice(0, 10)}.json`);
    }),

    template: route<Ctx>(async (req, ctx) => {
      await resolve(ctx, "read");
      const f = fmt(req);
      if (f === "json") return file(JSON.stringify(sampleJson(), null, 2), "application/json", "sk-qr-menu-template.json");
      if (f === "csv") return file(menuCsv(SAMPLE.items), "text/csv; charset=utf-8", "sk-qr-menu-template.csv");
      return file(await buildMenuWorkbook(SAMPLE, { title: "SK QR Menu import template", template: true }), XLSX, "sk-qr-menu-template.xlsx");
    }),

    exportMenu: route<Ctx>(async (req, ctx) => {
      const t = await resolve(ctx, "read");
      const f = fmt(req);
      const m = await loadMenu(t.restaurantId);
      const name = `${t.restaurant.slug}-menu-${new Date().toISOString().slice(0, 10)}`;
      await audit(t.user, "menu.export", { restaurantId: t.restaurantId, meta: { format: f, items: m.items.length } });
      if (f === "json") return file(JSON.stringify(menuToJson(t.restaurant.name, m.cats, m.subs, m.items, env.appUrl), null, 2), "application/json", `${name}.json`);
      if (f === "csv") return file(menuCsv(menuRows(m, env.appUrl)), "text/csv; charset=utf-8", `${name}.csv`);
      return file(await buildMenuWorkbook(menuWorkbookData(m, env.appUrl), { title: `${t.restaurant.name} menu` }), XLSX, `${name}.xlsx`);
    }),
  };
}
