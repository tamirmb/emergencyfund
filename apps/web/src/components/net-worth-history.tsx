import { currencyExponent, formatMinor, type HistoryRange } from "@emergencyfund/shared";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { historyQuery } from "../lib/api";

const ranges: { value: HistoryRange; label: string; phrase: string }[] = [
  { value: "1M", label: "1M", phrase: "past month" },
  { value: "3M", label: "3M", phrase: "past 3 months" },
  { value: "6M", label: "6M", phrase: "past 6 months" },
  { value: "1Y", label: "1Y", phrase: "past year" },
  { value: "ALL", label: "All", phrase: "all time" },
];

const shortDate = new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric", timeZone: "UTC" });
const longDate = new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeZone: "UTC" });
const asDate = (value: string) => new Date(`${value}T00:00:00Z`);

/**
 * Net worth over time with a range selector. Single series, so no legend: the card title names it.
 * @param memberId Member to chart, or null for the household.
 */
export function NetWorthHistory({ memberId }: { memberId: string | null }) {
  const [range, setRange] = useState<HistoryRange>("3M");
  const { data, isPending, isError } = useQuery(historyQuery(range));

  const currency = data?.currency ?? "USD";
  const divisor = 10 ** currencyExponent(currency);
  const compact = new Intl.NumberFormat(undefined, { style: "currency", currency, notation: "compact" });
  const points = (data?.points ?? []).map((point) => {
    const minor = memberId ? (point.members[memberId] ?? "0") : point.household.netWorthMinor;
    return { date: point.date, minor, value: Number(minor) / divisor };
  });
  const first = points[0];
  const last = points.at(-1);
  const phrase = ranges.find((option) => option.value === range)?.phrase;

  return (
    <section className="space-y-4 rounded-2xl border border-stone-200 bg-white p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-sm font-medium text-stone-500">Net worth over time</h2>
          {first && last && points.length > 1 && (
            <Change first={first.minor} last={last.minor} currency={currency} phrase={phrase ?? ""} />
          )}
        </div>
        <fieldset className="inline-flex rounded-lg border-0 bg-stone-100 p-1 text-xs">
          <legend className="sr-only">Time range</legend>
          {ranges.map((option) => (
            <button
              key={option.value}
              type="button"
              aria-pressed={range === option.value}
              onClick={() => setRange(option.value)}
              className={`rounded-md px-2.5 py-1 transition ${range === option.value ? "bg-white font-medium shadow-sm" : "text-stone-500 hover:text-stone-900"}`}
            >
              {option.label}
            </button>
          ))}
        </fieldset>
      </div>

      {isPending ? (
        <div className="h-56 animate-pulse rounded-lg bg-stone-100" />
      ) : isError ? (
        <p className="py-16 text-center text-sm text-red-600">Couldn't load history.</p>
      ) : points.length < 2 ? (
        <p className="py-16 text-center text-sm text-stone-500">
          History builds up as balances sync each day. Check back tomorrow.
        </p>
      ) : (
        <>
          <div className="h-56">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={points} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
                <CartesianGrid vertical={false} stroke="#e7e5e4" strokeWidth={1} />
                <XAxis
                  dataKey="date"
                  tickFormatter={(value: string) => shortDate.format(asDate(value))}
                  tick={{ fill: "#78716c", fontSize: 12 }}
                  axisLine={false}
                  tickLine={false}
                  minTickGap={40}
                />
                <YAxis
                  tickFormatter={(value: number) => compact.format(value)}
                  tick={{ fill: "#78716c", fontSize: 12 }}
                  axisLine={false}
                  tickLine={false}
                  width={64}
                  domain={["auto", "auto"]}
                />
                <Tooltip
                  cursor={{ stroke: "#a8a29e", strokeWidth: 1 }}
                  content={({ active, payload }) => {
                    const point = payload?.[0]?.payload as (typeof points)[number] | undefined;
                    if (!active || !point) return null;
                    return (
                      <div className="rounded-lg bg-white px-3 py-2 text-sm shadow-md ring-1 ring-stone-200">
                        <p className="text-stone-500">{longDate.format(asDate(point.date))}</p>
                        <p className="font-medium tabular-nums">{formatMinor(point.minor, currency)}</p>
                      </div>
                    );
                  }}
                />
                <Line
                  type="linear"
                  dataKey="value"
                  stroke="var(--color-brand)"
                  strokeWidth={2}
                  strokeLinejoin="round"
                  strokeLinecap="round"
                  dot={false}
                  activeDot={{ r: 4, fill: "var(--color-brand)", stroke: "#ffffff", strokeWidth: 2 }}
                  isAnimationActive={false}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
          <details className="text-sm">
            <summary className="cursor-pointer text-stone-500 hover:text-stone-900">View as table</summary>
            <div className="mt-2 max-h-64 overflow-y-auto">
              <table className="w-full tabular-nums">
                <thead className="text-left text-stone-500">
                  <tr>
                    <th className="py-1 font-medium">Date</th>
                    <th className="py-1 text-right font-medium">Net worth</th>
                  </tr>
                </thead>
                <tbody>
                  {[...points].reverse().map((point) => (
                    <tr key={point.date} className="border-t border-stone-100">
                      <td className="py-1">{longDate.format(asDate(point.date))}</td>
                      <td className="py-1 text-right">{formatMinor(point.minor, currency)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </details>
        </>
      )}
    </section>
  );
}

/** Change between the first and last point, with direction in words and a sign, never color alone. */
function Change({ first, last, currency, phrase }: { first: string; last: string; currency: string; phrase: string }) {
  const delta = BigInt(last) - BigInt(first);
  const base = BigInt(first);
  const percent = base === 0n ? null : (Number(delta) / Math.abs(Number(base))) * 100;
  const direction = delta > 0n ? "Up" : delta < 0n ? "Down" : "No change";
  const magnitude = formatMinor(delta < 0n ? -delta : delta, currency);
  return (
    <p className="text-sm text-stone-700 tabular-nums">
      {direction}
      {delta !== 0n && ` ${magnitude}`}
      {percent !== null && delta !== 0n && ` (${Math.abs(percent).toFixed(1)}%)`}{" "}
      <span className="text-stone-500">{phrase}</span>
    </p>
  );
}
