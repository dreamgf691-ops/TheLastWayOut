// Normalise a vehicle GLB to a real-world size and seat it on y=0.
//   node tools/models/normalize_vehicle.mjs <file.glb> [targetLengthMetres]
import fs from 'fs'
import * as THREE from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'

globalThis.self = globalThis
const fakeCtx = () => ({fillRect(){},drawImage(){},putImageData(){},getImageData(){return{data:new Uint8Array(4)}},createImageData(w,h){return{data:new Uint8Array(w*h*4)}}})
globalThis.document = {createElementNS(ns,t){if(t==='canvas')return{width:0,height:0,getContext:fakeCtx,toDataURL(){return'data:image/png;base64,'},toBlob(cb){cb(new Blob([new Uint8Array(4)]))},addEventListener(){}};return{style:{},setAttribute(){},appendChild(){}}},createElement(t){return this.createElementNS('',t)}}
globalThis.createImageBitmap=async()=>({width:1,height:1,close(){}})
globalThis.ImageBitmap=class{}

const file = process.argv[2], target = +(process.argv[3] || 4.2)
const b = fs.readFileSync(file)
const ab = b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength)
const g = await new Promise((res, rej) => new GLTFLoader().parse(ab, '', res, rej))
g.scene.updateMatrixWorld(true)
const bb = new THREE.Box3().setFromObject(g.scene), sz = bb.getSize(new THREE.Vector3())
const longest = Math.max(sz.x, sz.z) || 1
const k = target / longest

let p = 12, json = null, bin = Buffer.alloc(0)
while (p < b.length) {
  const len = b.readUInt32LE(p), t = b.readUInt32LE(p+4), ch = b.subarray(p+8,p+8+len)
  if (t === 0x4e4f534a) json = JSON.parse(ch.toString('utf8'))
  else if (t === 0x004e4942) bin = Buffer.from(ch)
  p += 8 + len
}
const roots = json.scenes[json.scene||0].nodes.map(i => json.nodes[i])
for (const root of roots) {
  root.scale = [(root.scale?.[0]||1)*k, (root.scale?.[1]||1)*k, (root.scale?.[2]||1)*k]
  // World bounds are already in final units; the offset must cancel the
  // root's own existing translation before re-centering.
  const t = root.translation || [0,0,0]
  root.translation = [t[0]*k - ((bb.min.x+bb.max.x)/2)*k, t[1]*k - bb.min.y*k, t[2]*k - ((bb.min.z+bb.max.z)/2)*k]
}
console.log('  top nodes', roots.length)

const jb = Buffer.from(JSON.stringify(json)), jp = Buffer.alloc((4-jb.length%4)%4,0x20), bp = Buffer.alloc((4-bin.length%4)%4,0)
const total = 12+8+jb.length+jp.length+8+bin.length+bp.length, out = Buffer.alloc(total); let o=0
out.writeUInt32LE(0x46546c67,o);o+=4;out.writeUInt32LE(2,o);o+=4;out.writeUInt32LE(total,o);o+=4
out.writeUInt32LE(jb.length+jp.length,o);o+=4;out.writeUInt32LE(0x4e4f534a,o);o+=4;jb.copy(out,o);o+=jb.length;jp.copy(out,o);o+=jp.length
out.writeUInt32LE(bin.length+bp.length,o);o+=4;out.writeUInt32LE(0x004e4942,o);o+=4;bin.copy(out,o)
fs.writeFileSync(file,out)
console.log('NORMALIZED', file, 'from', longest.toFixed(1), '->', target, 'm')
