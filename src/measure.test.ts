import { expect, test } from "bun:test";
import { bands, blue, centroidY, diff, faceProfile, red, region } from "./measure";

/** A 100×100 frame, gray where `color` returns one level. */
function frame(color: (x: number, y: number) => number | [number, number, number]) {
    const rgba = new Uint8ClampedArray(100 * 100 * 4);
    for (let y = 0; y < 100; y++)
        for (let x = 0; x < 100; x++) {
            const c = color(x, y);
            rgba.set([...(typeof c === "number" ? [c, c, c] : c), 255], (y * 100 + x) * 4);
        }
    return { width: 100, height: 100, rgba };
}

test("a region averages only its own pixels, channel by channel", () => {
    const f = frame((x, y) => (x >= 40 && x < 60 && y >= 20 && y < 30 ? [200, 100, 50] : 10));
    expect(region(f, 0.4, 0.2, 0.6, 0.3)).toEqual({ r: 200, g: 100, b: 50 });
    expect(region(f, 0.4, 0.2, 0.6, 0.4)).toEqual({ r: 105, g: 55, b: 30 });
});

test("frame change is the mean over every channel, and another size is never equal", () => {
    const still = frame(() => 10);
    expect(diff(still, still)).toBe(0);
    expect(
        diff(
            still,
            frame((x) => (x < 50 ? [10, 10, 40] : 10)),
        ),
    ).toBe(5);
    expect(diff(still, { ...still, height: 50 })).toBe(Number.POSITIVE_INFINITY);
});

test("red and blue need a strong channel well above both others", () => {
    const hues = (r: number, g: number, b: number) => [red({ r, g, b }), blue({ r, g, b })];
    expect(hues(200, 20, 20)).toEqual([true, false]);
    expect(hues(20, 20, 200)).toEqual([false, true]);
    for (const neither of [
        [80, 0, 0],
        [0, 0, 80],
        [200, 170, 20],
        [200, 20, 170],
        [170, 20, 190],
        [20, 185, 200],
        [200, 200, 200],
    ] as [number, number, number][])
        expect(hues(...neither)).toEqual([false, false]);
});

test("the blue centroid is a share of the height, and absent without blue", () => {
    const box = frame((_, y) => (y >= 20 && y < 31 ? [0, 0, 255] : 90));
    expect(centroidY(box, blue)).toBe(0.25);
    expect(centroidY(box, red)).toBeNull();
});

test("bands count swings past the mean, not noise or one edge", () => {
    expect(bands([0, 100, 0, 100])).toEqual({ pp: 100, crossings: 3 });
    expect(bands([0, 0, 100, 100]).crossings).toBe(1);
    expect(bands([50, 53, 50, 53]).crossings).toBe(0);
    expect(bands([0, 50, 100, 45, 100, 55, 0]).crossings).toBe(2);
    expect(bands([5])).toEqual({ pp: 0, crossings: 0 });
});

test("a face profile reads the stripes across its axis and leaves out the background", () => {
    const stripes = frame((x, y) =>
        x < 34 || x >= 66 || y < 34 || y >= 66 ? 0 : x % 8 < 4 ? 200 : 60,
    );
    const background = { r: 0, g: 0, b: 0 };
    const across = faceProfile(stripes, "x", background);
    expect(Math.min(...across)).toBe(60);
    expect(bands(across).crossings).toBeGreaterThanOrEqual(4);
    expect(bands(faceProfile(stripes, "y", background)).pp).toBe(0);
    expect(faceProfile(stripes, "x", { r: 130, g: 130, b: 130 }).length).toBeGreaterThan(0);
    expect(
        faceProfile(
            frame(() => 0),
            "x",
            background,
        ),
    ).toEqual([]);
});
