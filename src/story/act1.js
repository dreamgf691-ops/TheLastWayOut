// Chapter 1: A normal day. Home -> ride.
import { items } from '../core/items.js'
import { makeThali, makeLassi, makeCamera } from '../world/props.js'

import { baseGoal, G, caption, choose, ui, audio, THREE, N, T, say, wait, load, startScene, setTime, use, gate, snapTo, go, trailLen } from './helpers.js'

// The pump choice is a single decision for a play session. If the player is
// sent back to the menu mid-decision (or restarts), the same half/full prompt
// must not appear a second time.
let rememberedTankFull = null

export async function ch1(s) {
  G.clockRate = 0
  setTime(10.25, 0, false, true); G.sparePlug = false; G.tankFull = rememberedTankFull === null ? false : rememberedTankFull; G.money = 0; G.hasTiffin = false; G.petrol = false; G.brand = false; G.photos = 0; G.batteryOverride = 0; G.matches = 0; G.photos = 0
  const L = await load('road', { home: true }, { dx: 1.4, dz: 1.2 })
  const H = L.house, c = G.comp
  items.stageHome(G, L.refs.bedPos.x, L.refs.bedPos.z) // phone starts face-up on the bed
  // Seat Nishant ON the sofa (against the back wall at z≈-7), facing the TV.
  // The sofa is centred at local (2.4, -6.45) and is ~0.8 m deep, so its seat
  // front (toward the room) is around z≈-6.2 — placing him at the CENTRE put his
  // back/head through the back wall. Seat him on the cushion, sitting at the
  // sofa's seat height, looking toward the TV at (3.8, -0.42).
  {
    const seat = H.local(2.4, 0, -6.2)               // seat front, clear of the wall
    const tv = H.local(3.8, 0, -0.42)
    const yaw = Math.atan2(tv.x - seat.x, tv.z - seat.z)
    c.place(seat.x, seat.z, yaw)
    if (c.root) c.root.position.y = 0                 // feet on the floor; hips drop via seatY
    c.pose('sit')
    if (c.P && c.P.setPose) c.P.setPose('sit', { seatY: 0.44 }) // cushion height
    c.mode = 'hold'; c.holdPos = null
    c.look({ x: tv.x, y: 1.1, z: tv.z })
  }
  if (c.P) { c.P.crouch = 0; if (c.root) c.root.position.y = 0 }
  const mom = G.addActor('mother'); const mp = H.local(2.4, 0, 4.6); mom.place(mp.x, mp.z, -0.4); mom.sfx = false
  mom.collide = true // keep her inside walls / doorways when she walks to the kitchen
  mom.P.setPose('stand')
  G.clockRate = 30
  // ---- opening shot: the ceiling fan turning, a slow drift across the room, then down to Nishan's own eyes (Space skips) ----
  const p0 = G.player; p0.canMove = false; p0.canLook = false
  const fanP = H.local(0, 2.95, 0.5), friend = H.local(2.4, 1.0, -1.6), tbl = L.refs.homeTable
  const eye = new THREE.Vector3(p0.pos.x, p0.eyeH, p0.pos.z), V3 = (x, y, z) => new THREE.Vector3(x, y, z)
  await startScene(0.2)
  ui.titleCard('THE LAST WAY OUT', 'Ek aam din', '10:15 AM · Sunday', 5.2)
  ui.toast('Space / E — scene aur baat skip kar sakte hain · Skip scene / dialogue', 5)
  // The opening shots and Mummy's dialogue are idle time with nothing to build:
  // warm the next level modules in the background so later cuts are instant.
  G.preload(['road', 'camp', 'bamboo'])
  try {
    // WAKE UP IN BED: first person, eyes blinking open, phone face-up on the
    // sheet, Mummy calling from the doorway. No camera crane — you ARE in bed.
    const bedPos = L.refs.bedPos
    const phoneP = H.local(-3.7, 0.72, -4.5)
    p0.pos.set(bedPos.x, bedPos.y - 0.3, bedPos.z)
    p0.yaw = Math.atan2(phoneP.x - p0.pos.x, phoneP.z - p0.pos.z)
    p0.pitch = -0.12
    p0.crouch = 0; p0.headDip = 1.15 // lying on the bed, eye at pillow height
    const wb = document.getElementById('wakeblink')
    if (wb) { wb.style.transition = 'none'; wb.style.opacity = '1'; void wb.offsetWidth; wb.style.transition = 'opacity 1.6s ease-out'; wb.style.opacity = '0' }
    await wait(1.7)
    caption('[morning light through the thin curtain. You wake up on the bed — phone face-up at 74%. From the doorway, Mummy calls]', 5)
    await N('(neend se aankhein kholkar) Hmm... kya time hua hai?', '(waking up, eyes half open) Hmm... what time is it?', { dur: 2.6 })
    await say('Mummy', 'Nishan? Uth ja. Chai thandi ho jayegi.', 'Nishan? Wake up. Your tea will get cold.', { pos: H.local(2.4, 1.5, 4.6), dur: 4.2 })
    await N('(aankhein malte hue) Haan, aa raha hoon.', '(rubbing my eyes) Yes, coming.', { dur: 2.8 })
    // sit up and stand beside the bed before control is handed back
    const stand = H.local(-1.8, 0, -3.0)
    for (let i = 0; i < 20; i++) {
      p0.headDip *= 0.85
      p0.pos.x += (stand.x - p0.pos.x) * 0.12
      p0.pos.z += (stand.z - p0.pos.z) * 0.12
      await wait(0.05)
    }
    p0.headDip = 0
  } finally { p0.canMove = true; p0.canLook = true }
  await wait(0.8)
  ui.toast('WASD — chalo · Mouse — dekho · E — baat / use', 5)
  // 1. talk to Mummy
  ui.objective('Mummy se baat karo · Talk to Mummy')
  // Any facing direction: a 0.1 cone made Mummy effectively untalkable unless
  // the camera was aimed perfectly at her before the prompt appeared.
  const t1 = use(H.local(2.4, 1.2, 4.6), 'Mummy se baat karo', { r: 3.4, cone: -1 })
  await t1
  mom.face(G.player.pos); mom.look(G.camera.position)
  await N('Mummy, hum Nishant ke saath thoda ghoomne ja rahe hain.', 'Mom, Nishant and I are going out for a ride.')
  await say('Mummy', 'Jao, lekin shaam hone se pehle aa jaana. Zyada der mat karna.', 'Go, but be back before evening. Don\'t be late.')
  await N('Shaam tak aa jayenge. Zyada late nahi hoga.', 'Back by evening. Won\'t be late.')
  await say('Mummy', 'Helmet pehenna, dhyaan se chalana. Aur phone charged rakhna.', 'Wear your helmets, ride carefully. And keep your phone charged.')
  G.hasTiffin = true; ui.toast('Mummy ne biscuit ka tiffin diya [ic:tiffin] (I — inventory)', 3.4)
  await N('(tiffin jeb mein rakhkar) Theek hai mummy, sambhal ke rakhunga.', '(pocketing the tiffin) Okay, Mom, I\'ll keep it safe.')
  G.preload(['village', 'night', 'escort'])
  // Give the player a moment to talk to her again before she heads to the
  // kitchen — otherwise she walks off the instant the scripted line ends.
  await wait(2.6)
  // She has a kitchen to get back to: walk her out of the room and into the
  // kitchen, then leave her facing the stove. No camera cut — she just goes.
  mom.look(null)
  // Route through the front doorway (x 1.75..3.05 at z=-11), not through the
  // wall, then in through the kitchen door (x ~13.45..14.55 at z=-7.5).
  mom.walkPath([[2.4, -10.4], [7, -9.2], [13.9, -6.9], [14, -9.4]], 2.2)
  mom.face(new THREE.Vector3(14, 1, -8.8))
  // 2a. the phone lies on the kitchen table, the scooter key hangs on a nail by the wall (E at either; E at any table or hook leaves them again)
  ui.objective('Phone (bistar/mez par) aur scooter ki chabi (deewar ke hook par) jeb mein rakh lo · Take your phone (bed/table) and key (wall hook)')
  ui.toast('E — mez se phone, deewar ke hook se chabi', 5)
  ui.toast('P — phone nikalo, F — torch · B — scooter start/band', 5)
  // 2. helmets: the rack is a two-way station (items.js) — they can be taken and put back.
  const rackHelmets = () => (items.racks[0] && items.racks[0].obj.userData.helmets) || (L.refs.rack && L.refs.rack.userData.helmets) || []
  const takeHelmet = () => {
    G.hasHelmet = true; rackHelmets().forEach(h => { h.visible = false })
    audio.clang(L.refs.helmetPos, 0.5); ui.toast('Dono helmet le liye [ic:helmet] · Took both helmets', 2.6)
  }
  G.hasHelmet = false
  rackHelmets().forEach(h => { h.visible = true })
  ui.objective('Phone (mez), chabi (hook) aur helmet (rack) le lo · Take your phone, key and helmets')
  ui.toast('E — phone, chabi, helmet uthao', 4)
  G.preload(['shamshan', 'exit', 'tea', 'hospital'])
  c.mode = 'follow'; c.pose('stand')
  // Chacha works on his bike just outside the gate. Put the prompt in front of
  // the player as soon as they step out — the old gate sent them all the way to
  // the road (z>3.6, ~10 m past him) before the E prompt was even registered.
  const ch = L.refs.chacha
  const nearChacha = () => G.distToPlayer(L.refs.chachaPos.x, L.refs.chachaPos.z) < 8
  await gate(nearChacha, () => snapTo(L.refs.chachaPos.x, L.refs.chachaPos.z + 2), 0)
  ui.objective('Bahar chacha apni bike theek kar rahe hain, unse baat karo · Talk to Chacha outside')
  ui.toast('Chacha paas hi hai — T se baat karo', 4)
  const chachaTalk = use(L.refs.chachaPos, 'Chacha se baat karo', { r: 4.5, cone: -1 }) // registered immediately
  // stepping out without something: Mummy calls once, naming exactly what was forgotten
  const missing = () => { const m = [], e = []; if (!G.hasPhone) { m.push('phone'); e.push('phone') } if (!G.hasKey) { m.push('scooter ki chabi'); e.push('scooter key') } if (!G.hasHelmet) { m.push('helmet'); e.push('helmets') } return { hi: m.join(' aur '), en: e.join(' and '), n: m.length } }
  if (missing().n) {
    const w = missing()
    await say('Mummy', 'Nishan! Kuch bhool gaya hai — andar aake le ja!', 'Nishan! You forgot something — come inside and get it!', { pos: mom.pos, dur: 3.6 })
    ui.objective(`Bhool gaye: ${w.hi} · Forgot: ${w.en}`)
    await gate(() => G.hasPhone && G.hasKey && G.hasHelmet, () => { items.giveAll(G); if (!G.hasHelmet) takeHelmet() }, 0, [L.refs.homeTable.x, L.refs.homeTable.z, 'Jo bhool gaye wo utha lo · Pick up what you forgot'])
    await say('Mummy', 'Ab theek hai. Dhyaan se jaana.', 'There. Now go safely.', { pos: mom.pos, dur: 2.4 })
    await gate(nearChacha, () => snapTo(L.refs.chachaPos.x, L.refs.chachaPos.z + 2), 0)
    ui.objective('Bahar chacha apni bike theek kar rahe hain, unse baat karo · Talk to Chacha outside')
  }
  await T('Chal, chal. Sab set? Petrol bhi full karwaya tha kal.', 'Come on. All set? Filled up the tank yesterday.')
  await N('Haan, bas thoda ghoomke aate hain.', 'Yeah, just a little roam.')
  await chachaTalk
  ch.P.setPose('stand'); ch.P.crouch = 0; ch.face(G.player.pos); ch.look(G.camera.position)
  await say('Chacha', 'Arre Nishan, Nishant! Helmet pehen ke kahan chale?', 'Hey Nishan, Nishant! Helmets on, where are you two off to?', { pos: ch.pos })
  await N('Bas ghoomne, chacha. Ek jungle ki taraf, ek achhi jagah hai.', 'Just out for a ride, uncle. A nice spot near the forest.')
  await say('Chacha', 'Jungle? Theek hai, par shaam tak aa jaana. Ye le, kuch paise rakh le.', 'The forest? Fine, but be back by evening. Here, keep some money.', { pos: ch.pos })
  audio.clang(ch.pos, 0.2); G.money = 500; ui.toast('Chacha ne paise diye ₹500 · Chacha gave you some money', 3)
  await say('Chacha', 'Sambhal ke jaana. Aur time se aa jaana.', 'Ride safe. And come back on time.', { pos: ch.pos })
  await N('Ji chacha, shaam tak aa jayenge.', 'Yes uncle, we\'ll be back by evening.')
  G._chachaStoryDone = true // after this the ambient "Talk to Chacha" station opens up
  ch.look(null); ch.face(null); ch.P.setPose('wrench'); ch.P.crouch = 0.45; ch.P.lookX = 0.3
  // optional: Chacha's open toolbox has a spare, dry spark plug (matters on the cold night in the forest)
  G.addInteract({ pos: L.refs.toolboxPos || new THREE.Vector3(3.1, 0.3, -1.6), label: 'Chacha ka toolbox dekho', r: 2.6, cone: -1, key: 'E', once: true, aux: true, onUse: () => { (async () => {
    ch.P.setPose('stand'); ch.P.crouch = 0; ch.face(G.player.pos)
    await say('Chacha', 'Ye? Spare plug hai, bike ka. Kabhi kabhi plug hi dhokha de deta hai beech raaste mein.', 'This? A spare spark plug for the bike. Sometimes the plug itself lets you down halfway.', { pos: ch.pos })
    await N('Chacha, wo de do na. Rakh lete hain.', 'Chacha, give it to us. We will keep it.')
    await say('Chacha', 'Ye lo. Dhyaan se. Sab kuch maangta hai tu.', 'Here. Careful. You ask for everything.', { pos: ch.pos })
    G.sparePlug = true; audio.click(); ui.toast('Spare spark plug mil gaya [ic:sparkPlug] · Got a spare spark plug', 3.6)
    ch.face(null); ch.P.setPose('wrench'); ch.P.crouch = 0.45; ch.P.lookX = 0.3
  })().catch(() => {}) } })
  // (the scooter is parked on the veranda, inside the gate)
  ui.objective('Veranda mein khadi scooter ke paas jao · Go to the scooter on the veranda')
  // 4. scooter (B or E near it) and then ONE long road: the lane flows into the highway; stop, talk and eat along it
  const sc = G.scooter, proj = L.projDist
  await use(sc.chassis.position, 'Scooter start karo (B)', { r: 3.2 })
  audio.init()
  G.rideHint = 'W — aage · A/D — mudo · Space — brake · E — engine · B — utro'
  G.mount(sc); setTime(10.5, 0, false, true); G.clockRate = 22
  G.rideMax = 42
  ui.titleCard('CHAPTER 2', 'The Ride', '10:30 AM', 3)
  ui.objective('Sadak par chalo. Raaste mein ruko, khao, baatein karo (B se utro) · Follow the road. Stop, eat, talk along the way (B to get off)')
  await wait(0.4)
  await T('Chal chal, nikal.', 'Come on, let us go.', { dur: 1.8 })
  const P = () => proj(sc.chassis.position.x, sc.chassis.position.z)
  // optional stops along the road (get off with B, then E)
  let busy = false; const done = new Set(); let lunch = false
  const act = (id, pos, label, fn, r = 9) => G.addInteract({ pos, label, r, cone: -1, key: 'E', once: false, enabled: () => !busy && !done.has(id), onUse: () => {
    if (busy || done.has(id)) return; busy = true; G._eventBusy = true; const pp = G.player; pp.canMove = false
    ;(async () => { try { await fn(); done.add(id) } finally { busy = false; G._eventBusy = false; if (!G.eventBusy()) pp.canMove = true } })().catch(e => { if (e !== 'abort') console.error(e) })
  } })
  act('selfie', L.refs.jam, 'Selfie lo (jam mein)', async () => {
    const cam = makeCamera(); c.P.hold(cam, 1, [0, -0.3, 0.14]); c.pose('photo')
    await T('Ruk, ek second. (selfie leta hai, dono ke helmet ek frame mein)', 'Wait a second. (takes a selfie, both helmets crammed into frame)', { dur: 3.4 })
    audio.click(); G.photos = (G.photos || 0) + 1; ui.toast('Selfie [ic:camera] · "Last ride before the adventure."', 3)
    c.pose('stand'); c.P.hold(null)
    await T('Ye photo ban gayi. "Last ride before the adventure."', '"Last ride before the adventure."', { dur: 2.8 })
    await N('Adventure? Hum bas ek jungle ja rahe hain.', 'Adventure? We are just going to a forest.', { dur: 2.6 })
    await T('Adventure bol ke dekh. Sab sahi lagta hai.', 'Say "adventure". Everything sounds better.', { dur: 2.6 }); setTime(Math.max(G.time, 11.1), 0, false, true); G.clockRate = 22
  })
  act('pump', L.refs.pump, 'Petrol pump: tank full karwao?', async () => {
    // cinematic: the pump and the fuel going in
    try {
      await G.shot({ from: V3(L.refs.pump.x + 1.7, 2.2, L.refs.pump.z - 2.3), to: V3(L.refs.pump.x + 0.3, 1.3, L.refs.pump.z - 0.5), lookFrom: V3(L.refs.pump.x, 1.1, L.refs.pump.z), lookTo: V3(L.refs.pump.x, 0.85, L.refs.pump.z), dur: 2.0, fov: 50, fov1: 63 })
    } finally { G.endShot() }
    // the attendant works the pump while the fuel goes in
    const man = L.refs.pumpMan
    if (man && man.P) {
      const nozzle = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.022, 0.28, 6), new THREE.MeshStandardMaterial({ color: '#222' }))
      man.P.hold(nozzle, 1); man.pose('point')
    }
    audio.pour && audio.pour(null, 1.2)
    await wait(1.1)
    if (man) { if (man.P) man.P.hold(null); man.pose('stand') }
    await T('Bhai, yahin tank full karwa le.', 'Fill the tank right here.', { dur: 2.2 })
    const fill = rememberedTankFull === null
      ? await choose('Tank full karwayein?', ['Haan, full karwa lo', 'Nahi, half bahut hai'], 1)
      : (rememberedTankFull ? 0 : 1)
    G.tankFull = fill === 0
    rememberedTankFull = G.tankFull
    if (fill === 0) { audio.click(); ui.toast('Tank full [ic:petrol] · aage kaam aayega', 3); await N('Chal theek hai. Poora bhar do.', 'Fine. Fill it up.', { dur: 2 }) }
    else { await N('Half bahut hai.', 'Half is plenty.', { dur: 1.6 }); await T('Tu hamesha yahi bolta hai.', 'You always say that.', { dur: 2 }) }
    setTime(Math.max(G.time, 11.4), 0, false, true); G.clockRate = 22
  })
  act('tyre', L.refs.tyre, 'Puncture shop: hawa check karwao', async () => {
    await say('Dukaandar', 'Hawa free hai bhaiya. Aage jungle ka raasta kachha hai, tyre check kara lo.', 'Air is free. The forest road ahead is rough, get the tyres checked.', { pos: L.refs.tyreMan.pos, dur: 4 })
    await N('Theek hai chacha, ek baar dekh lo.', 'Okay uncle, have a look.', { dur: 2 }); audio.click(); ui.toast('Tyre ki hawa theek [ic:tyre]', 2.4)
  })
  act('temple', L.refs.temple, 'Mandir: ghanti bajao', async () => {
    // cinematic: tilt up to the bell under its red cloth, then let it ring
    try {
      await G.shot({ from: V3(L.refs.temple.x - 1.5, 1.7, L.refs.temple.z + 2.0), to: V3(L.refs.temple.x + 0.2, 1.5, L.refs.temple.z + 0.7), lookFrom: V3(L.refs.temple.x, 1.2, L.refs.temple.z), lookTo: V3(L.refs.temple.x, 2.1, L.refs.temple.z), dur: 2.2, fov: 48, fov1: 56 })
    } finally { G.endShot() }
    L.refs.ringTempleBell && L.refs.ringTempleBell()
    audio.clang && audio.clang(L.refs.temple, 1.4); audio.diyaChime && audio.diyaChime(L.refs.temple); caption('[the bell, tied in red cloth, rings out over the fields]', 3)
    await N('(haath jodkar) Bhagwan, sab theek rakhna.', '(folding his hands) Keep us safe.', { dur: 2.6 })
    await T('Arre itna serious kyun? Hum bas ghoomne ja rahe hain.', 'Why so serious? We are only going for a ride.', { dur: 3 })
  })
  // the dhaba is the real lunch stop (1:00 PM). Nishant's cousin's tip about the campsite lives here.
  act('dhaba', L.refs.dhabaTable, 'Dhaba: khana khao (paratha, lassi)', async () => {
    setTime(13.0, 0, false, true); G.clockRate = 14
    // cinematic: the table, hot parathas and cold lassis arriving
    try {
      await G.shot({ from: V3(L.refs.dhabaTable.x - 1.6, 1.8, L.refs.dhabaTable.z - 1.7), to: V3(L.refs.dhabaTable.x + 0.25, 1.15, L.refs.dhabaTable.z + 0.5), lookFrom: V3(L.refs.dhabaTable.x, 0.95, L.refs.dhabaTable.z), lookTo: V3(L.refs.dhabaTable.x, 0.85, L.refs.dhabaTable.z), dur: 2.2, fov: 46, fov1: 62 })
    } finally { G.endShot() }
    audio.teaGlass && audio.teaGlass(); audio.pour && audio.pour(null, 1.0)
    const dm = L.refs.dhabaMan
    await say('Dhabewala', 'Aao aao, baitho! Garam paratha, thandi lassi!', 'Come in, sit! Hot parathas, cold lassi!', { pos: dm.pos, dur: 3 })
    await N('Do paratha, do lassi, extra achaar.', 'Two parathas, two lassis, extra pickle.', { dur: 2.6 })
    caption('[parathas, two lassis and a bowl of pickle land on the table. The old transistor plays something scratchy and cheerful]', 5)
    const T1 = L.refs.dhabaTable
    const thali = makeThali(), l1 = makeLassi(), l2 = makeLassi()
    thali.position.set(T1.x - 0.28, T1.y + 0.02, T1.z)
    l1.position.set(T1.x + 0.22, T1.y + 0.02, T1.z - 0.1); l2.position.set(T1.x + 0.34, T1.y + 0.02, T1.z + 0.08)
    L.group.add(thali, l1, l2)
    await wait(2.4); audio.click()
    // Seat both friends at the table and hold the camera there while they eat
    // and talk. The old beat left them standing frozen and only mimed a bite.
    c.place(T1.x + 0.62, T1.z + 0.6, 0); c.face({ x: T1.x, z: T1.z }); c.mode = 'hold'
    c.P.seatY = 0.45; c.pose('sit_eat'); c.P.hold(l2, 1, [0, 0.02, 0.11], 'mouth')
    G.teleportPlayer(T1.x - 0.62, T1.z + 0.6, Math.atan2(0.62, -0.6))
    G.sit(true)
    // A slow, handheld table shot that runs underneath the conversation.
    G.shot({ from: V3(T1.x - 1.7, 1.75, T1.z - 1.9), to: V3(T1.x + 0.3, 1.25, T1.z + 0.8), lookFrom: V3(T1.x, 1.05, T1.z), lookTo: V3(T1.x, 0.85, T1.z), dur: 18, fov: 46, fov1: 52, handheld: 0.18, ease: 'out', ambient: true }).catch(() => {})
    try {
      await N('(paratha khaakar) Garam hai.', '(biting into a paratha) It\'s hot.', { dur: 2.4 })
      await T('Mere cousin ne ek spot bataya tha. Camp site, jungle ke andar. Chhota jharna bhi hai, aur ek bamboo ka jhund.', 'My cousin told me about a spot. A campsite deep in the forest. A small stream, and a bamboo grove.', { dur: 5.4 })
      await N('Wo jo drone chalata hai?', 'The one who flies the drone?', { dur: 1.8 })
      await T('Haan wahi. Bol raha tha ghane jungle mein jaane ki zarurat nahi, bas camp site tak jao, wahin se sab dikh jata hai.', 'Yes. He said no need to go deep, just get to the campsite; you see everything from there.', { dur: 5.4 })
      await N('Theek hai, wahin chalte hain.', 'Fine, we go there.', { dur: 2 })
      await T('Aur wapas aate waqt, yahin paratha round two. Promise?', 'And on the way back, paratha round two right here. Promise?', { dur: 3.2 })
      await N('Pakka.', 'Promise.', { dur: 1.2 })
    } finally {
      c.P.hold(null); c.pose('stand'); c.mode = 'follow'
      l2.position.set(T1.x + 0.34, T1.y + 0.02, T1.z + 0.08); L.group.add(l2)
      G.sit(false); G.endShot()
    }
    lunch = true; setTime(13.4, 0, false, true); G.clockRate = 22
    ui.objective('Sadak ke aakhir tak, jungle ke mod par · Ride on to the forest turn')
  })
  // beats along the road
  await gate(() => P() > 60, () => rsnap(L, 60), 0)
  await T('(gaata hai, besura)', '(sings, off-key)', { voice: false, dur: 1.8 })
  await N('Bhai, teri awaaz se jungle ke janwar bhaag jaayenge.', 'Your voice will make the jungle animals run.', { dur: 3 })
  await T('Isiliye toh jungle chun raha hoon. Wahan koi complaint nahi karega.', 'That is why I picked the jungle. No complaints there.', { dur: 3.2 })
  await gate(() => P() > 120, () => rsnap(L, 120), 0)
  await N('Petrol dalwaya tha na kal?', 'Did you fill up yesterday?', { dur: 2 })
  await T('Haan, half tank hai.', 'Yes, half a tank.', { dur: 1.8 })
  await N('Half? Aur agar wapas aate waqt khatam ho gaya?', 'Half? And if it runs out on the way back?', { dur: 2.6 })
  await T('Toh tu dhakka lagayega.', 'Then you will push.', { dur: 1.8 })
  await gate(() => P() > 190, () => rsnap(L, 190), 0)
  caption('[a jammed crossing. A stuck truck. A constable whistling uselessly at nobody in particular. School kids crossing badly. Heat haze off the tarmac]', 6)
  ui.toast('Jam hai. B se utro aur selfie lo (E), ya nikal jao', 4)
  await gate(() => P() > 262, () => rsnap(L, 262), 0)
  setTime(Math.max(G.time, 11.3), 0, false, true)
  ui.toast('Petrol pump aa gaya. Chaho toh B se utro, tank full karwao', 4)
  await gate(() => P() > 378, () => rsnap(L, 378), 0)
  caption('[a puncture shop, a pile of old tyres; further on, a roadside temple with a bell tied in red cloth]', 5)
  await gate(() => P() > 540, () => rsnap(L, 540), 0)
  if (!lunch) { ui.objective('Dhaba par ruko (B), khana khao (E) · Stop at the dhaba and eat'); ui.toast('Dhaba aa gaya! B se utro, khana khao', 5) }
  await gate(() => lunch || P() > 610, () => { lunch = true }, 0, !lunch ? [L.refs.dhabaPark.x, L.refs.dhabaPark.z, 'Dhaba par ruko aur khana khao · Stop at the dhaba'] : undefined)
  if (!lunch || !done.has('dhaba')) { lunch = true; await T('Mere cousin ne ek camp site bataya tha. Jhaarna aur bamboo ka jhund. Chalo wahin.', 'My cousin told me about a campsite, with a stream and a bamboo grove. Let us go there.', { dur: 4.4 }) }
  G.interacts = G.interacts.filter(i => i.label && i.label.startsWith('Dhaba') === false)
  ui.objective('Sadak ke aakhir tak, jungle ke mod par · Ride on to the forest turn')
  baseGoal(L.refs.edge.x, L.refs.edge.z, 'Jungle ke mod tak · To the forest turn', L.pts, L.roadLen - 75)
  await gate(() => P() > L.roadLen - 100, () => rsnap(L, L.roadLen - 100), 0)
  setTime(14.25, 0, false, true)
  caption('[fields give way to trees. The temperature drops a few degrees in a minute. A mossy signboard: "JUNGLE RESERVE. ENTRY ALLOWED TILL 5:00 PM."]', 6)
  // make the rule explicit: the board means the gate closes at 5, so enter now or turn back
  ui.objective('JUNGLE RESERVE · ENTRY TILL 5:00 PM · abhi andar jao, warna gate band · Enter now or turn back')
  ui.toast('5 PM ke baad reserve band — abhi 2:15 hai, andar ghusne ka yahi time hai', 5)
  await T('Board likha hai — paanch baje tak entry. Uske baad andar nahi jaate.', 'The board says entry till five. After that they do not let anyone in.', { dur: 3 })
  await N('Hum chaar tak wapas nikal jayenge. Aaram se. Yahi rasta camp site tak jata hai.', 'We will be out by four. Easily. This road leads to the campsite.', { dur: 3.2 })
  await T('Haan haan, chaar se pehle. Chalo.', 'Yes yes, before four. Come on.', { dur: 2 })
  // No gatekeeper and no forced stop: the board is the cue. The rider just turns right onto the dirt.
  if (L.kaccha && L.kaccha.length) {
    const k0 = L.kaccha[0], kEnd = L.kaccha[L.kaccha.length - 1]
    ui.objective('Kacche raaste se camp tak · Ride the dirt track to the camp')
    baseGoal(kEnd.x, kEnd.z, 'Kacche raaste se camp tak · Ride the dirt track to the camp', L.kaccha, trailLen(L.kaccha))
    ui.toast('Right turn — kaccha road. Bike ke saath andar jao.', 4)
    caption('[A yellow dirt track turns right between the trees. Branches scrape overhead. The tarmac noise is gone.]', 6)
    await gate(() => G.distToPlayer(k0.x, k0.z) < 9, () => snapTo(k0.x, k0.z), 0, [k0.x, k0.z, 'Kaccha raasta · Dirt track'])
    await T('Kaccha raasta seedha camp tak hai. Chalo.', 'The dirt track goes straight to the camp. Come on.', { dur: 2.8 })
    caption('[Soil under the wheels, a sign for the camp, then more trees. The track bends but does not end.]', 5)
    await gate(() => G.distToPlayer(kEnd.x, kEnd.z) < 4, () => snapTo(kEnd.x, kEnd.z), 0, [kEnd.x, kEnd.z, 'Camp ki taraf · Toward the camp'])
    await N('Thoda aur. Camp yahin aage hoga.', 'A little further. The camp should be just ahead.', { dur: 3 })
  }
  while (busy) await wait(0.3)
  G.rideHint = null; ui.objective(null); G.goal = null
}

import { ptAt } from '../world/common.js'
const rsnap = (L, d) => { const q = ptAt(L.pts, d + 1); snapTo(q.x, q.z) }
// the ride is now part of ch1 (one continuous level); kept so older chapter lists still work
export async function ch1b(s) {}
