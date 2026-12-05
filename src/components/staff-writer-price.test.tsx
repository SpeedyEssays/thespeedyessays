import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, expect, it, vi } from "vitest";
import { StaffWriterPrice } from "./staff-writer-price";

const actions = vi.hoisted(() => ({
  correctWriterPriceIncrease: vi.fn(),
  increaseWriterPrice: vi.fn(),
}));
vi.mock("@/lib/writers.functions", () => actions);

const increase = { id: "saved-increase", cents: 20_000 };

beforeEach(() => {
  vi.clearAllMocks();
});

it("replaces the selected increase and sends the displayed original amount", async () => {
  const user = userEvent.setup();
  const onSaved = vi.fn();
  actions.correctWriterPriceIncrease.mockResolvedValue({ feeCents: 3_000 });
  render(
    <StaffWriterPrice
      assignmentId="assignment"
      currentCents={21_000}
      increase={increase}
      onSaved={onSaved}
    />,
  );

  await user.click(screen.getByRole("button", { name: "Edit increase" }));
  const amount = screen.getByLabelText("Corrected increase (USD)");
  const submit = screen.getByRole("button", { name: "Save correction" });
  expect(amount).toHaveValue("200.00");
  expect(submit).toBeDisabled();
  await user.clear(amount);
  await user.type(amount, "20");
  expect(screen.getByText("$30.00")).toBeInTheDocument();
  await user.click(submit);

  await waitFor(() => expect(onSaved).toHaveBeenCalledWith(3_000));
  expect(actions.correctWriterPriceIncrease).toHaveBeenCalledWith({
    data: {
      requestId: expect.any(String),
      assignmentId: "assignment",
      increaseId: increase.id,
      previousCents: 20_000,
      amountCents: 2_000,
    },
  });
  expect(actions.increaseWriterPrice).not.toHaveBeenCalled();
});

it("prevents overwriting an increase that changed while the dialog was open", async () => {
  const user = userEvent.setup();
  const props = {
    assignmentId: "assignment",
    currentCents: 21_000,
    increase,
    onSaved: vi.fn(),
  };
  const { rerender } = render(<StaffWriterPrice {...props} />);
  await user.click(screen.getByRole("button", { name: "Edit increase" }));
  const amount = screen.getByLabelText("Corrected increase (USD)");
  await user.clear(amount);
  await user.type(amount, "0");
  const submit = screen.getByRole("button", { name: "Save correction" });
  expect(submit).toBeEnabled();

  rerender(
    <StaffWriterPrice
      {...props}
      currentCents={3_000}
      increase={{ ...increase, cents: 2_000 }}
    />,
  );
  expect(screen.getByRole("alert")).toHaveTextContent(
    "This increase was updated.",
  );
  expect(submit).toBeDisabled();
  expect(actions.correctWriterPriceIncrease).not.toHaveBeenCalled();
});
