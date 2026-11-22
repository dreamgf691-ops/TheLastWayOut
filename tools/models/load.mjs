// Node-side loaders for the source model formats (OBJ+MTL, FBX, 3DS). Textures are ignored on purpose:
// the game uses flat material colours (low poly, tiny files); stubs below stop the loaders needing a DOM.
import * as THREE from 'three'
import { OBJLoader } from 'three/examples/jsm/loaders/OBJLoader.js'
import { MTLLoader } from 'three/examples/jsm/loaders/MTLLoader.js'
import { FBXLoader } from 'three/examples/jsm/loaders/FBXLoader.js'
import { TDSLoader } from 'three/examples/jsm/loaders/TDSLoader.js'
import { readFileSync, existsSync } from 'node:fs'
const el = () => ({ style: {}, addEventListener() {}, removeEventListener() {}, set src(v) {}, getContext: () => null, setAttribute() {}, width: 1, height: 1 })
globalThis.self = globalThis; globalThis.window = globalThis
globalThis.document = { createElementNS: el, createElement: el }
globalThis.Image = class { addEventListener() {} removeEventListener() {} set src(v) {} }
const ab = (b) => b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength)
export function loadSource(path) {
  const buf = readFileSync(path)
  if (/\.obj$/i.test(path)) {
    const l = new OBJLoader(), mtl = path.replace(/\.obj$/i, '.mtl')
    if (existsSync(mtl)) { const m = new MTLLoader().parse(readFileSync(mtl, 'utf8'), ''); m.preload(); l.setMaterials(m) }
    return l.parse(buf.toString('utf8'))
  }
  if (/\.fbx$/i.test(path)) return new FBXLoader().parse(ab(buf), '')
  if (/\.3ds$/i.test(path)) return new TDSLoader().parse(ab(buf), '')
  throw new Error('unsupported format ' + path)
}
export { THREE }
