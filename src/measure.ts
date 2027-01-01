// Pixel measures the withheld probe makes of one captured frame, or of a pair.
type Frame = { width: number; height: number; rgba: ArrayLike<number> };
export interface Rgb {
    r: number;
    g: number;
    b: number;
}

/** Largest mean channel change of a scene that holds still; an idle one measures 0. */
export const STILL = 0.5;

export function region(frame: Frame, x0: number, y0: number, x1: number, y1: number): Rgb {
    const left = Math.floor(frame.width * x0);
    const top = Math.floor(frame.height * y0);
    const right = Math.max(left + 1, Math.floor(frame.width * x1));
    const bottom = Math.max(top + 1, Math.floor(frame.height * y1));
    let r = 0;
    let g = 0;
    let b = 0;
    let count = 0;
    for (let y = top; y < bottom; y++) {
        for (let x = left; x < right; x++) {
            const i = (y * frame.width + x) * 4;
            r += frame.rgba[i];
            g += frame.rgba[i + 1];
            b += frame.rgba[i + 2];
            count++;
        }
    }
    return { r: r / count, g: g / count, b: b / count };
}

export function diff(a: Frame, b: Frame): number {
    if (a.width !== b.width || a.height !== b.height) return Number.POSITIVE_INFINITY;
    let total = 0;
    for (let i = 0; i < a.rgba.length; i += 4) {
        total +=
            Math.abs(a.rgba[i] - b.rgba[i]) +
            Math.abs(a.rgba[i + 1] - b.rgba[i + 1]) +
            Math.abs(a.rgba[i + 2] - b.rgba[i + 2]);
    }
    return total / (a.width * a.height * 3);
}

export function blue(c: Rgb): boolean {
    return c.b > 90 && c.b > c.r + 30 && c.b > c.g + 20;
}

export function red(c: Rgb): boolean {
    return c.r > 90 && c.r > c.g + 40 && c.r > c.b + 40;
}

export function centroidY(frame: Frame, predicate: (rgb: Rgb) => boolean): number | null {
    let sum = 0;
    let count = 0;
    for (let y = 0; y < frame.height; y++) {
        for (let x = 0; x < frame.width; x++) {
            const i = (y * frame.width + x) * 4;
            const rgb = { r: frame.rgba[i], g: frame.rgba[i + 1], b: frame.rgba[i + 2] };
            if (predicate(rgb)) {
                sum += y;
                count++;
            }
        }
    }
    return count === 0 ? null : sum / count / frame.height;
}

export function bands(values: number[]): { pp: number; crossings: number } {
    if (values.length < 2) return { pp: 0, crossings: 0 };
    const mean = values.reduce((sum, value) => sum + value, 0) / values.length;
    const pp = Math.max(...values) - Math.min(...values);
    const margin = Math.max(8, pp * 0.2);
    let crossings = 0;
    let sign = 0;
    for (const value of values) {
        const delta = value - mean;
        if (Math.abs(delta) < margin) continue;
        const next = delta > 0 ? 1 : -1;
        if (sign !== 0 && next !== sign) crossings++;
        sign = next;
    }
    return { pp, crossings };
}

export function faceProfile(frame: Frame, axis: "x" | "y", background: Rgb): number[] {
    const count = Math.ceil((0.4 * (axis === "x" ? frame.width : frame.height)) / 2);
    const values: number[] = [];
    const contrast: number[] = [];
    for (let i = 0; i < count; i++) {
        const t0 = 0.3 + (0.4 * i) / count;
        const t1 = 0.3 + (0.4 * (i + 1)) / count;
        const sample =
            axis === "x" ? region(frame, t0, 0.46, t1, 0.54) : region(frame, 0.46, t0, 0.54, t1);
        values.push((sample.r + sample.g + sample.b) / 3);
        contrast.push(
            Math.max(
                Math.abs(sample.r - background.r),
                Math.abs(sample.g - background.g),
                Math.abs(sample.b - background.b),
            ),
        );
    }
    let lo = 0;
    while (lo < values.length && contrast[lo] <= 3) lo++;
    if (lo === values.length) return [];
    let hi = values.length - 1;
    while (hi > lo && contrast[hi] <= 3) hi--;
    lo = Math.min(lo + 2, hi);
    hi = Math.max(hi - 2, lo);
    return values.slice(lo, hi + 1);
}
