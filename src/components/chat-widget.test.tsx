import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { getOnlineSupport } from "@/lib/staff-presence.functions";
import {
  endVisitorChat,
  readVisitorChat,
  sendVisitorChat,
} from "@/lib/chat.functions";
import { getServerUser } from "@/lib/identity.functions";
import { ChatWidget } from "./chat-widget";

vi.mock("@/lib/staff-presence.functions", () => ({
  getOnlineSupport: vi.fn(),
}));
vi.mock("@/lib/chat.functions", () => ({
  endVisitorChat: vi.fn(),
  markVisitorChatRead: vi.fn(),
  readVisitorChat: vi.fn(),
  sendVisitorChat: vi.fn(),
}));
vi.mock("@/lib/identity.functions", () => ({
  getServerUser: vi.fn(),
}));

afterEach(() => {
  cleanup();
  sessionStorage.clear();
  vi.restoreAllMocks();
});

it("answers locally, routes a hard question into Support and ends the human conversation", async () => {
  const id = "74cee85b-5722-4fd8-b99a-6159ffe6155f";
  const question = "My card was charged twice. Can you look into it?";
  const forwarded = {
    id: 1,
    sender: "visitor",
    supportName: null,
    supportAvatarId: null,
    viaAva: true,
    avaTopic: "How much will my order cost?",
    body: question,
    at: "2026-12-02T11:23:00Z",
    attachment: null,
    readAt: null,
  };
  vi.spyOn(HTMLMediaElement.prototype, "play").mockResolvedValue(undefined);
  vi.mocked(getOnlineSupport).mockResolvedValue({ name: "Lucas" });
  vi.mocked(getServerUser).mockResolvedValue(null);
  vi.mocked(readVisitorChat).mockResolvedValue({
    id: null,
    closedAt: null,
    messages: [],
  });
  vi.mocked(sendVisitorChat).mockImplementation(async () => {
    vi.mocked(readVisitorChat).mockResolvedValue({
      id,
      closedAt: null,
      messages: [forwarded],
    });
    return { ok: true, id };
  });
  vi.mocked(endVisitorChat).mockImplementation(async () => {
    vi.mocked(readVisitorChat).mockResolvedValue({
      id,
      closedAt: "2026-12-02T11:25:00Z",
      messages: [forwarded],
    });
    return { ok: true };
  });
  render(<ChatWidget />);
  fireEvent.click(screen.getByRole("button", { name: "Live chat" }));
  const widget = screen.getByRole("complementary", { name: "Live chat" });
  expect(await within(widget).findByText("Lucas is online")).toBeVisible();
  fireEvent.click(
    await within(widget).findByRole("button", {
      name: "How much will my order cost?",
    }),
  );
  const log = within(widget).getByRole("log", { name: "Ava conversation" });
  expect(
    within(log).getByRole("link", { name: "Open price calculator" }),
  ).toHaveAttribute("href", "/#pricing");
  expect(sendVisitorChat).not.toHaveBeenCalled();
  const input = within(widget).getByRole("textbox", { name: "Ask Ava" });
  fireEvent.change(input, { target: { value: "Where do I click?" } });
  fireEvent.click(
    within(widget).getByRole("button", { name: "Send question to Ava" }),
  );
  expect(
    within(log).getAllByRole("link", { name: "Open price calculator" }),
  ).toHaveLength(2);
  fireEvent.change(input, { target: { value: question } });
  fireEvent.click(
    within(widget).getByRole("button", { name: "Send question to Ava" }),
  );
  expect(await within(widget).findByText("Forwarded by Ava")).toBeVisible();
  const payload = vi.mocked(sendVisitorChat).mock.calls[0][0].data;
  expect(payload.get("body")).toBe(question);
  expect(payload.get("handoffId")).toEqual(expect.any(String));
  fireEvent.click(within(widget).getByRole("button", { name: "Ava" }));
  expect(
    within(widget).queryByRole("textbox", { name: "Ask Ava" }),
  ).not.toBeInTheDocument();
  fireEvent.click(within(widget).getByRole("button", { name: "Open Support" }));
  fireEvent.click(within(widget).getByRole("button", { name: "End chat" }));
  fireEvent.click(
    within(screen.getByRole("dialog", { name: "End this chat?" })).getByRole(
      "button",
      { name: "End conversation" },
    ),
  );
  expect(
    await within(widget).findByRole("button", { name: "Start a new chat" }),
  ).toBeVisible();
  expect(endVisitorChat).toHaveBeenCalledWith({ data: { id } });
  expect(
    within(widget).queryByRole("textbox", { name: "Message" }),
  ).not.toBeInTheDocument();
});

it("shows the available staff member and offers playback when autoplay is blocked", async () => {
  vi.mocked(getOnlineSupport).mockResolvedValue({ name: "Phoebe" });
  const play = vi
    .spyOn(HTMLMediaElement.prototype, "play")
    .mockRejectedValueOnce(
      new DOMException("User interaction required", "NotAllowedError"),
    )
    .mockResolvedValue(undefined);

  const { container } = render(<ChatWidget />);
  expect(container.querySelector("audio")).toHaveAttribute(
    "src",
    "/chat-pop.mp3",
  );

  expect(
    await screen.findByText("Phoebe is online", {}, { timeout: 3000 }),
  ).toBeVisible();
  expect(screen.getByText(/Looking for a better price/)).toBeVisible();
  expect(play).toHaveBeenCalledTimes(1);
  fireEvent.click(screen.getByRole("button", { name: "Play chat alert" }));
  await waitFor(() =>
    expect(sessionStorage.getItem("se-chat-pop-played")).toBe("1"),
  );
  expect(play).toHaveBeenCalledTimes(2);
});
