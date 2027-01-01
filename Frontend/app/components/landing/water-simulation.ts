export type WaterField = {
  cols: number;
  rows: number;
  current: Float32Array;
  previous: Float32Array;
  scratch: Float32Array;
};

export type WaterSample = {
  height: number;
  slopeX: number;
  slopeY: number;
};

export const WATER_DAMPING = 0.97;
export const WATER_COUPLING = 0.5;

const EDGE_DAMPING = 0.88;

export function createWaterField(cols: number, rows: number): WaterField {
  const size = cols * rows;
  return {
    cols,
    rows,
    current: new Float32Array(size),
    previous: new Float32Array(size),
    scratch: new Float32Array(size),
  };
}

export function resetWaterField(field: WaterField) {
  field.current.fill(0);
  field.previous.fill(0);
  field.scratch.fill(0);
}

export function addPressure(
  field: WaterField,
  gridX: number,
  gridY: number,
  radius: number,
  amount: number
) {
  const { cols, rows, current } = field;
  const reach = Math.max(0.75, radius);
  const minX = Math.max(0, Math.floor(gridX - reach));
  const maxX = Math.min(cols - 1, Math.ceil(gridX + reach));
  const minY = Math.max(0, Math.floor(gridY - reach));
  const maxY = Math.min(rows - 1, Math.ceil(gridY + reach));
  const falloff = 1 / (reach * reach * 0.35);

  for (let y = minY; y <= maxY; y += 1) {
    const offsetY = y - gridY;
    const rowStart = y * cols;
    for (let x = minX; x <= maxX; x += 1) {
      const offsetX = x - gridX;
      const weight = Math.exp(
        -(offsetX * offsetX + offsetY * offsetY) * falloff
      );
      current[rowStart + x] -= amount * weight;
    }
  }
}

/**
 * Advances the height field by one step and returns the largest absolute
 * height left in it, which callers use to detect when the water has settled.
 */
export function stepWater(field: WaterField): number {
  const { cols, rows, current: cur, previous: prev, scratch: next } = field;
  let peak = 0;

  for (let y = 0; y < rows; y += 1) {
    const rowStart = y * cols;
    const lastRow = y === 0 || y === rows - 1;
    for (let x = 0; x < cols; x += 1) {
      const i = rowStart + x;
      // Missing neighbours mirror the edge cell, so waves bounce back inward.
      const left = x === 0 ? cur[i] : cur[i - 1];
      const right = x === cols - 1 ? cur[i] : cur[i + 1];
      const up = y === 0 ? cur[i] : cur[i - cols];
      const down = y === rows - 1 ? cur[i] : cur[i + cols];
      let value =
        (2 * cur[i] -
          prev[i] +
          WATER_COUPLING * (left + right + up + down - 4 * cur[i])) *
        WATER_DAMPING;
      if (lastRow || x === 0 || x === cols - 1) value *= EDGE_DAMPING;
      next[i] = value;
      const magnitude = value < 0 ? -value : value;
      if (magnitude > peak) peak = magnitude;
    }
  }

  field.previous = cur;
  field.current = next;
  field.scratch = prev;
  return peak;
}

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

export function sampleWater(
  field: WaterField,
  gridX: number,
  gridY: number,
  out: WaterSample
): WaterSample {
  const { cols, rows, current } = field;
  const gx = gridX < 0 ? 0 : gridX > cols - 1 ? cols - 1 : gridX;
  const gy = gridY < 0 ? 0 : gridY > rows - 1 ? rows - 1 : gridY;
  const x0 = Math.floor(gx);
  const y0 = Math.floor(gy);
  const x1 = x0 + 1 < cols ? x0 + 1 : x0;
  const y1 = y0 + 1 < rows ? y0 + 1 : y0;
  const fx = gx - x0;
  const fy = gy - y0;

  const row0 = y0 * cols;
  const row1 = y1 * cols;
  const h00 = current[row0 + x0];
  const h10 = current[row0 + x1];
  const h01 = current[row1 + x0];
  const h11 = current[row1 + x1];

  out.height = lerp(lerp(h00, h10, fx), lerp(h01, h11, fx), fy);
  out.slopeX = lerp(h10 - h00, h11 - h01, fy);
  out.slopeY = lerp(h01 - h00, h11 - h10, fx);
  return out;
}
