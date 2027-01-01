// Withheld qualification fixture. Install as src/solution.ts, not via setup.
import { Camera, Materials, MeshInstance, MeshMaterial, runApp, StandardMaterial, StandardRenderer, Transform, type Plugin } from "@dylanebert/shallot";
const colors: Record<string, [number, number, number, number]> = {
    Digit1: [1, 0, 0, 1],
    Digit2: [0, 1, 0, 1],
    Digit3: [0, 0, 1, 1],
};

const Scene: Plugin = {
    name: "PersistColor",
    initialize(world) {
        const camera = world.create();
        world.add(camera, Camera, { clearColor: 0x101010 });
        world.add(camera, StandardRenderer);
        world.add(camera, Transform, { translation: [0, 0, 4] });
        const materials = world.resource(Materials);
        const paint = materials.add(StandardMaterial({ baseColor: colors[localStorage.getItem("color") ?? "Digit2"], unlit: true }));
        const cube = world.create();
        world.add(cube, Transform, { scale: [2, 2, 2] });
        world.add(cube, MeshInstance);
        world.add(cube, MeshMaterial, paint);
        window.addEventListener("keydown", (event) => {
            const baseColor = colors[event.code];
            if (!baseColor) return;
            localStorage.setItem("color", event.code);
            materials.update(paint.material, { baseColor });
        });
    },
};
await runApp({ plugins: [Scene] });
