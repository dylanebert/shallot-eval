import { existsSync, readFileSync, realpathSync } from "node:fs";
import { join } from "node:path";
import type { EngineIdentity } from "../scripts/engine";

type EvalRecord = {
    task?: string;
    artifact?: {
        kind?: string;
        identity?: { version?: string; contentHash?: string };
        sha256?: string;
    };
};

/**
 * Check the setup artifact boundary using filesystem and package metadata, not a source scan.
 * A grade may consume only a generated project with an installed packed Shallot package and the
 * matching immutable artifact record. Missing premises are unavailable instrumentation.
 */
export function validateEvalProject(
    project: string,
    task: string,
    engineIdentity: EngineIdentity,
): void {
    const recordPath = join(project, ".eval.json");
    const packagePath = join(project, "package.json");
    const installedPath = join(project, "node_modules/@dylanebert/shallot");
    if (!existsSync(recordPath)) throw new Error("setup record .eval.json is missing");
    if (!existsSync(packagePath)) throw new Error("project package.json is missing");

    let record: EvalRecord;
    try {
        record = JSON.parse(readFileSync(recordPath, "utf8")) as EvalRecord;
    } catch (error) {
        throw new Error(`setup record is not valid JSON: ${String(error)}`);
    }
    if (record.task !== task) throw new Error(`setup record task is not ${task}`);
    if (record.artifact?.kind !== "local-pack-preflight")
        throw new Error("setup record has no local package artifact identity");
    const recordedIdentity = record.artifact.identity;
    if (typeof recordedIdentity?.version !== "string")
        throw new Error("setup record has no installed Shallot version");
    if (!/^[0-9a-f]{64}$/.test(recordedIdentity.contentHash ?? ""))
        throw new Error("setup record has no installed-package content hash");
    if (
        recordedIdentity.version !== engineIdentity.version ||
        recordedIdentity.contentHash !== engineIdentity.contentHash
    ) {
        throw new Error("setup record identity does not match the installed Shallot package");
    }
    if (!/^[0-9a-f]{64}$/.test(record.artifact.sha256 ?? ""))
        throw new Error("setup record has no SHA-256 package integrity");

    const projectRoot = realpathSync(project);
    const nodeModules = realpathSync(join(projectRoot, "node_modules"));
    const installed = realpathSync(installedPath);
    if (!installed.startsWith(`${nodeModules}/`))
        throw new Error("installed Shallot package resolves outside the generated project");
    const installedManifest = JSON.parse(readFileSync(join(installed, "package.json"), "utf8")) as {
        name?: unknown;
        version?: unknown;
    };
    if (installedManifest.name !== "@dylanebert/shallot")
        throw new Error("installed package is not the public Shallot package");
    if (installedManifest.version !== engineIdentity.version)
        throw new Error("generated project uses a different Shallot package version");

    const projectManifest = JSON.parse(readFileSync(packagePath, "utf8")) as {
        dependencies?: Record<string, unknown>;
    };
    const dependency = projectManifest.dependencies?.["@dylanebert/shallot"];
    if (typeof dependency !== "string" || !dependency.startsWith("file:"))
        throw new Error("project is not using the recorded packed package artifact");
}
