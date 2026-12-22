import { Waves } from "lucide-react";
import { getCurrentPortalYear } from "@/lib/portal-time";

export function WriterBrand({
  href = "/",
  className = "",
}: {
  href?: string;
  className?: string;
}) {
  return (
    <a href={href} className={"ww-brand " + className}>
      <span className="ww-mark" aria-hidden="true">
        <Waves size={22} strokeWidth={2.5} />
      </span>
      <span>
        Writers<span className="ww-brand-wave">Wave</span>
      </span>
    </a>
  );
}

export function WriterCopyright() {
  return (
    <footer className="ww-copyright">
      WritersWave© {getCurrentPortalYear()}. All rights reserved.
    </footer>
  );
}
