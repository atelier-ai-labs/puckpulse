import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import DivisionTabs from "./DivisionTabs.jsx";

const divisions = ["Atlantic", "Metropolitan", "Central", "Pacific"];

it("switches divisions and keeps the conference when entering the wild card race", async () => {
  const select = vi.fn();
  render(<DivisionTabs divisions={divisions} active="Central" onSelect={select} />);
  expect(screen.getByRole("button", { name: "Division", pressed: true })).toBeVisible();
  await userEvent.selectOptions(screen.getByRole("combobox"), "Pacific");
  expect(select).toHaveBeenCalledWith("Pacific");
  await userEvent.click(screen.getByRole("button", { name: "Wild Card" }));
  expect(select).toHaveBeenLastCalledWith("Wild Card — Western");
});

it.each([
  ["Wild Card — Eastern", "Wild Card", "Eastern"],
  ["Western", "Conference", "Western"],
  ["NHL", "League", null],
])("shows the active mode and scope for %s", (active, mode, scope) => {
  render(<DivisionTabs divisions={divisions} active={active} onSelect={vi.fn()} disabled />);
  expect(screen.getByRole("button", { name: mode, pressed: true })).toBeDisabled();
  if (scope) {
    expect(screen.getByRole("combobox")).toHaveValue(scope);
    expect(screen.getByRole("combobox")).toBeDisabled();
  } else expect(screen.queryByRole("combobox")).toBeNull();
});
