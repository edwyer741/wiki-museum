// PS1-style visual effects, added to Three.js's built-in materials.
//
// Two tricks give the PlayStation 1 look:
//  1. Vertex snapping ("wobble"): each corner of every shape is snapped to a
//     coarse screen grid, so geometry jitters slightly as you move.
//  2. 15-bit color with dithering: colors are reduced to 32 shades per channel
//     (like the PS1), and a checker-like pattern hides the banding.

import * as THREE from 'three';

// Shared by every PS1 material. main.js updates it when the window resizes.
// Smaller numbers = coarser grid = more wobble.
export const ps1Uniforms = {
  uSnap: { value: new THREE.Vector2(160, 120) },
};

// pull: for wall-mounted items (see onWall), meters to move toward the camera.
// The pull grows a little with distance (the wobble moves things further
// when they're far away) but is capped well below a wall's thickness.
const snapCode = (pull) => /* glsl */ `
  #include <project_vertex>
  ${pull ? `{
    float dist = max(length(mvPosition.xyz), 0.5);
    float pull = min(${pull.toFixed(3)} + 0.006 * dist, ${(pull + 0.12).toFixed(3)});
    gl_Position = projectionMatrix * vec4(mvPosition.xyz * (1.0 - pull / dist), 1.0);
  }` : ''}
  if (gl_Position.w > 0.0) {
    vec4 snapped = gl_Position;
    snapped.xyz /= snapped.w;
    snapped.xy = floor(snapped.xy * uSnap + 0.5) / uSnap;
    snapped.xyz *= snapped.w;
    gl_Position = snapped;
  }
`;

const COLOR_CODE = /* glsl */ `
  #include <dithering_fragment>
  {
    const float bayer[16] = float[16](
      0.0, 8.0, 2.0, 10.0,
      12.0, 4.0, 14.0, 6.0,
      3.0, 11.0, 1.0, 9.0,
      15.0, 7.0, 13.0, 5.0
    );
    int i = int(mod(gl_FragCoord.x, 4.0)) + int(mod(gl_FragCoord.y, 4.0)) * 4;
    float d = bayer[i] / 16.0;
    gl_FragColor.rgb = floor(gl_FragColor.rgb * 31.0 + d) / 31.0;
  }
`;

// Takes any Three.js mesh material and adds the PS1 effects to it.
export function ps1(material) {
  const pull = () => material.userData.pull ?? 0;
  // Materials with different pulls need different shader programs.
  material.customProgramCacheKey = () => `ps1-${pull()}`;
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uSnap = ps1Uniforms.uSnap;
    shader.vertexShader =
      'uniform vec2 uSnap;\n' +
      shader.vertexShader.replace('#include <project_vertex>', snapCode(pull()));
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <dithering_fragment>',
      COLOR_CODE,
    );
  };
  return material;
}

// For things mounted flat on a wall (signs, doors, pictures): always drawn in
// front of the wall behind them, even when the wobble pushes them slightly
// into it. They're drawn as if a few centimeters closer to the camera (along
// the line of sight, so they don't look moved). Because that's a fixed
// distance, they can never show through another wall, even seen side-on.
// (Earlier, a "polygon offset" did this, but it grows without limit at
// steep angles, which let slivers of pictures show through walls.)
// layer: for things stacked on top of each other (a picture on its frame),
// a higher layer is drawn in front.
export function onWall(material, layer = 1) {
  material.userData.pull = 0.05 + 0.02 * (layer - 1);
  return material;
}

// Makes a texture look crunchy: no smoothing, no blending between pixels.
// mipmaps: also make pre-shrunk copies for when it's far away and small on
// screen, so it doesn't shimmer as you move. Up close it's just as crunchy.
export function pixelTexture(canvas, repeat = true, mipmaps = false) {
  const texture = new THREE.CanvasTexture(canvas);
  texture.magFilter = THREE.NearestFilter;
  texture.minFilter = mipmaps ? THREE.NearestMipmapNearestFilter : THREE.NearestFilter;
  texture.generateMipmaps = mipmaps;
  texture.colorSpace = THREE.SRGBColorSpace;
  if (repeat) {
    texture.wrapS = THREE.RepeatWrapping;
    texture.wrapT = THREE.RepeatWrapping;
  }
  return texture;
}
