import { formatPortalTimestamp } from "@/lib/portal-time";
import { useMessageAge } from "@/lib/use-portal-clock";

export function LocalTime({
  at,
  className,
  age,
}: {
  at: string;
  className?: string;
  age?: string | null;
}) {
  const timestamp = formatPortalTimestamp(at);
  if (!timestamp) return null;
  return (
    <time dateTime={at} className={className}>
      {age ? `${age} · ${timestamp}` : timestamp}
    </time>
  );
}

export function MessageTime({ at }: { at: string }) {
  const age = useMessageAge(at);
  return (
    <LocalTime at={at} age={age} className="text-xs text-muted-foreground" />
  );
}
