// Withheld qualification fixture. Install as src/solution.ts, not via setup.
import { Camera, Materials, MeshInstance, MeshMaterial, runApp, StandardMaterial, StandardRenderer, Transform, type Plugin } from "@dylanebert/shallot";

const Scene: Plugin = {
    name: "SpinningBox",
    initialize(world) {
        const camera = world.create();
        world.add(camera, Camera, { clearColor: 0x101010 });
        world.add(camera, StandardRenderer);
        world.add(camera, Transform, { translation: [0, 0, 4] });
        const materials = world.resource(Materials);
        const paint = materials.add(StandardMaterial({ baseColor: [1, 0.05, 0.05, 1], unlit: true }));
        const cube = world.create();
        world.add(cube, Transform, { scale: [2, 2, 2] });
        world.add(cube, MeshInstance);
        world.add(cube, MeshMaterial, paint);
        world.addSystem({
            name: "spin",
            group: "simulation",
            update(w) {
                const angle = w.time.elapsed / 2;
                w.storage(Transform).rotation.set(cube, 0, Math.sin(angle), 0, Math.cos(angle));
            },
        });
    },
};
await runApp({ plugins: [Scene] });
