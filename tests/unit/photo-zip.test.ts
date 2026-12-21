import { zipSync } from "fflate";
import { describe, expect, it } from "vitest";
import { photoKey } from "@/lib/menu-import/fields";
import { checkPhotos, expandZips } from "@/components/menu-import/photos-client";

const jpg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]);
const zipFile = (entries: Record<string, Uint8Array>, name = "photos.zip") => new File([zipSync(entries) as BlobPart], name);

describe("photo zips", () => {
  it("matches photo names without case, spaces or extension", () => {
    expect(photoKey(" Paneer-Tikka.PNG ")).toBe(photoKey("paneer-tikka.jpg"));
    expect(photoKey("a.webp")).toBe("a");
    expect(photoKey("a.jpg")).not.toBe(photoKey("b.jpg"));
  });

  it("opens a zip and keeps only the photos, by file name", async () => {
    const files = await expandZips([
      zipFile({ "Lavish/aloo-poha.jpg": jpg, "Lavish/samosa.PNG": jpg, "__MACOSX/Lavish/._aloo-poha.jpg": jpg, "notes.txt": jpg, ".DS_Store": jpg }),
      new File([jpg], "loose.jpg"),
    ]);
    expect(files.map((f) => f.name).sort()).toEqual(["aloo-poha.jpg", "loose.jpg", "samosa.PNG"]);
    expect(files.find((f) => f.name === "aloo-poha.jpg")!.type).toBe("image/jpeg");
    expect(new Uint8Array(await files[0].arrayBuffer()).slice(0, 3)).toEqual(jpg.slice(0, 3));
    expect(checkPhotos(files)).toBeNull();
  });

  it("explains zips it cannot use", async () => {
    await expect(expandZips([zipFile({ "readme.txt": jpg })])).rejects.toThrow(/no JPG, PNG or WebP/);
    await expect(expandZips([new File([new Uint8Array([1, 2, 3, 4])], "broken.zip")])).rejects.toThrow(/could not be opened/);
  });
});
