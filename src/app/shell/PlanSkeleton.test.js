import { render, screen } from "@testing-library/react";
import PlanSkeleton, { PageSkeleton } from "./PlanSkeleton";

test("the loading skeletons tell screen readers what is loading", () => {
  render(<><PlanSkeleton days={1} /><PageSkeleton label="Wczytywanie ustawień…" /></>);
  expect(screen.getByText("Wczytywanie planu…")).toHaveAttribute("role", "status");
  expect(screen.getByText("Wczytywanie ustawień…")).toHaveAttribute("role", "status");
});
