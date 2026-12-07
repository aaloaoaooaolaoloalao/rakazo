import { ph } from "@lingui/core/macro";
import { useLingui } from "@lingui/react/macro";
import { useCallback } from "react";
import { dateLocaleForUi, useUiLocale } from "./i18n";

/** Parts of the time left until `iso`, rounded up to whole minutes. Null when `iso` is not a date. */
export function timeUntilParts(iso: string | null, now = Date.now()) {
  const at = iso ? Date.parse(iso) : Number.NaN;
  if (!Number.isFinite(at)) return null;
  const minutes = Math.max(1, Math.ceil((at - now) / 60_000));
  const hours = Math.floor(minutes / 60);
  return {
    days: Math.floor(hours / 24),
    hours: hours % 24,
    minutes: minutes % 60,
    totalHours: hours,
  };
}

/**
 * Formats the time left until a date, like "12h 45m" or "3d 4h".
 * Hermes turns Intl unit formatting of hours and minutes into seconds, so the units are
 * translated strings here instead of `Intl.NumberFormat` units.
 */
export function useTimeUntil() {
  const { t } = useLingui();
  const locale = dateLocaleForUi(useUiLocale());
  return useCallback(
    (iso: string | null, now = Date.now()) => {
      const parts = timeUntilParts(iso, now);
      if (!parts) return "";
      const count = new Intl.NumberFormat(locale);
      const days = count.format(parts.days);
      const hours = count.format(parts.hours);
      const minutes = count.format(parts.minutes);
      if (parts.totalHours === 0) return t`${ph({ minutes })}m`;
      if (parts.days === 0) return t`${ph({ hours })}h ${ph({ minutes })}m`;
      return t`${ph({ days })}d ${ph({ hours })}h`;
    },
    [t, locale],
  );
}
