/** @vitest-environment jsdom */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  isReducedMotionPreferred,
  isWebglSupported,
  observeCanvasActivity,
  resetWebglSupportCacheForTests,
  retainModalSheetForeground,
  scheduleIdleUpgrade,
} from './three-lifecycle';
import { resolvePlatterArchetype, resolveSizeScale } from '@/components/menu/ItemThreePlatterStage';

describe('three-lifecycle & platter helpers', () => {
  beforeEach(() => {
    resetWebglSupportCacheForTests();
    vi.useFakeTimers();
  });

  afterEach(() => {
    resetWebglSupportCacheForTests();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('detects absence of WebGL cleanly in jsdom without stderr throws', () => {
    expect(isWebglSupported()).toBe(false);
    expect(isReducedMotionPreferred()).toBe(false);
  });

  it('schedules idle upgrades and cancels pending callbacks cleanly', () => {
    const fn = vi.fn();
    const cancel = scheduleIdleUpgrade(fn, 500);
    expect(fn).not.toHaveBeenCalled();

    vi.advanceTimersByTime(400);
    expect(fn).toHaveBeenCalledTimes(1);

    const fnCancelled = vi.fn();
    const cancel2 = scheduleIdleUpgrade(fnCancelled, 500);
    cancel2();
    vi.advanceTimersByTime(600);
    expect(fnCancelled).not.toHaveBeenCalled();
    cancel();
  });

  it('pauses background 3D stage activity while a foreground modal sheet is open', () => {
    const el = document.createElement('div');
    const states: boolean[] = [];

    const stop = observeCanvasActivity(
      el,
      (active) => {
        states.push(active);
      },
      { pauseWhenModalOpen: true },
    );
    expect(states[states.length - 1]).toBe(true);

    const releaseSheet = retainModalSheetForeground();
    expect(states[states.length - 1]).toBe(false);

    releaseSheet();
    expect(states[states.length - 1]).toBe(true);
    stop();
  });

  it('classifies food platter archetypes and size scale multipliers accurately', () => {
    expect(resolvePlatterArchetype('Midnight Family Combo', false)).toBe('deal');
    expect(resolvePlatterArchetype('Zinger Feast', true)).toBe('deal');
    expect(resolvePlatterArchetype('Chicken Tikka Pizza')).toBe('pizza');
    expect(resolvePlatterArchetype('Loaded Masala Fries')).toBe('fries');
    expect(resolvePlatterArchetype('Chocolate Brownie')).toBe('drink');
    expect(resolvePlatterArchetype('Crispy Zinger Burger')).toBe('burger');

    expect(resolveSizeScale('Small')).toBe(0.88);
    expect(resolveSizeScale('Regular')).toBe(1);
    expect(resolveSizeScale('Large')).toBe(1.14);
  });
});
