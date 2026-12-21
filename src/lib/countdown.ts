import { ui } from "@/i18n";
import type { Countdown } from "@/services/countdown";

/** Human-readable countdown value in pt-BR. Days win over hours, hours over minutes. */
export function countdownValue(countdown: Countdown): string {
  switch (countdown.kind) {
    case "available":
      return ui.anime.countdown.availableNow;
    case "less-than-minute":
      return ui.anime.countdown.lessThanMinute;
    case "remaining": {
      const { days, hours, minutes } = countdown;
      if (days > 0) {
        return ui.anime.countdown.daysHours(days, hours);
      }
      if (hours > 0) {
        return ui.anime.countdown.hoursMinutes(hours, minutes);
      }
      return ui.anime.countdown.minutes(minutes);
    }
  }
}
