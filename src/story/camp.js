// Chapter 3-4 of the final script: the campsite (warm, funny, ordinary) and then THE LOOP (the bike is in plain sight and unreachable).
import { G, ui, audio, THREE, N, T, say, wait, load, startScene, setTime, reveal, fear, gate, snapTo, go, use, caption, spawn, choose, compHold, apparition, dread , lw, lv, xz } from './helpers.js'
import { fire } from '../core/fire.js'
import { playSpotKey } from '../core/cine.js'
import { makeBiscuit, makeChai, makeMatchbox, makeGuitar, makeDroneCase, makeEarphones, makeFlask, makeCigarette } from '../world/props.js'

const P = () => G.player
const V3 = (x, y, z) => new THREE.Vector3(x, y, z)
const sleepMs = (ms) => new Promise(r => setTimeout(r, ms))
const A = (hi, en, o) => say('Arunab', hi, en, o)
const K = (hi, en, o) => say('Karan', hi, en, o)
const M = (hi, en, o) => say('Aman', hi, en, o)
const Ro = (hi, en, o) => say('Rohan', hi, en, o)

export async function ch2(s) {
  const L = await load('camp', { env: 'day' }, { dx: 1.2 })
  if (!G._streamed) setTime(14.75, 0, false, true) // streamed ride keeps the clock continuous
  const c = G.comp, p = P()
  G.hasSignal = true; G.photos = 0; G.matches = 0; G.clockRate = 30
  if (!G._streamed) { p.pos.set(0, 0, -22); p.yaw = 0 }
  const FP = L.refs.firePit, bike = L.refs.bikePos, sc = G.scooter
  // Level.place() rewrites refs into world coordinates, but Actor.place() takes
  // world coordinates directly. Using the old hard-coded local numbers left the
  // whole crew back near the origin after a streamed handoff.
  const crewAt = (dx, dz) => [FP.x + dx, FP.z + dz]
  const [ax, az] = crewAt(-2.6, -1.6), [kx, kz] = crewAt(2.8, 4.4)
  const [mx, mz] = crewAt(5.2, 2.0), [rx, rz] = crewAt(-1.2, 5.6)
  const arunab = spawn('arunab', ax, az, 1.4), karan = spawn('karan', kx, kz, 3.6), aman = spawn('aman', mx, mz, 4.4), rohan = spawn('rohan', rx, rz, 0.3)
  // Each story crew member sits on a real fire log. Level.place() has already
  // moved the seat records into world space, so find the log under the actor
  // and anchor the sit pose to its top instead of hovering at the default.
  /** @param {any} a */
  const seatUnder = (a) => {
    const s = (L.seats || []).find((/** @type {any} */ s) => !s.taken && Math.hypot(s.x - a.pos.x, s.z - a.pos.z) < 1.4)
    if (s) { s.taken = a; a._seat = s; a._seated = true; a.P.setPose('sit', { seatY: s.y }) }
    else a.P.setPose('sit', { seatY: 0.36 })
    a.P.crouch = 0
  }
  for (const a of [arunab, karan, rohan, aman]) seatUnder(a) // all four crew sit, as in the script
  // Their defining props, from the script: flask, guitar, drone case, earphones.
  if (arunab.P) arunab.P.hold(makeFlask(), 1, [0, -0.3, 0.14])
  if (karan.P) {
    // Keep the guitar on Karan for the whole camp beat. The hand-held copy is
    // swapped for a tea cup later, so a second one rides on his back and stays.
    karan.P.hold(makeGuitar(), 1, [0, -0.45, 0.28])
    const backGuitar = makeGuitar(); backGuitar.scale.setScalar(0.72)
    backGuitar.position.set(0, 0.04, -0.18); backGuitar.rotation.set(0.12, 0, -0.42)
    karan.P.chest && karan.P.chest.add(backGuitar)
  }
  if (aman.P) aman.P.hold(makeDroneCase(), 1, [0, -0.32, 0.16])
  if (rohan.P) { const ep = makeEarphones(); ep.position.set(0, 0.06, 0); rohan.P.head.add(ep); rohan.P.earphones = ep }
  // The approach is a quiet forest road: nobody waits there. Only the four campsite
  // crew (spawned above, at the clearing) are present when the player arrives.
  compHold(-3, 8); c.mode = 'follow'
  await startScene(1.2)
  if (!G._streamed) ui.titleCard('CHAPTER 3', 'Campsite', '2:45 PM', 3.2)
  await wait(0.6)
  // The ride does not cut here: the same bike carries them down the forest
  // dirt road. It ends at a small parking bay outside the camp.
  caption('[The reserve board is behind you. The dirt track runs on between the trees, soil bright in the headlight.]', 5.5)
  ui.objective('Camp ke paas parking tak · Ride to the parking spot')
  await gate(() => G.distToPlayer(L.refs.park.x, L.refs.park.z) < 10, () => snapTo(L.refs.park.x, L.refs.park.z), 0, [L.refs.park.x, L.refs.park.z, 'Parking · Park the bike'])
  if (G.scooter) { G.scooter.park(); if (G.comp) { G.comp.attach = null } }
  await N('Bike yahin, raaste se hata kar. Ab wapas trail par.', 'Bike is here, well off the track. Back to the trail now.', { dur: 3.4 })
  ui.objective('B se utro · Dismount (B)')
  await gate(() => G.player.mode !== 'ride', () => {}, 0)
  caption('[Walking back to the earth track. The bike stays in plain sight under the sal tree, beside the others.]', 4)
  await gate(() => G.distToPlayer(...xz(4, 10)) < 6, () => snapTo(...xz(4, 10)), 0, [...xz(4, 10), 'Wapas trail par · Back to the track'])
  caption('[The trail bends between the trunks. A motorbike hums somewhere ahead, then voices.]', 5)
  await N('Sun raha hai? Koi hai.', 'Can you hear that? Someone is here.', { dur: 2.6 })
  ui.objective('Andar tak · Follow the forest trail')
  await gate(() => G.distToPlayer(...xz(0, 46)) < 12, () => snapTo(...xz(0, 46)), 0, [...xz(0, 46), 'Andar tak · Follow the trail'])
  caption('[An arrow on a wooden plank: CAMP SITE →. The track bends on between the trunks; the camp is just ahead.]', 5.5)
  await T('Wahi camp hai. Log bhi hain, bikes bhi.', 'That is the camp. People and bikes, both.', { dur: 3.2 })
  ui.objective('Camp tak chalo · Walk up to the campsite')
  await gate(() => G.distToPlayer(FP.x, FP.z) < 8, () => snapTo(FP.x, FP.z - 6), 0, [FP.x, FP.z, 'Crew ke paas · Over to the crew'])
  // OBSERVE at the entrance (free, powerless)
  caption('[a board: "Jungle ke raaste ka dhyan rakhein". A fork behind you curves toward the bamboo. The stream runs downhill, away from camp.]', 6)
  await N('(dheere) Stream us taraf jaa rahi hai. Agar kabhi raasta bhoolein, toh paani ke saath chalo.', '(to himself) The stream flows that way. If we ever lose the path, follow the water.', { dur: 4.4 })
  await T('Bhai, tu kab se Bear Grylls ban gaya?', 'Since when are you Bear Grylls?', { dur: 2.4 })
  await N('Bas aise hi, dekh raha hoon.', 'Just looking around.', { dur: 2 })
  await gate(() => G.distToPlayer(FP.x, FP.z) < 8, () => snapTo(FP.x, FP.z - 6), 0, [FP.x, FP.z, 'Crew ke paas · Over to the crew'])
  K('Oye! Naye log! Antakshari mein ek banda kam pad raha hai. Tum dono mein se koi gaata hai?', 'Hey, newcomers! We are one short for antakshari. Does either of you sing?', { dur: 4.4 })
  await wait(4.6)
  await T('Bhai, ye gaata hai.', 'He sings.', { dur: 1.6 })
  await N('Main? Tu gaata hai. Ghar ke shower mein jo concert hota hai, uska kya?', 'Me? You sing. What about your shower concerts?', { dur: 3.4 })
  // Settle everyone round the fire with a cup in hand. The camera holds on the
  // group while they sip and talk; nobody stands frozen through their lines.
  const teaCups = []
  for (const a of [arunab, karan, rohan]) {
    if (!a.P) continue
    const cup = makeChai(); a.P.hold(cup, 1, [0, 0.02, 0.11], 'mouth'); teaCups.push(a)
    a.pose('sit_drink')
  }
  // A couple of the others smoke — the "drink" clip carries the hand-to-mouth
  // beat, so the sutta reads naturally without a bespoke animation.
  for (const a of [aman, karan]) {
    if (!a.P) continue
    const cig = makeCigarette(); a.P.hold(cig, 1, [0, 0.01, 0.09], 'mouth')
    a.pose('drink')
  }
  c.mode = 'hold'; c.place(FP.x - 1.4, FP.z + 1.6, 0); c.face({ x: FP.x, z: FP.z })
  c.P.seatY = 0.42; c.pose('sit_drink'); c.P.hold(makeChai(), 1, [0, 0.02, 0.11], 'mouth')
  G.sit(true)
  G.shot({ from: V3(FP.x - 3.4, 1.7, FP.z - 3.6), to: V3(FP.x + 1.2, 1.35, FP.z + 1.4), lookFrom: V3(FP.x, 1.0, FP.z), lookTo: V3(FP.x, 0.9, FP.z), dur: 17, fov: 50, fov1: 56, handheld: 0.16, ease: 'out', ambient: true }).catch(() => {})
  try {
    await K('Dono baitho. Chai lo.', 'Both of you sit. Have some tea.', { dur: 2 })
    await A('Thandi jagah hai, garam chai hi kaam aati hai. Pehli baar aaye ho?', 'It is a cold place, hot tea is what works. First time here?', { dur: 3.6 })
    await N('Haan. Dost ne bataya tha.', 'Yes. A friend told us.', { dur: 2 })
    await A('Achhi jagah hai. Bas ek baat yaad rakhna: din ke ujaale mein aana, din ke ujaale mein jaana. Shaam ko jungle thoda... alag ho jata hai.', 'Good place. One thing: come in daylight, leave in daylight. In the evening the forest gets a bit... different.', { dur: 6 })
    await N('Alag matlab?', 'Different how?', { dur: 1.6 })
    await A('Raasta bhoolna aasaan ho jata hai, bas. Main das saal se aa raha hoon, kabhi kuch nahi hua. Bas yaad rakhna.', 'It becomes easy to lose the way, that is all. Ten years and nothing ever happened. Just remember.', { dur: 5.4 })
  } finally {
    for (const a of teaCups) { if (a.P) { a.P.hold(null); a.pose('sit') } }
    c.P.hold(null); c.pose('stand'); c.mode = 'follow'
    G.sit(false); G.endShot()
  }
  // ---------------- free roam: warm, optional, unhurried ----------------
  ui.objective('Camp mein ghoomo: chai, gaana, photo, antakshari (E). Bench par aaram karo to waqt guzarta hai · Roam, then rest on the bench to pass time')
  G.clockRate = 30
  const done = new Set(); let busy = false
  const act = (id, pos, label, fn, r = 2.6) => G.addInteract({ pos, label, r, cone: -1, key: 'E', once: false, enabled: () => !busy && !done.has(id), onUse: () => {
    if (busy || done.has(id)) return
    busy = true; G._eventBusy = true; p.canMove = false
    ;(async () => { try { await fn(); done.add(id) } finally { busy = false; G._eventBusy = false; if (!G.eventBusy()) p.canMove = true } })().catch(e => { if (e !== 'abort') console.error(e) })
  } })
  act('arunab', arunab.pos, 'Arunab se poochho: raat mein kaise bachein?', async () => {
    await N('Uncle, agar andhera ho jaye toh kaise bachein?', 'Uncle, how do we stay safe if it gets dark?', { dur: 3 })
    await A('Seekh lo toh seekh lo. Ek: bheege mat raho. Do: andhere mein chalna band kar do, subah tak ruko. Teen: aag jalao toh aad mein, khule mein nahi. Sookhi lakdi, sookhi patti, aur ek chingari. Bike ka plug bhi chingari de deta hai, par petrol door rakhna. Bahut door.', 'Learn it if you like. One: do not stay wet. Two: stop walking in the dark, wait for morning. Three: light a fire in cover, not in the open. Dry wood, dry leaves, a spark. A bike plug gives a spark too, but keep petrol far away.', { dur: 10 })
    await T('Theek hai uncle.', 'Okay, uncle.', { dur: 1.6 })
    await A('(haath hilakar) Ye sab kaam nahi aayega. Bas mazaak mein bata raha hoon.', '(waving it off) None of this will be needed. Just joking.', { dur: 3.4 })
    fire.count += 2; ui.toast('Arunab ne kuch sookhi lakdi di · Arunab gave you some dry twigs (E se utha sakte ho / T se aag)', 4)
  })
  act('karan', karan.pos, 'Karan ka guitar sunna', async () => {
    caption('[Karan plays something slow and plucked, half-humming along]', 4)
    await T('Ye konsa gaana hai?', 'Which song is this?', { dur: 2 })
    await K('Pata nahi yaar. Kal raat se dimaag mein atki hai. Naam yaad nahi aa raha.', 'No idea. It got stuck in my head last night. Cannot remember the name.', { dur: 4.4 })
    await wait(1.4)
  })
  act('aman', aman.pos, 'Aman ka drone: group photo', async () => {
    await M('Ek group photo kheenchte hain, sab line mein! Dekho, upar se kaisa lag raha hai!', 'Group photo, everyone in line! Look how it looks from above!', { dur: 4 })
    caption('[the drone screen: a green canopy, the stream like a thread of silver glass]', 4.4)
    // Only an in-world cinematic: everyone turns to the buzz and poses, then
    // one shutter click. Nothing is captured from the real device.
    const crowd = [arunab, karan, aman, rohan, c].filter(Boolean)
    const beforePose = new Map(crowd.map(a => [a, a.P && a.P.pose]))
    for (const a of crowd) { a.look({ x: aman.pos.x, y: 7, z: aman.pos.z }); a.face(aman.pos); a.pose('photo') }
    await wait(1.4)
    audio.click(); G.photos++; ui.toast('Group photo li gayi [ic:camera] · Group photo taken', 3)
    await wait(1.2)
    // Put everyone back the way they were — the crew were sitting, not standing.
    for (const a of crowd) { a.pose(beforePose.get(a) || 'sit'); a.look(null); a.face(null) }
  })
  act('rohan', rohan.pos, 'Rohan se baat karo', async () => {
    await wait(0.4)
    await Ro('Bhaiya, wahan se kisi ne aawaz di thi na? Aapne suna?', 'Brother, someone called from there, didn\'t they? Did you hear?', { dur: 3.6 })
    await N('Kisne?', 'Who?', { dur: 1.2 })
    await Ro('Pata nahi. Shayad mere dost ne. (kaan mein phir earphone laga leta hai)', 'Not sure. Maybe my friend. (puts the earphone back in)', { dur: 3.4 })
    caption('[a single leaf drifts down and lands at his feet]', 3)
  })
  act('stream', L.refs.stream, 'Nadi ke paas jao', async () => {
    // A scenic pass down the water before the uncanny beat: you see the stream
    // (and your own reflection) instead of the camera simply cutting.
    await playSpotKey(G, L, 'stream')
    caption('[cold, glass-clear water. Your reflection... and for half a second, a second one standing behind it]', 5)
    await wait(1.4); G.camShake(0.15)
    await N('...', '(you turn. Nishant is far off, photographing a rock)', { voice: false, dur: 2.4 })
    // ADV: behind the thin falls that feed the stream, a shallow dry alcove.
    // Child-sized handprints on the stone — a dozen of them — all pointing OUT
    // toward the light, none pointing in. The floor is bone-dry.
    caption('[upstream, a thin fall feeds the water. Behind it, a shallow dry alcove — bone-dry, behind falling water. Child-sized handprints press the stone, a dozen of them, all pointing out toward the light. None point in]', 9)
    await wait(3)
    await N('Andar se yahan aaye honge.', 'They must have come here from inside.', { dur: 2.6 })
    await T('Toh bahar kyun nahi gaye?', 'Then why did they not go out?', { dur: 2.4 })
    await N('...', '(neither of us answers. We leave)', { voice: false, dur: 2 })
  }, 3.6)
  act('drawing', L.refs.drawing, 'Patthar par nishan dekho · photo lo', async () => {
    await N('Ye kisne banaya? Ek gaon... ek kuan... bargad ka ped.', 'Who drew this? A village... a well... a banyan tree.', { dur: 4 })
    audio.click(); G.photos++; G.drawingPhoto = true; ui.toast('Photo li gayi [ic:camera]', 2.4)
  })
  // ADV: the ruined forest-department office behind the bench. A logbook whose
  // only written page is dated today, in a hand exactly like Nishan's.
  act('office', L.refs.office || L.refs.drawing, 'Toote forest office mein jhaanko', async () => {
    caption('[behind the bench, a caved-in forest-department hut. A wet desk, a swollen door, a smell of mildew]', 5)
    await wait(1)
    await N('(logbook kholkar) Bhai... ye dekha?', '(opening the logbook) Brother... did you see this?', { dur: 3 })
    caption('[every page is blank except the last. It is dated today. The handwriting is exactly Nishan’s: "Yahan se nikalne ka raasta nahi tha. Wapas mat aana."]', 8)
    await wait(2.4)
    await T('Bhai, ye mazaak toh nahi...', 'This is not a joke, is it...', { dur: 2.6 })
    await N('(band karke) Nahi.', '(closing it) No.', { dur: 1.6 })
    // A faded survey map pinned behind the door — the same map drawn on the fireplace stone.
    caption('[a faded survey map is pinned behind the door. It shows the campsite, the stream, and a route that is NOT the one you came in on]', 6)
    await N('Ye raasta... hum isse nahi aaye.', 'This road... we did not come in by it.', { dur: 2.6 })
    audio.click(); G.photos++; ui.toast('Survey map photo li [ic:camera] · map shown, no route out', 3.4)
  })
  act('antakshari', lv(0, 1, 62.4), 'Antakshari khelo', async () => {
    await K('Chalo antakshari! Karan aur Nishant ek team. Aman aur Nishan doosri. Arunab bhaiya judge.', 'Antakshari! Karan and Nishant one team, Aman and Nishan the other. Arunab is the judge.', { dur: 5 })
    await T('(gaata hai, galat gaana)', '(sings, wrong song)', { voice: false, dur: 2.4 })
    await A('Galat gaana! Ek point kata!', 'Wrong song! A point off!', { dur: 2 })
    await K('Nishant, teri apni team ne tujhe dhokha diya!', 'Nishant, your own team betrayed you!', { dur: 2.6 })
    await M('Shayari! Mohabbat ki... (doosri line bhool jaata hai)', 'A shayari! About love... (forgets the second line)', { dur: 3.2 })
    await A('Bhai, tum log sheher ka naam roshan karoge.', 'You lot will make the city proud.', { dur: 2.6 })
    caption('[laughter echoes off the trees; two birds startle up, then settle]', 3.4)
    setTime(Math.min(16.9, G.time + 0.6), 0, false, true); G.clockRate = 30
  })
  act('sal', L.refs.salTree, 'Sal ke ped ke paas jao · ghoomne ke liye', async () => {
    // A quiet look-around pass under the big sal tree where everyone's bikes
    // are parked. Nothing happens: that is the point of a non-canon beat.
    await playSpotKey(G, L, 'sal')
    caption('[all the bikes under one tree. It looks like the village peepal, except for the helmets]', 4.4)
    await wait(1.2)
    caption('[the trunks creak; somewhere behind the bikes, a handlebar catches the light]', 3.6)
  }, 5)
  act('biscuit', L.refs.bench, 'Bench par aakhri biscuit: Rock-Paper-Scissors', async () => {
    const bic = makeBiscuit(); bic.position.set(L.refs.bench.x + 0.08, L.refs.bench.y + 0.01, L.refs.bench.z); L.group.add(bic)
    await T('Ek hi biscuit bacha hai. Rock-paper-scissors!', 'One biscuit left. Rock-paper-scissors!', { dur: 3 })
    const k = await choose('Tum kya dikhaoge?', ['Rock', 'Paper', 'Scissors'], 1)
    if (k === 1) { await T('Paper rock ko dhak leta hai. Tu jeeta.', 'Paper covers rock. You win.', { dur: 2.4 }); await N('Main jeeta!', 'I win!', { dur: 1.4 }) }
    else await T('Teen, do, ek, ab! Tu haar gaya!', 'Three, two, one, now! You lose!', { dur: 2.6 })
    await T('Bhai, tu toh rules hi badal deta hai.', 'You change the rules!', { dur: 2.2 })
    bic.visible = false; c.pose('eat'); await wait(1.8); c.pose('stand')
  })
  G.addInteract({ pos: L.refs.bench, label: 'Bench par aaram karo (waqt guzarta hai)', r: 2.4, cone: -1, key: 'E', once: false, enabled: () => !busy && G.time < 17, onUse: () => {
    busy = true; p.canMove = false
    ;(async () => { try { G.sit(true); caption('[you sit a while. Birds. The creak of the bench. Time slides past...]', 4); await wait(3); setTime(Math.min(17, G.time + 0.55), 0, false, true); G.clockRate = 30 } finally { G.sit(false); busy = false; p.canMove = true } })().catch(() => {})
  } })
  await gate(() => G.time >= 17, () => setTime(17, 0, false, true), 0)
  ui.objective(null); G.interacts = []; while (busy) await wait(0.3)
  // ---------------- THE CAMPFIRE, 5:00 PM ----------------
  p.canMove = false; G.env.set('evening'); G.clockRate = 6
  const pit = fire.fires[0]
  await A('Aag jalana ho toh. Teen teeli hain.', 'If you want a fire. Three matches.', { dur: 3 })
  const mb = makeMatchbox(); mb.position.set(arunab.pos.x + 0.35, 0.55, arunab.pos.z + 0.25); L.group.add(mb)
  G.matches = 3; audio.click(); ui.toast('Arunab ne matchbox diya [ic:matchbox] · Matchbox (3 teeli)', 3.6)
  await wait(0.6); G.matches = 2; mb.visible = false; fire.lightNow(pit, 400)
  caption('[one match. The fire catches on the first try]', 3)
  // Walk to the logs around the fire and SIT ON them. These are level-local
  // coordinates, so they must go through lw(): after a streamed handoff the
  // whole level is moved and the old numbers sent the crew walking off toward
  // the original origin. Each log already has a registered seat, so claim it
  // and drop the pose onto the seat surface (never a mid-air crouch).
  for (const [a, x, z] of [[arunab, -2.2, 58.6], [karan, 2.5, 63.4], [aman, 3.6, 60.6], [rohan, -0.6, 63.8]]) {
    const w = lw(x, z); a.walkTo(w.x, w.z, 1.6)
  }
  await wait(3)
  for (const a of [karan, rohan, arunab, aman]) {
    // Prefer the log the actor is actually standing at; fall back to a nearby one.
    let s = (L.seats || []).find((/** @type {any} */ s) => !s.taken && Math.hypot(s.x - a.pos.x, s.z - a.pos.z) < 0.9)
    if (!s) s = (L.seats || []).find((/** @type {any} */ s) => !s.taken && s.kind === 'log' && Math.hypot(s.x - a.pos.x, s.z - a.pos.z) < 2.5)
    if (s) { if (a._seat && a._seat.taken === a) a._seat.taken = null; s.taken = a; a._seat = s; a._seated = true; a.pos.set(s.x, a.pos.y, s.z); a.yaw = s.yaw; a.root.rotation.y = s.yaw; a.P.setPose('sit', { seatY: s.y }) }
    else a.P.setPose('sit', { seatY: 0.36 })
    a.P.crouch = 0
  }
  // cups of chai within reach of the fire — the warmth the night will take away
  for (const [x, z] of [[-2.4, 59.1], [2.5, 63.2], [-0.5, 63.3], [3.4, 60.9]]) {
    const cup = makeChai(); cup.position.set(x, 0.44, z); L.group.add(cup)
  }
  G.addInteract({ pos: lv(2.5, 0.5, 63.2), label: 'Chai piyo · Drink a cup of tea', r: 2.3, cone: -1, key: 'E', once: false,
    onUse: () => { if (audio.gulp) audio.gulp(2); caption('[the tea is too hot, but the warmth is worth it]', 3) } })
  await K('(guitar bajata hai) Sab saath mein! Wahi purana gaana!', '(plays) Everyone together! The old song!', { dur: 3 })
  caption('[six people singing in six different keys. Nishant is the loudest]', 4.6)
  await wait(4)
  await T('Bhai, ye toh perfect hai. Aise hi ruk jaate hain yahin.', 'This is perfect. Let\'s just stay here.', { dur: 3 })
  await N('Mummy ko kya bolenge?', 'What will we tell Mummy?', { dur: 2 })
  await T('Ki Bear Grylls ne roka tha.', 'That Bear Grylls stopped us.', { dur: 2.4 })
  audio.click(); G.photos++; ui.toast('Aakhri photo, sab aag ke saamne [ic:camera]', 3)
  await wait(2)
  // the crew leaves, one by one, Arunab last
  await K('Chalo bhai log, hum nikalte hain. Raasta lamba hai.', 'Right, we are off. It is a long way.', { dur: 3 })
  await M('Tum log bhi jaldi niklo, yaar.', 'You two leave soon as well.', { dur: 2.2 })
  setTime(17.17, 0, false, true)
  // Leave one by one as the script blocks it: Karan waves from his bike,
  // Aman has already called back, Rohan pauses once at the tree line.
  karan.pose('stand'); karan.face(p.pos); karan.pose('wave'); await wait(1.0)
  karan.pose('stand'); karan.walkTo(...xz(0, 14), 1.9)
  aman.pose('stand'); aman.walkTo(...xz(0, 14), 1.9)
  await wait(1.4)
  rohan.pose('stand'); rohan.walkTo(...xz(-6, 24), 1.8)
  caption('[Karan waves from the track, still humming that half-remembered tune. Rohan looks once more at the bamboo, then goes]', 5)
  await G.until(() => Math.hypot(rohan.pos.x + 6, rohan.pos.z - 24) < 1.4, 6)
  rohan.stop()
  rohan.face({ x: -20, z: 40 }); rohan.look({ x: -20, y: 1.4, z: 40 }); await wait(1.6)
  rohan.look(null); rohan.walkTo(...xz(0, 14), 1.9)
  await wait(2.6)
  setTime(17.42, 0, false, true)
  await A('Yaad hai na? Shaam se pehle.', 'You remember? Before evening.', { dur: 2.4 })
  await T('Haan uncle. Bas aag bujha ke nikalte hain.', 'Yes, uncle. We will put the fire out and leave.', { dur: 3 })
  arunab.pose('stand'); arunab.walkTo(...xz(0, 14), 1.6)
  // Let them actually walk out of the clearing before removing them; the old
  // version deleted them after 5 s, mid-stride, in full view of the player.
  await G.until(() => [arunab, karan, aman, rohan].every(a => Math.hypot(a.pos.x - xz(0, 14)[0], a.pos.z - xz(0, 14)[1]) < 3), 26)
  if (audio.passBy && audio.ctx) {
    for (const a of [karan, aman, arunab]) audio.passBy({ x: a.pos.x, y: 1, z: a.pos.z }, { x: a.pos.x, y: 1, z: a.pos.z - 90 }, 4)
  }
  for (const a of [arunab, karan, aman, rohan]) G.removeActor(a)
  caption('[the engines fade down the track. The clearing is empty for the first time all day. Somewhere behind the bench, unseen, one dry leaf drops]', 6)
  // a slow curved drift back toward the empty bench — the warmth is gone
  try {
    await G.shot({ from: lv(-6.4, 1.65, 66.8), to: lv(-3.1, 1.38, 64.6), lookFrom: lv(0, 0.95, 60), lookTo: lv(-4.5, 0.85, 63.5), dur: 3.0, fov: 52, fov1: 62, arc: { x: 0.55, y: 0.3, z: -0.35 }, handheld: 0.22, ease: 'out' })
  } finally { G.endShot() }
  G.horrorTurn(L.refs.bench, 1.6, 0.9, 0.12)
  apparition('shadow', { dist: 16, life: 5 }); dread(0.2)
  await wait(4)
  setTime(17.67, 0, false, true); G.clockRate = 0
  p.canMove = true
  await T('Bhai, 5:40 ho gaye. Nikalna chahiye.', 'It is 5:40. We should go.', { dur: 2.6 })
  await N('Haan. Aag bujha de. Chal.', 'Yes. Put the fire out. Come on.', { dur: 2.2 })
  ui.objective('Aag ko paani se bujhao (E) · Put the fire out')
  await use(new THREE.Vector3(FP.x, 0.6, FP.z), 'Aag ko stream ke paani se bujhao', { r: 3.4, cone: -1 })
  fire._out(pit); audio.puff && audio.puff(1); caption('[the hiss, the steam, the smell of wet ash]', 3.4)
  G.matches = 2; ui.objective(null)
  await wait(2.4)
  await N('Ab safe hai. Chal.', 'Safe now. Let\'s go.', { dur: 2 })
  return loopScene(L, c, p, s)
}

// ---------------- CHAPTER 4: THE LOOP ----------------
async function loopScene(L, c, p, s) {
  const FP = L.refs.firePit, bike = L.refs.bikePos, sc = G.scooter, pit = fire.fires[0]
  const toBike = Math.atan2(bike.x - FP.x, bike.z - FP.z)
  G.env.set('storm'); G.env.strike(1.4); G.hasSignal = false; fear(0.35); G.clockRate = 0
  ui.titleCard('CHAPTER 4', 'The Loop', '5:45 PM', 3)
  setTime(17.75, 0, true, true)
  await wait(0.8)
  G.horrorTurn(V3(FP.x, 22, FP.z + 30), 1.8, 1.2, 0.3)
  caption('[the sky rolls over like spilled ink. The birds stop mid-call. Their breath shows. Thunder, far off]', 5)
  await T('Ye achanak kya hua? Baadal kahan se aa gaye?', 'What was that? Where did these clouds come from?', { dur: 3.2 })
  await N('Jaldi chal. Bike tak.', 'Quick. To the bike.', { dur: 1.8 })
  // No blink, no cut: they actually walk the same ground back to the fire.
  // Each pass the place has shifted a little, which is the point of the loop.
  const back = async () => {
    const home = new THREE.Vector3(FP.x + 1.6, 0, FP.z - 2.2)
    baseGoalTo(home, 'Wapas campfire tak · Walk back to the fire')
    ui.toast('Wapas chalke jao — raasta wahi hai', 3)
    await G.until(() => G.auto || G.distToPlayer(home.x, home.z) < 4)
    c.mode = 'follow'; c.path = []
  }
  // The only reliable way out of a loop is to leave yourself a trail.
  const addMark = (x, z, label, fn) => G.addInteract({
    pos: new THREE.Vector3(x, 1, z), label, r: 2.7, cone: -1, once: true,
    onUse: () => { fn(); audio.click(); ui.toast(label.split('·')[0].trim(), 2.6) }
  })
  const tree = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.28, 2.4, 7), new THREE.MeshStandardMaterial({ color: '#6a4a2e' }))
  tree.position.set(FP.x - 6, 1.2, FP.z + 5); L.add(tree)
  const scar = new THREE.Mesh(new THREE.PlaneGeometry(0.16, 0.42), new THREE.MeshBasicMaterial({ color: '#d8c39a', side: THREE.DoubleSide }))
  scar.position.set(FP.x - 5.76, 1.3, FP.z + 5); scar.visible = false; L.add(scar)
  addMark(tree.position.x, tree.position.z, 'Ped par nishan · Mark the tree', () => { scar.visible = true })
  const twig = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.04, 1.1, 6), new THREE.MeshStandardMaterial({ color: '#7a5a3a' }))
  twig.rotation.set(Math.PI / 2, 0.4, 0); twig.position.set(FP.x + 6, 0.08, FP.z + 5); L.add(twig)
  addMark(twig.position.x, twig.position.z, 'Daal todo · Break a branch', () => { twig.rotation.z = 1.1; twig.position.y = 0.05 })
  const prints = new THREE.Group()
  for (let i = 0; i < 4; i++) {
    const pr = new THREE.Mesh(new THREE.CircleGeometry(0.11, 10), new THREE.MeshStandardMaterial({ color: '#4a3526', roughness: 1 }))
    pr.rotation.x = -Math.PI / 2; pr.scale.set(0.7, 1.5, 1); pr.position.set(FP.x + 2 + i * 0.42, 0.03, FP.z - 5); prints.add(pr)
  }
  prints.visible = false; L.add(prints)
  addMark(FP.x + 3, FP.z - 5, 'Mud mein nishan · Press a footprint', () => { prints.visible = true })

  const trig = (r) => G.until(() => G.auto || G.distToPlayer(bike.x, bike.z) < r)
  ui.toast('Bike saaf dikh rahi hai, sal ke ped ke neeche. Seedha chalo', 5)
  baseGoalTo(bike, 'Bike tak jao · To the bike')
  // ATTEMPT 1
  await trig(24); await back()
  await T('(ghabrayi hansi) Bhai, hum ghoom gaye.', '(nervous laugh) We went round in a circle.', { dur: 2.6 })
  await N('Seedha toh chale the.', 'We walked straight.', { dur: 2 })
  // ATTEMPT 2
  ui.toast('Dobara. Is baar gin ke chalo', 4)
  // The marker from attempt 1 still points at the fire you are standing at; the story is now waiting
  // for you to walk toward the bike again, so point it there.
  baseGoalTo(bike, 'Bike tak jao · To the bike')
  c.mode = 'hold'; c.holdPos = { x: FP.x - 1.2, z: FP.z - 2.8 }
  await trig(24); await back()
  await T('Bhai, tu wahan se kyun aaya? Main toh tujhe udhar dekh raha tha!', 'Why did you come from there? I was watching you the other way!', { dur: 4 })
  await N('Maine tujhe wahan jaate dekha tha...', 'I saw you walk off that way...', { dur: 2.6 })
  c.mode = 'follow'
  // ATTEMPT 3: follow the water, as Nishan said earlier
  ui.toast('Nishan ne kaha tha: paani ke saath chalo. Nadi ke saath chalo', 5)
  const far = { x: -40, z: 98 }
  baseGoalTo(new THREE.Vector3(far.x, 1, far.z), 'Nadi ke saath chalo · Follow the stream')
  await G.until(() => G.auto || G.distToPlayer(far.x, far.z) < 9)
  await back()
  L.refs.drawStone.scale.set(1.6, 1, 1.6); L.refs.drawMark.scale.setScalar(1.7)
  await T('Tu Bear Grylls ban gaya tha na? Ab bata.', 'You were Bear Grylls, weren\'t you? Now tell me.', { dur: 3 })
  caption('[the scratched village on the stone is bigger now. More houses. And in the fireplace, doused with water, a single ember glows red under the wet ash]', 7)
  await wait(3)
  await T('Ye pehle itna bada tha?', 'Was this this big before?', { dur: 2.2 })
  await N('Nahi.', 'No.', { dur: 1.2 })
  for (const h of [18.03, 17.68, 18.25]) { setTime(h, 0, true, true); await wait(0.5) }
  reveal('microsleep')
  // OBSERVE (free, powerless)
  ui.objective('Ruko. Suno. (observe karna free hai) · Stop and listen')
  await wait(3)
  caption('[the bike is still there, under the sal tree, its reflector gleaming. Every time you hurry, the path closes behind a bend. The leaf-footsteps, behind you a minute ago, are now ahead]', 8)
  await N('Nishant. Sun. Ye awaaz aage ja rahi hai. Peeche nahi.', 'Nishant. Listen. This sound is going ahead. Not behind.', { dur: 3.6 })
  await T('Matlab?', 'Meaning?', { dur: 1.2 })
  await N('Matlab... ya toh ye humein bike tak le jayega, ya bike ki jagah le jayega.', 'Either it leads us to the bike... or to wherever the bike is meant to be.', { dur: 4.6 })
  await T('Bhai, ye options kaun deta hai?', 'Who gives these options?', { dur: 2.2 })
  await N('Koi nahi. Aur koi doosra option bhi nahi hai.', 'Nobody. And there is no other option.', { dur: 3 })
  // The bike never moves — it stays visible under the sal tree. It is the
  // PATH that refuses to reach it. The footsteps lead away into the forest.
  const deep = { x: -34, z: 104 }
  ui.objective('Awaaz ke peeche, dheere dheere · Follow the footsteps, slowly'); ui.toast('Daudo mat. Awaaz ke peeche chalo', 5)
  baseGoalTo(new THREE.Vector3(deep.x, 1, deep.z), 'Bike andar jungle mein · Bike deeper in the forest')
  caption('[the sal tree and the clearing are behind them. The bike stands alone under a dark canopy]', 6)
  let k = 0, on = true
  ;(async () => { try { while (on) { const f = Math.min(1, k / 24); audio.footstep('mud', 0.9, { x: FP.x + (deep.x - FP.x) * f, y: 0.1, z: FP.z + (deep.z - FP.z) * f }); k++; await wait(0.8) } } catch (e) {} })()
  await G.until(() => G.auto || G.distToPlayer(deep.x, deep.z) < 3.5)
  on = false
  G.goal = null; ui.objective(null)
  setTime(18.63, 0, false, true); G.clockRate = 0
  caption('[on the seat: small, wet, bare, pressed into the leather, a footprint]', 5)
  await T('Kisi bachche ka hoga.', 'Must be some kid\'s.', { dur: 2 })
  await N('Is jungle mein?', 'In this forest?', { dur: 1.6 })
  await T('Bhai, bas chal. Bike chala.', 'Come on. Start the bike.', { dur: 2 })
  reveal('steps')
  G.noBoard = false
}

function baseGoalTo(v, label) { G.goal = { x: v.x, z: v.z, label, skip: () => snapTo(v.x - 2, v.z - 2) } }
