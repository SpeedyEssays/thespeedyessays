import { cn } from "@/lib/utils";
import { writerTierDetails, type WriterTier } from "@/lib/writers";

const colors: Record<WriterTier, string> = {
  beginner: "border-amber-200 bg-amber-100 text-amber-950",
  intermediate: "border-sky-200 bg-sky-100 text-sky-950",
  advanced: "border-emerald-200 bg-emerald-100 text-emerald-950",
  expert: "border-violet-200 bg-violet-100 text-violet-950",
};

export function WriterTierBadge({
  tier,
  className,
}: {
  tier: WriterTier;
  className?: string;
}) {
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-full border px-2 py-0.5 text-xs font-semibold leading-tight",
        colors[tier],
        className,
      )}
      title={`${writerTierDetails[tier].sharePercent}% on new assignments`}
    >
      {writerTierDetails[tier].label}
    </span>
  );
}
