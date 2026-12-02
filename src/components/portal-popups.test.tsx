import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { expect, it, vi } from "vitest";
import { Route } from "@/routes/account";
import { accountBlocked } from "@/lib/portal-access";
import { Toaster } from "./ui/sonner";

const account = vi.hoisted(() => ({ login: vi.fn(), signup: vi.fn() }));

vi.mock("@tanstack/react-router", () => ({
  createFileRoute: () => (options: unknown) => ({
    options,
    useSearch: () => ({}),
  }),
  Link: ({ children }: { children: ReactNode }) => <a href="/">{children}</a>,
}));
vi.mock("@/components/site/page-shell", () => ({
  PageShell: ({ children }: { children: ReactNode }) => children,
}));
vi.mock("@/lib/account-client", () => ({
  ...account,
  readSupabaseAccountLink: vi.fn().mockResolvedValue(null),
  isGoogleSignInEnabled: vi.fn().mockResolvedValue(false),
}));
vi.mock("@/lib/supabase-config", () => ({
  useSupabase: true,
  writersWaveDeployment: false,
}));
vi.mock("@/lib/identity.functions", () => ({ getPortalSession: vi.fn() }));
vi.mock("@/lib/google-welcome.functions", () => ({
  sendGoogleWelcome: vi.fn(),
}));

it("stacks repeated sign-in errors and shows account warnings and confirmations", async () => {
  const Account = Route.options.component!;
  account.login.mockRejectedValue({ code: "user_banned" });
  account.signup.mockResolvedValue(undefined);
  render(
    <>
      <Account />
      <Toaster duration={30_000} />
    </>,
  );

  fireEvent.change(await screen.findByLabelText("Email"), {
    target: { value: "visitor@example.test" },
  });
  fireEvent.change(screen.getByLabelText("Password"), {
    target: { value: "test-password" },
  });
  const signIn = screen.getByRole("button", { name: "Sign in" });
  const popups = (type: string) =>
    document.querySelectorAll(
      `[data-sonner-toast][data-type="${type}"][data-visible="true"]`,
    );

  for (const count of [1, 2]) {
    fireEvent.click(signIn);
    await waitFor(() => expect(popups("error")).toHaveLength(count));
    expect(signIn).toBeEnabled();
  }
  expect([...popups("error")].map((item) => item.textContent)).toEqual([
    accountBlocked,
    accountBlocked,
  ]);
  await waitFor(() =>
    expect(popups("error")[1]).toHaveAttribute("data-expanded", "true"),
  );

  account.login.mockRejectedValue({ code: "email_not_confirmed" });
  fireEvent.click(signIn);
  await waitFor(() =>
    expect(popups("warning")[0]).toHaveTextContent(
      "Confirm your email address",
    ),
  );

  fireEvent.click(screen.getByRole("button", { name: "Create an account" }));
  fireEvent.change(screen.getByLabelText("Full name"), {
    target: { value: "Alex Taylor" },
  });
  fireEvent.change(screen.getByLabelText("Password"), {
    target: { value: "test-password" },
  });
  fireEvent.click(screen.getByRole("button", { name: "Create an account" }));
  await waitFor(() =>
    expect(popups("success")[0]).toHaveTextContent("confirmation link"),
  );
  const stack = popups("success")[0].closest("[data-sonner-toaster]");
  expect(stack).toHaveAttribute("data-y-position", "bottom");
  expect(stack).toHaveAttribute("data-x-position", "left");
});
