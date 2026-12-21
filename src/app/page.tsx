import Link from "next/link";
import { BarChart3, Globe2, Languages, Palette, QrCode, RefreshCw, Smartphone, UtensilsCrossed } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";

const features = [
  { icon: QrCode, title: "Permanent QR codes", text: "Print once. Prices and dishes update instantly without reprinting." },
  { icon: Smartphone, title: "Mobile-first menu", text: "Fast on slow internet, no app or login needed for customers." },
  { icon: Languages, title: "English, हिन्दी, मराठी", text: "Show every dish in your guests' language." },
  { icon: Palette, title: "Beautiful themes", text: "Classic, photo cards, minimal, premium dark and traditional designs." },
  { icon: RefreshCw, title: "Instant updates", text: "Mark items sold out or set today's specials in a tap." },
  { icon: BarChart3, title: "Scan analytics", text: "See daily scans, busiest tables and popular dishes." },
  { icon: UtensilsCrossed, title: "Excel import", text: "Bring your existing menu over in minutes." },
  { icon: Globe2, title: "Table-wise QR", text: "Separate QR codes for every table, ready for print." },
];

export default function LandingPage() {
  return (
    <div className="min-h-dvh bg-white text-slate-900">
      <header className="mx-auto flex max-w-6xl items-center justify-between px-4 py-4">
        <Link href="/" className="flex items-center gap-2 font-bold">
          <img src="/favicon.svg" alt="" className="size-9" />
          <span>SK QR Menu</span>
        </Link>
        <Link href="/login" className={buttonVariants({ variant: "outline", size: "sm" })}>Restaurant login</Link>
      </header>
      <main>
        <section className="mx-auto grid max-w-6xl items-center gap-10 px-4 py-14 md:grid-cols-2 md:py-24">
          <div>
            <p className="inline-flex rounded-full bg-orange-50 px-3 py-1 text-sm font-semibold text-orange-700">Digital menus for Indian restaurants</p>
            <h1 className="mt-4 text-4xl font-extrabold leading-tight tracking-tight sm:text-5xl">
              One QR code.<br /><span className="text-teal-700">Always the latest menu.</span>
            </h1>
            <p className="mt-4 max-w-lg text-lg text-slate-600">
              SK QR Menu gives your restaurant a beautiful, fast, multilingual digital menu that guests open by scanning a QR code — no app, no printing costs when prices change.
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <a href="https://wa.me/?text=I%27m%20interested%20in%20SK%20QR%20Menu" className={buttonVariants({ size: "lg" })}>Get started on WhatsApp</a>
              <Link href="/login" className={buttonVariants({ variant: "outline", size: "lg" })}>Sign in</Link>
            </div>
          </div>
          <div className="relative mx-auto w-full max-w-sm">
            <div className="rounded-[2.5rem] border-8 border-slate-900 bg-slate-50 p-4 shadow-2xl">
              <div className="h-28 rounded-2xl bg-gradient-to-br from-teal-600 to-orange-400" />
              <div className="-mt-8 ml-3 size-16 rounded-2xl border-4 border-white bg-teal-700" />
              <div className="mt-2 h-4 w-2/3 rounded bg-slate-300" />
              <div className="mt-4 flex gap-2">{["Starters", "Main", "Breads"].map((c, i) => <span key={c} className={`rounded-full px-3 py-1 text-xs font-semibold ${i === 0 ? "bg-teal-700 text-white" : "bg-slate-200"}`}>{c}</span>)}</div>
              {[1, 2, 3].map((i) => (
                <div key={i} className="mt-3 flex gap-3 rounded-xl bg-white p-3 shadow-sm">
                  <div className="flex-1 space-y-2"><div className="h-3 w-3/4 rounded bg-slate-300" /><div className="h-3 w-1/3 rounded bg-teal-200" /></div>
                  <div className="size-14 rounded-lg bg-orange-100" />
                </div>
              ))}
            </div>
          </div>
        </section>
        <section className="bg-slate-50 py-16">
          <div className="mx-auto max-w-6xl px-4">
            <h2 className="text-center text-3xl font-bold">Everything your restaurant needs</h2>
            <div className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {features.map((f) => (
                <div key={f.title} className="rounded-2xl border bg-white p-5">
                  <f.icon className="size-6 text-teal-700" />
                  <h3 className="mt-3 font-semibold">{f.title}</h3>
                  <p className="mt-1 text-sm text-slate-600">{f.text}</p>
                </div>
              ))}
            </div>
          </div>
        </section>
      </main>
      <footer className="border-t py-8 text-center text-sm text-slate-500">© {new Date().getFullYear()} S K Digital – Mahi Creation · SK QR Menu</footer>
    </div>
  );
}
