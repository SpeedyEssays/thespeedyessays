import { useId, useState } from "react";
import { Link } from "@tanstack/react-router";
import {
  BookOpenText,
  BriefcaseBusiness,
  ChevronDown,
  ChevronRight,
  CircleUserRound,
  ClipboardList,
  Clock3,
  Headphones,
  Megaphone,
  Menu,
  MessageSquare,
  RotateCcw,
  Scale,
  Star,
  Wallet,
} from "lucide-react";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import {
  writerGuideTopicIds,
  writerGuideTopics,
  type WriterGuideTopic,
} from "@/lib/writer-guide-topics";
import { WriterBrand } from "../../writerswave/brand";

const navigation = [
  {
    title: "Orders",
    items: [
      { view: "available", label: "Available orders", Icon: BriefcaseBusiness },
      { view: "in-progress", label: "In progress", Icon: Clock3 },
      { view: "revision", label: "On revision", Icon: RotateCcw },
      { view: "assignments", label: "My orders", Icon: ClipboardList },
    ],
  },
  {
    title: "Workspace",
    items: [
      { view: "messages", label: "Messages", Icon: MessageSquare },
      { view: "announcements", label: "Announcements", Icon: Megaphone },
      { view: "feedback", label: "Feedback", Icon: Star },
      { view: "earnings", label: "Financial overview", Icon: Wallet },
    ],
  },
  {
    title: "Resources and account",
    items: [
      { view: "guide", label: "Writing Guide", Icon: BookOpenText },
      { view: "legal", label: "Legal", Icon: Scale },
      { view: "profile", label: "Profile", Icon: CircleUserRound },
    ],
  },
] as const;

type NavigationItem = (typeof navigation)[number]["items"][number];
type Destination = NavigationItem["view"];

type NavigationProps = {
  activeView: Destination;
  guide: WriterGuideTopic;
  counts: Partial<Record<Destination, number>>;
  onSupport: () => void;
};

export function writerWorkspaceNavLabel(view: Destination) {
  return navigation
    .flatMap<NavigationItem>(({ items }) => items)
    .find((item) => item.view === view)?.label;
}

export function WriterDashboardNav(props: NavigationProps) {
  const [menuOpen, setMenuOpen] = useState(false);

  return (
    <>
      <aside className="ww-rail ww-desktop-rail">
        <div className="ww-rail-inner">
          <WriterBrand href="/writers" />
          <WriterNavigationLinks {...props} />
        </div>
      </aside>
      <div className="ww-mobile-topbar">
        <WriterBrand href="/writers" />
        <Sheet open={menuOpen} onOpenChange={setMenuOpen}>
          <SheetTrigger className="ww-menu-button">
            <Menu size={19} aria-hidden="true" />
            Menu
          </SheetTrigger>
          <SheetContent side="left" className="ww-rail ww-mobile-rail">
            <SheetHeader>
              <SheetTitle>Writer workspace</SheetTitle>
              <SheetDescription className="sr-only">
                Navigate your orders, messages, and account.
              </SheetDescription>
            </SheetHeader>
            <WriterNavigationLinks
              {...props}
              onNavigate={() => setMenuOpen(false)}
            />
          </SheetContent>
        </Sheet>
      </div>
    </>
  );
}

function WriterNavigationLinks({
  activeView,
  guide,
  counts,
  onSupport,
  onNavigate,
}: NavigationProps & { onNavigate?: () => void }) {
  const [guideMenuOpen, setGuideMenuOpen] = useState<boolean | null>(null);
  const guideExpanded = guideMenuOpen ?? activeView === "guide";
  const guideMenuId = useId();

  return (
    <div className="ww-rail-links">
      <nav aria-label="Writer workspace">
        {navigation.map(({ title, items }) => (
          <div className="ww-rail-group" key={title}>
            <p className="ww-rail-label">{title}</p>
            <ul role="list">
              {items.map(({ view, label, Icon }) => {
                const isGuide = view === "guide";
                const count = counts[view] ?? 0;
                return (
                  <li key={view}>
                    <div
                      className="ww-rail-row"
                      data-active={activeView === view}
                    >
                      <Link
                        to="/writers"
                        search={isGuide ? { view, guide } : { view }}
                        aria-current={activeView === view ? "page" : undefined}
                        aria-label={
                          view === "messages" && count > 0
                            ? `Messages, ${count} notifications`
                            : undefined
                        }
                        className="ww-rail-link"
                        onClick={() => {
                          if (isGuide) setGuideMenuOpen(true);
                          onNavigate?.();
                        }}
                      >
                        <Icon size={18} aria-hidden="true" />
                        <span>{label}</span>
                        {count > 0 && (
                          <span className="ww-rail-count">{count}</span>
                        )}
                      </Link>
                      {isGuide && (
                        <button
                          type="button"
                          className="ww-rail-guide-toggle"
                          aria-expanded={guideExpanded}
                          aria-controls={guideMenuId}
                          aria-label={
                            guideExpanded
                              ? "Collapse Writing Guide topics"
                              : "Expand Writing Guide topics"
                          }
                          onClick={() => setGuideMenuOpen(!guideExpanded)}
                        >
                          <ChevronDown
                            size={17}
                            className={guideExpanded ? "rotate-180" : undefined}
                            aria-hidden="true"
                          />
                        </button>
                      )}
                    </div>
                    {isGuide && (
                      <ul
                        id={guideMenuId}
                        className="ww-rail-guide-topics"
                        role="list"
                        hidden={!guideExpanded}
                      >
                        {writerGuideTopicIds.map((topic) => (
                          <li key={topic}>
                            <Link
                              to="/writers"
                              search={{ view, guide: topic }}
                              aria-current={
                                activeView === "guide" && guide === topic
                                  ? "page"
                                  : undefined
                              }
                              onClick={onNavigate}
                            >
                              {writerGuideTopics[topic]}
                            </Link>
                          </li>
                        ))}
                      </ul>
                    )}
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </nav>
      <button
        type="button"
        className="ww-rail-support"
        onClick={() => {
          onNavigate?.();
          onSupport();
        }}
      >
        <Headphones size={18} aria-hidden="true" />
        <span>Writer Support</span>
        <ChevronRight size={16} aria-hidden="true" />
      </button>
    </div>
  );
}
