import { createRootRoute, HeadContent, Scripts } from "@tanstack/react-router";
import { TooltipProvider } from "@/components/ui/tooltip";
import { Toaster } from "@/components/ui/sonner";
import favicon from "../assets/favicon.png?url&no-inline";
import { WriterBrand } from "../brand";
import "../../src/styles.css";
import "../design.css";

export const Route = createRootRoute({
  head: () => ({
    meta: [
      { charSet: "utf-8" },
      { name: "viewport", content: "width=device-width, initial-scale=1" },
      { title: "WritersWave | Writer workspace" },
      {
        name: "description",
        content:
          "A dedicated workspace for writers to find assignments, submit drafts, and track earnings.",
      },
      { name: "robots", content: "noindex" },
      { name: "theme-color", content: "#151f35" },
    ],
    links: [
      { rel: "icon", type: "image/png", sizes: "32x32", href: favicon },
      { rel: "preconnect", href: "https://fonts.googleapis.com" },
      {
        rel: "preconnect",
        href: "https://fonts.gstatic.com",
        crossOrigin: "anonymous",
      },
      {
        rel: "stylesheet",
        href: "https://fonts.googleapis.com/css2?family=Fraunces:opsz,wght@9..144,600;9..144,700&family=Instrument+Sans:wght@400;500;600;700;800&display=swap",
      },
    ],
  }),
  shellComponent: ({ children }) => (
    <html lang="en">
      <head>
        <HeadContent />
      </head>
      <body>
        <TooltipProvider>{children}</TooltipProvider>
        <Toaster />
        <Scripts />
      </body>
    </html>
  ),
  notFoundComponent: () => (
    <WriterProblem
      title="Page not found"
      detail="Return to your WritersWave workspace."
    />
  ),
  errorComponent: () => (
    <WriterProblem
      title="The workspace could not load"
      detail="Try opening WritersWave again."
    />
  ),
});

function WriterProblem({ title, detail }: { title: string; detail: string }) {
  return (
    <main className="mx-auto max-w-lg space-y-4 px-6 py-16">
      <WriterBrand />
      <h1 className="font-sans text-3xl font-bold">{title}</h1>
      <p className="text-slate-600">{detail}</p>
      <a
        href="/"
        className="inline-block font-semibold text-indigo-800 underline underline-offset-4"
      >
        Back to WritersWave
      </a>
    </main>
  );
}
