import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, it, vi } from "vitest";
import { WriterAuth } from "../../writerswave/auth";

const account = vi.hoisted(() => ({
  readSupabaseAccountLink: vi.fn(),
  recoverPassword: vi.fn(),
  logout: vi.fn(),
}));

vi.mock("@/lib/supabase-account", () => account);
vi.mock("../../writerswave/access.functions", () => ({
  getWriterAccess: vi
    .fn()
    .mockResolvedValue({ signedIn: true, status: "pending" }),
}));

it("waits for the password form to consume the invitation and can retry a rejected password", async () => {
  const user = userEvent.setup();
  const userId = "33333333-3333-4333-8333-333333333333";
  account.readSupabaseAccountLink
    .mockResolvedValueOnce({ mode: "verify-email", type: "invite" })
    .mockResolvedValueOnce({ mode: "reset", userId });
  account.recoverPassword.mockRejectedValue({ code: "weak_password" });
  render(
    <WriterAuth
      mode="login"
      initial={{ signedIn: false, status: "signed-out" }}
    />,
  );

  await screen.findByRole("heading", {
    name: "Accept your WritersWave invitation",
  });
  expect(account.readSupabaseAccountLink).toHaveBeenCalledTimes(1);
  expect(account.recoverPassword).not.toHaveBeenCalled();
  const password = screen.getByLabelText("New password");
  await user.type(password, "Test-writer-password");
  const submit = screen.getByRole("button", {
    name: "Set password and continue",
  });
  await user.click(submit);
  expect(await screen.findByRole("alert")).toHaveTextContent(
    "Choose a stronger password",
  );
  expect(account.readSupabaseAccountLink).toHaveBeenLastCalledWith({
    confirmEmailLink: true,
  });
  expect(account.recoverPassword).toHaveBeenLastCalledWith(
    "Test-writer-password",
    userId,
  );
  await user.type(password, "-retry");
  await user.click(submit);
  await waitFor(() =>
    expect(account.recoverPassword).toHaveBeenLastCalledWith(
      "Test-writer-password-retry",
      userId,
    ),
  );
  expect(account.readSupabaseAccountLink).toHaveBeenCalledTimes(2);
  expect(account.logout).not.toHaveBeenCalled();
});
