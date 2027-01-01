// Grade every withheld fixture in one isolated project; its name says the verdict it must get.
import { mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { root } from "./engine";

const PAGE = `<!doctype html><html><head><style>html,body,canvas { margin:0; width:100%; height:100%; display:block; overflow:hidden }</style></head><body><canvas id="canvas"></canvas><script type="module" src="/src/solution.ts"></script></body></html>\n`;
const VERDICTS = { good: "PASS", bad: "FAIL", incomplete: "INCOMPLETE" };

function eval_(script: string, ...args: string[]) {
    const run = Bun.spawnSync(["bun", join(root, "src", script), ...args, "--json"], { cwd: root });
    const line = run.stdout.toString().trim().split("\n").at(-1);
    if (!line) throw new Error(`${script} ${args.join(" ")} printed nothing:\n${run.stderr}`);
    return JSON.parse(line);
}

const only = process.argv[2];
let wrong = 0;
for (const task of readdirSync(join(root, "tasks")).sort()) {
    const fixtures = readdirSync(join(root, "tasks", task)).filter(
        (name) =>
            /^(good|bad|incomplete)\b.*\.ts$/.test(name) && `${task}/${name}`.includes(only ?? ""),
    );
    if (!fixtures.length) continue;
    const { project, work } = eval_("setup.ts", task);
    try {
        mkdirSync(join(project, "src"), { recursive: true });
        writeFileSync(join(project, "index.html"), PAGE);
        for (const fixture of fixtures) {
            writeFileSync(
                join(project, "src/solution.ts"),
                readFileSync(join(root, "tasks", task, fixture)),
            );
            const expected = VERDICTS[fixture.split(/[-.]/)[0] as keyof typeof VERDICTS];
            const grade = eval_("grade.ts", task, project);
            const ok = grade.result === expected;
            if (!ok) wrong++;
            console.log(`${ok ? "ok   " : "WRONG"} ${task}/${fixture}: ${grade.result}`);
            if (!ok) console.log(JSON.stringify(grade.diagnostics ?? grade.checks, null, 2));
        }
    } finally {
        rmSync(work, { recursive: true, force: true });
    }
}
if (wrong) process.exitCode = 1;
