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

const SNAP_CODE = /* glsl */ `
  #include <project_vertex>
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
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uSnap = ps1Uniforms.uSnap;
    shader.vertexShader =
      'uniform vec2 uSnap;\n' +
      shader.vertexShader.replace('#include <project_vertex>', SNAP_CODE);
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <dithering_fragment>',
      COLOR_CODE,
    );
  };
  return material;
}

// For things mounted flat on a wall (signs, doors): always drawn in front of
// the wall behind them, even when the wobble pushes them slightly into it.
// layer: for things stacked on top of each other (a picture on its frame),
// a higher layer is drawn in front.
export function onWall(material, layer = 1) {
  material.polygonOffset = true;
  material.polygonOffsetFactor = -2 * layer;
  material.polygonOffsetUnits = -4 * layer;
  return material;
}

// Makes a texture look crunchy: no smoothing, no blending between pixels.
export function pixelTexture(canvas, repeat = true) {
  const texture = new THREE.CanvasTexture(canvas);
  texture.magFilter = THREE.NearestFilter;
  texture.minFilter = THREE.NearestFilter;
  texture.generateMipmaps = false;
  texture.colorSpace = THREE.SRGBColorSpace;
  if (repeat) {
    texture.wrapS = THREE.RepeatWrapping;
    texture.wrapT = THREE.RepeatWrapping;
  }
  return texture;
}
