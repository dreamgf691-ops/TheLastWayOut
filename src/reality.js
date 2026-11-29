// "Asli Sach" — the reality report. Each card: what you saw -> what is actually going on.
// type: sci (science), myth (folk belief vs fact), unk (honestly unexplained), tip (real-life safety)
export const REALITY = [
    { id: 'loop', type: 'sci', title: 'Hum gol-gol ghoom rahe the', title_en: 'Walking in circles',
        saw: 'Same split tree, again and again.',
        hi: 'Jab aasmaan, sooraj ya door ka koi landmark nahi dikhta, insaan seedha chal hi nahi paata. Germany ke Max Planck institute (Souman et al., 2009) mein logon ko jungle aur registan mein chalaya gaya: badal chhaye the toh sab ne bar-bar gol chakkar kaate, aur kayi ne 20 min mein hi apne hi nishaan paar kar liye. Dono pairon ki length aur taakat mein tiny difference kuch nahi karta — asli wajah hai "drift" jo jama hota jata hai.',
        en: 'Without a sun, sky or distant landmark, humans cannot walk straight. In the 2009 Max Planck study, walkers in forest and desert with no sun veered in loops, often crossing their own tracks. It is accumulating error in our sense of direction, not a curse.' },
    { id: 'bamboo', type: 'sci', title: 'Baans se aati "awaaz"', title_en: 'Wind in bamboo',
        saw: 'Bamboo groaning, whistling, almost saying your name.',
        hi: 'Baans khokhla hota hai aur hawa uske chhedon aur gaanthon par se guzarti hai toh seeti, kar-kar aur kharaash ki awaaz banti hai — bilkul bansuri ki tarah. Gile baans aapas mein ragadte hain toh karaah jaisi awaaz aati hai. Hamara dimaag lagataar insaani awaaz dhoondta hai (auditory pareidolia) isliye naam sunai dene lagta hai.',
        en: 'Bamboo is hollow. Wind across its hollows and nodes whistles like a flute, and wet stems rub with a groan. Our brain is tuned to hear voices in noise (auditory pareidolia), so a whistle becomes a name.' },
    { id: 'parent', type: 'sci', title: 'Maa-Papa jaisi awaaz', title_en: 'The familiar calling voice',
        saw: 'A parent-like voice calling from outside.',
        hi: 'Jab dimaag darr ya thakaan mein hota hai toh woh sabse zyada jaani-pehchaani awaaz ko "expect" karta hai. Baarish aur ped awaaz ke toot-phoot karte hain, direction samajh nahi aati. Door se aati kisi insaan ya jaanwar (jaise saras, siyaar, ullu, ya door ka koi aadmi) ki awaaz ko dimaag khud "Maa ki awaaz" bana deta hai. Isko "top-down perception" kehte hain.',
        en: 'A tired, frightened brain predicts the voice it most wants to hear. Rain and trees scramble direction and detail, so a distant animal or person can be "completed" into a parent. This is top-down perception.' },
    { id: 'payal', type: 'sci', title: 'Payal ki chhan-chhan', title_en: 'The anklet sound',
        saw: 'A faint ringing like a payal from the dark.',
        hi: 'Jungle mein payal jaisi awaaz ke asli sources hain: sookhi phaliyon wale ped (siris/Albizia lebbeck — inki phaliyan hawa mein khadakti hain), gile paudhon par girti boondein, mudhi hui dhaatu ya cycle ki chain, jhingur aur kuch kirton ki lagataar chhan-chhan. Awaaz chhoti, tez aur dohraayi hui ho toh payal jaisi lagti hai.',
        en: 'Real sources: dry siris pods (Albizia lebbeck) rattle in wind, droplets on metal or leaves, loose chain or tin, some insect calls. Short, repeating, bright sounds are heard as anklets.' },
    { id: 'steps', type: 'sci', title: 'Peeche-peeche kadmon ki awaaz', title_en: 'Footsteps that outlast yours',
        saw: 'Steps that continued after you stopped.',
        hi: 'Sookhe patte, girti boondein, jhaadiyon mein chuhe/nevle/gilehri aur ped ki daaliyon ke gile-chatakne ki awaaz kadmon jaisi lagti hai. Echo aur baarish se gintee badalti rehti hai — kabhi 4 kadam, kabhi 6. Aur dimaag ek rhythm milte hi use "kisi ke chalne" mein badal deta hai.',
        en: 'Falling drops, dry leaves, small animals and creaking wood make step-like sounds. Echo and rain change the count. The brain turns any rhythm into someone walking.' },
    { id: 'puff', type: 'sci', title: 'Kaan ke paas phoonk', title_en: 'Cold puff near the ear',
        saw: 'A sudden breath of air at your ear.',
        hi: 'Ped-baans ke beech se hawa tez jhonke mein nikalti hai (venturi/gust effect), aur geele kapde-baalon mein thandak aur zyada mehsoos hoti hai. Kaan ke paas ki skin bahut sensitive hoti hai isliye ek jhonka "phoonk" jaisa lagta hai.',
        en: 'Wind funnelled through gaps in trees arrives as a sharp gust, and wet hair and skin make it feel colder. The skin near the ear is very sensitive, so a gust feels like a breath.' },
    { id: 'shadow', type: 'sci', title: 'Roshni ke saamne se gujra saaya', title_en: 'The shadow that crossed',
        saw: 'A shape crossing the torch beam.',
        hi: 'Hilti daaliyon par torch ki roshni daalne se saaye ki tezi se badalti hui lambi aakritiyan banti hain. Raat mein aankhon ke kone (peripheral vision) mein motion bahut sensitive hota hai par detail kam — isliye hum "kuch tha" mehsoos karte hain, par dekh nahi paate. Thakaan mein hypnagogic images aur micro-sleep bhi aise saaye dikha dete hain.',
        en: 'A moving torch on swaying branches throws fast, long shadows. Peripheral vision at night detects motion but not detail, so you sense "something" without seeing it. Fatigue adds hypnagogic images and micro-sleeps.' },
    { id: 'man', type: 'sci', title: 'Jungle mein jaata aadmi', title_en: 'The man walking away',
        saw: 'A silhouette walking deeper into the forest in the storm.',
        hi: 'Barish, andhera aur baans ke tane milkar lambi, sidhi aakritiyan banate hain. Aankhein chalte-hile ped ya jaanwar ko insaan ki shape mein badal deti hain (pareidolia). Ek aur sach: jungle mein raat ko lakadhare, shikari aur gaon ke log bhi ho sakte hain — isliye "andar mat jao" wali soch sahi thi.',
        en: 'Rain, dark and bamboo stems build tall upright shapes. Eyes turn swaying trees or animals into people (pareidolia). Real people (woodcutters, poachers, villagers) can also be out at night — staying put was the right call.' },
    { id: 'light', type: 'sci', title: 'Door ki titmatati roshni', title_en: 'The far light',
        saw: 'A flickering light that moved when you moved.',
        hi: 'Autokinetic effect: andhere mein ek akeli roshni ko ghoorne par woh hilti-ghoomti lagti hai, aur doori ka andaza galat ho jata hai. Patton ke beech se aati roshni "flicker" karti hai. Isliye "ulta chalo toh bhi wahi roshni" lagna normal hai — hum gol ghoom ke wahin pahunch gaye the.',
        en: 'The autokinetic effect: a single light in the dark seems to drift, and distance is misjudged. Leaves blocking it make it flicker. Walking "the opposite way" and seeing it again is exactly what circling does.' },
    { id: 'again', type: 'sci', title: 'Ulta chalke bhi wahi jagah', title_en: 'The opposite direction',
        saw: 'The same village again.',
        hi: 'Do log jab ek doosre ko "yaqeen" dilate hain toh sach lagne lagta hai (shared belief). Aur andhere mein bina compass ke "ulta" ka matlab koi nahi — drift wapas wahin la sakta hai. Gaon ki roshni pahaadi ya ped ke peeche se door se baar-baar dikh sakti hai.',
        en: 'Without a compass, "opposite" means nothing in the dark; drift can bring you back. Two people confirming each other\'s belief feels like proof.' },
    { id: 'village', type: 'unk', title: 'Wo gaon... jo tha hi nahi', title_en: 'The village that was not there',
        saw: 'Houses, lantern light, an uncle, a daughter.',
        hi: 'Asli sach: thaka, bhookha, thande aur ghabraaye hue dimaag mein vivid hallucination aur "dream-like state" bahut common hain — shipwreck, pahaad aur registan mein phanse logon ki kahaniyaan isi pattern ki hain (jaise "Third Man factor"). Par yeh puri tarah ek jawab nahi hai — kuch sawaal kholkar hi chhodne padte hain. Hum is par bahut yaqeen se nahi kehte.',
        en: 'Exhaustion, hunger, cold and fear can produce vivid, dream-like hallucinations (compare the "Third Man factor" reported by survivors). But this does not fully close the question — and this report does not claim that it does.' },
    { id: 'eyes', type: 'sci', title: 'Khidki mein safed aankhein', title_en: 'White eyes in the windows',
        saw: 'Two pale ovals in a dark gap.',
        hi: 'Tapetum lucidum: billi, kutte, gaay, bakri, ullu — kayi janwaron ki aankhein roshni ko wapas chamkaati hain. Do pale gaps, toote hue shutter ke beech se aati chaandni ya geele patte bhi do "aankhein" jaise dikhte hain. Chehra pehchanne wala dimaag do chhote gol nishaan dekhte hi "chehra" bana deta hai (face pareidolia).',
        en: 'Many animals have a tapetum lucidum that reflects light back as eyeshine. Two pale gaps in a shutter or wet leaves also work. The brain treats any two small ovals as a face.' },
    { id: 'microsleep', type: 'sci', title: 'Samay ka gap, yaadasht ka gap', title_en: 'Missing time & memory',
        saw: 'The night felt like it jumped.',
        hi: 'Neend ki kami, thandak aur dehydration se micro-sleep (kuch second ki neend) aati hai jise dimaag samajh nahi pata. Dar ke time yaadein theek se store nahi hoti (stress hormone cortisol). Isliye "kya piya tha, kaisa swaad tha" jaisi cheezein dhundli rehti hain.',
        en: 'Sleep loss, cold and dehydration cause microsleeps the brain never registers. Under stress, memory encoding is patchy. Details like taste are often the first to go.' },
    { id: 'laugh', type: 'sci', title: 'Hasi jo khatam hi nahi hui', title_en: 'The laugh that was too long',
        saw: 'The uncle\'s laugh, then silence.',
        hi: 'Nervous / social laugh ko "genuine" laugh se alag sunna mushkil hota hai, aur dar mein hum har chhoti baat ko bhaari maan lete hain. Kabhi-kabhi lamba hansna, achaanak ruk jana, bas ek vyakti ke andaaz ka hissa hota hai. Dimaag ne ise "khatre ka sanket" bana diya.',
        en: 'Nervous laughter can be long and stop abruptly. Fear makes the mind read every ambiguous cue as a threat signal.' },
    { id: 'samadhi', type: 'unk', title: 'Samadhi par chot karta aadmi', title_en: 'The figure at the samadhi',
        saw: 'Someone striking the same stone over and over.',
        hi: 'Ek hi awaaz dohrana: tooti daali jo hawa mein ek hi jagah takrati hai, ya door koi mazdoor/koi jaanwar. Thake dimaag ko lagataar repeating motion "hamesha ek hi kaam" lagta hai. Par kya tha — pakka nahi pata. Kuch cheezein bina jawab ke bhi rehti hain.',
        en: 'A loose branch knocking in the wind, a distant labourer, an animal... the mind reads a repeating motion as "the same act forever". What it actually was is not certain.' },
    { id: 'tall', type: 'sci', title: 'Bahut lamba, patla, safed aankhon wala', title_en: 'The tall thin figure',
        saw: 'Unnaturally tall, white eyes, black face, a pickaxe with cement.',
        hi: 'Jhuka hua ped + kisi insaan ki chhaya + torch ka angle = unnaturally lamba shape. Safed aankhein reflective gaps ya chamakti cheez ho sakti hain. Tabhi dimaag ne ise gaon ki khidki ki aankhon se jod diya — jodna hi dimaag ka kaam hai, isse sach nahi ban jaata. Aur saath hi: dehydration, bukhar aur pet khaali hona bhi bhram ko tez karta hai.',
        en: 'A bent tree + a human silhouette + the torch angle can produce an impossibly tall shape; white "eyes" can be reflections. The mind linked it to the village windows. Linking is what brains do; it is not proof. Fever and hunger sharpen this.' },
    { id: 'peepal', type: 'myth', title: 'Peepal / bargad ke neeche raat ko mat raho — "bhoot"', title_en: 'Banyan & peepal at night',
        saw: 'You rested at a huge peepal tree.',
        hi: 'Lok-maanyata: bargad/peepal par bhoot rehte hain. Aksar kaha jaata hai: "raat ko ye ped CO₂ chhodte hain isliye na soyein". Sach: har paudha raat ko saans (respiration) leta hai aur thodi CO₂ chhodta hai, par khule mein hawa itni hai ki yeh bahut hi kam — insaan ki apni saans se bhi kam asar. Aur "peepal raat ko oxygen deta hai" bhi galat hai — peepal (C3 paudha) raat ko photosynthesis nahi karta. Asli khatre: kharab keede/saanp, giri daaliyan, bijli girna (lamba ped), aur andhera. Chhaya mein thandak hone se log wahan baithte the — bhoot-kahaaniyan baad mein judi.',
        en: 'Myth: ghosts live in banyan/peepal; popular version: "they release CO₂ at night". Fact: all plants respire at night, but outdoors the amount is negligible — less than your own breathing. And "peepal gives oxygen at night" is also false (it is a C3 plant, no photosynthesis in the dark). Real risks: snakes, falling branches, lightning, darkness.' },
    { id: 'storm', type: 'tip', title: 'Toofan mein kahan rukein', title_en: 'Storm safety',
        saw: 'You sheltered in bamboo during lightning.',
        hi: 'Lamba akela ped, khula maidan, paani ke paas — khatarnaak. Neeche jhukkar, pairon ko saath rakh kar, khule se door, neeche zameen par baithna behtar hai. Baans ka jhund ped se behtar zaroor hai par pakka surakshit nahi. Pakke makaan ya gaadi (band body wali) sabse surakshit.',
        en: 'Tall isolated trees, open ground and water are the worst places. Crouch low, feet together, away from open areas. Bamboo is better than a lone tree, not safe. A proper building or hard-top vehicle is best.' },
    { id: 'animals', type: 'tip', title: 'Raat ke jungle ki asli awaazein', title_en: 'Real night animals',
        saw: 'Dog barks, rustling, a snake shape.',
        hi: 'Siyar (jackal), ullu, nightjar (chuk-chuk), mor, jhingur, mendhak aur kutte jungle ke kinare par rehte hain. Saanp barish mein ooncha, sookhi jagah dhoondte hain. Jhaadiyon mein haath na daalein; pair rakhne se pehle zameen ko roshni se dekhein; mote jute ya shoes pehnein.',
        en: 'Jackals, owls, nightjars, peafowl, crickets, frogs and stray dogs live at forest edges. Snakes seek high dry ground in rain. Light the ground before stepping; never put hands in bushes.' },
    { id: 'lost', type: 'tip', title: 'Raasta bhatak jao toh kya karein (STOP)', title_en: 'If you are lost (STOP)',
        saw: 'The whole night.',
        hi: 'S-Stop (ruk jao), T-Think (sochon), O-Observe (aas-paas dekho), P-Plan (yojana). Ghoom-ghoom kar thako mat. Apni location ghar par pehle hi bata kar jao. Phone ka battery bachao (airplane mode). Ooncha ilaaka ya sadak ki dhwani dhundo. Emergency: India mein 112. Subah ka intezaar karna aksar sabse surakshit hota hai.',
        en: 'S-Stop, T-Think, O-Observe, P-Plan. Do not exhaust yourself walking. Tell someone your route before leaving. Save phone battery. In India dial 112. Waiting for daylight is usually safest.' },
    { id: 'drink', type: 'unk', title: 'Laal sharbat', title_en: 'The red drink',
        saw: 'A glass of red sharbat.',
        hi: 'Is sawaal ka jawab yeh report nahi deti. Humein pata nahi woh kya tha. Aur isi liye yeh abhi bhi yahan hai.',
        en: 'This report does not answer that. We do not know what it was — which is why it is still here.' }
];
const byId = Object.fromEntries(REALITY.map(r => [r.id, r]));
const KEY = 'tlwo_reality_v1';
export function getUnlocked() {
    try {
        const v = JSON.parse(localStorage.getItem(KEY) || '[]');
        return Array.isArray(v) ? v.filter((x) => typeof x === 'string') : [];
    }
    catch {
        return [];
    }
}
export function unlock(id) {
    if (!byId[id])
        return false;
    const u = getUnlocked();
    if (u.includes(id))
        return false;
    u.push(id);
    try {
        localStorage.setItem(KEY, JSON.stringify(u));
    }
    catch { /* storage unavailable */ }
    return true;
}
