# Metaville · Willowbrook

A self-contained Three.js study of one settled village. Five neighbours harvest, mill, bake, pick apples and fish. They bring their goods to the same market, spend their earnings, eat, and sleep at the inn.

## Play

Open **dist/index.html** in a browser with WebGL 2. The built file includes the scene, artwork, fonts and simulation. It works offline. Reloading starts a fresh day.

1. Select Robin or press **1** to follow her.
2. Choose **Take control** and **Harvest**. Your character walks to the field and cuts wheat.
3. In **Actions**, grind two grain into flour, then bake that flour into two loaves.
4. Use **Trade** to sell a loaf. The payment happens at the counter. **Let go** returns Robin to her routine.

Try the moon button to see the lanterns come on. Residents finish their current task and head to the inn. Use the sun to jump to morning.

| Input | Result |
| --- | --- |
| Tap a portrait or press 1–5 | Follow a resident |
| Tap a workplace | Inspect it or send a resident there |
| Drag, pinch or scroll | Pan or zoom |
| Right-drag or Q / E | Turn the camera |
| Compass or Home | Frame the town |
| WASD or arrows | Pan while watching, walk while in control |
| Tap open ground | Walk there while in control |
| P, M, H | Pause, market, field guide |
| Escape | Close a panel |

## Build in this directory

Use Node 22.13 or newer and npm. The package is independent of the main application.

```sh
npm ci
npm run check
npm test
npm run build
```

Open `dist/index.html` directly. For local development, `npm run dev` serves the same page at [127.0.0.1:4179](http://127.0.0.1:4179). Refresh after editing.

## Scope for review

This is a small local simulation with fixed prices and deterministic routines. It uses no accounts, AI, billing, main-game saves or server. Work happens at outdoor stations. The inn represents rest and sleep without an interior scene. The stall displays up to twelve units per good and its panel lists the full inventory.

The geometry, character animation, icons and shaders are original to this prototype. The build includes the Three.js, Nunito and Fraunces licence texts.
