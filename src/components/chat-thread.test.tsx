import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { messageBody } from "@/lib/chat-message";
import { readChatTyping, updateChatTyping } from "@/lib/chat.functions";
import { ChatThread } from "./chat-thread";

vi.mock("@/lib/chat.functions", () => ({
  readChatTyping: vi.fn(),
  updateChatTyping: vi.fn(),
}));

it("marks a writer notification read after opening its chat without sending a reply", async () => {
  const markRead = vi.fn().mockResolvedValue(undefined);
  const onRead = vi.fn();
  const send = vi.fn();
  render(
    <ChatThread
      load={async () => [
        {
          id: 27,
          sender: "staff",
          body: "Your order is overdue.",
          supportName: "WritersWave",
          at: "2026-12-03T04:00:00.000Z",
          readAt: null,
        },
      ]}
      ownSender="writer"
      otherLabel="Support"
      emptyText="No messages"
      writerConversation
      send={send}
      markRead={markRead}
      markReadOnOpen
      onRead={onRead}
    />,
  );
  expect(await screen.findByText("Your order is overdue.")).toBeVisible();
  await waitFor(() => expect(onRead).toHaveBeenCalledOnce());
  expect(markRead).toHaveBeenCalledExactlyOnceWith(27);
  expect(send).not.toHaveBeenCalled();
});

it.each([
  ["client", "Support", { scope: "order", id: "SE-48001" }],
  [
    "agent",
    "Customer",
    { scope: "website", id: "d7529423-91d4-4127-8c31-106641f9c710" },
  ],
] as const)(
  "shows the other side typing and clears the %s typing signal on send",
  async (ownSender, otherLabel, target) => {
    class VisibleConversation {
      constructor(private readonly notify: IntersectionObserverCallback) {}

      observe() {
        this.notify(
          [
            {
              isIntersecting: true,
              intersectionRatio: 1,
            } as IntersectionObserverEntry,
          ],
          this as unknown as IntersectionObserver,
        );
      }

      disconnect() {}
    }

    vi.stubGlobal("IntersectionObserver", VisibleConversation);
    vi.mocked(readChatTyping).mockClear().mockResolvedValue(5000);
    vi.mocked(updateChatTyping).mockClear().mockResolvedValue(undefined);
    const send = vi.fn().mockResolvedValue(undefined);
    const load = async () => [];
    const markRead = vi.fn().mockResolvedValue(undefined);
    const { unmount } = render(
      <ChatThread
        load={load}
        send={send}
        ownSender={ownSender}
        markRead={markRead}
        otherLabel={otherLabel}
        emptyText="No messages"
        typingTarget={target}
      />,
    );
    try {
      expect(
        await screen.findByText(`${otherLabel} is typing…`),
      ).toHaveAttribute("role", "status");
      expect(readChatTyping).toHaveBeenCalledWith({ data: target });
      const input = screen.getByRole("textbox", { name: "Message" });
      fireEvent.change(input, { target: { value: "First draft" } });
      fireEvent.change(input, { target: { value: "First draft continues" } });
      expect(updateChatTyping).toHaveBeenCalledExactlyOnceWith({
        data: { ...target, composerId: expect.any(String), active: true },
      });
      const composerId =
        vi.mocked(updateChatTyping).mock.calls[0][0].data.composerId;
      fireEvent.click(screen.getByRole("button", { name: "Send message" }));
      await waitFor(() =>
        expect(updateChatTyping).toHaveBeenLastCalledWith({
          data: { ...target, composerId, active: false },
        }),
      );
      expect(send).toHaveBeenCalledWith("First draft continues");
    } finally {
      unmount();
      vi.unstubAllGlobals();
    }
  },
);

const fileNotice = {
  id: 1,
  sender: "client",
  supportName: null,
  body: "A new file was added: Brief.pdf",
  at: "2026-11-21T14:05:00.000Z",
  fileUploaded: true,
};

it("allows evidence to be sent without a message and keeps the chat-only size limit", async () => {
  const send = vi.fn().mockResolvedValue(undefined);
  render(
    <ChatThread
      load={vi.fn().mockResolvedValue([])}
      send={send}
      ownSender="client"
      otherLabel="Support"
      emptyText="No messages"
      canAttach
    />,
  );
  const picker = screen.getByLabelText("Chat attachment");
  fireEvent.change(picker, {
    target: {
      files: [new File([new Uint8Array(4 * 1024 * 1024 + 1)], "large.png")],
    },
  });
  expect(screen.getByRole("alert")).toHaveTextContent("up to 4 MB");
  expect(screen.getByRole("button", { name: "Send message" })).toBeDisabled();
  const evidence = new File(["screenshot bytes"], "evidence.png", {
    type: "image/png",
  });
  fireEvent.change(picker, { target: { files: [evidence] } });
  fireEvent.click(screen.getByRole("button", { name: "Send message" }));
  await waitFor(() =>
    expect(send).toHaveBeenCalledExactlyOnceWith("", {
      file: evidence,
      id: expect.any(String),
    }),
  );
});
const staffReply = {
  id: 2,
  sender: "support",
  supportName: "Marvin",
  body: "Accidental reply",
  at: "2026-11-21T14:06:00.000Z",
};

it("identifies the writer in Support chat and limits attachments to 20 MB", async () => {
  const message = {
    id: 28,
    sender: "writer",
    writerName: "Morgan Lee",
    body: "Attached the relevant screenshot.",
    at: "2026-12-03T04:00:00.000Z",
  };
  const load = vi.fn().mockResolvedValue([message]);
  const send = vi.fn().mockResolvedValue(undefined);
  const props = {
    load,
    send,
    ownSender: "writer",
    otherLabel: "Support",
    emptyText: "No messages",
  };
  const { rerender } = render(
    <ChatThread {...props} writerConversation canAttach writerAttachments />,
  );
  expect(await screen.findByText("Morgan Lee")).toBeVisible();
  const picker = screen.getByLabelText("Chat attachment");
  const limit = 20 * 1024 * 1024;
  fireEvent.change(picker, {
    target: { files: [new File([new Uint8Array(limit + 1)], "large.pdf")] },
  });
  expect(screen.getByRole("alert")).toHaveTextContent("up to 20 MB");
  const evidence = new File([new Uint8Array(limit)], "evidence.png");
  fireEvent.change(picker, { target: { files: [evidence] } });
  fireEvent.click(screen.getByRole("button", { name: "Send message" }));
  await waitFor(() =>
    expect(send).toHaveBeenCalledExactlyOnceWith("", {
      file: evidence,
      id: expect.any(String),
    }),
  );

  rerender(<ChatThread {...props} otherLabel="Customer" />);
  expect(screen.getByText("You")).toBeVisible();
  expect(screen.queryByText("Morgan Lee")).toBeNull();
  expect(screen.queryByLabelText("Chat attachment")).toBeNull();
});

it("shows a file upload notice to both sides and removes only the staff reply", async () => {
  const load = vi.fn().mockResolvedValue([fileNotice, staffReply]);
  const removeReply = vi.fn(async () => {
    load.mockResolvedValue([fileNotice]);
  });
  const props = {
    load,
    send: vi.fn(),
    otherLabel: "Customer",
    emptyText: "No messages",
  };
  const { rerender } = render(
    <ChatThread {...props} ownSender="support" removeReply={removeReply} />,
  );
  expect(await screen.findByText("File upload")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Remove message" }));
  const dialog = await screen.findByRole("dialog", {
    name: "Remove this message?",
  });
  expect(removeReply).not.toHaveBeenCalled();
  fireEvent.click(
    within(dialog).getByRole("button", { name: "Remove message" }),
  );
  await waitFor(() =>
    expect(screen.queryByText("Accidental reply")).not.toBeInTheDocument(),
  );
  expect(removeReply).toHaveBeenCalledExactlyOnceWith(2);
  rerender(<ChatThread {...props} ownSender="client" />);
  expect(screen.getByText("File upload")).toBeInTheDocument();
  expect(
    screen.queryByRole("button", { name: "Remove message" }),
  ).not.toBeInTheDocument();
});

it("allows a customer chat refresh to clear the newest reply after staff removes it", async () => {
  const props = {
    send: vi.fn(),
    ownSender: "client",
    otherLabel: "Support",
    emptyText: "No messages",
  };
  const { rerender } = render(
    <ChatThread
      {...props}
      load={vi.fn().mockResolvedValue([fileNotice, staffReply])}
    />,
  );
  expect(await screen.findByText("Accidental reply")).toBeInTheDocument();
  rerender(
    <ChatThread {...props} load={vi.fn().mockResolvedValue([fileNotice])} />,
  );
  await waitFor(() =>
    expect(screen.queryByText("Accidental reply")).not.toBeInTheDocument(),
  );
});

it.each(["client", "support"])(
  "shows both message timestamps for the %s",
  async (ownSender) => {
    const now = vi
      .spyOn(Date, "now")
      .mockReturnValue(Date.parse("2026-11-29T17:21:00Z"));
    const rows = [
      {
        id: 1,
        sender: "client",
        supportName: null,
        body: "Customer question",
        at: "2026-11-28T17:21:00.000Z",
      },
      {
        id: 2,
        sender: "support",
        supportName: "Marvin",
        body: "Dear Customer,\n\nStaff reply",
        at: "2026-11-29T04:21:00.000Z",
      },
    ];
    render(
      <ChatThread
        load={vi.fn().mockResolvedValue(rows)}
        send={vi.fn()}
        ownSender={ownSender}
        otherLabel="Other person"
        emptyText="No messages"
      />,
    );
    try {
      const question = await screen.findByText("Customer question");
      const reply = screen.getByText("Staff reply");
      expect(question.closest("li")).toHaveClass("bg-chat-customer");
      expect(reply.closest("li")).toHaveClass("bg-chat-support");
      const questionTime = question.closest("li")?.querySelector("time");
      const replyTime = reply.closest("li")?.querySelector("time");
      expect(questionTime).toHaveAttribute("datetime", rows[0].at);
      expect(questionTime?.textContent).toBe("12:21 28/Nov/2026");
      expect(replyTime).toHaveAttribute("datetime", rows[1].at);
      expect(replyTime?.textContent).toBe("13 hours ago · 23:21 28/Nov/2026");
      expect(screen.getByText("Marvin Support:")).toBeInTheDocument();
      expect(reply.closest("li")).toHaveTextContent(
        "Dear Customer,Staff reply",
      );
    } finally {
      now.mockRestore();
    }
  },
);

it("allows a multi-paragraph message longer than the old website and order chat limits", async () => {
  const send = vi.fn().mockResolvedValue(undefined);
  const message = "Detailed order instructions.\n\n".repeat(300).trim();
  expect(message.length).toBeGreaterThan(5000);
  expect(messageBody.parse(message)).toBe(message);
  render(
    <ChatThread
      load={async () => []}
      send={send}
      ownSender="client"
      otherLabel="Support"
      emptyText="No messages"
    />,
  );
  const input = screen.getByRole("textbox", { name: "Message" });
  expect(input).not.toHaveAttribute("maxlength");
  fireEvent.change(input, { target: { value: message } });
  fireEvent.click(screen.getByRole("button", { name: "Send message" }));
  await waitFor(() => expect(send).toHaveBeenCalledExactlyOnceWith(message));
});

it.each(["agent", "support"])(
  "shows the avatar of the specific staff member in a %s chat",
  async (sender) => {
    const at = "2026-11-21T14:05:00.000Z";
    render(
      <ChatThread
        load={async () => [
          {
            id: 1,
            sender,
            supportName: "Marvin",
            supportAvatarId: "first-avatar",
            body: "First reply",
            at,
          },
          {
            id: 2,
            sender,
            supportName: "Dora",
            supportAvatarId: "second-avatar",
            body: "Second reply",
            at,
          },
          { id: 3, sender, supportName: "Scarlett", body: "Earlier reply", at },
        ]}
        send={vi.fn()}
        ownSender={sender === "agent" ? "visitor" : "client"}
        otherLabel="Support"
        emptyText="No messages"
      />,
    );
    const first = (await screen.findByText("Marvin Support:")).closest("li");
    const second = screen.getByText("Dora Support:").closest("li");
    const earlier = screen.getByText("Scarlett Support:").closest("li");
    expect(first?.querySelector("img")).toHaveAttribute(
      "src",
      "/api/staff-avatar/first-avatar",
    );
    expect(second?.querySelector("img")).toHaveAttribute(
      "src",
      "/api/staff-avatar/second-avatar",
    );
    expect(earlier?.querySelector("img")).toBeNull();
  },
);

it.each(["client", "support"])(
  "shows delivery and read receipts and marks the thread read for the %s",
  async (ownSender) => {
    const otherSender = ownSender === "client" ? "support" : "client";
    const at = "2026-11-21T14:05:00.000Z";
    const markRead = vi.fn().mockResolvedValue(undefined);
    const onRead = vi.fn();
    render(
      <ChatThread
        load={async () => [
          {
            id: 1,
            sender: ownSender,
            supportName: null,
            body: "Opened",
            at,
            readAt: at,
          },
          {
            id: 2,
            sender: ownSender,
            supportName: null,
            body: "Waiting",
            at,
            readAt: null,
          },
          {
            id: 3,
            sender: otherSender,
            supportName: null,
            body: "New reply",
            at,
            readAt: null,
          },
        ]}
        send={vi.fn()}
        markRead={markRead}
        onRead={onRead}
        ownSender={ownSender}
        otherLabel="Other person"
        emptyText="No messages"
      />,
    );
    expect(await screen.findByText("Read")).toBeInTheDocument();
    expect(screen.getByText("Delivered")).toBeInTheDocument();
    expect(screen.getAllByText("Delivered")).toHaveLength(1);
    fireEvent.click(screen.getByRole("button", { name: "Mark as read" }));
    await waitFor(() => expect(onRead).toHaveBeenCalledOnce());
    expect(markRead).toHaveBeenCalledWith(3);
  },
);
