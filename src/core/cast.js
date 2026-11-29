// Named cast with their own voices, habits and routines. Kept separate from the
// story so any level can install them and they still feel like the same people.
// Lines are Hindi/Hinglish with English translations; the UI generates a voice
// id from the line so repeated talks cycle through them (see chat.js).
export const CAST = {
  chacha: {
    name: 'Chacha', role: 'Nishan aur Nishant ke chacha',
    pose: 'sit', activity: 'sit', place: 'ghar',
    lines: [
      ['Arre beta, bike theek chal rahi hai?', 'Hey son, is the bike running all right?'],
      ['Zindagi mein sab kuch time se hota hai, bas thoda dhyaan rakha karo.', 'Everything has its time — just be a little careful.'],
      ['Jungle mein kahin mat bhatakna, rasta peeche chhod ke aana.', 'Do not wander into the forest — remember the way back.'],
      ['Padhai ka kya plan hai? Bas mazaak mein nahi, thoda padh bhi liya karo.', 'What is the study plan? Do not just joke around — study a little too.'],
      ['Lagta hai aaj hawa badli hai. Chaijaan se pehle ghar aa jaana.', 'The wind feels different today. Come home before evening.'],
      ['Tum dono bhaiyon ka pyaar alag-alag hai — ek sunkar, ek dekhkar.', 'You two brothers love differently — one by hearing, one by seeing.']
    ]
  },
  mummy: {
    name: 'Mummy', role: 'Nishan / Nishant ki mummy',
    pose: 'sit', activity: 'sit', place: 'ghar',
    lines: [
      ['Beta, din bhar ghoomoge toh thak jaoge. Thoda aaram karo.', 'Son, roaming all day will tire you. Rest a little.'],
      ['Ghar sab theek hai, bas tum jaan se theek ho.', 'Everything is fine at home — just stay safe.'],
      ['Yeh mausam thoda hai, shaam se pehle andar aa jaana.', 'This weather is odd — come inside before evening.'],
      ['Tumhare papa office se aa gaye honge, poochh lena.', 'Your father must be back from work — go ask him.'],
      ['Raat ko kahin mat niklna, dar lagta hai mujhe.', 'Do not go out at night — I get worried.'],
      ['Kitna kuch kehna hai tumse, bas shabd nahi milte.', 'There is so much I want to tell you, but I cannot find the words.']
    ]
  },
  papa: {
    name: 'Papa', role: 'Nishan / Nishant ke papa',
    pose: 'watch', activity: 'watch', place: 'ghar',
    lines: [
      ['Beta, bike slow chalao — raasta abhi poori tarah pakka nahi hua.', 'Son, ride slowly — the road is not fully paved yet.'],
      ['Kam se kam din mein ek baar phone kar diya karo.', 'At least call home once a day.'],
      ['Ghar mein sab theek hain, bas tumhari raah dekh rahe hain.', 'Everyone at home is fine — just waiting for you.'],
      ['Naukri ka kya socha? Sab kuch baad mein nahi hota.', 'Have you thought about a job? Not everything can wait.']
    ]
  },
  nishan: {
    name: 'Nishan', role: 'dost / bhai',
    pose: 'idle', activity: 'walk', place: 'raasta',
    lines: [
      ['Maine kuch suna — tumne nahi?', 'I heard something — did you not?'],
      ['Chal, hum dono milke dekhte hain.', 'Come, let us both look together.'],
      ['Mujhe lagta hai koi hume dekh raha hai.', 'I feel someone is watching us.'],
      ['Tum aage badho, main pichhe se aata hoon.', 'You go ahead, I will follow behind.']
    ]
  },
  nishant: {
    name: 'Nishant', role: 'dost / bhai',
    pose: 'idle', activity: 'walk', place: 'raasta',
    lines: [
      ['Mujhe pehle nazar aata hai — tumhe nahi?', 'I see it first — do you not?'],
      ['Ruk ja, kuch hachka gaya.', 'Stop — something moved.'],
      ['Chalte hain, par dhyaan se.', 'Let us go, but carefully.'],
      ['Tumhari baat sach thi, ab mujhe bhi lag raha hai.', 'You were right — now I feel it too.']
    ]
  },
  manish: {
    name: 'Manish', role: 'rider — Nikhil, Suraj aur Abhishek ke saath',
    pose: 'idle2', activity: 'phone', place: 'camp',
    lines: [
      ['Bhai Nikhil kahan hai? Meetup ka time ho gaya hai.', 'Where is Nikhil? It is time for the riders\' meetup.'],
      ['Suraj aur Abhishek bike le kar aa rahe hain, bas thodi der.', 'Suraj and Abhishek are coming on their bikes, just a bit.'],
      ['Riders ka meet hota hai yahan roz shaam ko.', 'The riders meet here every evening.'],
      ['Tum bhi baith lo, chai-sutta chal raha hai.', 'Sit with us — we are having tea and a smoke.'],
      ['Bike ka horn suna? Wo mera hai.', 'Heard that horn? That is my bike.'],
      ['Kal phir yahin milna hai, seedha.', 'Same place tomorrow, straight.'],
      ['Dost log ikatthe ho gaye toh kahaniyan apne aap ban jaati hain.', 'When friends gather, the stories make themselves.']
    ]
  },
  nikhil: {
    name: 'Nikhil', role: 'rider — Manish ka dost',
    pose: 'idle', activity: 'watch', place: 'camp',
    lines: [
      ['Bhai, kaccha raasta thoda tough hai, tyre check kar lena.', 'Brother, the dirt track is rough — check your tyres.'],
      ['Manish kahan hai? Sab yahin the na?', 'Where is Manish? We were all here, were we not?'],
      ['Ride ke baad chai ka swag alag hota hai.', 'Tea tastes different after a ride.']
    ]
  },
  suraj: {
    name: 'Suraj', role: 'rider — Manish ka dost',
    pose: 'idle4', activity: 'drink', place: 'camp',
    lines: [
      ['Thoda paani pee lo, garmi lag rahi hai.', 'Drink some water, it is getting hot.'],
      ['Abhishek abhi aayega, bas phone kar raha tha.', 'Abhishek will come soon, he was just on the phone.'],
      ['Bike dhakel ke yahan laaya tha, ab chai ka time.', 'I pushed the bike here — now it is time for tea.']
    ]
  },
  abhishek: {
    name: 'Abhishek', role: 'rider — Manish ka dost',
    pose: 'idle5', activity: 'walk', place: 'camp',
    lines: [
      ['Bhaiyo, kya plan hai aage ka?', 'Guys, what is the plan next?'],
      ['Main thoda door ghoom ke aata hoon.', 'I will go look around a bit and come back.'],
      ['Yahan signal nahi, message bhi nahi jaata.', 'No signal here — even messages do not go through.']
    ]
  },
  adarsh: {
    name: 'Adarsh', role: 'naukri wala — chai-sutta break par',
    pose: 'sit', activity: 'sit', place: 'camp',
    lines: [
      ['Office ka workload itna hai ki sirf chai-sutta ka time bachtha hai.', 'The office workload leaves time only for tea and a smoke.'],
      ['Thodi der yahin baith kar mind fresh kar raha hoon.', 'Sitting here a while to refresh my mind.'],
      ['Picnic jaisa lag raha hai yahan — kuch kaam ka phal nahi.', 'It feels like a picnic here — nothing productive.'],
      ['Calendar dekhkar dar lagta hai, par chai sab bhool deti hai.', 'The calendar scares me, but tea makes me forget it all.'],
      ['Tum log luck wale ho — din bhar ghoomte ho.', 'You are the lucky ones — roaming all day.']
    ]
  },
  aditya: {
    name: 'Aditya', role: 'pada-likha — baaton se samjhata hai',
    pose: 'idle2', activity: 'watch', place: 'camp',
    lines: [
      ['Dhyan se dekhna — har cheez ka ek karan hota hai.', 'Observe carefully — everything has a reason.'],
      ['Jo dikhta hai wahi sach nahi hota, sochna bhi zaroori hai.', 'What you see is not always the truth — thinking matters too.'],
      ['Tumne kya notice kiya? Batao to main bhi jan sakoon.', 'What did you notice? Tell me so I can know too.'],
      ['Padhai sirf kitabon mein nahi, raaste mein bhi hoti hai.', 'Learning is not only in books — it is on the road too.'],
      ['Compare mat karo, observe karo — farq samajh aayega.', 'Do not compare, observe — you will understand the difference.'],
      ['Sawaal poochna mat bhoolna, jawab khud mil jaate hain kabhi.', 'Do not forget to ask questions — answers sometimes come by themselves.']
    ]
  },
  karan: {
    name: 'Karan', role: 'guitarist — chai-sutta ka shaukeen',
    pose: 'idle3', activity: 'phone', place: 'camp',
    lines: [
      ['Ek guitar chahiye tha — ab bas chai-sutta se kaam chal raha hai.', 'I wanted a guitar — now tea and a smoke will do.'],
      ['Kal stage par gaana tha, string toot gayi.', 'I had a gig tomorrow — a string snapped.'],
      ['Chai ke saath ek sur achha lagta hai, try karo.', 'A tune goes well with tea — try it.'],
      ['Dil ko baat nahi, dhun samajhti hai.', 'The heart understands a melody, not words.'],
      ['Kisi ne kaha tha mere gaane se neend aati hai — maine maan liya.', 'Someone said my singing puts them to sleep — I accepted it.']
    ]
  },
  daksh: {
    name: 'Daksh', role: 'chhote kad ka — har pal ka maza leta hai',
    pose: 'idle3', activity: 'laugh', place: 'camp',
    lines: [
      ['Chhoti buhat hoti hai, par maza bada leta hoon!', 'I am short, but I have a big time!'],
      ['Chai garam hai, sutta bhi hai — bas missing kya hai?', 'Tea is hot, a smoke too — what else is missing?'],
      ['Jeevan chhota hai, hassna mat bhoolna.', 'Life is short — do not forget to laugh.'],
      ['Mujhe dekh kar mat hassna, saath mein hass lo.', 'Do not laugh at me — laugh with me.'],
      ['Is pal ka maza le lo, kal ka kal dekha jayega.', 'Enjoy this moment — tomorrow we will see tomorrow.']
    ]
  },
  harsh: {
    name: 'Harsh', role: 'jiski sab masti karte hain',
    pose: 'idle3', activity: 'laugh', place: 'camp',
    lines: [
      ['Phir se mera mazaak bana raha hai na?', 'You are making fun of me again, aren\'t you?'],
      ['Main bhi hassa leta hoon — farq itna hai ki main khud par bhi hass leta hoon.', 'I laugh too — difference is I can laugh at myself as well.'],
      ['Tum sab milke ek ho gaye ho, main akela nahi ghabrata.', 'You have all ganged up — I am not scared, just outnumbered.'],
      ['Chai meri baari par milegi, yaad rakhna.', 'Tea is on my turn next, remember that.'],
      ['Mazaak karne wale sab kahin chale jaate hain, main yahin reh jata hoon.', 'The jokers all wander off, and I stay right here.']
    ]
  },
  chaiwala: {
    name: 'Chaiwala', role: 'chai ki dukaan',
    pose: 'idle4', activity: 'drink', place: 'dukaan',
    lines: [
      ['Chai garam! Kya chahiye bhaiya?', 'Hot tea! What do you need, brother?'],
      ['Paise baad mein de dena, pehle pee lo.', 'Pay later — drink first.'],
      ['Is chai mein kuch hai — din bhar ka thakaaml hack gayi.', 'This tea has something — your whole day\'s tiredness disappears.'],
      ['Sutta mat bhoolna, chai ke saath poora hota hai.', 'Do not forget a smoke — tea is complete with it.']
    ]
  },
  shopkeeper: {
    name: 'Dukandar', role: 'gaon ka dukandar',
    pose: 'sit', activity: 'sit', place: 'dukaan',
    lines: [
      ['Kya chahiye bhaiya? Sab yahin milta hai.', 'What do you need, brother? Everything is here.'],
      ['Bahut dino se yahi dukaan chalata hoon, sab log jaante hain.', 'I have run this shop for years, everybody knows me.'],
      ['Paise bachana mat, safar mein kaam aate hain.', 'Do not skip saving money — it helps on a journey.'],
      ['Rasta pata hai na? Aage mod par mil jaayega.', 'You know the way, right? You will find it at the turn ahead.']
    ]
  },
  police: {
    name: 'Havaldar', role: 'gaon ka havaldar',
    pose: 'watch', activity: 'watch', place: 'raasta',
    lines: [
      ['Yahan dhire chalao, bachche hain idhar.', 'Go slow here — there are children around.'],
      ['Helmet laga ke rakho, warning hai yehi.', 'Keep your helmet on — consider this a warning.'],
      ['Kahin ja rahe ho? Raat se pehle wapas aa jaana.', 'Going somewhere? Be back before night.'],
      ['Zyada mat ghoomo is paar, yahan kuch nahi hai.', 'Do not roam too far on this side — there is nothing here.']
    ]
  },
  aunty: {
    name: 'Aunty', role: 'pados wali',
    pose: 'sit', activity: 'sit', place: 'ghar',
    lines: [
      ['Beta, khaana khaya? Patla lag raha hai.', 'Son, have you eaten? You look thin.'],
      ['Ghar wale yaad aa rahe hain?', 'Missing home?'],
      ['Shaam ho gayi, ab ghar ka raasta pakad.', 'It is evening — head home now.'],
      ['Kisi se mat ghabrana, sab apne hi hain.', 'Do not be afraid of anyone — they are all our own.']
    ]
  },
  uncle: {
    name: 'Uncle', role: 'gaon ke bade',
    pose: 'sit', activity: 'sit', place: 'ghar',
    lines: [
      ['Aaj din kaise hai?', 'How is your day going?'],
      ['Yahan kuch din se yahi chal raha hai.', 'It has been the same around here for a few days.'],
      ['Bade log bade sawal poochhte hain — tum bhi poochho.', 'Elders ask big questions — you ask too.'],
      ['Rasta seedha hai, bas dhyaan se chalna.', 'The road is straight — just ride carefully.']
    ]
  },
  akash: {
    name: 'Aakash', role: 'dost · kaam dhaam',
    pose: 'idle', activity: 'watch', place: 'gaon',
    lines: [
      ['Bhai, kahaan chal diye the kal?', 'Bro, where did you go yesterday?'],
      ['Subah se bike garam karke baitha hoon.', 'I have been warming up the bike since morning.'],
      ['Chai pi le, thoda ruk ja.', 'Have some tea, stay a while.'],
      ['Mausam ajeeb lag raha hai aaj.', 'The weather feels strange today.']
    ]
  },
  sagar: {
    name: 'Sagar', role: 'dost · daukaan ke paas',
    pose: 'idle2', activity: 'phone', place: 'gaon',
    lines: [
      ['Bhaiya, kuch le na — free mein nahi milta.', 'Bro, buy something — nothing is free.'],
      ['Kal raat kya hua tha, suna?', 'Did you hear what happened last night?'],
      ['Mobile charge kar lo, raat mein ilaaj nahi milta.', 'Charge your phone — no help at night.'],
      ['Seedha ghar ja, der ho rahi hai.', 'Go straight home, it is getting late.']
    ]
  },
  meena: {
    name: 'Meena Aunty', role: 'pados wali · bachchon ke saath',
    pose: 'sit', activity: 'sit', place: 'ghar',
    lines: [
      ['Beta, bachche bahar khel rahe hain, dhyaan rakho.', 'Son, the kids are playing outside — keep an eye on them.'],
      ['Chai banayi hai, pee lo.', 'I made tea, have some.'],
      ['Priya! Rahul! Ghar ke paas rehna.', 'Priya! Rahul! Stay near the house.'],
      ['Raat ho gayi, ab kahin mat jaana.', 'Night has fallen — do not go anywhere now.']
    ]
  },
  ramesh: {
    name: 'Ramesh Uncle', role: 'gaon ke bade · kisan',
    pose: 'sit', activity: 'sit', place: 'gaon',
    lines: [
      ['Khet ka kaam karke ab bairtha hoon.', 'I am resting after working in the fields.'],
      ['Tum log shaam se pehle ghar aa jaana.', 'You lot be home before evening.'],
      ['Barsaad mein kachcha raasta phisalata hai.', 'The dirt track gets slippery in the rain.'],
      ['Kisi ajnabi se baat mat karna.', 'Do not talk to strangers.']
    ]
  },
  suresh: {
    name: 'Suresh Uncle', role: 'gaon ke bade · dukaandaar',
    pose: 'watch', activity: 'watch', place: 'gaon',
    lines: [
      ['Dukaan subah kholte hain, shaam band.', 'The shop opens in the morning, closes at evening.'],
      ['Plan bana liya? Aage ka raasta poochh lo.', 'Made a plan? Ask about the road ahead.'],
      ['Mobile network yahin tak hai.', 'The mobile network ends here.'],
      ['Jo chahiye, abhi le lo.', 'Take what you need now.']
    ]
  },
  priya: {
    name: 'Priya', role: 'Meena Aunty ki beti',
    pose: 'idle3', activity: 'laugh', place: 'ghar',
    lines: [
      ['Bhaiya, khelne chaloge?', 'Bro, will you come play?'],
      ['Mummy ne kaha bahar mat jaana.', 'Mommy said not to go outside.'],
      ['Mere paas naye khilone hain!', 'I have new toys!'],
      ['Tumhari bike kitni tez hai?', 'How fast is your bike?']
    ]
  },
  rahul: {
    name: 'Rahul', role: 'Meena Aunty ka beta',
    pose: 'idle3', activity: 'laugh', place: 'ghar',
    lines: [
      ['Bhaiya, cycle chalao na!', 'Bro, let me ride the cycle!'],
      ['Main bada hokar bike chalaaunga.', 'When I grow up I will ride a bike.'],
      ['Chocolate do na, bas ek!', 'Give me a chocolate, just one!'],
      ['Aaj school nahi tha.', 'No school today.']
    ]
  },
  kid: {
    name: 'Bachcha', role: 'gaon ka bachcha',
    pose: 'idle3', activity: 'laugh', place: 'ghar',
    lines: [
      ['Bhaiya, bike chalana sikhana na!', 'Brother, teach me to ride the bike!'],
      ['Main bhi bada hokar yahi chalaaunga!', 'When I grow up I will ride one too!'],
      ['Aaj school nahi tha, yahin khel raha hoon.', 'No school today, so I am just playing here.'],
      ['Tumhare paas mobile hai? Chal dikhao na.', 'Do you have a phone? Come on, show me.']
    ]
  }
}

// Role keys kept for dialogue/animation tuning only. Every character uses the
// same UV-textured male Mixamo body, so there is no female clip or model.
export const FEMALE_KEYS = new Set(['mummy', 'mother', 'daughter', 'aunty', 'sister'])

export function castTopics(key) {
  return (CAST[key] && CAST[key].lines) || null
}
export function castName(key) {
  return (CAST[key] && CAST[key].name) || null
}
