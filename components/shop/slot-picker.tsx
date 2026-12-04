"use client";

import { useState } from "react";

// Choix d'un créneau : d'abord le jour, puis l'heure. Le créneau choisi part dans le champ « startsAt ».
export type PickerSlot = { iso: string; day: string; time: string };

export function SlotPicker({ slots, locale, hint }: { slots: PickerSlot[]; locale: "fr" | "en"; hint: string }) {
  const days = [...new Set(slots.map((s) => s.day))];
  const [day, setDay] = useState(days[0] ?? "");
  const label = (d: string) =>
    new Date(`${d}T12:00:00Z`).toLocaleDateString(locale === "en" ? "en-GB" : "fr-FR", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });
  return (
    <div>
      <div className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-2" role="tablist" aria-label="Jours">
        {days.map((d) => (
          <button
            key={d}
            type="button"
            role="tab"
            aria-selected={d === day}
            onClick={() => setDay(d)}
            className="shrink-0 rounded-[6px] border border-rule bg-chalk px-3 py-2 text-[0.9rem] transition-colors first-letter:uppercase aria-selected:border-ink aria-selected:bg-ink aria-selected:text-chalk"
          >
            {label(d)}
          </button>
        ))}
      </div>
      <p className="t-label mt-3 text-muted">{hint}</p>
      {days.map((d) => (
        <div key={d} hidden={d !== day} className="mt-2 grid grid-cols-3 gap-2 sm:grid-cols-5">
          {slots
            .filter((s) => s.day === d)
            .map((s) => (
              <label key={s.iso} className="cursor-pointer rounded-[6px] border border-rule bg-chalk px-2 py-2.5 text-center text-[0.95rem] tabular-nums has-[:checked]:border-signal has-[:checked]:bg-signal has-[:checked]:text-ink">
                <input type="radio" name="startsAt" value={s.iso} required className="sr-only" />
                {s.time}
              </label>
            ))}
        </div>
      ))}
    </div>
  );
}
