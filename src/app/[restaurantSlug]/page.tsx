import type { Metadata } from "next";
import { notFound, permanentRedirect } from "next/navigation";
import { MenuView } from "@/components/menu/menu-view";
import { getPublicMenu } from "@/lib/public-menu";
import { ui } from "@/lib/i18n";
import { imgUrl } from "@/lib/format";
import { isValidSlug } from "@/lib/slug";

type Props = { params: Promise<{ restaurantSlug: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> };

const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? null;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { restaurantSlug } = await params;
  if (!/^[a-z0-9-]{3,60}$/.test(restaurantSlug)) return {};
  const res = await getPublicMenu(restaurantSlug);
  if (res.kind !== "ok") return { title: "Menu", robots: { index: false } };
  const r = res.menu.restaurant;
  const description = r.description || `View the digital menu of ${r.name}${r.city ? `, ${r.city}` : ""}. Prices, today's specials and more.`;
  const image = r.cover?.url || r.logo?.url;
  return {
    title: `${r.name} – Menu`,
    description,
    alternates: { canonical: `/${r.slug}` },
    openGraph: { title: `${r.name} – Menu`, description, images: image ? [imgUrl(image, 1200)] : undefined, type: "website" },
  };
}

export default async function PublicMenuPage({ params, searchParams }: Props) {
  const { restaurantSlug } = await params;
  const sp = await searchParams;
  if (!isValidSlug(restaurantSlug)) notFound();
  const res = await getPublicMenu(restaurantSlug);
  if (res.kind === "not_found") notFound();
  if (res.kind === "redirect") {
    const qs = new URLSearchParams(Object.entries(sp).flatMap(([k, v]) => (v == null ? [] : (Array.isArray(v) ? v : [v]).map((x) => [k, x] as [string, string])))).toString();
    permanentRedirect(`/${res.slug}${qs ? `?${qs}` : ""}`);
  }
  if (res.kind === "unavailable") {
    const r = res.restaurant;
    return (
      <main className="flex min-h-dvh flex-col items-center justify-center gap-4 bg-stone-50 p-6 text-center text-stone-800">
        {r.logo?.url && <img src={imgUrl(r.logo.url, 200)} alt="" className="size-20 rounded-2xl object-contain" />}
        <h1 className="text-2xl font-bold">{r.name}</h1>
        <div>
          <p className="font-semibold">{ui("en", "unavailableTitle")}</p>
          <p className="mt-1 max-w-sm text-sm text-stone-600">{ui("en", "unavailableBody")}</p>
          <p className="mt-1 text-sm text-stone-600 font-deva">{ui("hi", "unavailableTitle")}</p>
        </div>
        {r.mobile && <a className="rounded-full bg-stone-900 px-5 py-2 text-sm font-semibold text-white" href={`tel:${r.mobile.replace(/[^\d+]/g, "")}`}>Call {r.mobile}</a>}
        <p className="mt-8 text-xs text-stone-500">Powered by S K Digital – Mahi Creation</p>
      </main>
    );
  }
  const menu = res.menu;
  const tableCode = one(sp.t);
  const tableLabel = tableCode ? menu.tables[tableCode] ?? null : null;
  const r = menu.restaurant;
  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "Restaurant",
    name: r.name,
    image: r.cover?.url || r.logo?.url || undefined,
    telephone: r.mobile || undefined,
    address: r.address ? { "@type": "PostalAddress", streetAddress: r.address, addressLocality: r.city, addressRegion: r.state, postalCode: r.pincode, addressCountry: "IN" } : undefined,
    servesCuisine: r.type || undefined,
    hasMenu: {
      "@type": "Menu",
      hasMenuSection: menu.categories.map((c) => ({
        "@type": "MenuSection",
        name: c.name,
        hasMenuItem: menu.items.filter((i) => i.categoryId === c.id).slice(0, 50).map((i) => ({
          "@type": "MenuItem", name: i.name, description: i.description || undefined,
          offers: { "@type": "Offer", price: i.discountPrice ?? i.price, priceCurrency: "INR" },
        })),
      })),
    },
  };
  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c") }} />
      <MenuView menu={menu} tableCode={tableLabel ? tableCode : null} tableLabel={tableLabel} source={one(sp.s)} />
    </>
  );
}
