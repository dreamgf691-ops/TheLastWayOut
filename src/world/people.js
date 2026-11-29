// Outfit presets and small held props. Character rigs live in humanRig.js.
import * as THREE from 'three'
import { markShared } from '../core/resources.js'

const M = (o) => new THREE.MeshStandardMaterial({ roughness: 0.9, metalness: 0, ...o })
const cyl = (rt, rb, h, seg = 10) => new THREE.CylinderGeometry(rt, rb, h, seg)

// Outfit presets
export const OUTFITS = {
  nishan: { skin: '#9a6544', hair: '#14100d', hairStyle: 'short', top: ['#27424a', '#8aa0a6', 'check'], long: true, bottom: '#2a3f66', shoes: '#e8e8e8', h: 1.74, face: { stache: false, beard: 0.1, brow: '#17100b' } },
  nishant: { skin: '#a46d49', hair: '#120d0a', hairStyle: 'short', top: ['#b5532a', '#d9a06a', 'stripe'], long: false, bottom: '#6d6347', shoes: '#2a2a2a', h: 1.77, glasses: true, face: { stache: true, brow: '#17100b' } },
  uncle: {build: 'heavy',  skin: '#8a5a3b', hair: '#b9b4a8', hairStyle: 'thin', top: ['#e8e0cc', '#e8e0cc', 'plain'], long: true, kurta: true, bottom: '#efe9d8', shoes: '#4a3a2a', h: 1.68, gamchha: true, face: { stache: true, brow: '#8c877c', age: 2, beard: 0.15 }, age: 2 },
  daughter: { skin: '#9c6a48', hair: '#0e0a08', hairStyle: 'braids', top: ['#d8a62a', '#b0581e', 'print'], long: true, kurta: true, bottom: '#b0581e', shoes: null, h: 1.2, female: true, bangles: true, face: { male: false, bindi: true, brow: '#120c08' } },
  mother: { skin: '#9a6746', hair: '#171210', hairStyle: 'bun', saree: ['#8b1d2c', '#e0b13a'], top: ['#5a1620', '#8b1d2c', 'plain'], bottom: '#8b1d2c', h: 1.6, female: true, bangles: true, face: { male: false, bindi: true, brow: '#120c08', age: 1 } },
  chacha: {build: 'slim',  skin: '#8d5b3b', hair: '#6c6a66', hairStyle: 'short', top: ['#6e8aa0', '#dde3e8', 'stripe'], long: false, bottom: '#35352f', shoes: '#3a2f25', h: 1.7, glasses: true, face: { stache: true, brow: '#4a4844', age: 1 } },
  father: { skin: '#8a5838', hair: '#4a4744', hairStyle: 'short', top: ['#cdd5c4', '#cdd5c4', 'plain'], long: false, bottom: '#2a2f3a', shoes: '#3a2f25', h: 1.72, face: { stache: true, brow: '#33302d', age: 1 } },
  man1: {build: 'heavy',  skin: '#7d4d31', hair: '#d8d2c4', hairStyle: 'turban', top: ['#d9d2bc', '#d9d2bc', 'plain'], long: true, kurta: true, bottom: '#e6dfcb', shoes: '#4a3a2a', h: 1.66, face: { stache: true, brow: '#a6a095', age: 2 }, turban: '#c4572a' },
  man2: {build: 'slim',  skin: '#86563a', hair: '#1a1410', hairStyle: 'short', top: ['#4a5d3a', '#a6b190', 'check'], long: true, bottom: '#2f3d6e', lungi: true, shoes: null, h: 1.7, face: { stache: true, brow: '#1a120c', beard: 0.3, age: 1 }, thin: 0.85 },
  stranger: { skin: '#8c5a3a', hair: '#17110d', hairStyle: 'short', top: ['#7b6a52', '#d8d0b8', 'check'], long: true, bottom: '#3a3a36', shoes: '#5a4a38', h: 1.7, gamchha: true, face: { stache: true, brow: '#1a120c', age: 1, beard: 0.2 } },
  chaiwala: { skin: '#85553a', hair: '#26201a', hairStyle: 'short', top: ['#b9b2a0', '#b9b2a0', 'plain'], long: false, bottom: '#2b2f4a', shoes: null, h: 1.66, apron: true, gamchha: true, face: { stache: true, brow: '#1a120c', age: 1 } },
  farmer: {build: 'athletic',  skin: '#7c4b2e', hair: '#d0cabb', hairStyle: 'turban', top: ['#d9d2bc', '#d9d2bc', 'plain'], long: false, bottom: '#e6dfcb', shoes: null, h: 1.62, face: { stache: true, brow: '#a6a095', age: 2 }, turban: '#e9e2d0' },
  kid: { skin: '#996444', hair: '#0e0a08', hairStyle: 'short', top: ['#2f6a9a', '#e8e8e8', 'stripe'], long: false, bottom: '#243040', shoes: '#c8c8c8', h: 1.25, face: { brow: '#120c08' } },
  neighbor: { skin: '#946141', hair: '#201a14', hairStyle: 'short', top: ['#8a3a3a', '#d6b8a0', 'check'], long: false, bottom: '#3a3a3a', shoes: '#3a2f25', h: 1.7, face: { stache: true, brow: '#1a120c' } },
  shadow: { skin: '#050505', hair: '#000', hairStyle: 'short', top: ['#050505', '#050505', 'plain'], long: true, bottom: '#050505', shoes: null, h: 1.74, flat: true, face: { brow: '#000' } },
  arunab: { skin: '#8a5a3b', hair: '#2a2622', hairStyle: 'short', top: ['#3a4a3a', '#8aa08a', 'check'], long: true, bottom: '#2d2d30', shoes: '#4a3a2a', h: 1.74, face: { stache: true, beard: 0.25, brow: '#1a120c', age: 1 } },
  karan: { skin: '#a06a46', hair: '#120d0a', hairStyle: 'short', top: ['#222426', '#46494c', 'plain'], long: false, bottom: '#3a4a6a', shoes: '#c8c8c8', h: 1.76, face: { stache: false, beard: 0.1, brow: '#17100b' } },
  aman: { skin: '#9a6544', hair: '#14100d', hairStyle: 'short', top: ['#b04a2a', '#e0b090', 'stripe'], long: false, bottom: '#4a4a3a', shoes: '#2a2a2a', h: 1.72, glasses: true, face: { stache: false, brow: '#17100b' } },
  rohan: { skin: '#a46d49', hair: '#0e0a08', hairStyle: 'short', top: ['#2f6a9a', '#e8e8e8', 'stripe'], long: false, bottom: '#243040', shoes: '#c8c8c8', h: 1.62, face: { brow: '#120c08' } },
  tall: {build: 'slim',  skin: '#a8a094', hair: '#0a0a0a', hairStyle: 'thin', top: ['#3a3630', '#2a2724', 'plain'], long: true, bottom: '#2d2a26', shoes: null, h: 2.55, thin: 0.52, tallFace: true },
  // Named cast — their look is tinted from these presets by glbHuman.js.
  mummy: { skin: '#9a6746', hair: '#171210', top: ['#8b1d2c', '#e0b13a', 'print'], long: true, bottom: '#8b1d2c', h: 1.6, female: true },
  aunty: { skin: '#a0704c', hair: '#3a2c22', top: ['#4a6a7a', '#c0a060', 'print'], long: true, bottom: '#4a6a7a', h: 1.58, female: true },
  manish: { skin: '#8e5c3d', hair: '#14100d', top: ['#1d3a5a', '#8aa0b8', 'stripe'], bottom: '#2a3442', h: 1.75 },
  nikhil: { skin: '#9a6643', hair: '#161210', top: ['#3a4a2a', '#9aa878', 'check'], bottom: '#2f3a26', h: 1.78 },
  suraj: { skin: '#855438', hair: '#1a1410', top: ['#8a3a2a', '#d8a070', 'stripe'], bottom: '#333a42', h: 1.72 },
  abhishek: { skin: '#a06a46', hair: '#120d0a', top: ['#28343a', '#6a7a80', 'plain'], bottom: '#30363c', h: 1.76 },
  adarsh: { skin: '#966243', hair: '#18120e', top: ['#d8d4c8', '#9aa0a8', 'plain'], bottom: '#2b3038', h: 1.7, glasses: true },
  aditya: { skin: '#8a5a3b', hair: '#13100c', top: ['#3a4a3a', '#8aa08a', 'check'], bottom: '#2d2d30', h: 1.74, glasses: true },
  karan: { skin: '#a06a46', hair: '#101010', top: ['#4a2a4a', '#a878a8', 'stripe'], bottom: '#28242c', h: 1.75 },
  daksh: { skin: '#946141', hair: '#15100c', top: ['#c85a1e', '#f0b060', 'print'], bottom: '#3a3030', h: 1.52 },
  harsh: { skin: '#8a5a3b', hair: '#1a1410', top: ['#2f6a9a', '#e8e8e8', 'stripe'], bottom: '#243040', h: 1.73 },
  police: { skin: '#8a5a3b', hair: '#12100c', top: ['#2a3a5a', '#6a7a9a', 'plain'], bottom: '#222a38', h: 1.78 },
  shopkeeper: { skin: '#8c5a38', hair: '#17110d', top: ['#d8cba8', '#b09a70', 'check'], bottom: '#3a3a34', h: 1.68 },
  akash: { skin: '#9a6643', hair: '#13100c', top: ['#2f4a6a', '#90a8c0', 'stripe'], bottom: '#2c3440', h: 1.73 },
  sagar: { skin: '#8a5a3b', hair: '#16110d', top: ['#6a4a2a', '#c8a070', 'plain'], bottom: '#343a30', h: 1.7 },
  meena: { skin: '#a0704c', hair: '#3a2c22', top: ['#8b1d2c', '#e0b13a', 'print'], long: true, bottom: '#6a3a48', h: 1.56, female: true },
  ramesh: { skin: '#8a5838', hair: '#b9b4a8', hairStyle: 'thin', top: ['#e8e0cc', '#b09a70', 'plain'], long: true, bottom: '#efe9d8', h: 1.66, age: 2 },
  suresh: { skin: '#946141', hair: '#201a14', top: ['#d8cba8', '#a09070', 'check'], bottom: '#3a3a34', h: 1.68, glasses: true, age: 2 },
  priya: { skin: '#9c6a48', hair: '#0e0a08', hairStyle: 'braids', top: ['#d8a62a', '#b0581e', 'print'], long: true, bottom: '#b0581e', h: 1.22, female: true },
  rahul: { skin: '#996444', hair: '#0e0a08', hairStyle: 'short', top: ['#2f6a9a', '#e8e8e8', 'stripe'], bottom: '#243040', h: 1.26 }
}


// held props
export function makeGlass(fill = true, col = '#a1121b') {
  const g = new THREE.Group()
  const gl = new THREE.Mesh(cyl(0.036, 0.028, 0.1, 12), new THREE.MeshPhysicalMaterial({ color: '#dfe8ee', transparent: true, opacity: 0.28, roughness: 0.05, metalness: 0, clearcoat: 1 })); gl.position.y = 0.05; g.add(gl)
  if (fill) { const l = new THREE.Mesh(cyl(0.033, 0.0275, 0.075, 12), new THREE.MeshStandardMaterial({ color: col, roughness: 0.25, emissive: new THREE.Color(col).multiplyScalar(0.06) })); l.position.y = 0.043; l.name = 'liquid'; g.add(l) }
  return g
}
export function makeSteelGlass() {
  const g = new THREE.Group(); const gl = new THREE.Mesh(cyl(0.04, 0.032, 0.11, 16), new THREE.MeshStandardMaterial({ color: '#b9bdc2', metalness: 0.9, roughness: 0.28 })); gl.position.y = 0.055; g.add(gl); return g
}
export function makeTiffin() {
  const g = new THREE.Group(); const st = new THREE.MeshStandardMaterial({ color: '#c3c7cc', metalness: 0.9, roughness: 0.3 })
  for (let i = 0; i < 3; i++) { const c = new THREE.Mesh(cyl(0.085, 0.085, 0.07, 12), st); c.position.y = 0.04 + i * 0.075; g.add(c); const ring = new THREE.Mesh(new THREE.TorusGeometry(0.086, 0.004, 5, 18), st); ring.rotation.x = Math.PI / 2; ring.position.y = 0.075 + i * 0.075; g.add(ring) }
  const h = new THREE.Mesh(new THREE.TorusGeometry(0.09, 0.006, 5, 14, Math.PI), st); h.position.y = 0.3; h.rotation.z = 0; g.add(h)
  const bar = new THREE.Mesh(cyl(0.004, 0.004, 0.28), st); bar.position.set(0.09, 0.16, 0); g.add(bar); const bar2 = bar.clone(); bar2.position.x = -0.09; g.add(bar2)
  return g
}
// The mottled iron map is identical for every pickaxe; share one texture
// instead of creating a new GPU texture for each held prop.
let _pickaxeTex
const pickaxeTex = () => {
  if (_pickaxeTex) return _pickaxeTex
  const c = document.createElement('canvas'); c.width = 64; c.height = 64
  const x = c.getContext('2d'); x.fillStyle = '#585b5e'; x.fillRect(0, 0, 64, 64); x.fillStyle = '#b9b5aa'
  for (let i = 0; i < 40; i++) { x.globalAlpha = 0.5; x.beginPath(); x.arc(Math.random() * 64, Math.random() * 64, 2 + Math.random() * 6, 0, 7); x.fill() }
  return (_pickaxeTex = markShared(new THREE.CanvasTexture(c)))
}
export function makePickaxe() {
  const g = new THREE.Group(); const wood = new THREE.Mesh(cyl(0.018, 0.02, 1.3, 8), M({ color: '#5a4026' })); wood.position.y = 0.0; g.add(wood)
  const iron = M({ color: '#5a5d60', metalness: 0.7, roughness: 0.5, map: pickaxeTex() })
  const head = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.045, 0.045), iron); head.position.y = 0.62; g.add(head)
  ;[-1, 1].forEach(s => { const tip = new THREE.Mesh(new THREE.ConeGeometry(0.03, 0.18, 6), iron); tip.rotation.z = -s * Math.PI / 2; tip.position.set(s * 0.37, 0.62, 0); g.add(tip) })
  return g
}
