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
  setState(state: SeaState): void
  /** Water height for floating things and sightlines. */
  height(x: number, z: number, t: number): number
  /** Mean square slope carried by the waves it includes. */
  readonly resolvedSlope: number
  readonly waveHeight: number
  /** Graphics memory, bytes. */
  memory: number
  detail: string
  dispose(): void
}
