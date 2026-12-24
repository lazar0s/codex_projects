// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { DEFAULT_SETTINGS } from '../../types/models';
import { useStageControls } from '../useStageControls';

const execute = vi.fn();
const root = () => createRoot(document.createElement('div'));
let view: ReturnType<typeof root>;
function Fixture({ holds = true }) {
  useStageControls({
    settings: holds
      ? DEFAULT_SETTINGS
      : { ...DEFAULT_SETTINGS, pedalLeftHoldAction: 'none', pedalRightHoldAction: 'none' },
    onExecuteAction: (action) => execute(action),
  });
  return null;
}
const press = (key = 'PageDown', type = 'keydown') =>
  window.dispatchEvent(new KeyboardEvent(type, { key, code: key, cancelable: true }));
beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  view = root();
  execute.mockClear();
});
afterEach(() => {
  act(() => view.unmount());
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it('preserves taps and holds through animation renders', () => {
  const render = () => act(() => view.render(<Fixture />));
  render();
  press();
  render();
  vi.advanceTimersByTime(500);
  press('PageDown', 'keyup');
  expect(execute.mock.calls).toEqual([['toggleAutoScroll']]);
  vi.advanceTimersByTime(250);
  press();
  render();
  press('PageDown', 'keyup');
  vi.advanceTimersByTime(500);
  expect(execute.mock.calls).toEqual([['toggleAutoScroll'], ['smartNext']]);
});

it('absorbs standby wake even with holds disabled', () => {
  act(() => view.render(<Fixture holds={false} />));
  press();
  vi.advanceTimersByTime(40);
  press('PageUp');
  vi.advanceTimersByTime(500);
  expect(execute).not.toHaveBeenCalled();
});

it('cancels pending input on loss of focus', () => {
  act(() => view.render(<Fixture />));
  press();
  window.dispatchEvent(new Event('blur'));
  vi.advanceTimersByTime(600);
  expect(execute).not.toHaveBeenCalled();
});
