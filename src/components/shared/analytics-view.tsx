"use client";

import * as React from "react";
import { Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis, Legend } from "recharts";
import { Download, Eye, QrCode, Users, MousePointerClick, ShoppingBag } from "lucide-react";
import { api } from "@/lib/client-api";
import type { AnalyticsResult } from "@/lib/analytics";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input, Select } from "@/components/ui/form";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState, Skeleton, StatCard, Tabs } from "@/components/ui/misc";

const COLORS = ["#0f766e", "#f97316", "#6366f1"];

export function AnalyticsView({ endpoint, exportEndpoint, restaurants }: { endpoint: string; exportEndpoint: string; restaurants?: { id: string; name: string }[] }) {
  const [days, setDays] = React.useState("30");
  const [from, setFrom] = React.useState("");
  const [to, setTo] = React.useState("");
  const [rid, setRid] = React.useState("");
  const [period, setPeriod] = React.useState<"daily" | "weekly" | "monthly">("daily");
  const [loaded, setLoaded] = React.useState<{ qs: string; data: AnalyticsResult } | null>(null);
  const [error, setError] = React.useState<string | null>(null);

  const qs = React.useMemo(() => {
    const p = new URLSearchParams();
    if (days === "custom") {
      if (from) p.set("from", from);
      if (to) p.set("to", to);
    } else p.set("days", days);
    if (rid) p.set("restaurantId", rid);
    return p.toString();
  }, [days, from, to, rid]);

  const data = loaded?.qs === qs ? loaded.data : null;
  React.useEffect(() => {
    let alive = true;
    api<AnalyticsResult>(`${endpoint}?${qs}`).then((d) => alive && setLoaded({ qs, data: d })).catch((e) => alive && setError(e.message));
    return () => {
      alive = false;
    };
  }, [endpoint, qs]);

  const series =
    data &&
    (period === "daily"
      ? data.daily.map((d) => ({ label: d.day.slice(5), visits: d.visits, unique: d.unique }))
      : period === "weekly"
        ? data.weekly.map((d) => ({ label: d.week, visits: d.visits }))
        : data.monthly.map((d) => ({ label: d.month, visits: d.visits })));

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end gap-2">
        <Select className="w-44" value={days} onChange={(e) => setDays(e.target.value)} aria-label="Date range">
          <option value="7">Last 7 days</option>
          <option value="30">Last 30 days</option>
          <option value="90">Last 90 days</option>
          <option value="365">Last 12 months</option>
          <option value="custom">Custom range</option>
        </Select>
        {days === "custom" && (
          <>
            <Input type="date" className="w-40" value={from} onChange={(e) => setFrom(e.target.value)} aria-label="From" />
            <Input type="date" className="w-40" value={to} onChange={(e) => setTo(e.target.value)} aria-label="To" />
          </>
        )}
        {restaurants && (
          <Select className="w-56" value={rid} onChange={(e) => setRid(e.target.value)} aria-label="Restaurant">
            <option value="">All restaurants</option>
            {restaurants.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
          </Select>
        )}
        <a className={buttonVariants({ variant: "outline", className: "ml-auto" })} href={`${exportEndpoint}?${qs}`}><Download /> Download report (CSV)</a>
      </div>

      {error && <p className="text-sm text-destructive">{error}</p>}
      {!data ? (
        <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">{Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-28" />)}</div>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
            <StatCard label="Menu visits" value={data.totals.visits} icon={<Eye />} hint="All landings (raw count)" />
            <StatCard label="Estimated unique visitors" value={data.totals.estimatedUnique} icon={<Users />} hint="Sum of daily unique devices" tone="success" />
            <StatCard label="QR scans" value={data.totals.qr + data.totals.table} icon={<QrCode />} hint={`${data.totals.table} from table QR codes`} tone="warning" />
            <StatCard label="Direct / shared link" value={data.totals.direct} icon={<MousePointerClick />} />
            {data.totals.whatsappOrders > 0 && <StatCard label="WhatsApp orders sent" value={data.totals.whatsappOrders} icon={<ShoppingBag />} hint="Guests who tapped “Send order”" tone="success" />}
          </div>
          {data.totals.visits === 0 ? (
            <EmptyState icon={<QrCode />} title="No visits in this period yet" description="Visits appear here as soon as customers scan your QR code. Your own preview visits are not counted." />
          ) : (
            <>
              <Card>
                <CardHeader className="flex-row items-center justify-between">
                  <CardTitle>Visits over time</CardTitle>
                  <Tabs value={period} onChange={setPeriod} tabs={[{ value: "daily", label: "Daily" }, { value: "weekly", label: "Weekly" }, { value: "monthly", label: "Monthly" }]} />
                </CardHeader>
                <CardContent className="h-72">
                  <ResponsiveContainer width="100%" height="100%">
                    {period === "daily" ? (
                      <AreaChart data={series!}>
                        <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                        <XAxis dataKey="label" fontSize={12} tickLine={false} />
                        <YAxis allowDecimals={false} fontSize={12} tickLine={false} width={36} />
                        <Tooltip contentStyle={{ background: "var(--card)", border: "1px solid var(--border)", borderRadius: 8 }} />
                        <Legend />
                        <Area type="monotone" dataKey="visits" name="Visits" stroke="#0f766e" fill="#0f766e33" strokeWidth={2} />
                        <Area type="monotone" dataKey="unique" name="Est. unique" stroke="#f97316" fill="#f9731622" strokeWidth={2} />
                      </AreaChart>
                    ) : (
                      <BarChart data={series!}>
                        <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                        <XAxis dataKey="label" fontSize={12} tickLine={false} />
                        <YAxis allowDecimals={false} fontSize={12} tickLine={false} width={36} />
                        <Tooltip contentStyle={{ background: "var(--card)", border: "1px solid var(--border)", borderRadius: 8 }} />
                        <Bar dataKey="visits" name="Visits" fill="#0f766e" radius={[4, 4, 0, 0]} />
                      </BarChart>
                    )}
                  </ResponsiveContainer>
                </CardContent>
              </Card>
              <div className="grid gap-4 lg:grid-cols-3">
                <Card>
                  <CardHeader><CardTitle>Devices</CardTitle></CardHeader>
                  <CardContent className="h-60">
                    <ResponsiveContainer width="100%" height="100%">
                      <PieChart>
                        <Pie data={data.devices} dataKey="count" nameKey="device" innerRadius={50} outerRadius={80} paddingAngle={2}>
                          {data.devices.map((_, i) => <Cell key={i} fill={COLORS[i % COLORS.length]} />)}
                        </Pie>
                        <Legend />
                        <Tooltip />
                      </PieChart>
                    </ResponsiveContainer>
                  </CardContent>
                </Card>
                <RankCard title="Popular categories" rows={data.topCategories} empty="No category taps yet" />
                <RankCard title="Most viewed dishes" rows={data.topItems} empty="No dish views yet" />
              </div>
              <div className="grid gap-4 lg:grid-cols-2">
                {data.tables.length > 0 && <RankCard title="Table-wise visits" rows={data.tables.map((t) => ({ name: t.table, count: t.count }))} empty="" />}
                {data.topRestaurants.length > 0 && <RankCard title="Top restaurants" rows={data.topRestaurants} empty="" />}
              </div>
            </>
          )}
        </>
      )}
    </div>
  );
}

function RankCard({ title, rows, empty }: { title: string; rows: { name: string; count: number }[]; empty: string }) {
  const max = Math.max(1, ...rows.map((r) => r.count));
  return (
    <Card>
      <CardHeader><CardTitle>{title}</CardTitle></CardHeader>
      <CardContent>
        {rows.length === 0 ? (
          <p className="text-sm text-muted-foreground">{empty}</p>
        ) : (
          <ul className="space-y-2.5">
            {rows.map((r) => (
              <li key={r.name} className="text-sm">
                <div className="flex justify-between gap-2"><span className="truncate">{r.name}</span><span className="font-semibold tabular-nums">{r.count}</span></div>
                <div className="mt-1 h-1.5 rounded-full bg-muted"><div className="h-1.5 rounded-full bg-primary" style={{ width: `${(r.count / max) * 100}%` }} /></div>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}

export { Button };
