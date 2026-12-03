// Ambient NPC conversation. Small, repeatable, two-way chats that make the
// world inhabited without touching story beats. Installed lazily on actors
// that do not already have an interaction at their position.
import { ui } from './ui.js'
import { townlife } from './townlife.js'
import { castTopics, castName } from './cast.js'
import { lineId } from './hash.js'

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
  ['Dhaba wala bhi milta hai — paratha garam milta hai yahan.', 'The dhaba is further on — you get hot parathas there.'],
  ['Subah se hi chai ka cup haath mein hai, din nikal gaya pata hi nahi chala.', 'A cup of tea in hand since morning — the day slipped by without me noticing.'],
  ['Gaon mein ab sab jaldi sote hain, kuch hawa sa lag raha hai.', 'Everyone in the village sleeps early now — something feels off in the air.'],
  ['Tum log bike le kar kahan jaoge? Raat se pehle wapas aa jaana.', 'Where will you two go on the bike? Come back before nightfall.'],
  ['Mera beta bhi isi umr mein tha — sab kuch seekhna tha usko.', 'My son was this age too — he had so much still to learn.'],
  ['Phone charge ho gaya hai na? Signal aata hai yahan kabhi kabhi.', 'Is the phone charged? The signal comes and goes around here.'],
  ['Chalte chalte thodi der baith lo, paon thak gaye honge.', 'Sit a while as you pass — your feet must be tired.'],
  ['Yeh kaccha raasta baarish mein kachcha ho jaata hai, dhyaan se.', 'This dirt track turns to mud in the rain — careful.'],
  ['Kisi se mat daro yahan — bas rasta mat bhoolna.', 'Do not be afraid of anyone here — just do not lose the way.'],
  ['Aaj bazaar mein kuch nahi mila, sab dukanen jaldi band ho gayi.', 'Nothing at the market today — all the shops shut early.'],
  ['Tumhari bike ka shor door tak sunayi deta hai — pata chal jaata hai tum aa rahe ho.', 'Your bike is loud enough to hear from far away — we know when you are coming.'],
  ['Thoda sa door jungle hai, andar mat jaana akela.', 'The forest is close by — do not go in alone.'],
  ['Roz yahi sawal — kahan ja rahe ho, kab wapas aaoge?', 'Same question every day — where are you going, when will you return?'],
  ['Chai thandi ho gayi, abhi garam mangwa deta hoon.', 'The tea has gone cold — let me get you a hot one.'],
  ['Beta, kahin zyada na socho. Sab theek ho jaayega.', 'Son, do not overthink. Everything will be fine.'],
  ['Din chhota ho raha hai — shaam hone se pehle ghar pahunch jaana.', 'The days are getting short — reach home before evening.']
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
  father: [
    ['Beta, bike slow chalao — raasta abhi poori tarah pakka nahi hua.', 'Son, ride slowly — the road is not fully paved yet.'],
    ['Ghar mein sab theek hain, bas tumhari raah dekh rahe hain.', 'Everyone at home is fine, just waiting for you.'],
    ['Kam se kam din mein ek baar phone kar diya karo.', 'At least call home once a day.']
  ],
  farmer: [
    ['Khet abhi para hai, kuch kaam nahi — bas yahin baitha hoon.', 'The field is fallow right now, no work — just sitting here.'],
    ['Mausam ne dhoka diya is baar, kya bataein.', 'The weather let us down this season, what can I say.'],
    ['Gaon mein sab ke kam aate hain, koi chup nahi rehta.', 'Everyone here knows everyone — nobody stays quiet for long.']
  ],
  kid: [
    ['Bhaiya, bike chalana sikhana na!', 'Brother, teach me to ride the bike!'],
    ['Main bhi bada hokar yahi bike chalaunga.', 'When I grow up I will ride a bike just like that.'],
    ['Aaj school nahi tha, isliye yahin khel raha hoon.', 'No school today, so I am just playing around here.']
  ],
  neighbor: [
    ['Arre padosi, kuch din se tum log kam dikhe ho.', 'Neighbour, we have hardly seen you these last few days.'],
    ['Ghar ka kuch nahi — bas yahi chai pe raha hoon.', 'Nothing at home — just sitting with this tea.'],
    ['Kal shaam mein kuch hawa chal thi, neend nahi aayi.', 'There was a strange wind last evening, I could not sleep.']
  ],
  daughter: [
    ['Bhaiya, kahin ja rahe ho toh mujhe bhi le chaloge?', 'Brother, if you are going somewhere, will you take me too?'],
    ['Mummy ne kaha tha shaam se pehle ghar aa jaana.', 'Mummy said to come home before evening.'],
    ['Mujhe bhi mobile chahiye — tumhare paas hai na?', 'I want a phone too — you have one, don\'t you?']
  ],
  mother: [
    ['Beta, chai pi lo — thak gaye loge.', 'Son, have some tea — you look tired.'],
    ['Tumhare kapne uddar ho gaye hain, abhi seedhe kar deti hoon.', 'Your clothes are all rumpled — let me straighten them.'],
    ['Raat ko kahin mat niklna, dar lagta hai mujhe.', 'Do not go out at night — I get worried.']
  ],
  default: COMMON
}

export const chat = {
  _t: 1,
  _last: new Map(), // per-actor index into the cast pool so a talk cycles lines

  reset() { this._t = 0.5; this._last.clear() },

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
      const name = castName(key) || NAMES[key] || (a.key ? a.key[0].toUpperCase() + a.key.slice(1) : 'Aadmi')
      const pool = castTopics(key) || TOPICS[key] || TOPICS.default
      a._ambientChat = true
      G.addInteract({
        pos: a.pos, label: `${name} se baat karo · T`, r: 2.8, cone: -1, once: false, ambient: true, talk: true, key: 'T',
        onUse: () => {
          // Each talk advances the pool. The clip id in opts makes the recorded
          // Hindi line play in the speaker's own voice; if no clip exists the
          // subtitles still show and the mouth animates (see ui.say).
          let n = (this._last.get(a) || Math.floor(Math.random() * pool.length))
          const line = pool[n % pool.length]
          this._last.set(a, n + 1)
          ui.say(name, line[0], line[1], { pos: a.pos, id: lineId(name, line[0]), mutter: true })
          townlife.react(a) // they stop, face you, then go do something else
        }
      })
    }
  }
}
