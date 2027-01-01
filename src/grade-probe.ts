import { CAPTURE_CONTRACT, type Capture, captureFrame } from "@dylanebert/shallot/rendering";
import { type FallSample, fallEvidence } from "./falling";
import { foregroundColor, isGreen, isWhite } from "./foreground";
import { bands, blue, centroidY, diff, faceProfile, type Rgb, red, region, STILL } from "./measure";
import { deriveGateOk } from "./result";
import { silhouette, silhouetteDelta } from "./silhouette";

interface Assertion {
    name: string;
    ok: boolean | null;
    detail: string;
}

const assertions: Assertion[] = [];
type GradeWindow = Window & {
    __shallotEvalTask?: string;
    __shallotEvalGrade?: { run: (earlier?: Grade) => Promise<Grade> };
    __shallotEvalGradeReady?: boolean;
    /** Playwright's own keyboard and mouse, so input takes the path a person's does. */
    __shallotEvalInput?: (input: { key: string } | { drag: [number, number][] }) => Promise<void>;
};
interface Grade {
    ok: boolean | null;
    checks: Assertion[];
    capture: string;
    /** The key whose colour must still show after the page is reloaded and graded again. */
    reload?: string;
}
const input: NonNullable<GradeWindow["__shallotEvalInput"]> = (action) => {
    const send = (window as GradeWindow).__shallotEvalInput;
    if (!send) throw new Error("grade refused: no input driver");
    return send(action);
};
const canvas = (): HTMLCanvasElement => {
    const element = document.querySelector("canvas");
    if (!(element instanceof HTMLCanvasElement))
        throw new Error("grade refused: project has no canvas");
    return element;
};

async function waitForCanvas(): Promise<void> {
    const deadline = performance.now() + 10_000;
    while (performance.now() < deadline) {
        const element = document.querySelector("canvas");
        if (
            element instanceof HTMLCanvasElement &&
            element.width === CAPTURE_CONTRACT.width &&
            element.height === CAPTURE_CONTRACT.height
        ) {
            await new Promise(requestAnimationFrame);
            await new Promise(requestAnimationFrame);
            return;
        }
        await new Promise((resolve) => setTimeout(resolve, 25));
    }
    throw new Error("grade refused: project did not present a canvas");
}

async function shot(target = canvas()): Promise<Capture> {
    const frame = await captureFrame(target);
    if (
        frame.identity.surface !== "final-canvas" ||
        frame.identity.encoding !== "rgba8-tight" ||
        frame.width !== CAPTURE_CONTRACT.width ||
        frame.height !== CAPTURE_CONTRACT.height
    )
        throw new Error("grade refused: capture identity does not match the task contract");
    return frame;
}

function assert(name: string, ok: boolean | null, detail: string): void {
    assertions.push({ name, ok, detail });
}

async function redBox(): Promise<void> {
    const first = await shot();
    const centre = region(first, 0.4, 0.4, 0.6, 0.6);
    const corner = region(first, 0, 0, 0.12, 0.12);
    assert(
        "centre is red",
        centre.r > 110 && centre.r > centre.g * 1.7 && centre.r > centre.b * 1.7,
        `${centre.r | 0},${centre.g | 0},${centre.b | 0}`,
    );
    assert(
        "cube stands out from a dark background",
        corner.r + corner.g + corner.b < centre.r + centre.g + centre.b - 80,
        `${corner.r | 0},${corner.g | 0},${corner.b | 0}`,
    );
    // Two intervals, so a turn that brings the cube back onto itself after one still shows.
    await new Promise((resolve) => setTimeout(resolve, 500));
    const second = diff(first, await shot());
    await new Promise((resolve) => setTimeout(resolve, 700));
    const delta = Math.max(second, diff(first, await shot()));
    assert(
        "scene is static, not spinning",
        delta < STILL,
        `largest frame delta ${delta.toFixed(2)} over 1.2s`,
    );
}

async function fallingBox(): Promise<void> {
    const samples: FallSample[] = [];
    const start = performance.now();
    while (performance.now() - start < 6_000) {
        const y = centroidY(await shot(), blue);
        samples.push({ ms: performance.now() - start, y });
    }
    const evidence = fallEvidence(samples);
    assert(
        "a blue box stays visible throughout the observation",
        evidence.visible,
        `${samples.filter((sample) => sample.y !== null).length}/${samples.length} visible samples`,
    );
    assert(
        "the box fell (moved down)",
        evidence.descent > 0.03,
        `descent ${evidence.descent.toFixed(3)}`,
    );
    assert(
        "the box settled across the final interval",
        evidence.settled,
        `final interval ${evidence.duration.toFixed(0)}ms, centroid spread ${evidence.spread.toFixed(4)}`,
    );
}

async function orbitOnDrag(): Promise<void> {
    const before = await shot();
    await new Promise((resolve) => setTimeout(resolve, 700));
    const idle = await shot();
    const box = canvas().getBoundingClientRect();
    const y = box.y + box.height / 2;
    await input({
        drag: Array.from({ length: 13 }, (_, i) => [box.x + box.width * (0.3 + (0.4 * i) / 12), y]),
    });
    await new Promise((resolve) => setTimeout(resolve, 300));
    const dragged = await shot();
    const idleDelta = diff(before, idle);
    const dragDelta = diff(idle, dragged);
    assert(
        "view holds still without input",
        idleDelta < STILL,
        `idle delta ${idleDelta.toFixed(2)}`,
    );
    assert(
        "dragging orbits the camera",
        dragDelta > 1 && dragDelta > idleDelta * 3,
        `drag ${dragDelta.toFixed(2)} vs idle ${idleDelta.toFixed(2)}`,
    );
}

async function colorOnKey(): Promise<void> {
    canvas().focus();
    const before = foregroundColor(await shot());
    assert(
        "cube starts white",
        before ? isWhite(before.color) : null,
        before
            ? `${before.color.r | 0},${before.color.g | 0},${before.color.b | 0}; ${before.pixels} foreground pixels`
            : "undetermined: no cube pixels distinguishable from the border background",
    );
    await input({ key: "Space" });
    const pressed = performance.now();
    // Observe the latched colour from 0.5 through 3 seconds, not only one transient frame.
    for (let target = 500; target <= 3000; target += 250) {
        await new Promise((resolve) =>
            setTimeout(resolve, Math.max(0, pressed + target - performance.now())),
        );
        const after = foregroundColor(await shot());
        const elapsed = Math.round(performance.now() - pressed);
        assert(
            target === 500 ? "spacebar turns it green" : `cube stays green at ${target}ms`,
            after ? isGreen(after.color) : null,
            after
                ? `${after.color.r | 0},${after.color.g | 0},${after.color.b | 0}; ${after.pixels} foreground pixels; ${elapsed}ms after Space`
                : `undetermined: no cube pixels distinguishable from the border background; ${elapsed}ms after Space`,
        );
    }
}

/** Returns the key to look for after a reload; given one, checks that its colour came back. */
async function persistColor(restored?: string): Promise<string | undefined> {
    const centre = async () => region(await shot(), 0.4, 0.4, 0.6, 0.6);
    const shows = (key: string, color: Rgb) => (key === "Digit1" ? red : blue)(color);
    if (restored) {
        await new Promise((resolve) => setTimeout(resolve, 500));
        const color = await centre();
        assert(
            "the cube keeps its colour after a fresh load",
            shows(restored, color),
            `${restored}; ${color.r | 0},${color.g | 0},${color.b | 0}`,
        );
        return;
    }
    canvas().focus();
    // A colour the cube did not start with, so one fixed at load cannot pass.
    const key = blue(await centre()) ? "Digit1" : "Digit3";
    await input({ key });
    await new Promise((resolve) => setTimeout(resolve, 500));
    const color = await centre();
    assert(
        "pressing the key paints the cube",
        shows(key, color),
        `${key}; ${color.r | 0},${color.g | 0},${color.b | 0}`,
    );
    return key;
}

async function stripedMaterial(): Promise<void> {
    const first = await shot();
    await new Promise((resolve) => setTimeout(resolve, 500));
    const second = await shot();
    await new Promise((resolve) => setTimeout(resolve, 600));
    const third = await shot();
    const bg = region(first, 0, 0, 0.12, 0.12);
    const x = bands(faceProfile(first, "x", bg));
    const y = bands(faceProfile(first, "y", bg));
    const pp = Math.max(x.pp, y.pp);
    const crossings = Math.max(x.crossings, y.crossings);
    const outlines = [first, second, third].map((frame) =>
        silhouette(frame, region(frame, 0, 0, 0.12, 0.12)),
    );
    const deltas = [
        silhouetteDelta(outlines[0], outlines[1]),
        silhouetteDelta(outlines[1], outlines[2]),
        silhouetteDelta(outlines[0], outlines[2]),
    ];
    const outlineOk = deriveGateOk(
        deltas.map((delta) => ({
            ok: delta === null ? null : delta < 0.02,
        })),
    );
    const measuredDelta = Math.max(...deltas.filter((delta) => delta !== null));
    assert(
        "the cube silhouette holds still while its pattern moves",
        outlineOk,
        outlineOk === null
            ? "undetermined: no shared measurable outline spans in at least one frame pair; background-coloured bands can hide the boundary"
            : `max measured silhouette change ${(measuredDelta * 100).toFixed(2)}% (limit 2%)`,
    );
    assert(
        "the surface shows a pattern, not a flat colour",
        pp > 30 && crossings >= 2,
        `peak-to-peak ${pp.toFixed(0)}, crossings ${crossings}`,
    );
    assert(
        "the pattern moves on its own",
        Math.max(diff(first, second), diff(second, third), diff(first, third)) > 0.5,
        "frame motion",
    );
}

async function run(earlier?: Grade): Promise<Grade> {
    await waitForCanvas();
    const task = (window as GradeWindow).__shallotEvalTask;
    if (earlier) assertions.push(...earlier.checks);
    let reload: string | undefined;
    if (task === "red-box") await redBox();
    else if (task === "falling-box") await fallingBox();
    else if (task === "orbit-on-drag") await orbitOnDrag();
    else if (task === "color-on-key") await colorOnKey();
    else if (task === "persist-color") reload = await persistColor(earlier?.reload);
    else if (task === "striped-material") await stripedMaterial();
    else throw new Error(`unknown withheld task ${task}`);
    return {
        ok: deriveGateOk(assertions),
        checks: assertions,
        capture: `final-canvas ${CAPTURE_CONTRACT.width}x${CAPTURE_CONTRACT.height}@${CAPTURE_CONTRACT.deviceScale} rgba8-tight`,
        reload,
    };
}

void waitForCanvas().then(() => {
    // Eval owns this tiny probe entrypoint; capture itself remains the installed public seam.
    const gradeWindow = window as GradeWindow;
    gradeWindow.__shallotEvalGrade = { run };
    gradeWindow.__shallotEvalGradeReady = true;
});
