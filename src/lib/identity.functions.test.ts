import { expect, it, vi } from "vitest";
import {
  requireAdmin,
  requireCustomer,
  requirePortalSession,
  requireStaffManager,
  requireUser,
  requireWriter,
  requireWriterAccount,
} from "./identity.functions";
import {
  accountBlocked,
  customerAccountOnly,
  staffAccountOnly,
  writerAccountOnly,
  writerVerificationRequired,
} from "./portal-access";
import { readPortalSession } from "./session.server";

vi.mock("./session.server", () => ({
  readPortalSession: vi.fn(),
  readSessionUser: vi.fn(),
}));

const customer = {
  id: "customer",
  email: "customer@example.test",
  name: null,
  isAdmin: false,
  canManageStaff: false,
  supportName: null,
};
const staff = {
  ...customer,
  id: "staff",
  email: "staff@example.test",
  isAdmin: true,
  supportName: "Marvin",
};

it("keeps writer, customer, and staff portal roles separate", async () => {
  const writer = { ...customer, id: "writer", isWriter: true };
  const next = vi.fn();
  expect(() =>
    requireCustomer.options.server?.({
      context: { user: writer },
      next,
    } as never),
  ).toThrow(writerAccountOnly);
  vi.mocked(readPortalSession).mockResolvedValue({ user: writer });
  await expect(
    requireAdmin.options.server?.({ next } as never),
  ).rejects.toThrow(writerAccountOnly);
  for (const user of [customer, staff]) {
    expect(() =>
      requireWriter.options.server?.({ context: { user }, next } as never),
    ).toThrow("Sign in with a WritersWave account.");
  }
  expect(next).not.toHaveBeenCalled();
  requireWriter.options.server?.({ context: { user: writer }, next } as never);
  expect(next).toHaveBeenCalledOnce();
});

it("rejects a signed-in customer at the staff server boundary", async () => {
  vi.mocked(readPortalSession).mockResolvedValue({ user: customer });
  const next = vi.fn();
  await expect(
    requireAdmin.options.server?.({ next } as never),
  ).rejects.toThrow(customerAccountOnly);
  expect(next).not.toHaveBeenCalled();
});

it("requires the Staff Manager role for manager actions", async () => {
  const next = vi.fn();
  vi.mocked(readPortalSession).mockResolvedValue({ user: staff });
  await expect(
    requireStaffManager.options.server?.({ next } as never),
  ).rejects.toThrow("Only the site owner");
  expect(next).not.toHaveBeenCalled();

  const manager = { ...staff, canManageStaff: true };
  vi.mocked(readPortalSession).mockResolvedValue({ user: manager });
  await requireStaffManager.options.server?.({ next } as never);
  expect(next).toHaveBeenCalledWith({ context: { user: manager } });
});

it("blocks current staff actions when the account is locked", async () => {
  vi.mocked(readPortalSession).mockResolvedValue({
    user: null,
    problem: "blocked",
  });
  const next = vi.fn();
  await expect(
    requireAdmin.options.server?.({ next } as never),
  ).rejects.toThrow(accountBlocked);
  await expect(requireUser.options.server?.({ next } as never)).rejects.toThrow(
    accountBlocked,
  );
  expect(next).not.toHaveBeenCalled();
});

it("authenticates the customer portal and rejects a staff account before a customer action", async () => {
  expect(requireCustomer.options.middleware).toContain(requireUser);
  const next = vi.fn();
  expect(() =>
    requireCustomer.options.server?.({
      context: { user: staff },
      next,
    } as never),
  ).toThrow(staffAccountOnly);
  expect(next).not.toHaveBeenCalled();
  requireCustomer.options.server?.({
    context: { user: customer },
    next,
  } as never);
  expect(next).toHaveBeenCalledOnce();
});

it("allows restricted writers through the verification and ticket sign-in boundary only", async () => {
  const writer = {
    ...customer,
    id: "writer",
    isWriter: true,
    writerStatus: "restricted" as const,
  };
  vi.mocked(readPortalSession).mockResolvedValue({ user: writer });
  const next = vi.fn();
  expect(requireWriter.options.middleware).toContain(requireUser);
  expect(requireWriterAccount.options.middleware).toContain(
    requirePortalSession,
  );
  await expect(requireUser.options.server?.({ next } as never)).rejects.toThrow(
    writerVerificationRequired,
  );
  expect(next).not.toHaveBeenCalled();
  await requirePortalSession.options.server?.({ next } as never);
  expect(next).toHaveBeenCalledWith({ context: { user: writer } });
  requireWriterAccount.options.server?.({
    context: { user: writer },
    next,
  } as never);
  expect(next).toHaveBeenCalledTimes(2);
});
