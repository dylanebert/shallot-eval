import { afterAll, beforeEach, expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, renameSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { installedEngineIdentity } from "../scripts/engine";
import { validateEvalProject } from "./project";

const work = mkdtempSync(join(tmpdir(), "shallot-eval-project-"));
const project = join(work, "app");
const installed = join(project, "node_modules/@dylanebert/shallot");
const engine = { version: "1.2.3", contentHash: "a".repeat(64) };
const write = (path: string, value: unknown) => writeFileSync(path, JSON.stringify(value));
const record = (patch: object = {}, top: object = {}) =>
    write(join(project, ".eval.json"), {
        task: "red-box",
        artifact: {
            kind: "local-pack-preflight",
            identity: engine,
            sha256: "b".repeat(64),
            ...patch,
        },
        ...top,
    });
function setup() {
    rmSync(project, { recursive: true, force: true });
    mkdirSync(installed, { recursive: true });
    write(join(installed, "package.json"), { name: "@dylanebert/shallot", version: "1.2.3" });
    write(join(project, "package.json"), {
        dependencies: { "@dylanebert/shallot": "file:/pack.tgz" },
    });
    record();
}
beforeEach(setup);
afterAll(() => rmSync(work, { recursive: true, force: true }));

const validate = () => validateEvalProject(project, "red-box", engine);

test("a project set up for the task, with the recorded package inside it, is graded", () => {
    expect(validate).not.toThrow();
});

test("each missing or foreign premise is refused by name", () => {
    const outside = join(work, "outside");
    for (const [reason, change] of [
        ["setup record .eval.json is missing", () => rmSync(join(project, ".eval.json"))],
        ["project package.json is missing", () => rmSync(join(project, "package.json"))],
        ["setup record task is not red-box", () => record({}, { task: "falling-box" })],
        [
            "setup record has no local package artifact identity",
            () => record({ kind: "workspace-link" }),
        ],
        [
            "setup record has no installed Shallot version",
            () => record({ identity: { contentHash: engine.contentHash } }),
        ],
        [
            "setup record has no installed-package content hash",
            () => record({ identity: { ...engine, contentHash: "a" } }),
        ],
        [
            "setup record identity does not match the installed Shallot package",
            () => record({ identity: { ...engine, version: "1.2.4" } }),
        ],
        [
            "setup record identity does not match the installed Shallot package",
            () => record({ identity: { ...engine, contentHash: "c".repeat(64) } }),
        ],
        [
            "setup record has no SHA-256 package integrity",
            () => record({ sha256: `${"b".repeat(64)}0` }),
        ],
        [
            "installed Shallot package resolves outside the generated project",
            () => {
                renameSync(installed, outside);
                symlinkSync(outside, installed);
            },
        ],
        [
            "installed package is not the public Shallot package",
            () => write(join(installed, "package.json"), { name: "other", version: "1.2.3" }),
        ],
        [
            "generated project uses a different Shallot package version",
            () =>
                write(join(installed, "package.json"), {
                    name: "@dylanebert/shallot",
                    version: "1.2.2",
                }),
        ],
        [
            "project is not using the recorded packed package artifact",
            () =>
                write(join(project, "package.json"), {
                    dependencies: { "@dylanebert/shallot": "1.2.3" },
                }),
        ],
    ] as const) {
        setup();
        change();
        expect(validate, reason).toThrow(new Error(reason));
    }
    writeFileSync(join(project, ".eval.json"), "{");
    expect(validate).toThrow("setup record is not valid JSON");
});

test("the engine's identity follows each file's path and bytes, not what it was built beside", () => {
    const at = (...path: string[]) => join(installed, ...path);
    mkdirSync(at("src"));
    writeFileSync(at("src/a.ts"), "one");
    const identity = installedEngineIdentity(installed);
    expect(identity).toMatchObject({ version: "1.2.3" });
    expect(installedEngineIdentity(installed)).toEqual(identity);
    for (const ignored of ["node_modules", "target", ".git"]) {
        mkdirSync(at(ignored));
        writeFileSync(at(ignored, "x"), "x");
    }
    expect(installedEngineIdentity(installed)).toEqual(identity);
    renameSync(at("src/a.ts"), at("src/b.ts"));
    const renamed = installedEngineIdentity(installed).contentHash;
    writeFileSync(at("src/b.ts"), "two");
    const edited = installedEngineIdentity(installed).contentHash;
    expect(new Set([identity.contentHash, renamed, edited]).size).toBe(3);
    write(at("package.json"), { name: "other", version: "1.2.3" });
    expect(() => installedEngineIdentity(installed)).toThrow("no valid identity");
    rmSync(at("package.json"));
    expect(() => installedEngineIdentity(installed)).toThrow("not installed");
});

test("a project that cannot be graded ends INCOMPLETE with its reason and a failing status", () => {
    rmSync(join(project, ".eval.json"));
    const script = join(import.meta.dir, "grade.ts");
    const grade = Bun.spawnSync(["bun", script, "red-box", project, "--json"]);
    expect(JSON.parse(grade.stdout.toString())).toMatchObject({
        result: "INCOMPLETE",
        error: "setup record .eval.json is missing",
    });
    expect(grade.exitCode).toBe(2);
}, 5_000);
