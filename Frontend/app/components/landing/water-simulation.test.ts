import { describe, expect, it } from "vitest";
import {
  addPressure,
  createWaterField,
  sampleWater,
  stepWater,
} from "./water-simulation";

describe("water simulation", () => {
  it("propagates a splash outward from neighbouring cells", () => {
    const field = createWaterField(64, 64);
    addPressure(field, 32, 32, 3.4, 1.6);
    for (let step = 0; step < 10; step += 1) stepWater(field);

    const crest = Math.abs(field.current[32 * 64 + 40]);
    const untouchedCorner = Math.abs(field.current[2 * 64 + 2]);
    expect(crest).toBeGreaterThan(1e-3);
    expect(untouchedCorner).toBeLessThan(1e-6);
  });

  it("settles within three seconds at 60fps", () => {
    const field = createWaterField(120, 75);
    addPressure(field, 60, 37, 3.4, 1.6);
    let peak = 0;
    for (let step = 0; step < 180; step += 1) peak = stepWater(field);
    expect(peak).toBeLessThan(0.02);

    for (let step = 0; step < 60; step += 1) peak = stepWater(field);
    expect(peak).toBeLessThan(0.008);
  });

  it("reflects at the edges and stays finite", () => {
    const field = createWaterField(48, 48);
    addPressure(field, 2, 24, 3.4, 2);
    for (let step = 0; step < 240; step += 1) stepWater(field);

    let peak = 0;
    for (const value of field.current) {
      expect(Number.isFinite(value)).toBe(true);
      peak = Math.max(peak, Math.abs(value));
    }
    expect(peak).toBeLessThan(0.01);
  });

  it("interpolates height and reports the slope around a crest", () => {
    const field = createWaterField(8, 8);
    field.current[2 * 8 + 3] = 1;

    const onCrest = sampleWater(field, 3, 2, {
      height: 0,
      slopeX: 0,
      slopeY: 0,
    });
    expect(onCrest.height).toBeCloseTo(1);
    expect(onCrest.slopeX).toBeCloseTo(-1);

    const between = sampleWater(field, 2.5, 2, {
      height: 0,
      slopeX: 0,
      slopeY: 0,
    });
    expect(between.height).toBeCloseTo(0.5);
  });
});
