/* What every sea must provide, so that the same shader, light and camera can judge them all. */

import type { Program } from './gl.ts'
import type { SeaState } from './spectrum.ts'

export interface Surface {
  /**
   * GLSL defining:
   *   vec3 surfacePlace(vec2 p, float spacing)  how far the water at rest point p has moved
   *   void surfaceShape(vec2 p, out vec2 slope, out float lost, out vec2 squeeze)
   *   vec2 surfaceSqueeze()                     average and variance of the squeeze
   */
  glsl: string
  /** Advance to time t; dt since the last step. */
  step(t: number, dt: number): void
  bind(program: Program, unit: number, sharp: number): void
  /** Without `seconds` it changes quickly. */
  setState(state: SeaState, seconds?: number): void
  /** Finishes a slow change within this many seconds, if the surface can. */
  hurry?(seconds: number): void
  /** Reads the waves less sharply at a slant, which is much of the work on weak graphics. */
  soften?(): void
  /** True if its GLSL also has surfaceBend and surfaceHeld, which foam needs. */
  foams?: boolean
  /** Gathers a big wave whose crest reaches this height at (x, z) at time t. */
  send?(x: number, z: number, t: number, height: number): void
  /** Water height for floating things and sightlines. */
  height(x: number, z: number, t: number): number
  /** The resting place of the water now at (x, z), for seas that move far sideways. */
  rest?(x: number, z: number, t: number): [number, number]
  /** Mean square slope carried by the waves it includes. */
  readonly resolvedSlope: number
  readonly waveHeight: number
  /** Graphics memory, bytes. */
  memory: number
  detail: string
  dispose(): void
}
