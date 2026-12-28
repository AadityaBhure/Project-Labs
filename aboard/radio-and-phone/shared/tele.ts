/*
 * The television in the aft cabin: it shows what the visitor shares, lights the cabin with it, and can be watched from
 * the bed. Nothing is recorded, and nothing leaves the computer.
 */

import type { Context, Program } from '../../../fluid-dynamics/sea/shared/gl.ts'
import { bindTexture, createProgram } from '../../../fluid-dynamics/sea/shared/gl.ts'
import { lightOf } from '../../../fluid-dynamics/sea/shared/light.ts'
import { DEPTHS } from '../../../fluid-dynamics/sea/shared/water.ts'
import type { Finished } from '../../../visuals/light-and-lens/shared/looks.ts'
import type { Extra } from '../../the-boat/shared/ship.ts'
import type { Vector } from '../../walking-on-deck/shared/model.ts'
import type { Bench } from '../../walking-on-deck/shared/show.ts'
import type { Target } from '../../walking-on-deck/shared/things.ts'
import type { Player } from './player.ts'

/** Where its screen is, and how large: the numbers of the-boat/blender/below.py. */
const [AT, WIDE, HIGH] = [[0.34, 1.03, 1.656] as Vector, 1.1, 0.619]
/** Free while the boat is drawn, once its solid parts are there. */
const UNIT = 1
/** From how far it can be used, m: across the cabin. */
const REACH = 4.2
const list = (v: number[]) => `vec${v.length}(${v.map((n) => n.toFixed(4)).join(', ')})`

export function createTele(player: Player) {
  let on = false
  let watching = false
  /** How far the eyes have gone from looking round to watching, 0 to 1. */
  let zoom = 0
  let shines = 0
  let glare = 1
  /** Where the eyes were before, and how far the head leans with the boat, so that the picture hangs still. */
  let before = [0, 0]
  let tilt = 0
  let looks: Finished | null = null
  /** Seconds for which the words over the picture stay, and since the volume was changed. */
  let [words, turned] = [0, 9]
  let asking = false
  let lever = 0
  let bench: Bench | null = null
  const light = new Float32Array(3)
  const wanted = new Float32Array(3)

  // ---------------------------------------------------------------- what it shows

  let fresh = false
  const { video } = player
  if ('requestVideoFrameCallback' in video) {
    const next = () => {
      fresh = true
      video.requestVideoFrameCallback(next)
    }
    video.requestVideoFrameCallback(next)
  } else (video as HTMLVideoElement).addEventListener('timeupdate', () => (fresh = true))

  function screen(context: Context, looks_: Finished): NonNullable<Extra['tv']> {
    looks = looks_
    const { gl } = context
    const world = lightOf(context)
    const PLACED = /* glsl */ `
uniform mat4 uView;
out vec2 vAt;
void main() {
  vAt = vec2(gl_VertexID & 1, gl_VertexID >> 1);
  // A millimetre before the glass, which goes on mirroring the cabin.
  gl_Position = uView * vec4(${list(AT)} + vec3((vAt - 0.5) * ${list([WIDE, HIGH])}, 0.0012), 1.0);
}`
    const SHOWN = /* glsl */ `
in vec2 vAt;
uniform sampler2D uPicture;
uniform vec2 uFit;
out vec4 colour;
/** Black beside a picture of another shape. */
vec3 shown() {
  vec2 q = (vec2(vAt.x, 1.0 - vAt.y) - 0.5) * uFit + 0.5;
  return any(greaterThan(abs(q - 0.5), vec2(0.5))) ? vec3(0.0) : texture(uPicture, q, -0.5).rgb;
}`
    // Once among everything else on board, for the exposure and for the glare that is seen from outside its cabin.
    const program = createProgram(gl, PLACED, /* glsl */ `
${SHOWN}
${world.glsl}
void main() {
#ifdef UNDEVELOPED
  byNight = 0.0;
#endif
  colour = vec4(finish(pow(shown(), vec3(2.2)) * 0.8), 1.0);
}`)
    // And once over the finished picture, or exposure and contrast would bleach a film that already has its own.
    const plain = createProgram(gl, PLACED, /* glsl */ `
${SHOWN}
uniform highp sampler2D uDepth;
float metres(float d) { return ${(2 * DEPTHS.near * DEPTHS.far).toFixed(1)} / (${(DEPTHS.far + DEPTHS.near).toFixed(2)} - (d * 2.0 - 1.0) * ${(DEPTHS.far - DEPTHS.near).toFixed(2)}); }
void main() {
  // Behind whatever stands or is held in front of it.
  if (metres(texelFetch(uDepth, ivec2(gl_FragCoord.xy), 0).r) < metres(gl_FragCoord.z) - 0.02) discard;
  vec3 c = shown();
  colour = vec4(c, dot(c, vec3(0.299, 0.587, 0.114)));
}`)
    let seen = false
    const from = new Float32Array(16)
    function lay(p: Program) {
      p.use()
      bindTexture(gl, UNIT, texture)
      gl.uniform1i(p.at('uPicture'), UNIT)
      gl.uniformMatrix4fv(p.at('uView'), false, from)
      const shape = size[0] / size[1] / (WIDE / HIGH)
      // Within a hundredth it fills the screen.
      gl.uniform2f(p.at('uFit'), shape < 0.99 ? 1 / shape : 1, shape > 1.01 ? shape : 1)
      gl.enable(gl.BLEND)
      gl.blendColor(0, 0, 0, shines)
      gl.blendFunc(gl.CONSTANT_ALPHA, gl.ONE_MINUS_CONSTANT_ALPHA)
    }
    looks.over((depth) => {
      if (!seen) return
      lay(plain)
      bindTexture(gl, 0, depth)
      gl.uniform1i(plain.at('uDepth'), 0)
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4)
      gl.disable(gl.BLEND)
    })
    const texture = gl.createTexture()
    bindTexture(gl, UNIT, texture)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR)
    for (const w of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, w, gl.CLAMP_TO_EDGE)
    if (context.anisotropy) gl.texParameterf(gl.TEXTURE_2D, context.anisotropy.ext.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(4, context.anisotropy.most))
    let size: [number, number] = [0, 0]
    let taken = 0

    // The smallest copy of the picture is a single dot: its colour. It is fetched a few pictures later, so nothing waits for it.
    const dot = gl.createFramebuffer()
    const buffer = gl.createBuffer()
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER, buffer)
    gl.bufferData(gl.PIXEL_PACK_BUFFER, 4, gl.STREAM_READ)
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null)
    const bytes = new Uint8Array(4)
    let coming: WebGLSync | null = null
    let asked = 0

    function take(now: number) {
      fresh = false
      taken = now
      bindTexture(gl, UNIT, texture)
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, video)
      gl.generateMipmap(gl.TEXTURE_2D)
      size = [video.videoWidth, video.videoHeight]
      if (coming || now - asked < 120) return
      asked = now
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, dot)
      gl.framebufferTexture2D(gl.READ_FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, Math.floor(Math.log2(Math.max(...size))))
      gl.bindBuffer(gl.PIXEL_PACK_BUFFER, buffer)
      gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, 0)
      gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null)
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, context.frame ?? null)
      coming = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0)
    }
    function fetched() {
      if (!coming || gl.getSyncParameter(coming, gl.SYNC_STATUS) !== gl.SIGNALED) return
      gl.deleteSync(coming)
      coming = null
      gl.bindBuffer(gl.PIXEL_PACK_BUFFER, buffer)
      gl.getBufferSubData(gl.PIXEL_PACK_BUFFER, 0, bytes)
      gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null)
      for (let i = 0; i < 3; i++) wanted[i] = (bytes[i] / 255) ** 2.2
    }
    /** Whether any of the screen could be in the picture. */
    function inSight(m: Float32Array): boolean {
      let all = 15
      for (const [a, b] of [[-0.5, -0.5], [0.5, -0.5], [-0.5, 0.5], [0.5, 0.5]]) {
        const p = [AT[0] + a * WIDE, AT[1] + b * HIGH, AT[2]]
        const [x, y, w] = [0, 1, 3].map((r) => m[r] * p[0] + m[4 + r] * p[1] + m[8 + r] * p[2] + m[12 + r])
        all &= (x < -w ? 1 : 0) | (x > w ? 2 : 0) | (y < -w ? 4 : 0) | (y > w ? 8 : 0)
      }
      return !all
    }

    return {
      glsl: /* glsl */ `
uniform vec3 uTelly;
/** Light from the television on a place in the aft cabin, as from one bright patch on its wall. */
vec3 telly(vec3 spot, vec3 n) {
  if (uTelly.r + uTelly.g + uTelly.b < 1e-4 || spot.z < ${AT[2].toFixed(3)} || spot.z > 5.5 || spot.y > 1.86) return vec3(0.0);
  vec3 to = ${list(AT)} - spot;
  float far = dot(to, to);
  to /= sqrt(far);
  return uTelly * max(dot(n, to), 0.0) * max(-to.z, 0.0) * ${((WIDE * HIGH) / Math.PI).toFixed(4)} / (far + 0.25);
}`,
      bind(p: Program) {
        // Brighter than it is, for eyes that have got used to a dark cabin.
        gl.uniform3f(p.at('uTelly'), light[0] * 5, light[1] * 5, light[2] * 5)
      },
      draw(view, eye) {
        fetched()
        seen = false
        if (shines < 0.004 || !video.videoWidth) return
        const visible = eye[2] > AT[2] && inSight(view)
        const now = performance.now()
        // Out of sight only its light on the cabin matters.
        if (fresh && (visible || now - taken > 250)) take(now)
        if (!visible || !size[0]) return
        seen = true
        from.set(view)
        lay(program)
        world.bind(program)
        gl.depthMask(false)
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4)
        gl.depthMask(true)
        gl.disable(gl.BLEND)
      },
    }
  }

  // ---------------------------------------------------------------- what a press does

  const eased = () => zoom * zoom * (3 - 2 * zoom)
  async function start() {
    if (player.sharing) await player.show()
    else await player.connect(true)
    if (!player.sharing) return
    on = true
    player.play()
  }
  function stop() {
    on = watching = false
    player.leave()
  }
  function watch() {
    const { person, sit } = bench!.things
    if (person.doing !== 'seat' || person.where !== 'bed') sit('bed')
    watching = true
    words = 7
    before = [person.yaw, person.pitch]
  }
  /** Chooses something else. Until then, and if nothing is chosen, what is on stays on. */
  async function change() {
    if (asking) return
    asking = true
    await player.connect(true, true)
    asking = false
    words = 5
    if (player.sharing) player.play()
  }
  /** Whether someone stands or lies in its cabin. */
  const here = () => {
    const [x, y, z] = bench!.things.eye
    return z > AT[2] && z < 5.4 && Math.abs(x) < 1.5 && y < 1.85
  }
  const begin = () => (player.trouble ? `${player.trouble} Click to try again` : 'Turn on the TV and choose what to watch')

  return {
    screen,
    get on() {
      return on
    },
    get watching() {
      return watching
    },
    get tilt() {
      return tilt
    },
    look() {
      watching = false
    },
    /** The mouse was moved while watching: the words come back, as in any player. */
    stir() {
      words = Math.max(words, 3)
    },
    /** Keys that work anywhere in its cabin. */
    key(code: string): boolean {
      if (!bench || !here() || !(code === 'KeyT' || (code === 'KeyC' && on))) return false
      if (code === 'KeyC') void change()
      else {
        bench.sounds.click({ kind: 'switch', at: AT })
        if (on) stop()
        else void start()
      }
      return true
    },
    /** What it and its switch say, and do. */
    use: (at: Vector): Omit<Target, 'name'> => ({
      label: on ? 'Turn off the TV' : begin(),
      act() {
        bench!.sounds.click({ kind: 'switch', at })
        if (on) stop()
        else void start()
      },
    }),
    press: (): Omit<Target, 'name'> => (on ? { label: 'Lie back and watch. C to change what is on, T to turn it off', act: watch } : { label: begin(), act: () => void start() }),
    /** How far off the screen is along a line through the cabin, if the line meets it. */
    hit(from: Vector, way: Vector): number | null {
      if (!here() || way[2] > -1e-3) return null
      const far = (AT[2] - from[2]) / way[2]
      const off = [0, 1].map((i) => Math.abs(from[i] + way[i] * far - AT[i]))
      return far < REACH && off[0] < WIDE / 2 + 0.01 && off[1] < HIGH / 2 + 0.02 ? far : null
    },
    /** A few words at first, which then leave the picture alone. */
    hint(): Target | null {
      if (turned < 1.3) return { name: 'tele', label: `Volume ${Math.round(player.volume * 100)}%` }
      if (words <= 0) return null
      return { name: 'tele', label: player.silent ? 'Only the picture came, no sound. C to choose again, T to turn it off' : 'C to change what is on, T to turn it off, mouse wheel for the volume, click to look around' }
    },
    volume(up: number) {
      player.volume += up * 0.05
      turned = 0
    },
    /** How much closer things are brought while watching, given what they are otherwise. */
    closer(usual: number | null): number | null {
      if (zoom < 1e-3) return usual
      const e = eased()
      const far = Math.max(1, bench!.things.eye[2] - AT[2])
      const shape = innerWidth / innerHeight
      // What `lookFrom` sees without coming closer, and what the screen needs, with a little of the cabin around it.
      const open = Math.tan(Math.min(0.62, Math.max(0.42, Math.atan(Math.tan(0.42) / shape))))
      const need = Math.max(HIGH / 2 / 0.84, WIDE / 2 / 0.92 / shape) / far
      return (usual ?? 0.76) * (1 - e) + (open / need) * e
    },
    step(dt: number, with_: Bench, busy: boolean) {
      bench = with_
      const { person, eye } = bench.things
      if (on && !player.sharing) on = watching = false
      if (person.doing !== 'seat' || person.where !== 'bed' || busy) watching = false
      words -= dt
      turned += dt
      const near = (from: number, to: number, secs: number) => from + (to - from) * (1 - Math.exp(-dt / secs))
      zoom = Math.min(1, Math.max(0, zoom + (watching ? dt : -dt) / 0.9))
      // No glare in its cabin while it is on, or every bright picture would lie like mist over all.
      glare = near(glare, on && here() ? 0 : 1, 0.2)
      looks?.steady(eased(), glare)
      if (zoom > 0) {
        // Which way it is from here, in the world, where the boat rolls under both.
        const m = bench.ship.pose.turn
        const turned = (v: number[]) => [0, 1, 2].map((r) => m[r] * v[0] + m[r + 3] * v[1] + m[r + 6] * v[2])
        const way = turned(AT.map((v, i) => v - eye[i]))
        if (watching) {
          const yaw = Math.atan2(-way[0], -way[2]) - bench.things.going.heading
          const pitch = Math.atan2(way[1], Math.hypot(way[0], way[2]))
          before[0] -= 2 * Math.PI * Math.round((before[0] - yaw) / (2 * Math.PI))
          person.yaw = before[0] + (yaw - before[0]) * eased()
          person.pitch = before[1] + (pitch - before[1]) * eased()
        }
        const [a, b, up] = [person.yaw + bench.things.going.heading, person.pitch, turned([0, 1, 0])]
        const right = up[0] * Math.cos(a) - up[2] * Math.sin(a)
        const over = (up[0] * Math.sin(a) + up[2] * Math.cos(a)) * Math.sin(b) + up[1] * Math.cos(b)
        tilt = Math.atan2(-right, over) * eased()
      } else tilt = 0
      shines = near(shines, on ? 1 : 0, 0.15)
      for (let i = 0; i < 3; i++) light[i] = near(light[i], on ? wanted[i] : 0, 0.12)
      lever = near(lever, on ? 1 : 0, 0.04)
      bench.ship.move('part-switch-tv', { axis: [1, 0, 0], angle: 0.85 * lever })
    },
    ...(import.meta.env.DEV ? { watch, start, stop, change, light, seen: () => zoom } : {}),
  }
}
export type Tele = ReturnType<typeof createTele>
