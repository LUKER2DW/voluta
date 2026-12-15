import * as T from 'three'
import { clamp, distance, strings, fixedMarks, handPoints, type Fingering } from './music'

type Point = [number, number, number]
type Surface = (u: number, v: number) => Point
const pi = Math.PI
const { sin, cos, pow, abs } = Math
const vec = (point: Point) => new T.Vector3(...point)
const boardWidth = (x: number) => 13.2 + x * 0.035
const arc = (y: number) => (-y * y) / 90
const stringPoint = (x: number, i: number): Point => {
  const y = (i - 1.5) * (5.9 + 0.0175 * x)
  return [x, y, arc(y) + 1.16 + x * 0.015]
}

// A longitudinal grain with narrow growth lines, changing reflections and
// subtle irregularities across the spruce top, maple neck and ebony.
function grain(type: 'top' | 'maple' | 'ebony' | 'winding') {
  const width = 1024,
    height = type === 'top' ? 1024 : 256
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')!
  const data = ctx.createImageData(width, height)
  let seed = 47
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647
  const lines = Array.from({ length: height }, () => random() - 0.5)
  const noise = Float32Array.from({ length: 65536 }, () => random() - 0.5)
  function filtered(x: number, y: number) {
    const ix = Math.floor(x),
      iy = Math.floor(y)
    const sx = x - ix,
      sy = y - iy
    const fx = sx * sx * (3 - 2 * sx),
      fy = sy * sy * (3 - 2 * sy)
    const a = (ix & 255) + ((iy & 255) << 8),
      b = ((ix + 1) & 255) + ((iy & 255) << 8)
    return (
      (noise[a] * (1 - fx) + noise[b] * fx) * (1 - fy) +
      (noise[(a + 256) & 65535] * (1 - fx) + noise[(b + 256) & 65535] * fx) * fy
    )
  }
  for (let y = 0; y < height; y++) {
    const v = y / height,
      edge = abs(v * 2 - 1)
    for (let x = 0; x < width; x++) {
      const u = x / width
      const n = random() - 0.5
      const wave = y + 0.8 * sin(7 * u + y / 85) + 1.3 * sin(11 * u + v * 4)
      const line = lines[Math.floor(wave + height) % height]
      let color: number[],
        k = 1
      if (type === 'winding') {
        color = [222, 222, 222]
        k = 0.89 + 0.17 * cos(x * pi * 0.5) + n * 0.05
      } else if (type === 'ebony') {
        const fiber = filtered(u * 14, v * 112)
        color = [30, 27, 26]
        k =
          0.86 +
          line * 0.24 +
          n * 0.18 +
          0.24 * fiber +
          0.2 * filtered(u * 3, v * 27) +
          0.18 * Math.exp(-((v - 0.26) ** 2) / 0.002)
      } else if (type === 'top') {
        const figure = filtered(16 * u, 12 * v) + 0.36 * filtered(40 * u, 37 * v)
        const rays = filtered(6 * u, 255 * v)
        const fiber = wave + 1.3 * filtered(7 * u, 10 * v) + 1.6 * sin(u * 8 + v * 11)
        const latewood = pow(0.5 + 0.5 * sin(fiber * 0.95 + sin(wave * 0.094) * 1.8 + 1.65 * rays), 8)
        const shoulder = ((u - 0.164) / 0.172) ** 2 + (edge / 0.805) ** 2
        const outer = clamp((shoulder - 0.46) * 1.58, 0, 1) * clamp((0.38 - u) * 10, 0, 1)
        const honey = clamp(
          0.49 + 0.38 * figure + 0.23 * filtered(4 * u, 6 * v) - 0.42 * outer + 0.13 * sin(10 * v + 12 * u),
          0,
          1,
        )
        const along = 130 + 358 * u,
          across = (0.5 - v) * 210
        const neckShadow =
          0.67 * pow(1 - clamp((edge - 0.108) * 6.6, 0, 1), 2) * clamp((0.436 - u) * 18, 0, 1)
        const bridgeShadow = 0.42 * Math.exp(-(((along - 337) / 7) ** 2 + (across / 23) ** 4))
        const feetShadow = 0.31 * Math.exp(-(((along - 333) / 3) ** 2 + ((abs(across) - 16) / 5) ** 2))
        const tailShadow = 0.47 * Math.exp(-(((along - 422) / 50) ** 4 + ((across - 3) / 20) ** 2))
        const restShadow = 0.57 * Math.exp(-(((along - 460) / 36) ** 2 + ((across + 46) / 49) ** 2))
        const shade = clamp(neckShadow + bridgeShadow + feetShadow + tailShadow + restShadow, 0, 0.72)
        const amber = clamp(honey - 0.15 * clamp((along - 328) / 60, 0, 1) * pow(edge, 2), 0, 1)
        color = [128 + 103 * amber, 38 + 85 * amber, 13 + 25 * amber]
        const fleck = filtered(u * 29, v * 74)
        k =
          (1 - shade) *
          (1 -
            0.13 * latewood +
            line * 0.115 +
            n * 0.092 +
            0.075 * rays +
            0.09 * fleck +
            0.08 * filtered(u * 93, v * 15))
      } else {
        color = [158, 60, 17]
        k = 0.9 + 0.085 * sin(x * 0.065 + v * 6) + 0.04 * sin(x * 0.32 + sin(v * 9)) + line * 0.14 + n * 0.12
      }
      const o = (x + y * width) * 4
      for (let i = 0; i < 3; i++) data.data[o + i] = color[i] * k
      data.data[o + 3] = 255
    }
  }
  ctx.putImageData(data, 0, 0)
  const map = new T.CanvasTexture(canvas)
  map.colorSpace = T.SRGBColorSpace
  map.wrapS = map.wrapT = T.RepeatWrapping
  if (type === 'winding') map.repeat.x = 5
  map.anisotropy = 4
  return map
}

function surface(du: number, dv: number, fn: Surface) {
  const positions: number[] = [],
    uv: number[] = [],
    indices: number[] = []
  for (let i = 0; i <= du; i++)
    for (let j = 0; j <= dv; j++) {
      positions.push(...fn(i / du, j / dv))
      uv.push(i / du, j / dv)
      const a = i * (dv + 1) + j,
        b = a + dv + 1
      if (i < du && j < dv) indices.push(a, b, a + 1, b, b + 1, a + 1)
    }
  const g = new T.BufferGeometry()
  g.setIndex(indices)
  g.setAttribute('position', new T.Float32BufferAttribute(positions, 3))
  g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2))
  g.computeVertexNormals()
  return g
}

function buildViolin() {
  const group = new T.Group()
  const ebony = grain('ebony'),
    maple = grain('maple'),
    silk = grain('winding')
  const finish = (color: number, map: T.Texture | null = null, shine = 22, specular = 0x333333) =>
    new T.MeshPhongMaterial({ color, map, shininess: shine, specular, side: T.DoubleSide })
  const black = finish(0x0c0908, null, 21, 0x272628)
  const wood = finish(0xffeecc, maple, 35, 0x402d22)
  const varnish = finish(0xffffff, grain('top'), 48, 0x715747)
  varnish.bumpMap = varnish.map
  varnish.bumpScale = 0.16
  const board = finish(0xffffff, ebony, 43, 0x2b2928)
  board.bumpMap = ebony
  board.bumpScale = 0.05
  const rim = finish(0x651b03, null, 28, 0x48372c)
  const trim = finish(0xcf781d, null, 42, 0x523215)
  const dark = finish(0x140803, null, 10, 0x040301)
  const pale = finish(0xeaba80, null, 28, 0x332515)
  const shadow = new T.MeshBasicMaterial({ color: 0x030201, transparent: true, opacity: 0.54 })
  function add(g: T.BufferGeometry, material: T.Material) {
    const mesh = new T.Mesh(g, material)
    group.add(mesh)
    return mesh
  }
  const sheet = (u: number, v: number, fn: Surface, mat: T.Material) => add(surface(u, v, fn), mat)
  function oval(p: Point, dims: Point, mat: T.Material) {
    const mesh = add(new T.SphereGeometry(1, 40, 24), mat)
    mesh.position.set(...p)
    mesh.scale.set(...dims)
    return mesh
  }
  function tube(points: Point[], r: number, mat: T.Material, segments = 40, sides = 10) {
    return add(new T.TubeGeometry(new T.CatmullRomCurve3(points.map(vec)), segments, r, sides, false), mat)
  }
  const rod = (a: Point, b: Point, r: number, mat: T.Material) => tube([a, b], r, mat, 1, 16)
  function path(steps: number, fn: (n: number) => Point) {
    return Array.from({ length: steps + 1 }, (_, i) => fn(i / steps))
  }

  // Outline, arched plates, ribs, rolled edges and double purfling.
  // All contours advance from neck to tail, including the two corners.
  // The rib and purfling curves share the same landmarks. Offset tangents
  // at a tight corner would otherwise reverse direction and form a loop.
  const edgeZ = (x: number) => -29 - (x - 130) * 0.042
  const outlines = new Map<number, T.CubicBezierCurve3[]>()
  function outline(t: number, sign: number, inset = 0): Point {
    let curves = outlines.get(inset)
    if (!curves) {
      const a = inset
      const points = [
        [130 + a, 0],
        [130 + a, 51 - a],
        [153 + a * 0.55, 81 - a],
        [193, 81 - a],
        [214, 81 - a],
        [229 - a, 68 - a],
        [246 - a * 0.72, 68 - a],
        [248 - a * 0.67, 68 - a],
        [250 - a * 0.63, 69 - a * 1.38],
        [252 - a * 0.57, 69 - a * 1.45],
        [253 - a * 0.65, 58 - a * 1.4],
        [264 - a, 51 - a],
        [289, 51 - a],
        [315 + a, 51 - a],
        [329 + a * 0.78, 60 - a * 1.28],
        [331 + a * 0.63, 77 - a * 1.55],
        [333 + a * 0.68, 77 - a * 1.43],
        [334 + a * 0.77, 76.4 - a],
        [336 + a * 0.8, 76.4 - a],
        [353 + a, 76.4 - a],
        [363, 102 - a],
        [406, 102 - a],
        [464 - a, 102 - a],
        [488 - a, 60 - a],
        [488 - a, 0],
      ].map(([x, y]) => new T.Vector3(x, y, 0))
      curves = []
      for (let i = 0; i < points.length - 1; i += 3)
        curves.push(new T.CubicBezierCurve3(points[i], points[i + 1], points[i + 2], points[i + 3]))
      outlines.set(inset, curves)
    }
    const u = t * curves.length
    const i = Math.min(Math.floor(u), curves.length - 1)
    const p = curves[i].getPoint(u - i)
    return [p.x, sign * p.y, edgeZ(p.x)]
  }
  // Height depends on the physical coordinates, not the width of an
  // individual mesh row. Narrowing the bouts cannot crease the spruce.
  function arch(x: number, y: number) {
    const width = 49 + 28 * Math.exp(-(((x - 189) / 43) ** 2)) + 49 * Math.exp(-(((x - 399) / 68) ** 2))
    const u = clamp((x - 130) / 88, 0, 1) * clamp((488 - x) / 93, 0, 1)
    const v = clamp(abs(y) / width, 0, 1)
    return 1.2 + 11 * u * u * (3 - 2 * u) * pow(1 - v * v, 2.25)
  }
  for (const sign of [1, -1]) {
    sheet(
      260,
      6,
      (t, v) => {
        const [x, y, z] = outline(t, sign, 2.3)
        return [x, y, z - 30 * v]
      },
      wood,
    )
    for (const depth of [0, 30]) {
      tube(
        path(384, (t) => {
          const [x, y, z] = outline(t, sign)
          return [x, y, z - depth]
        }),
        1.8,
        rim,
        640,
      )
      tube(
        path(384, (t) => {
          const [x, y, z] = outline(t, sign)
          return [x, y, z - depth + 1.25]
        }),
        0.56,
        trim,
        640,
      )
      const plate = sheet(
        384,
        64,
        (t, v) => {
          const [x, y, z] = outline(t, sign)
          return [x, y * v, z - depth + (depth ? -1 : 1) * arch(x, y * v)]
        },
        depth ? wood : varnish,
      )
      const pos = plate.geometry.getAttribute('position'),
        uv = plate.geometry.getAttribute('uv')
      for (let i = 0; i < pos.count; i++) uv.setXY(i, (pos.getX(i) - 130) / 358, 0.5 + pos.getY(i) / 210)
    }
    for (const inset of [3.6, 4.7])
      tube(
        path(384, (t) => {
          const [x, y, z] = outline(t, sign, inset)
          return [x, y, z + arch(x, y) + 0.095]
        }),
        0.32,
        dark,
        768,
      )
  }

  // The eyes, wings, and opposing bridge notches form a continuous cut.
  // Cut the curved soundboard in its own UV space and line the opening
  // with a recessed wall, so a side view has a real edge and a dark cavity.
  const f = new T.Shape()
  f.moveTo(295, 21.5)
  f.bezierCurveTo(288, 24, 287, 30, 291, 34.4)
  f.bezierCurveTo(297, 41.2, 311, 41.6, 323, 42.2)
  f.lineTo(322.6, 44.2)
  f.lineTo(324.3, 42.25)
  f.bezierCurveTo(345, 43.15, 354, 45, 359.4, 51.7)
  f.lineTo(354, 56.1)
  f.bezierCurveTo(351.4, 52, 345.1, 53, 345.5, 57.6)
  f.bezierCurveTo(346.1, 64, 358.8, 63.5, 361.3, 55.2)
  f.bezierCurveTo(364.4, 45.4, 353, 37.3, 329.6, 35.9)
  f.lineTo(328, 33.4)
  f.lineTo(327.6, 35.8)
  f.bezierCurveTo(306, 34.9, 296, 34.5, 291.35, 28.65)
  f.lineTo(295.6, 25.5)
  f.bezierCurveTo(299.8, 29.8, 304.2, 25.7, 302.1, 22.3)
  f.bezierCurveTo(300.8, 20.4, 297.2, 20.3, 295, 21.5)
  f.closePath()
  const cut = f.getPoints(32)
  const mask = document.createElement('canvas')
  mask.width = 3072
  mask.height = 1800
  const painter = mask.getContext('2d')!
  painter.fillStyle = 'white'
  painter.fillRect(0, 0, mask.width, mask.height)
  painter.fillStyle = 'black'
  const lining = finish(0x421908, null, 4, 0x090604)
  const cavity = new T.MeshBasicMaterial({ color: 0x160e0c, side: T.DoubleSide })
  const plateZ = (x: number, y: number) => edgeZ(x) + arch(x, y)
  for (const sign of [-1, 1]) {
    const edge: Point[] = cut.map(({ x, y }) => [x, sign * y, plateZ(x, y)])
    painter.beginPath()
    for (const [x, y] of edge) painter.lineTo(((x - 130) * mask.width) / 358, (0.5 - y / 210) * mask.height)
    painter.closePath()
    painter.fill()
    sheet(
      edge.length - 1,
      2,
      (t, v) => {
        const [x, y, z] = edge[Math.round(t * (edge.length - 1))]
        return [x, y, z + 0.06 - 3.3 * v]
      },
      lining,
    )
    tube(edge, 0.13, finish(0x461709, null, 20, 0x59311e), 480, 6)
    const floor = new T.ShapeGeometry(f, 32)
    const floorPos = floor.getAttribute('position')
    for (let i = 0; i < floorPos.count; i++) {
      const x = floorPos.getX(i)
      const y = floorPos.getY(i) * sign
      floorPos.setXYZ(i, x, y, plateZ(x, y) - 2.95)
    }
    add(floor, cavity)
  }
  varnish.alphaMap = new T.CanvasTexture(mask)
  varnish.alphaTest = 0.45
  varnish.alphaMap.anisotropy = 4
  // Maple neck and heel, cambered ebony fingerboard and nut.
  sheet(
    80,
    44,
    (u, v) => {
      const x = u * 144.1 - 4.1,
        heel = pow(u, 13)
      return [x, (boardWidth(x) - 0.35) * cos(pi * v), -8 - (14 + heel * 26) * sin(pi * v)]
    },
    pale,
  )
  sheet(
    45,
    64,
    (u, v) => {
      const x = 270 * u,
        y = boardWidth(x) * (2 * v - 1)
      return [x, y, arc(y) - 0.25 * sin(pi * u) - 0.65 * pow(abs(2 * v - 1), 42)]
    },
    board,
  )
  for (const sign of [-1, 1]) {
    sheet(
      38,
      8,
      (u, v) => {
        const x = 270 * u,
          y = boardWidth(x) * sign
        return [x, (1 - 0.018 * v) * y, arc(y) - 0.6 - v * 6 - 0.25 * sin(pi * u)]
      },
      black,
    )
    tube(
      path(32, (t) => [
        270 * t,
        boardWidth(270 * t) * sign,
        arc(boardWidth(270 * t)) - 0.8 - 0.25 * sin(pi * t),
      ]),
      0.23,
      black,
    )
  }
  sheet(32, 2, (u, v) => [270 * u, (2 * v - 1) * boardWidth(270 * u), arc(boardWidth(270 * u)) - 6.4], black)
  // A single carved ebony nut. The crown descends into the pegbox, with
  // a shallow, gauge-dependent channel supporting each string.
  const gauges = [0.48, 0.395, 0.32, 0.24]
  const crown = (u: number) => 1.015 - 3.05 * pow(1 - u, 2.2) - 0.17 * pow(u, 20)
  const nutSpan = (u: number) => 13.18 - 0.55 * pow(1 - u, 8) - 0.04 * pow(u, 12)
  const nutTop = (u: number, y: number) => {
    let groove = 0
    for (let i = 0; i < 4; i++) {
      const d = abs(y - (i - 1.5) * 5.9) / (gauges[i] + 0.27)
      if (d < 1) groove = (gauges[i] - 0.07) * pow(1 - d * d, 1.5)
    }
    const bevel = 0.86 * pow(abs(y) / nutSpan(u), 30)
    return arc(y) + crown(u) - bevel - groove
  }
  const nutMaterial = finish(0xffffff, null, 55, 0x313137)
  nutMaterial.vertexColors = true
  const top = sheet(
    56,
    240,
    (u, v) => {
      const y = (2 * v - 1) * nutSpan(u)
      return [-4.1 + 4.1 * u, y, nutTop(u, y)]
    },
    nutMaterial,
  )
  const uv = top.geometry.getAttribute('uv')
  const colors = []
  for (let i = 0; i < uv.count; i++) {
    const u = uv.getX(i),
      y = (2 * uv.getY(i) - 1) * nutSpan(u)
    const slot = arc(y) + crown(u) - nutTop(u, y)
    const glint = 0.17 * pow(Math.exp(-abs(u - 0.64) * 10), 2) + 0.21 * Math.exp(-abs(u - 0.925) * 41)
    const value = (0.066 + 0.061 * u + glint + 0.038 * cos(y * 0.16)) * (1 - 0.8 * slot)
    colors.push(...new T.Color().setRGB(value, value * 0.99, value * 0.97, T.SRGBColorSpace).toArray())
  }
  top.geometry.setAttribute('color', new T.Float32BufferAttribute(colors, 3))
  for (const side of [-1, 1])
    sheet(
      50,
      4,
      (u, v) => {
        const y = side * nutSpan(u)
        return [-4.1 + 4.1 * u, y, nutTop(u, y) - 7 * v]
      },
      black,
    )
  sheet(
    127,
    3,
    (u, v) => {
      const y = (2 * u - 1) * nutSpan(0)
      return [-4.1, y, nutTop(0, y) - 7 * v]
    },
    black,
  )
  sheet(48, 4, (u, v) => [-5.5 + u * 2, (v - 0.5) * 25, -6.3], black)
  // The pegbox tapers under the nut. Cover the end grain with a rounded
  // ebony lip so the shoulders are below it, including at oblique angles.
  sheet(
    10,
    112,
    (u, v) => {
      const y = (v - 0.5) * (24.6 + 0.68 * u)
      return [-4.9 + 0.82 * u, y, nutTop(0, y) - 1.24 * pow(1 - u, 1.72)]
    },
    finish(0x141312, null, 28, 0x1b1b1b),
  )
  for (const x of [0, 270])
    sheet(
      32,
      3,
      (u, v) => {
        const y = (2 * u - 1) * boardWidth(x)
        return [x, y, arc(y) + (x ? 0 : 1) - v * 7.2]
      },
      black,
    )

  // Hollow pegbox, scroll and turned ebony fittings.
  const pegHeight = (u: number) => -3.9 - 14.1 * sin(u * pi * 0.78)
  sheet(60, 2, (u, v) => [-4.1 - 78.9 * u, (v - 0.5) * 22, pegHeight(u) - 20], dark)
  for (const s of [-1, 1]) {
    sheet(
      75,
      38,
      (u, v) => {
        const t = 2 * pi * v
        return [
          -4.65 - 78.35 * u,
          (10.8 - 2.7 * u - 1.4 * pow(1 - u, 12) + 2.55 * Math.sign(cos(t)) * pow(abs(cos(t)), 0.35)) * s,
          pegHeight(u) - 11 + 11.6 * Math.sign(sin(t)) * pow(abs(sin(t)), 0.45),
        ]
      },
      wood,
    )
    tube(
      path(75, (u) => [-5.3 - 77.7 * u, (12.35 - 2.75 * u - 1.4 * pow(1 - u, 12)) * s, pegHeight(u) + 0.28]),
      0.48,
      trim,
      75,
    )
    tube(
      path(75, (u) => [-5.3 - 77.7 * u, (9.2 - 3 * u - 1.4 * pow(1 - u, 12)) * s, pegHeight(u) + 0.25]),
      0.42,
      rim,
      75,
    )
    oval([-88, 6 * s, -14], [16, 7.5, 19], wood)
    tube(
      path(110, (u) => {
        const a = pi * 4 * u,
          r = 17 - 14 * u
        return [-90 + r * cos(a), s * (10 + 9 * u), -12 + r * sin(a)]
      }),
      2.9,
      wood,
      125,
    )
    oval([-89, s * 18, -12], [5, 3, 5], wood)
  }
  const spools = [
    [-16, -1],
    [-49, -1],
    [-66, 1],
    [-32, 1],
  ]
  const pegWood = finish(0x111115, null, 44, 0x373536)
  const brass = finish(0xebc684, null, 48, 0xecd5a1)
  const flute = finish(0x8d652d, null, 40, 0x695446)
  const gripMaterial = finish(0xeeeeff, ebony, 54, 0x333437)
  gripMaterial.vertexColors = true
  gripMaterial.bumpMap = ebony
  gripMaterial.bumpScale = 0.24
  // A carved heart peg has a concave throat on both sides of the stem.
  // Revolving an ellipse would fill in the cutouts. Sweep two domed faces
  // from the middle of a mirrored outline instead.
  const halfHeart = [
    [26.1, 0],
    [25.9, 1.7],
    [24.4, 3.3],
    [23.6, 5.6],
    [24.3, 8.0],
    [26.0, 9.9],
    [29.1, 11.05],
    [32.5, 11.18],
    [36.7, 10.6],
    [40.1, 8.45],
    [42.1, 5.3],
    [42.9, 2.45],
    [43, 0],
  ]
  const edgePoints = halfHeart.concat(
    halfHeart
      .slice(1, -1)
      .reverse()
      .map(([d, r]) => [d, -r]),
  )
  const outlinePeg = new T.CatmullRomCurve3(
    edgePoints.map(([d, r]) => new T.Vector3(d, r, 0)),
    true,
  )
  const rimPoints = path(128, (t) => outlinePeg.getPoint(t).toArray() as Point)
  spools.forEach(([x, s], i) => {
    const z = pegHeight((-x - 4.65) / 78.35) - 7.8
    const tilt = [0.16, -0.28, 0.32, -0.43][i]
    const local = (d: number, lateral: number, depth: number): Point => [
      x + lateral * cos(tilt) + depth * sin(tilt),
      s * d,
      z - lateral * sin(tilt) + depth * cos(tilt),
    ]
    const endRadius = 13.6 - (abs(x) - 16) * 0.041
    const turned = (points: number[][], material: T.Material) => {
      const shape = new T.CatmullRomCurve3(points.map(([d, r]) => new T.Vector3(d, r, 0)))
      sheet(
        points.length * 4,
        44,
        (u, v) => {
          const p = shape.getPoint(u)
          return local(p.x, p.y * cos(2 * pi * v), p.y * sin(2 * pi * v))
        },
        material,
      )
    }
    turned(
      [
        [-endRadius, 3.05],
        [17.9, 3.72],
        [19, 3.83],
        [22.5, 3.92],
        [23.4, 3.6],
        [24.8, 3.05],
        [27.4, 2.75],
        [29.5, 3.3],
        [31.1, 3.45],
      ],
      pegWood,
    )
    oval([x, -endRadius * s, z], [3.11, 1.12, 3.11], pegWood)
    turned(
      [
        [18.7, 3.78],
        [19.04, 4.61],
        [19.64, 5.02],
        [20.15, 4.93],
        [20.56, 4.64],
        [21.05, 4.95],
        [21.43, 4.96],
        [22, 4.58],
        [22.25, 3.82],
      ],
      brass,
    )
    turned(
      [
        [20.28, 4.86],
        [20.54, 4.87],
        [20.78, 4.87],
      ],
      flute,
    )
    turned(
      [
        [22.12, 3.92],
        [22.5, 4.42],
        [22.98, 4.16],
        [23.42, 3.52],
        [23.9, 3.2],
      ],
      pegWood,
    )
    const head = sheet(
      52,
      128,
      (u, v) => {
        const edge = rimPoints[Math.round(v * 128)]
        const radius = sin(pi * u)
        const side = cos(pi * u)
        const d = 34.3 + (edge[0] - 34.3) * radius
        const width = edge[1] * radius
        const scallop = 1 - 0.31 * Math.exp(-((d - 30) ** 2) / 11) * Math.exp(-(width ** 2) / 11)
        return local(d, width, Math.sign(side) * pow(abs(side), 0.68) * (4.5 - 0.66 * radius) * scallop)
      },
      gripMaterial,
    )
    const pos = head.geometry.getAttribute('position')
    const colors = []
    for (let k = 0; k < pos.count; k++) {
      const u = Math.floor(k / 129) / 52
      const r = sin(pi * u)
      const y = pos.getY(k) * s
      const xLocal = pos.getX(k) - x
      const grain = 0.84 + 0.17 * sin(15 * xLocal + 0.18 * y) + 0.07 * sin(32 * xLocal + y * 0.71)
      const sheen = 0.95 + 1.32 * Math.exp(-((y - 30.8) ** 2) / 12) * pow(r, 0.38)
      const tint = (1 - 0.45 * r) * grain * sheen
      colors.push(tint * 0.69, tint * 0.72, tint * 0.83)
    }
    head.geometry.setAttribute('color', new T.Float32BufferAttribute(colors, 3))
    // An ebony fillet runs into the cutout between the lobes.
    for (const face of [-1, 1])
      sheet(
        21,
        32,
        (u, v) => {
          const width = 1.95 + 0.93 * pow(u, 4) + 0.7 * pow(1 - u, 4)
          const lateral = width * (v * 2 - 1)
          const root = 24.05 + u * (6.35 + 0.85 * pow(abs(2 * v - 1), 2))
          const depth = (1.8 + 1.8 * u + 0.5 * pow(u, 4)) * pow(Math.max(0, 1 - (2 * v - 1) ** 2), 0.5)
          return local(root, lateral, depth * face)
        },
        pegWood,
      )
    oval([x, 43.38 * s, z], [1.88, 1.45, 1.86], brass)
  })
  const steel = finish(0x98918b, null, 65, 0xf1ede8)
  const gunmetal = finish(0x313134, null, 52, 0x878885)
  const satin = finish(0x211f20, null, 30, 0x494748)
  const ebonyRim = finish(0x110f10, null, 68, 0x666363)
  const accentWood = finish(0xb77940, null, 18, 0x342314)
  const swell = (v: number) => {
    const t = clamp(v, 0, 1)
    return t * t * (3 - 2 * t)
  }
  // A maple bridge. Extrusion is tapered towards the string notches and
  // tilted toward the tail, with separate feet and carved openings.
  const bridge = new T.Shape()
  bridge.moveTo(-22.9, -0.3)
  bridge.quadraticCurveTo(-0.5, 11.5, 22.9, -0.3)
  bridge.bezierCurveTo(22, -5, 21, -7, 16.2, -9)
  bridge.lineTo(15.2, -7.2)
  bridge.bezierCurveTo(17, -5, 14, -4, 13, -6)
  bridge.bezierCurveTo(11, -9, 16, -12, 19, -13)
  bridge.lineTo(18.1, -14.2)
  bridge.quadraticCurveTo(15.5, -15, 17.2, -21.4)
  bridge.lineTo(21.2, -22)
  bridge.lineTo(21.2, -26.9)
  bridge.lineTo(10.8, -26.9)
  bridge.lineTo(10.8, -23.8)
  bridge.lineTo(13.3, -22.8)
  bridge.bezierCurveTo(13.1, -16.1, -13.1, -16.1, -13.3, -22.8)
  bridge.lineTo(-10.8, -23.8)
  bridge.lineTo(-10.8, -26.9)
  bridge.lineTo(-21.2, -26.9)
  bridge.lineTo(-21.2, -22)
  bridge.lineTo(-17.2, -21.4)
  bridge.quadraticCurveTo(-15.5, -15, -18.1, -14.2)
  bridge.lineTo(-19, -13)
  bridge.bezierCurveTo(-16, -12, -11, -9, -13, -6)
  bridge.bezierCurveTo(-14, -4, -17, -5, -15.2, -7.2)
  bridge.lineTo(-16.2, -9)
  bridge.bezierCurveTo(-21, -7, -22, -5, -22.9, -0.3)
  const heart = new T.Path()
  heart.moveTo(0, -11)
  heart.bezierCurveTo(-15, 0, -3, 2, 0, -3)
  heart.bezierCurveTo(3, 2, 15, 0, 0, -11)
  bridge.holes.push(heart)
  for (const sign of [-1, 1]) {
    const window = new T.Path()
    window.moveTo(sign * 6, -12)
    window.bezierCurveTo(sign * 12, -8, sign * 10, -3, sign * 13, -10)
    window.bezierCurveTo(sign * 22, -18, sign * 2, -17, sign * 6, -12)
    bridge.holes.push(window)
  }
  const bridgeGeometry = new T.ExtrudeGeometry(bridge, { depth: 1, bevelEnabled: false, curveSegments: 22 })
  const vertices = bridgeGeometry.getAttribute('position')
  for (let i = 0; i < vertices.count; i++) {
    const y = vertices.getX(i),
      z = vertices.getY(i),
      t = (5.6 - z) / 32.5
    vertices.setXYZ(i, 328 + 3.7 * t + (vertices.getZ(i) - 0.5) * (1.55 + 3.8 * t), y, z)
  }
  bridgeGeometry.computeVertexNormals()
  add(bridgeGeometry, pale)
  const crownWood = finish(0xe6ba7e, null, 18, 0x483527)
  sheet(
    80,
    10,
    (u, v) => {
      const y = (u - 0.5) * (45.8 - 4 * v)
      return [327.18 + 3.6 * v, y, 5.78 + arc(y) - 7.15 * v]
    },
    crownWood,
  )
  tube(
    path(54, (t) => [327.19, 45.8 * (t - 0.5), 5.75 + arc(45.8 * (t - 0.5))]),
    0.21,
    finish(0xffdf9a, null, 22, 0x675240),
  )
  for (const sign of [-1, 1]) oval([331.7, sign * 16, -26.3], [3.1, 5.55, 0.87], accentWood)
  // The raised saddle and two loops continue around the end button.
  oval([487, 0, -42.5], [4.4, 17, 3.6], black)
  rod([488, 0, -58], [496, 0, -58], 4.1, black)
  oval([496, 0, -58], [2.5, 5.2, 5.2], satin)
  for (const side of [-1, 1])
    tube(
      [
        [470, side * 5, -32],
        [486, side * 6, -38],
        [492, side * 6, -49],
        [493, side * 4, -61],
        [493, 0, -63],
      ],
      1.1,
      black,
    )
  // The G and D strings sit directly in keyholes. A and E use fine tuners.
  const hasTuner = (lane: number) => strings[lane] === 69 || strings[lane] === 76
  const tailHalf = (u: number) => 20.7 - 13 * swell((u - 0.09) / 0.68) + 1.65 * swell((u - 0.75) / 0.25)
  const tailZ = (u: number, y: number) => -9.6 - 23.5 * u + 3.6 * sin(pi * u) - 0.009 * y * y
  function tail(u: number, v: number): Point {
    const y = v * tailHalf(u)
    return [380 + 95 * u - 1.8 * v * v * (1 - u), y, tailZ(u, y) - 0.56 * pow(abs(v), 14)]
  }
  sheet(88, 44, (u, v) => tail(u, 2 * v - 1), satin)
  for (const s of [-1, 1]) {
    sheet(
      88,
      7,
      (u, v) => {
        const [x, y, z] = tail(u, s)
        return [x, y * (1 - 0.05 * v), z - 6 * v]
      },
      black,
    )
    tube(
      path(60, (t) => tail(t, s)),
      0.51,
      ebonyRim,
      85,
    )
  }
  for (const u of [0, 1])
    sheet(
      36,
      2,
      (v, k) => {
        const [x, y, z] = tail(u, 2 * v - 1)
        return [x, y, z - 6 * k]
      },
      black,
    )
  for (const u of [0.026, 0.052])
    tube(
      path(50, (t) => tail(u, t * 2 - 1)),
      u === 0.026 ? 0.81 : 0.35,
      ebonyRim,
    )
  for (let i = 0; i < 4; i++) {
    const y = (i - 1.5) * 9.3
    const z = tailZ(0.15, y)
    if (!hasTuner(i)) {
      oval([393.5, y, z + 0.15], [2.18, 2.16, 0.43], ebonyRim)
      oval([393.5, y, z + 0.46], [1.7, 1.65, 0.26], dark)
      tube(
        [
          [387.6, y, z + 1.3],
          [390, y, z + 0.97],
          [393.5, y, z + 0.47],
        ],
        0.94,
        black,
        10,
      )
      continue
    }
    oval([392.2, y, z + 0.7], [6.9, 2.38, 0.65], black)
    oval([390, y, z + 1.4], [3.85, 1.32, 0.8], gunmetal)
    rod([394, y, z + 1.1], [402, y, z + 0.6], 0.84, gunmetal)
    rod([402, y, z - 2], [402, y, z + 3.4], 1.11, steel)
    oval([402, y, z + 2.8], [2.45, 2.45, 1.07], gunmetal)
    const knurl = add(new T.CylinderGeometry(2.42, 2.55, 2, 24), gunmetal)
    knurl.rotation.x = pi / 2
    knurl.position.set(402, y, z + 4.2)
    for (let k = 0; k < 16; k++) {
      const a = (pi * k) / 8
      const x = 402 + 2.5 * cos(a),
        v = y + 2.5 * sin(a)
      rod([x, v, z + 3.46], [x, v, z + 4.94], 0.125, steel)
    }
    oval([402, y, z + 5.21], [2.31, 2.31, 0.39], steel)
    oval([402, y, z + 5.59], [1.72, 1.72, 0.23], gunmetal)
    oval([402, y, z + 5.82], [0.64, 0.64, 0.13], brass)
  }

  // Asymmetric Guarneri-style cup. A concave face flares over the lower
  // left bout and continues across the tailpiece into the clamping bar.
  const cup = new T.CatmullRomCurve3(
    [
      [-92, 446, 446],
      [-91, 442, 451],
      [-86, 437, 458],
      [-77, 431, 467],
      [-67, 427, 475],
      [-53, 424, 483],
      [-37, 425, 488],
      [-25, 430, 490.5],
      [-18, 439, 491.2],
      [-14, 456, 491.7],
      [-9, 469, 492],
      [-2, 472, 492.5],
      [13, 471, 492],
      [25, 470.4, 491],
      [32, 472, 489],
      [35, 476, 486],
      [36, 481, 481],
    ].map((p) => new T.Vector3(...p)),
  )
  const cupMaterial = finish(0x252328, null, 23, 0x33343a)
  const cupSection = (u: number, t: number): Point => {
    const section = cup.getPoint(u)
    const y = section.x
    const center = 0.5 * (section.y + section.z)
    const spread = 0.5 * (section.z - section.y)
    const x = center + spread * Math.sign(cos(t)) * pow(abs(cos(t)), 0.76)
    const radius = ((x - 454) / 36) ** 2 + ((y + 50) / 44) ** 2
    const dish = 7.3 * swell(radius * 0.86) + 2.25 * swell((x - 472) / 17) + 1.25 * sin((y + 32) * 0.07)
    const thickness = (3.4 + 1.4 * swell((y + 18) / 21)) * Math.min(1, spread * 0.31)
    const face = sin(t)
    return [x, y, -18 + dish + thickness * Math.sign(face) * pow(abs(face), 0.58)]
  }
  sheet(156, 88, (u, v) => cupSection(u, v * 2 * pi), cupMaterial)
  for (const angle of [0.12, pi - 0.12])
    tube(
      path(156, (t) => cupSection(t, angle)),
      0.6,
      ebonyRim,
      420,
      12,
    )
  for (const y of [-19, 20]) {
    oval([482, y, -26], [5, 6.2, 14.3], black)
    oval([483, y, -41.5], [5.1, 6.55, 1.4], accentWood)
    tube(
      [
        [485, y, -14],
        [493, y, -20],
        [495, y, -31],
        [495, y, -68],
        [491, y, -75],
        [480, y, -75],
      ],
      1.2,
      steel,
    )
    rod([495, y, -41], [495, y, -64], 1.99, gunmetal)
    for (const z of [-41, -43, -62, -64]) oval([495, y, z], [2.29, 2.29, 0.71], steel)
  }
  const wires = strings.map((_, i) => {
    const mat = finish([0xb9b7ad, 0xd8d6d1, 0xe6dfcf, 0xf6f2ec][i], silk, 32, 0x989594)
    const r = gauges[i]
    const a = stringPoint(0, i),
      b = stringPoint(328, i)
    rod(a, b, r, mat)
    const yTail = (i - 1.5) * 9.3
    const ball: Point = hasTuner(i)
      ? [391.6, yTail, tailZ(0.126, yTail) + 2.6]
      : [389.4, yTail, tailZ(0.1, yTail) + 0.65]
    const ridge: Point = [382, yTail, tailZ(0.026, yTail) + 1.15]
    const wrap = vec(b).lerp(vec(ridge), 0.66).toArray() as Point
    rod(b, wrap, r, mat)
    const winding = finish([0x764435, 0x476993, 0x256d58, 0x944334][i], silk, 14)
    tube([wrap, ridge, ball], r + 0.23, winding, 20)
    if (hasTuner(i)) oval(ball, [0.97, 1, 0.69], steel)
    tube(
      path(50, (t) => {
        const [x, y] = stringPoint(268 * t, i)
        return [x, y - 0.7 - t, arc(y - 0.7 - t) - 0.25 * sin(pi * t) + 0.04]
      }),
      r * 1.35,
      shadow,
      50,
    )
    const [x] = spools[i],
      z = pegHeight((-x - 6.5) / 76.5) - 4.5
    const end: Point = [x, (i - 1.5) * 3.6, z]
    const contact = path(12, (t) => {
      const u = 1 - t
      return [-4.1 * t, a[1], arc(a[1]) + 1.16 - 3.05 * pow(t, 2.2) + 0.03 * sin(pi * u)]
    })
    const bend = contact[contact.length - 1]
    const coating = finish([0x813d26, 0xb28343, 0x743126, 0x485867][i], silk)
    tube([...contact, end], r, mat, 52)
    const start = vec(bend).lerp(vec(end), 0.34)
    rod(start.toArray() as Point, end, r + 0.17, coating)
    rod([x, end[1] - 2, z - 3.3], [x, end[1] + 2, z - 3.3], 3.85, coating)
    return mat
  })
  const inlay = finish(0xc9b89f, null, 15, 0x463e33)
  const tapes = fixedMarks.map((offset) =>
    sheet(
      2,
      48,
      (u, v) => {
        const x = distance(offset) + (u - 0.5) * 2.3
        const y = (v * 2 - 1) * boardWidth(x)
        return [x, y, arc(y) - 0.25 * sin((pi * x) / 270) - 0.65 * pow(abs(2 * v - 1), 42) + 0.12]
      },
      inlay,
    ),
  )
  function mark(visible: boolean) {
    for (const tape of tapes) tape.visible = visible
  }
  return { group, wires, mark }
}

export type Pose = {
  turn: number
  tilt: number
  zoom: number
  whole: boolean
  vertical: boolean
  body?: boolean
}
export type Dot = { x: number; y: number; finger: number; active: boolean; midi: number }

export function createInstrument(canvas: HTMLCanvasElement) {
  const renderer = new T.WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: 'low-power' })
  const scene = new T.Scene()
  const camera = new T.OrthographicCamera(-1, 1, 1, -1, 0.1, 1800)
  camera.position.z = 800
  const { group, wires, mark } = buildViolin()
  const pivot = new T.Group()
  pivot.add(group)
  scene.add(pivot, new T.HemisphereLight(0xfff6f2, 0xba8b78, 1.06))
  function light(color: number, strength: number, p: Point) {
    const l = new T.DirectionalLight(color, strength)
    l.position.set(...p)
    scene.add(l)
  }
  light(0xffe3c5, 2.35, [-0.45, 1, 0.5])
  light(0xffce93, 2.5, [0.2, 0.95, -0.6])
  light(0xf6f5ff, 0.76, [0.3, -0.9, 0.65])
  light(0xfff4e9, 0.55, [0.6, 0.5, 1])
  const base = wires.map((w) => w.color.clone())
  let width = 0,
    height = 0
  function draw(pose: Pose, fing: Fingering, w: number, h: number, guides: boolean): Dot[] {
    if (w < 1 || h < 1) return []
    if (w !== width || h !== height) {
      width = w
      height = h
      renderer.setPixelRatio(Math.min(2, Math.max(1.25, window.devicePixelRatio)))
      renderer.setSize(w, h, false)
    }
    mark(guides && !pose.whole)
    const length = pose.vertical ? h : w,
      breadth = pose.vertical ? w : h
    // In the default view keep the nut and the octave in frame together.
    const span =
      (pose.body
        ? Math.max(414, (length / breadth) * 237)
        : pose.whole
          ? Math.max(655, (length / breadth) * 257)
          : clamp(length * 0.29, 206, 228)) / pose.zoom
    const center = fing.position <= 3 ? 84 : fing.position <= 5 ? 130 : 170
    const focus = pose.body ? 309 : pose.whole ? 190 : center
    group.position.set(-focus, 0, pose.body ? 33 : pose.whole ? 18 : 0)
    pivot.rotation.order = 'ZXY'
    pivot.rotation.set(pose.tilt, 0, pose.turn - (pose.vertical ? pi / 2 : 0))
    pivot.position.y = 0
    const units = span / length
    Object.assign(camera, {
      left: (-w * units) / 2,
      right: (w * units) / 2,
      top: (h * units) / 2,
      bottom: (-h * units) / 2,
    })
    camera.updateProjectionMatrix()
    const index = strings.indexOf(fing.string)
    wires.forEach((wire, i) => {
      wire.color.copy(base[i])
      wire.emissive.set(i === index && !pose.body ? 0xf89421 : 0x11100f)
      if (i === index && !pose.body) wire.color.setHex(0xffb32f)
    })
    renderer.render(scene, camera)
    if (pose.body) return []
    const dots = handPoints(fing).map(({ offset, finger, midi, active }) => {
      const p = group.localToWorld(vec(stringPoint(distance(offset), index))).project(camera)
      return { x: ((p.x + 1) * w) / 2, y: ((1 - p.y) * h) / 2, finger, active, midi }
    })
    return dots
  }
  function dispose() {
    const materials = new Set<T.MeshPhongMaterial>()
    group.traverse((o) => {
      if (o instanceof T.Mesh) {
        o.geometry.dispose()
        materials.add(o.material)
      }
    })
    for (const m of materials) {
      m.alphaMap?.dispose()
      m.map?.dispose()
      m.dispose()
    }
    renderer.dispose()
  }
  return { draw, dispose }
}
