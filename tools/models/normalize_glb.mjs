// Seat a skinned GLB on the origin: subtract the world bounds from the root node
// translation. No re-export, no skin/weight changes — just one node property.
//   node tools/models/normalize_glb.mjs public/models/cast/Ch01.glb
import fs from 'fs'
import * as THREE from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'

globalThis.self = globalThis
const fakeCtx = () => ({ fillRect(){},drawImage(){},putImageData(){},getImageData(){return{data:new Uint8Array(4)}},createImageData(w,h){return{data:new Uint8Array(w*h*4)}} })
globalThis.document = { createElementNS(ns,t){ if(t==='canvas') return {width:0,height:0,getContext:fakeCtx,toDataURL(){return'data:image/png;base64,'},toBlob(cb){cb(new Blob([new Uint8Array(4)]))},addEventListener(){}}; return {style:{},setAttribute(){},appendChild(){}} }, createElement(t){return this.createElementNS('',t)} }
globalThis.createImageBitmap = async () => ({width:1,height:1,close(){}})
globalThis.ImageBitmap = class {}

const file = process.argv[2]
const b = fs.readFileSync(file)
const ab = b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength)
const g = await new Promise((res, rej) => new GLTFLoader().parse(ab, '', res, rej))
g.scene.updateMatrixWorld(true)
const box = new THREE.Box3().setFromObject(g.scene)
const off = new THREE.Vector3(-(box.min.x+box.max.x)/2, -box.min.y, -(box.min.z+box.max.z)/2)

// Read JSON chunk
let p = 12, json = null, bin = Buffer.alloc(0)
while (p < b.length) {
  const len = b.readUInt32LE(p), type = b.readUInt32LE(p+4)
  const chunk = b.subarray(p+8, p+8+len)
  if (type === 0x4e4f534a) json = JSON.parse(chunk.toString('utf8'))
  else if (type === 0x004e4942) bin = Buffer.from(chunk)
  p += 8 + len
}
const rootIndex = json.scenes[json.scene || 0].nodes[0]
const node = json.nodes[rootIndex]
node.translation = [
  (node.translation?.[0] || 0) + off.x,
  (node.translation?.[1] || 0) + off.y,
  (node.translation?.[2] || 0) + off.z
]

// write GLB
const jb = Buffer.from(JSON.stringify(json))
const jp = Buffer.alloc((4 - jb.length % 4) % 4, 0x20)
const bp = Buffer.alloc((4 - bin.length % 4) % 4, 0)
const total = 12 + 8 + jb.length + jp.length + 8 + bin.length + bp.length
const out = Buffer.alloc(total); let o = 0
out.writeUInt32LE(0x46546c67,o);o+=4;out.writeUInt32LE(2,o);o+=4;out.writeUInt32LE(total,o);o+=4
out.writeUInt32LE(jb.length+jp.length,o);o+=4;out.writeUInt32LE(0x4e4f534a,o);o+=4;jb.copy(out,o);o+=jb.length;jp.copy(out,o);o+=jp.length
out.writeUInt32LE(bin.length+bp.length,o);o+=4;out.writeUInt32LE(0x004e4942,o);o+=4;bin.copy(out,o)
fs.writeFileSync(file, out)
console.log('NORMALIZED', file, 'offset', off.toArray().map(v=>v.toFixed(2)))
