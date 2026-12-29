import { fireEvent, render, screen } from "@testing-library/react";
import { useSwipeNavigation } from "./useSwipeNavigation";

function Plan(props) {
  const ref = useSwipeNavigation(props);
  return <div ref={ref} data-testid="plan">plan</div>;
}
const swipe = (node, from, to, { hold = 0 } = {}) => {
  const now = jest.spyOn(Date, "now").mockReturnValue(1000);
  fireEvent.touchStart(node, { touches: [{ clientX: from[0], clientY: from[1] }] });
  now.mockReturnValue(1000 + hold);
  fireEvent.touchMove(node, { touches: [{ clientX: (from[0] + to[0]) / 2, clientY: (from[1] + to[1]) / 2 }] });
  fireEvent.touchMove(node, { touches: [{ clientX: to[0], clientY: to[1] }] });
  fireEvent.touchEnd(node, { touches: [] });
  now.mockRestore();
};

test("a sideways swipe goes to the next or previous week; scrolling, short moves and a long press do not", () => {
  const onPrev = jest.fn(), onNext = jest.fn();
  render(<Plan onPrev={onPrev} onNext={onNext} />);
  const plan = screen.getByTestId("plan");
  swipe(plan, [300, 200], [150, 210]);
  expect(onNext).toHaveBeenCalledTimes(1);
  swipe(plan, [100, 200], [260, 190]);
  expect(onPrev).toHaveBeenCalledTimes(1);
  swipe(plan, [200, 100], [190, 400]);   // vertical scroll
  swipe(plan, [200, 200], [170, 200]);   // too short
  swipe(plan, [300, 200], [100, 200], { hold: 600 }); // long press, then drag
  expect(onNext).toHaveBeenCalledTimes(1);
  expect(onPrev).toHaveBeenCalledTimes(1);
});

test("no swipe past the end of the plan, and none when turned off", () => {
  const onNext = jest.fn();
  const { rerender } = render(<Plan onNext={onNext} canNext={false} />);
  swipe(screen.getByTestId("plan"), [300, 200], [100, 200]);
  expect(onNext).not.toHaveBeenCalled();
  rerender(<Plan onNext={onNext} enabled={false} />);
  swipe(screen.getByTestId("plan"), [300, 200], [100, 200]);
  expect(onNext).not.toHaveBeenCalled();
});
