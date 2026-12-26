/* =========================================================
   Słownik komplementów — angielski (UK i US)
   Budowa i klucze jak w compliments.js: general, byActivity (tpl), byCategory (typ.kategoria).
   Idiom za idiom, nie słowo w słowo; liczba pozycji nie musi być równa polskiej.
   ========================================================= */
const COMPLIMENTS_EN = {
  general: [
    ['😍', 'Helloooo! Being with you is bloody brilliant'],
    ['🌟', 'You’re awesome, don’t you forget it!'],
    ['🤗', 'Thank you for being here'],
    ['🙏', 'Thanks for tapping around in here, I appreciate it!'],
    ['🪣', 'Sending you a bucketful of good energy'],
    ['🔥', 'Your vibe is on fire today, my friend'],
    ['🌈', 'You do more than you think'],
    ['😎', 'You’re in a class of your own'],
    ['💖', 'The world’s better with you in it'],
    ['🍀', 'You’ve got a good heart, and the world will notice'],
    ['☀️', 'You brighten up any day'],
    ['💪', 'You’re doing great, seriously'],
    ['🦄', 'There’s nobody else quite like you'],
    ['🎉', 'Everything’s more fun with you'],
    ['🌻', 'You’ve got a lovely smile, hee hee'],
    ['🧠', 'You’ve got a good head on your shoulders'],
    ['🫶', 'You matter'],
    ['✨', 'You sparkle, even when you can’t see it'],
    ['🐱', 'You’re sweeter than a kitten'],
    ['🏆', 'You win a medal for being you'],
  ],

  /* ---------- do czynności z podstawowej listy ---------- */
  byActivity: {
    // ➖ Wypłaty
    spotkanie: [
      ['💪', 'Going out and seeing people is proper work. Nice one.'],
      ['🥰', 'People are lucky they get to spend time with you.'],
      ['🛋️', 'Socialising: done. Now you’re owed some time to yourself.'],
    ],
    telefon: [
      ['📞', 'A phone call is no small thing. I see that effort!'],
      ['🦁', 'Picking up or dialling is a small act of courage. Respect.'],
      ['📵', 'Call over. The phone can go face down now.'],
    ],
    'spotkanie-praca': [
      ['🎥', 'Another meeting behind you. The camera can rest now, and so can you.'],
      ['🧠', 'Listening, thinking and talking, all at once. You’re nailing it.'],
      ['🗣️', 'Your voice in that meeting counts. Thank you!'],
    ],
    maskowanie: [
      ['🎭', 'Pretending everything’s fine costs a lot. That effort is real.'],
      ['🤍', 'You can take the mask off here. Nobody’s judging.'],
      ['✨', 'Be yourself, even if your masking is bloody impressive!'],
    ],
    zakupy: [
      ['🏆', 'A supermarket is a festival of sensory overload. Making it through is a feat, congrats!'],
      ['🛒', 'Shopping: basket full, nerves mostly intact. Bravo.'],
      ['😮‍💨', 'Shopping done. The worst is behind you.'],
    ],
    dojazd: [
      ['🚋', 'Crowds, noise, changes, and you still get there.'],
      ['🚏', 'Every stop you get through is a small win. Thank you!'],
      ['🎧', 'Journey done. You’ve earned some quiet.'],
    ],
    bodzce: [
      ['🤫', 'Your senses worked hard today. They deserve some silence.'],
      ['🔊', 'Putting up with noise like that is a lot. You’re awesome!'],
      ['📝', 'Finding noise exhausting isn’t being dramatic. It’s a real cost, and it’s good that you log it.'],
    ],
    biuro: [
      ['🎮', 'Open plan is hard mode, and you’re playing like a pro!'],
      ['🎒', 'A day at the office, done. Congrats and hugs!'],
      ['🦸', 'Focusing in all that office buzz is a real superpower. Bravo!'],
    ],
    'zmiana-planow': [
      ['🧱', 'The plan fell apart and you’re still standing. Respect.'],
      ['👀', 'A change of plans can sting, but we’ve got this! Thanks for rolling with it.'],
      ['🤸', 'Flexibility has a price. You paid a lot today, but the rewards will come too!'],
    ],
    konflikt: [
      ['🦁', 'Difficult conversations take courage. You’ve got it. Thank you!'],
      ['💪', 'Talking about hard things is a sign of strength, not weakness. Respect, my friend!'],
      ['🫂', 'After a talk like that you’re allowed to rest. In fact, you should. You’re awesome!'],
    ],
    urzad: [
      ['🥇', 'Bureaucracy 0 : You 1. We’re winning, thanks to you!'],
      ['🥾', 'Paperwork is a swamp, and yet you wade right through it. You’re awesome!'],
      ['📄', 'Every form sorted is one less thing on your mind. Big hugs!'],
    ],
    sprzatanie: [
      ['🧹', 'Tidy corner, tidier mind. Congratulations!'],
      ['✨', 'Even a tiny bit of cleaning counts. Bravo!'],
      ['✅', 'Chores done, the rest can wait. I’m glad you’re looking after yourself.'],
    ],
    'slaby-sen': [
      ['🌙', 'A bad night isn’t your fault. Go easy on yourself today. Hugs from the unicorn!'],
      ['🌱', 'You’re here despite the lack of sleep. That counts, and I appreciate it!'],
      ['🐢', 'Less is enough today. Really. You’re awesome!'],
    ],

    // ➕ Wpłaty
    zainteresowanie: [
      ['⛽', 'Your passions are your fuel. Fill up the tank.'],
      ['📈', 'Doing what you love is an investment. Great work!'],
      ['🤩', 'Your enthusiasm is beautiful. Wonderful!'],
    ],
    spacer: [
      ['🍃', 'Fresh air and you: a great duo.'],
      ['🌳', 'Trees don’t judge. Trees love you.'],
      ['👣', 'Every step outside is a step closer to yourself.'],
    ],
    cisza: [
      ['🔋', 'Quiet is how you recharge. Quiet is love.'],
      ['🦉', 'You know how to give your senses a break. That’s wise.'],
      ['🌑', 'Dark room, calm mind. Good choice.'],
    ],
    muzyka: [
      ['🎶', 'Your music, your rules. Let’s dance!'],
      ['⏸️', 'Headphones on, world on pause. Well earned.'],
      ['🎯', 'The music’s playing and you’re awesome!'],
    ],
    drzemka: [
      ['🔧', 'A nap isn’t weakness, it’s scheduled maintenance.'],
      ['🦸', 'Listening to your body is a superpower. Amazing!'],
      ['😴', 'A quick reset, a big difference. Good call.'],
    ],
    zwierze: [
      ['🐾', 'Animals know a good person when they meet one.'],
      ['🐱', 'Purring and tail-wagging are pure deposits, no fees.'],
      ['🐶', 'You’ve got the best company today: the furry kind!'],
    ],
    'serial-gra': [
      ['📺', 'An episode or a round just for you. You deserve it.'],
      ['🛋️', 'Rest doesn’t have to be productive. Enjoy!'],
      ['🎮', 'I like watching things with you. You’re awesome!'],
    ],
    'czas-sam': [
      ['🗓️', 'No plan is also a plan, and a very good one.'],
      ['💎', 'You know how to enjoy your own company. That’s a rare skill. Congratulations!'],
      ['☁️', 'You don’t have to do anything. That’s the whole point. You’re awesome!'],
    ],
    'dobry-sen': [
      ['🚀', 'Well-rested you is dynamite. Though I love every version!'],
      ['🌟', 'A good night is the best deposit there is. Congratulations.'],
      ['🙏', 'Your body says thanks for the rest. And I bow to you too!'],
    ],
    ruch: [
      ['🏃', 'You got moving and beat the sofa. Respect.'],
      ['🚴', 'Every bit of movement counts, and it’s fun. Thank you!'],
      ['💚', 'Your body thanks you. So does your head. And I bow to you!'],
    ],
  },

  /* ---------- do własnych czynności (typ.kategoria) ---------- */
  byCategory: {
    // ➖ Wypłaty
    'w.spol': [
      ['🤝', 'People cost energy, and you invest it bravely. Respect.'],
      ['🫶', 'You look after your relationships even when it’s tiring. That’s beautiful, and I appreciate it!'],
      ['🔕', 'People are cool, but now it’s time just for you. You’re awesome!'],
    ],
    'w.sens': [
      ['🌊', 'Your senses took a beating today. They deserve some peace. Hugs.'],
      ['🛡️', 'Surviving that much sensory input is no small thing. Snuggles and cuddles!'],
      ['🎧', 'The overload’s behind you. Time for silence and a soft blanket. Hugs and kisses.'],
    ],
    'w.pozn': [
      ['🧠', 'Your brain worked hard today. Good job.'],
      ['🧩', 'Sorting that out took real focus. You did it.'],
      ['☕', 'Good job. Have something warm to drink and take a breather.'],
    ],
    'w.fiz': [
      ['💪', 'Your body put in a shift today. I appreciate it!'],
      ['🛁', 'Being tired after an effort is fine. Congrats on what you did!'],
      ['🌱', 'Done. The rest of the day can be gentler. Let’s go!'],
    ],
    'w.emoc': [
      ['💗', 'Difficult emotions are heavy. It’s good that you notice them. You’re awesome!'],
      ['🫂', 'Getting through that is a lot. Giving you the biggest hug I can!'],
      ['🌦️', 'After the storm comes the calm. Sending good energy!'],
    ],

    // ➕ Wpłaty
    'd.spol': [
      ['🌿', 'Good times, battery topped up. Keep it up.'],
      ['💞', 'You know how to choose what’s good for you. That’s wise.'],
      ['😊', 'You deserved that. I’m happy for you, congrats!'],
    ],
    'd.sens': [
      ['🕯️', 'You’re giving your senses some comfort. Great choice.'],
      ['🎶', 'You know what your senses need. Bravo.'],
      ['😌', 'A sensory reset is the best investment. Love it!'],
    ],
    'd.pozn': [
      ['✨', 'You’re doing something you enjoy. Keep it up!'],
      ['🤩', 'Your curiosity about the world is beautiful. I adore it!'],
      ['🔋', 'Your head recharges when you do your own thing. You’re awesome!'],
    ],
    'd.fiz': [
      ['💚', 'Your body thanks you for the care. I’m blowing you a kiss!'],
      ['🌞', 'Looking after your body is looking after yourself. Bravo.'],
      ['🔋', 'Battery charging. Good call!'],
    ],
    'd.emoc': [
      ['💖', 'You’re doing something good for your heart. I love it!'],
      ['🌈', 'You’re taking care of yourself, and it shows. Thank you!'],
      ['🤗', 'Moments like this matter. I’m glad you make room for them. Thank you!'],
    ],
  },

  /* ---------- wersja amerykańska: tekst brytyjski → amerykański (tylko różnice) ---------- */
  us: {
    'Socialising: done. Now you’re owed some time to yourself.': 'Socializing: done. Now you’re owed some time to yourself.',
    'Helloooo! Being with you is bloody brilliant': 'Helloooo! Being with you is freaking awesome',
    'Going out and seeing people is proper work. Nice one.': 'Going out and seeing people is real work. Nice job.',
    'Be yourself, even if your masking is bloody impressive!': 'Be yourself, even if your masking is damn impressive!',
    'You got moving and beat the sofa. Respect.': 'You got moving and beat the couch. Respect.',
    'Crowds, noise, changes, and you still get there.': 'Crowds, noise, transfers, and you still get there.',
    'Journey done. You’ve earned some quiet.': 'Commute done. You’ve earned some quiet.',
    'Shopping: basket full, nerves mostly intact. Bravo.': 'Groceries: cart full, nerves mostly intact. Bravo.',
    'Shopping done. The worst is behind you.': 'Groceries done. The worst is behind you.',
    'Your body put in a shift today. I appreciate it!': 'Your body worked hard today. I appreciate it!',
  },
};
