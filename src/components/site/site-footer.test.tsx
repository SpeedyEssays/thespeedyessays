import { act, render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { hydrateRoot } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { SiteFooter } from "./site-footer";

vi.mock("@tanstack/react-router", () => ({
  Link: ({ children }: { children: ReactNode }) => <a href="/">{children}</a>,
  useLoaderData: () => ({ copyrightYear: "2026" }),
}));

vi.mock("./site-header", () => ({ Logo: () => <span>SpeedyEssays</span> }));

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2027-01-01T04:59:58Z"));
});

afterEach(() => vi.useRealTimers());

it("updates the footer in an open tab when the New York year changes", () => {
  render(<SiteFooter />);
  const copyright = screen.getByText(/Papers are provided as model references/);
  expect(copyright).toHaveTextContent("© 2026 SpeedyEssays.");

  act(() => {
    vi.advanceTimersByTime(5_000);
  });
  expect(copyright).toHaveTextContent("© 2027 SpeedyEssays.");
});

it("refreshes last year's prerendered footer on load without a hydration error", async () => {
  const container = document.createElement("div");
  container.innerHTML = renderToString(<SiteFooter />);
  expect(container).toHaveTextContent("© 2026 SpeedyEssays.");
  vi.setSystemTime(new Date("2027-01-01T05:00:02Z"));
  const onRecoverableError = vi.fn();
  let root: ReturnType<typeof hydrateRoot> | undefined;
  try {
    await act(async () => {
      root = hydrateRoot(container, <SiteFooter />, { onRecoverableError });
    });
    expect(container).toHaveTextContent("© 2027 SpeedyEssays.");
    expect(onRecoverableError).not.toHaveBeenCalled();
  } finally {
    act(() => root?.unmount());
  }
});
