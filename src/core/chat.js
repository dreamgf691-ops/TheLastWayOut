// Ambient NPC conversation. Small, repeatable, two-way chats that make the
// world inhabited without touching story beats. Installed lazily on actors
// that do not already have an interaction at their position.
import { ui } from './ui.js'

const NAMES = {
  chacha: 'Chacha', mother: 'Mummy', farmer: 'Aadmi', chaiwala: 'Chaiwala',
  stranger: 'Aadmi', uncle: 'Uncle', father: 'Papa', kid: 'Bachcha',
  arunab: 'Arunab', karan: 'Karan',
  aman: 'Aman', rohan: 'Rohan', shadow: 'Aadmi'
}

const COMMON = [
  ['Aaj din kaise hai?', 'How is your day going?'],
  ['Thoda thak gaya hoon, par chal raha hai.', 'A bit tired, but I am managing.'],
  ['Yahan kuch din se yahi chal raha hai.', 'It has been the same around here for a few days.'],
  ['Ghar wale yaad aa rahe hain?', 'Missing home?'],
  ['Padhai-chakari sab baad mein, pehle raasta nikalna hai.', 'Studies and work can wait — first we need to find the way.'],
  ['Mausam thoda ajeeb lag raha hai aaj.', 'The weather feels a little strange today.'],
  ['Kamaal hai, bas chai ka ghoot mil jaaye toh sab theek.', 'A sip of chai and everything feels fine.'],
  ['Rasta seedha hai, bas dhyaan se chalna.', 'The road is straight — just ride carefully.'],
  ['Aaj bahut traffic hai, kahin jam na ho jaaye.', 'There is a lot of traffic today, hope it does not jam.'],
  ['Tum log kahin ghoomne ja rahe ho?', 'Are you two going somewhere for a ride?'],
  ['Bike ka tyre theek hai na? Kaccha raasta aage hai.', 'Is the bike tyre all right? The road ahead is unpaved.'],
  ['Chai ki dukaan aage hai, thodi der ruk lo.', 'There is a tea stall ahead, stop for a bit.'],
  ['Dhaba wala bhi milta hai — paratha garam milta hai yahan.', 'The dhaba is further on — you get hot parathas there.']
]

const TOPICS = {
  chacha: [
    ['Arre Nishan! Din kaisa gaya? Bike theek chal rahi hai?', 'Hey Nishan! How was your day? Is the bike running well?'],
    ['Zindagi mein sab kuch time se hota hai — bas thoda dhyaan rakha karo.', 'Everything in life has its time — just be a little careful.'],
    ['Tumhare mummy-papa toh ghar mein hi hain, chinta mat karo.', 'Your parents are right at home, do not worry.'],
    ['Padhai ka kya plan hai? Bas mazaak mein nahi, thoda sa padh bhi liya karo.', 'What about your studies? Do not just joke around — study a little too.'],
    ['Jungle mein kahin mat bhatakna. Rasta peeche chhod ke aana.', 'Do not wander too deep in the forest. Remember the way back.'],
    ['Yahi gaon hai, yahi raasta — roz ka same nazara.', 'This is the same village, the same road — the everyday view.'],
    ['Lagta hai aaj kuch hawa badli hai. Chaijaan se pehle ghar aa jaana.', 'The wind feels different today. Come home before evening.']
  ],
  mother: [
    ['Beta, din bhar ghoomoge toh thak jaoge. Thoda aaram karo.', 'Son, roaming all day will tire you out. Rest a little.'],
    ['Ghar sab theek hai. Bas tum jaan se theek ho.', 'Everything is fine at home. Just stay safe.'],
    ['Padhai ki baat mat bhoolna. Waqt beetal jaata hai.', 'Do not forget your studies. Time slips away.'],
    ['Tumhare papa office se aa gaye honge.', 'Your father must be back from work by now.'],
    ['Yeh mausam thoda hai — shaam se pehle andar aa jaana.', 'This weather is odd — come inside before evening.']
  ],
  gatekeeper: [
    ['Andar jaana hai toh 5 baje se pehle, warna gate band.', 'Go in before five, otherwise the gate closes.'],
    ['Yahi reserve hai. Andar camp hai, thoda sa andar.', 'This is the reserve. The camp is inside, a little further.'],
    ['Camp tak bas seedha kaccha raasta hai, kahin mudna nahi.', 'The camp is straight down the dirt track — do not take any turns.'],
    ['Din bhar yahin baithna hai, kuch kaam bhi nahi.', 'I sit here all day with hardly any work.'],
    ['Entry five baje tak hai. Time dekh ke chalna.', 'Entry is until five. Watch the time.'],
    ['Bike yahin chhod kar andar ja sakte ho, koi utha ke nahi le jayega.', 'You can leave the bike here and go in; nobody will take it.']
  ],
  shopkeeper: [
    ['Kya chahiye bhaiya? Chai ya kuch khane ka?', 'What do you need, brother — tea or something to eat?'],
    ['Rasta pata hai na? Aage mod par milyaaga.', 'You know the way, right? You will find it at the turn ahead.'],
    ['Bahut dino se yahi dukaan chalata hoon, sab log jaante hain.', 'I have run this shop for years, everybody knows me.'],
    ['Paise bachana mat, safar mein kaam aate hain.', 'Do not skip saving money — it helps on a journey.']
  ],
  default: COMMON
}

export const chat = {
  _t: 1,

  reset() { this._t = 0.5 },

  tick(G, dt) {
    if (!G.level || G.paused || G.speaking || document.getElementById('subs')?.classList.contains('show')) return
    this._t -= dt
    if (this._t > 0) return
    this._t = 0.6
    for (const a of (G.actors || [])) {
      if (!a.root || a === G.comp || a.hidden || a._ambientChat) continue
      const key = String(a.key || '').toLowerCase()
      if (key === 'nishan' || key === 'nishant') continue
      if (key === 'chacha' && !G._chachaStoryDone) continue // story owns the first talk
      // Do not double up on a station that already has a purpose-built interact.
      // A story interaction may be occupying this NPC right now. Retry on the
      // next tick instead of permanently marking the actor untalkable — after
      // the story beat resolves the station should become available.
      if ((G.interacts || []).some(i => !i.ambient && !i.aux && Math.hypot(i.pos.x - a.pos.x, i.pos.z - a.pos.z) < 1.8)) continue
      const name = NAMES[key] || (a.key ? a.key[0].toUpperCase() + a.key.slice(1) : 'Aadmi')
      const pool = TOPICS[key] || TOPICS.default
      a._ambientChat = true
      let n = Math.floor(Math.random() * pool.length)
      G.addInteract({
        pos: a.pos, label: `${name} se baat karo · T`, r: 2.8, cone: -1, once: false, ambient: true, talk: true, key: 'T',
        onUse: () => { const line = pool[n % pool.length]; n++; ui.say(name, line[0], line[1], { pos: a.pos }) }
      })
    }
  }
}
