import { describeEventDates } from "@/lib/format";
import { cn } from "@/lib/utils";

/** Folhinha com o dia do evento. Decorativa: quem usa mostra a data por extenso ao lado. */
export function DateTile({ startsAt, endsAt }: { startsAt: Date; endsAt: Date | null }) {
  const date = describeEventDates(startsAt, endsAt);
  return (
    <div aria-hidden className="grid w-16 shrink-0 content-center justify-items-center self-start rounded-xl bg-purple-tint px-1 py-2 text-purple-dark">
      <span className={cn("font-display font-semibold leading-tight", date.days.length > 2 ? "text-base" : "text-2xl")}>{date.days}</span>
      <span className="text-[11px] font-semibold tracking-wide">{date.month}</span>
    </div>
  );
}
