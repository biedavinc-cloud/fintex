import { useEffect, useState } from "react";

const SESSIONS = [
  { city: "Sydney", flag: "🇦🇺", tz: "Australia/Sydney", open: 22, close: 7, color: "#6366F1" },
  { city: "Tokyo", flag: "🇯🇵", tz: "Asia/Tokyo", open: 0, close: 9, color: "#0EA5E9" },
  { city: "Londres", flag: "🇬🇧", tz: "Europe/London", open: 8, close: 17, color: "#10B981" },
  { city: "New York", flag: "🇺🇸", tz: "America/New_York", open: 13, close: 22, color: "#F59E0B" },
];

const OVERLAPS = [
  { label: "Londres × New York", window: "13:00 – 17:00 UTC", note: "Liquidité maximale, spreads les plus serrés sur les majeures" },
  { label: "Tokyo × Londres", window: "08:00 – 09:00 UTC", note: "Meilleur créneau pour EUR/JPY et GBP/JPY" },
  { label: "Sydney × Tokyo", window: "00:00 – 07:00 UTC", note: "Paires AUD et NZD les plus actives" },
];

const utcHour = (date) => date.getUTCHours() + date.getUTCMinutes() / 60;

function segments(session) {
  if (session.open < session.close) return [[session.open, session.close]];
  return [
    [session.open, 24],
    [0, session.close],
  ];
}

function stateOf(session, now) {
  const hour = utcHour(now);
  // Forex is shut from Friday 22:00 to Sunday 21:00 UTC.
  const day = now.getUTCDay();
  const weekend = day === 6 || (day === 0 && hour < 21) || (day === 5 && hour >= 22);
  const open = !weekend && segments(session).some(([from, to]) => hour >= from && hour < to);
  const target = open ? session.close : session.open;
  let diff = target - hour;
  if (diff <= 0) diff += 24;
  const hours = Math.floor(diff);
  const minutes = Math.round((diff - hours) * 60);
  const duration = ((session.close - session.open + 24) % 24) || 24;
  const elapsed = ((hour - session.open + 24) % 24) || 0;
  return {
    open,
    remaining: `${hours}h ${String(minutes).padStart(2, "0")}m`,
    progress: open ? Math.min(1, Math.max(0, elapsed / duration)) : 0,
    local: now.toLocaleTimeString("en-GB", { timeZone: session.tz, hour: "2-digit", minute: "2-digit" }),
  };
}

export default function SessionsSection() {
  const [now, setNow] = useState(null);

  useEffect(() => {
    setNow(new Date());
    const id = setInterval(() => setNow(new Date()), 20000);
    return () => clearInterval(id);
  }, []);

  const states = now ? SESSIONS.map((session) => stateOf(session, now)) : null;
  const openCount = states ? states.filter((state) => state.open).length : 0;
  const clock = now ? now.toLocaleTimeString("en-GB", { timeZone: "UTC", hour12: false }) : "—";

  return (
    <section className="bg-card py-16 lg:py-24">
      <div className="mx-auto max-w-[1240px] px-5 lg:px-8">
        <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-end">
          <div>
            <p className="eyebrow">Sessions en direct</p>
            <h2 className="mt-3 max-w-[560px] font-display text-[30px] font-extrabold leading-tight tracking-[-0.03em] text-ink sm:text-[38px]">
              Les marchés ouverts en ce moment.
            </h2>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="flex items-center gap-2 rounded-full border border-ink/10 bg-card px-3 py-1.5 text-[11.5px] font-semibold text-ink/60">
              <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-up" />
              {openCount} session{openCount === 1 ? "" : "s"} en cours
            </span>
            <span className="tnum rounded-full bg-navy px-3 py-1.5 text-[11.5px] font-semibold text-white">
              {clock} UTC
            </span>
          </div>
        </div>

        {/* 24-hour timeline */}
        <div className="mt-8 rounded-2xl border border-ink/10 bg-[#0B1424] p-4 sm:p-5">
          <div className="flex items-center justify-between text-[10px] uppercase tracking-[0.14em] text-white/35">
            <span>Cycle de 24 h</span>
            <span>UTC</span>
          </div>

          <div className="relative mt-3">
            <div className="pointer-events-none absolute inset-y-0 left-0 right-0 flex justify-between text-[9px] text-white/25">
              {["00", "06", "12", "18", "24"].map((label) => (
                <span key={label}>{label}</span>
              ))}
            </div>

            <div className="mt-4 space-y-1.5">
              {SESSIONS.map((session, index) => {
                const state = states?.[index];
                return (
                  <div key={session.city} className="flex items-center gap-3">
                    <span className="w-[62px] shrink-0 text-[10px] font-semibold text-white/45">{session.city}</span>
                    <div className="relative h-2.5 flex-1 overflow-hidden rounded-full bg-card/[0.06]">
                      {segments(session).map(([from, to]) => (
                        <span
                          key={`${from}-${to}`}
                          className="absolute inset-y-0 rounded-full"
                          style={{
                            left: `${(from / 24) * 100}%`,
                            width: `${((to - from) / 24) * 100}%`,
                            backgroundColor: session.color,
                            opacity: state?.open ? 0.95 : 0.4,
                          }}
                        />
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>

            {now && (
              <div
                className="pointer-events-none absolute -bottom-1 -top-1 w-px bg-[#E5484D]"
                style={{ left: `calc(62px + 12px + (100% - 74px) * ${utcHour(now) / 24})` }}
              >
                <span className="absolute -top-1 left-1/2 h-1.5 w-1.5 -translate-x-1/2 rounded-full bg-[#E5484D]" />
              </div>
            )}
          </div>
        </div>

        {/* session cards */}
        <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {SESSIONS.map((session, index) => {
            const state = states?.[index];
            const open = state?.open ?? false;
            return (
              <div
                key={session.city}
                className={`rounded-2xl border p-4 transition-colors ${
                  open ? "border-up/30 bg-up/[0.07]" : "border-border bg-card"
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="flex items-center gap-2">
                    <span className="text-[17px] leading-none">{session.flag}</span>
                    <span className="font-display text-[15px] font-bold text-ink">{session.city}</span>
                  </span>
                  <span
                    className={`flex items-center gap-1.5 rounded-full px-2 py-0.5 text-[9.5px] font-semibold uppercase tracking-wide ${
                      open ? "bg-up/10 text-up" : "bg-ink/5 text-ink/40"
                    }`}
                  >
                    <span className={`h-1.5 w-1.5 rounded-full ${open ? "bg-up" : "bg-ink/25"}`} />
                    {open ? "Ouvert" : "Fermé"}
                  </span>
                </div>

                <div className="mt-3 flex items-end justify-between">
                  <div>
                    <p className="text-[9px] uppercase tracking-[0.14em] text-ink/35">Local</p>
                    <p className="tnum font-display text-[18px] font-bold leading-none text-ink">{state?.local ?? "—"}</p>
                  </div>
                  <p className="tnum text-[10.5px] text-ink/40">
                    {String(session.open).padStart(2, "0")}:00–{String(session.close).padStart(2, "0")}:00 UTC
                  </p>
                </div>

                <div className="mt-3 h-1 w-full overflow-hidden rounded-full bg-ink/[0.07]">
                  <div
                    className="h-full rounded-full transition-[width] duration-700"
                    style={{ width: `${(state?.progress ?? 0) * 100}%`, backgroundColor: session.color }}
                  />
                </div>

                <p className="tnum mt-2 text-[10.5px] font-medium text-ink/55">
                  {state ? `${open ? "Ferme dans" : "Ouvre dans"} ${state.remaining}` : "—"}
                </p>
              </div>
            );
          })}
        </div>

        <div className="mt-3 grid gap-2.5 sm:grid-cols-3">
          {OVERLAPS.map((item) => (
            <div key={item.label} className="rounded-xl border border-border bg-cream/60 px-4 py-3">
              <div className="flex items-center justify-between gap-2">
                <p className="font-display text-[12.5px] font-bold text-ink">{item.label}</p>
                <span className="tnum shrink-0 text-[10px] font-semibold text-brand">{item.window}</span>
              </div>
              <p className="mt-1 text-[10.5px] leading-relaxed text-ink/50">{item.note}</p>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}