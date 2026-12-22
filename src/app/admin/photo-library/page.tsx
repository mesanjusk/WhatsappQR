import { PhotoLibraryClient } from "./photo-library-client";

export const metadata = { title: "Photo library" };
export const dynamic = "force-dynamic";

export default function PhotoLibraryPage() {
  return <PhotoLibraryClient />;
}
