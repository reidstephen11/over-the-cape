import { describe, expect, it } from 'vitest';
import { FrameRateLine } from '../src/render/frameRateLine';
import { headsetQuality, qualityLevels, qualityPresets } from '../src/data/quality';

describe("the headset's frame rate line (v2.53)", () => {
  it('says nothing until a second has passed, then the rate, the slowest frame and the code time', () => {
    const line = new FrameRateLine();
    let text = '';
    for (let i = 0; i < 35; i++) text = line.update(1 / 36, 9.4);
    expect(text).toBe('');
    text = line.update(1 / 36, 9.4);
    expect(text).toBe('36 fps · slowest 28 ms · code 9 ms');
  });

  it('keeps the same words between changes and reports a slow frame in its own second', () => {
    const line = new FrameRateLine();
    for (let i = 0; i < 72; i++) line.update(1 / 72, 5);
    const first = line.update(1 / 72, 5);
    expect(first).toBe('72 fps · slowest 14 ms · code 5 ms');
    expect(line.update(0.1, 5)).toBe(first);
    let text = first;
    for (let i = 0; i < 70; i++) text = line.update(1 / 72, 5);
    expect(text).toMatch(/slowest 100 ms/);
  });
});

describe("the headset's picture (v2.53)", () => {
  it('is lighter than Low in everything that costs time, and is not offered in Settings', () => {
    const low = qualityPresets.low;
    expect(headsetQuality.shadows).toBe(false);
    expect(headsetQuality.drawDistance).toBeLessThan(low.drawDistance);
    expect(headsetQuality.vegetationDensity).toBeLessThan(low.vegetationDensity);
    expect(headsetQuality.treeLodDistance).toBeLessThan(low.treeLodDistance);
    expect(headsetQuality.treeFarDistance).toBeLessThan(low.treeFarDistance);
    expect(headsetQuality.grassDistance).toBeLessThan(low.grassDistance);
    expect(headsetQuality.particles).toBeLessThan(low.particles);
    headsetQuality.terrainLod.forEach((d, i) => expect(d).toBeLessThan(low.terrainLod[i]));
    expect(qualityLevels.map((l) => qualityPresets[l])).not.toContain(headsetQuality);
  });
});
