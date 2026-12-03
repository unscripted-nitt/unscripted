// Unscripted Arena: everything the games say and show, bundled with the app
// so nothing has to be downloaded to play.
(function () {
  'use strict';
  const A = (window.UXA = window.UXA || {});

  /* ───────────────────────── skills (mapped to the club's evaluation) ───────────────────────── */
  A.SKILLS = {
    fluency: { name: 'Fluency', club: 'Fluency', color: '#F97316', tip: 'Replace "um" with a silent breath. Silence sounds confident; fillers sound unsure.' },
    pace: { name: 'Pace', club: 'Pace & Pauses', color: '#22C55E', tip: 'Aim for about 130–160 words a minute, and slow down for the lines that matter.' },
    pauses: { name: 'Pauses', club: 'Pace & Pauses', color: '#A78BFA', tip: 'Pause for a full second before and after your key line. Let it land.' },
    variety: { name: 'Vocal variety', club: 'Expression & Gestures', color: '#38BDF8', tip: 'Lift your pitch for questions and excitement; drop it to sound certain.' },
    projection: { name: 'Projection', club: 'Clarity of Speech', color: '#FACC15', tip: 'Speak to the back row. Breathe from your belly and open your mouth wider.' },
    presence: { name: 'Presence', club: 'X-Factor', color: '#F472B6', tip: 'Look at your audience, smile when it fits, and own the silence.' },
    vocabulary: { name: 'Vocabulary', club: 'Content & Creativity', color: '#EAB308', tip: 'One precise word beats three vague ones. Collect words you will actually use.' },
    impromptu: { name: 'Impromptu', club: 'Organization', color: '#EF4444', tip: 'Use a simple shape: point, reason, example, point again.' },
  };

  /* ───────────────────────── levels ───────────────────────── */
  A.TITLES = [
    [1, 'Back-Bencher'], [3, 'Hand-Raiser'], [5, 'Open Mic'], [8, 'Crowd Warmer'], [11, 'Spotlight Seeker'],
    [14, 'Stage Regular'], [18, 'Room Commander'], [22, 'Showstopper'], [26, 'Keynote'], [30, 'Stage Legend'],
  ];
  A.xpForLevel = (lvl) => 80 + (lvl - 1) * 35; // XP needed to go from lvl to lvl+1
  A.levelFromXp = (xp) => {
    let lvl = 1, need = A.xpForLevel(1), left = xp;
    while (left >= need && lvl < 60) { left -= need; lvl++; need = A.xpForLevel(lvl); }
    return { level: lvl, into: left, need };
  };
  A.titleFor = (lvl) => { let t = A.TITLES[0][1]; A.TITLES.forEach(([l, n]) => { if (lvl >= l) t = n; }); return t; };

  /* ───────────────────────── impromptu topics ───────────────────────── */
  A.TOPICS = [
    // campus
    'The best place on campus to think', 'If our hostel had a mascot, what would it be?', 'The most underrated food at the mess',
    'A rule every college should have', 'What first-years should know on day one', 'The perfect weekend on campus',
    'Should attendance be optional?', 'The class that changed how you think', 'Your dream club event',
    'What makes a great senior?', 'Group projects: blessing or curse?', 'The ideal exam timetable',
    // hypotheticals
    'You can add one hour to every day. What do you do with it?', 'You wake up as the principal for a day', 'You can master any skill overnight',
    'You get a free ticket to anywhere tomorrow', 'You can talk to one animal species', 'You must teach a class on anything',
    'You can delete one invention', 'You can live in any decade', 'You win a lifetime supply of one thing',
    'You can have dinner with your future self', 'You are put in charge of the city for a week', 'You can make one law',
    // opinions
    'Is it better to be early or exactly on time?', 'Are reviews more useful than recommendations?', 'Cats or dogs, and why?',
    'Should homework be banned?', 'Is it okay to be bored?', 'Paper books or e-books?',
    'Is social media making us closer or lonelier?', 'Should everyone learn to cook?', 'Mountains or beaches?',
    'Is failure the best teacher?', 'Are hobbies better when they make money?', 'Should we learn more than one language?',
    // stories
    'A time you got completely lost', 'The best advice you ever ignored', 'Your most embarrassing moment that turned out fine',
    'A teacher you will never forget', 'The first time you spoke in front of people', 'A small win that felt huge',
    'A tradition in your family', 'The hardest goodbye', 'A day that did not go to plan',
    'Something you changed your mind about', 'A song that takes you back', 'A meal you will always remember',
    // tech & future
    'Will robots ever be truly creative?', 'The app you would build tomorrow', 'What will classrooms look like in 2050?',
    'Should we fear artificial intelligence?', 'The most useful gadget you own', 'A world without smartphones',
    'Would you live on Mars?', 'Self-driving cars: yes or no?', 'The future of food',
    // wildcard
    'Why pineapple belongs (or does not belong) on pizza', 'The colour that describes your week', 'Sell me this pen',
    'Convince me to wake up at 5 a.m.', 'Why rain is underrated', 'A superhero power that would be secretly annoying',
    'The best way to spend ₹100', 'Explain the internet to someone from 1900', 'Why every day should start with music',
    'The perfect cup of chai', 'What your shoes say about you', 'A movie that should never get a sequel',
    'Invent a new festival', 'The most overrated thing in life', 'Your life motto in five words',
    'Why sleep is a superpower', 'The secret to a good friendship', 'If walls could talk, what would your room say?',
    'The best thing about being a student', 'Teach us something you know well', 'What makes a speech unforgettable?',
    'Why kindness is a skill', 'A place you want to see before you graduate', 'The smartest thing an animal has ever done',
  ];

  /* ───────────────────────── Daily Mic Drop prompts (one a day, the same for everyone) ───────────────────────── */
  A.MICDROP = [
    'What is one thing you would tell your younger self?', 'Describe your perfect morning.', 'What makes someone a good listener?',
    'The best compliment you have ever received.', 'If you could fix one problem in the world, what would it be?',
    'What does success mean to you?', 'A habit that changed your life.', 'Defend your favourite season.',
    'What would you do if you were not afraid?', 'The most important thing you learned this year.',
    'Who inspires you, and why?', 'What would your ideal job look like?', 'Convince us to read more.',
    'What is the best way to deal with stress?', 'Your favourite place in your hometown.', 'Why should people travel?',
    'What makes a team work?', 'The one invention you could not live without.', 'What does courage look like day to day?',
    'Make the case for taking a nap.', 'What is something everyone should try once?', 'How would you spend a free Sunday?',
    'What does it take to be a leader?', 'The best gift is not a thing. Agree or disagree?', 'What would you teach the world in a minute?',
    'Why do we love stories?', 'What is your hidden talent?', 'The book or film everyone should know.',
    'What makes a place feel like home?', 'How has technology changed friendship?', 'A risk worth taking.',
    'What is the best way to learn something new?', 'Why does music move us?', 'What would you change about school?',
    'The kindest thing a stranger did for you.', 'What does a perfect day off look like?', 'Is it better to plan or to wing it?',
    'What makes you laugh every time?', 'Describe your dream city.', 'What is worth waking up early for?',
    'What is a skill you wish you had learned sooner?', 'Why are first impressions powerful?', 'The best lesson from a failure.',
    'What would you put in a time capsule?', 'Should we celebrate small wins?', 'What does it mean to be a good friend?',
    'The most beautiful thing you saw this week.', 'If you ran a café, what would make it special?', 'How do you stay motivated?',
    'Why should everyone learn public speaking?', 'What would you say at your own farewell?', 'Your favourite word, and why.',
    'The best part of growing up.', 'What should every student learn before graduating?', 'What do you want to be remembered for?',
    'How would you describe your city to a tourist?', 'One change that would make campus better.', 'What does balance mean to you?',
    'Make us excited about Monday.', 'What would you do with a million rupees for good?',
  ];

  /* ───────────────────────── Voice Flight passages (read with feeling) ───────────────────────── */
  A.PASSAGES = [
    'The rain stopped. The city held its breath. And then, from every window, people began to SING.',
    'They told me it was impossible. I listened. I nodded. And then I did it ANYWAY.',
    'Three. Two. One. The lights went down, the crowd went quiet, and the stage was MINE.',
    'Some days you climb the mountain. Some days the mountain climbs YOU. Today, we climb.',
    'Imagine a library with no walls, a classroom with no clock, a dream with NO limits.',
    'Listen closely. Can you hear it? That is the sound of a hundred people about to CHEER.',
    'It started as a whisper. It grew into a murmur. Then it became a ROAR.',
    'The ocean does not ask permission to be loud. Neither should your IDEAS.',
    'First they ignore you. Then they notice you. Then they ask how you DID it.',
    'One small step. One deep breath. One brave voice. That is how it BEGINS.',
    'The clock is ticking, the crowd is waiting, and you have just one chance. MAKE IT COUNT.',
    'We came. We spoke. We were heard. And the world was never QUITE the same.',
  ];

  /* ───────────────────────── Pause Rhythm scripts ("|" short pause, "||" dramatic pause) ───────────────────────── */
  A.PAUSE_SCRIPTS = [
    'Every great speech | has a secret. || It is not the words. || It is the silence | between them.',
    'I was nervous. | My hands were shaking. || And then | I looked up | and smiled.',
    'Ladies and gentlemen, || the moment | you have all | been waiting for. || Is finally here.',
    'Here is the truth. || Nobody is born confident. || We build it | one word | at a time.',
    'They asked me | what I wanted. || I said | a chance. || That is all | anyone needs.',
    'Close your eyes. | Picture the stage. || Now breathe in. || And own it.',
    'The answer | was right in front of us. || It always is. || We just have to look.',
    'You have one minute. || One idea. | One audience. || Make them remember.',
    'Some people talk | to fill the silence. || Great speakers | use it.',
    'It was late. | The hall was empty. || But in my head | the crowd | was on its feet.',
    'Start strong. | Slow down. || Pause. || And finish | like you mean it.',
    'Change does not shout. || It whispers. | It waits. || And then | it arrives.',
  ];

  /* ───────────────────────── Pace Racer tracks (straights read briskly, corners slowly, tunnels pause) ───────────────────────── */
  A.PACE_TRACKS = [
    [['s', 'Public speaking is a skill like any other, and the more you practise, the better you get.'], ['c', 'But here is the important part.'], ['t', ''], ['s', 'Every speaker you admire was once terrified, and they kept going anyway.'], ['c', 'So can you.']],
    [['s', 'Our city wakes up early, buses hum, chai stalls steam and everyone is in a hurry to be somewhere.'], ['c', 'Stop for a moment.'], ['t', ''], ['s', 'Look around and you will see a hundred small stories happening at the same time.'], ['c', 'Each one matters.']],
    [['s', 'Technology moves faster every year, with new phones, new apps and new ideas arriving every single week.'], ['c', 'Yet one thing never changes.'], ['t', ''], ['s', 'People still want to be heard, understood and remembered by someone.'], ['c', 'That is your job.']],
    [['s', 'The match was close, the clock was running out and the whole stadium was on its feet shouting.'], ['c', 'Then, silence.'], ['t', ''], ['s', 'One kick, one moment, and the crowd exploded into the loudest cheer of the season.'], ['c', 'Pure magic.']],
    [['s', 'Good habits are built slowly, with small choices made again and again until they become automatic.'], ['c', 'Start with one.'], ['t', ''], ['s', 'Drink water, read a page, take a walk, call a friend, and see how your week changes.'], ['c', 'It adds up.']],
    [['s', 'Every exam season the library fills up, coffee runs out and everyone suddenly becomes a night owl.'], ['c', 'Here is my advice.'], ['t', ''], ['s', 'Sleep well, plan your days and take short breaks, because a tired brain forgets everything.'], ['c', 'Rest is studying too.']],
  ];

  /* ───────────────────────── Hot Seat curveballs ───────────────────────── */
  A.CURVEBALLS = [
    { text: 'Give an example!', kind: 'continue' },
    { text: 'Tell it as a story!', kind: 'continue' },
    { text: 'Add a number or a fact!', kind: 'continue' },
    { text: 'Ask the audience a question!', kind: 'variety' },
    { text: 'Argue the opposite side!', kind: 'continue' },
    { text: 'Change your tone — get excited!', kind: 'variety' },
    { text: 'Compare it to something everyday!', kind: 'continue' },
    { text: 'Whisper your next line, then go big!', kind: 'variety' },
  ];
  A.LAND_IT = { text: 'Land it in 10 seconds!', kind: 'land' };

  /* ───────────────────────── The Heckler's questions ───────────────────────── */
  A.HECKLES = [
    'Why should anyone care about that?', 'Isn\'t that just your opinion?', 'Can you prove it?', 'Say that in one sentence.',
    'What would your critics say?', 'Give me a real example.', 'That sounds too simple. Is it?', 'So what\'s the point?',
    'Why are you so sure?', 'What if you\'re wrong?', 'Who told you that?', 'How does that help me?',
  ];

  /* ───────────────────────── Word Forge: power words ───────────────────────── */
  // rarity: c common, r rare, e epic, l legendary
  A.WORDS = [
    ['vivid', 'c', 'Bright and full of detail.', 'She painted a vivid picture of her village.', 'describe'],
    ['candid', 'c', 'Honest and direct.', 'Thank you for your candid feedback.', 'persuade'],
    ['pivotal', 'c', 'Extremely important; things turn on it.', 'That meeting was a pivotal moment for our team.', 'persuade'],
    ['concise', 'c', 'Short and clear, with no extra words.', 'Keep your answer concise.', 'speak'],
    ['genuine', 'c', 'Real and sincere.', 'His smile was genuine.', 'describe'],
    ['crucial', 'c', 'Very important for success.', 'Sleep is crucial before an exam.', 'persuade'],
    ['inspire', 'c', 'To fill someone with the urge to do something.', 'Her story will inspire the juniors.', 'story'],
    ['thrive', 'c', 'To grow and do really well.', 'Plants thrive in sunlight.', 'describe'],
    ['empathy', 'c', 'Feeling what someone else feels.', 'Good leaders show empathy.', 'speak'],
    ['clarity', 'c', 'Being clear and easy to understand.', 'Practise until your message has clarity.', 'speak'],
    ['diverse', 'c', 'Made of many different kinds.', 'Our club is wonderfully diverse.', 'describe'],
    ['bold', 'c', 'Brave and confident; willing to take risks.', 'That was a bold opening line.', 'persuade'],
    ['ignite', 'c', 'To start something exciting.', 'A good question can ignite a debate.', 'story'],
    ['resilient', 'r', 'Able to recover quickly from setbacks.', 'Resilient people treat failure as feedback.', 'story'],
    ['compelling', 'r', 'So convincing you cannot ignore it.', 'She made a compelling case for change.', 'persuade'],
    ['eloquent', 'r', 'Fluent and persuasive in speech.', 'His eloquent toast moved everyone.', 'speak'],
    ['succinct', 'r', 'Brief and to the point.', 'Give a succinct summary in one line.', 'speak'],
    ['tenacious', 'r', 'Refusing to give up.', 'Our tenacious team practised every night.', 'story'],
    ['nuance', 'r', 'A small, subtle difference.', 'Good debaters notice nuance.', 'speak'],
    ['profound', 'r', 'Very deep or meaningful.', 'The silence after her speech was profound.', 'describe'],
    ['captivate', 'r', 'To hold someone\'s full attention.', 'A great story can captivate any room.', 'story'],
    ['pragmatic', 'r', 'Practical and realistic.', 'Let\'s take a pragmatic approach.', 'persuade'],
    ['meticulous', 'r', 'Very careful about every detail.', 'Her notes were meticulous.', 'describe'],
    ['authentic', 'r', 'Real and true to yourself.', 'Audiences love authentic speakers.', 'speak'],
    ['ambitious', 'r', 'Wanting to achieve a lot.', 'It is an ambitious plan, and I love it.', 'persuade'],
    ['vibrant', 'r', 'Full of life and energy.', 'The fest had a vibrant atmosphere.', 'describe'],
    ['articulate', 'e', 'Able to express ideas clearly.', 'Be articulate, not complicated.', 'speak'],
    ['paradigm', 'e', 'A typical model or way of thinking.', 'Smartphones created a new paradigm.', 'persuade'],
    ['ubiquitous', 'e', 'Found everywhere.', 'Chai stalls are ubiquitous in our city.', 'describe'],
    ['serendipity', 'e', 'A happy accident.', 'Meeting my best friend was pure serendipity.', 'story'],
    ['ephemeral', 'e', 'Lasting a very short time.', 'Fame online is often ephemeral.', 'describe'],
    ['catalyst', 'e', 'Something that causes change.', 'That speech was the catalyst for our project.', 'persuade'],
    ['juxtapose', 'e', 'To place side by side to compare.', 'Juxtapose the old campus with the new one.', 'speak'],
    ['persevere', 'e', 'To keep going despite difficulty.', 'If you persevere, you will improve.', 'story'],
    ['candour', 'e', 'The quality of being open and honest.', 'I appreciate your candour.', 'speak'],
    ['exuberant', 'e', 'Full of energy and happiness.', 'The crowd was exuberant after the win.', 'describe'],
    ['quintessential', 'l', 'The perfect example of something.', 'That was the quintessential monsoon evening.', 'describe'],
    ['magnanimous', 'l', 'Generous, especially to a rival.', 'She was magnanimous in victory.', 'story'],
    ['perspicacious', 'l', 'Quick to notice and understand things.', 'A perspicacious listener asks great questions.', 'speak'],
    ['indefatigable', 'l', 'Never getting tired.', 'Our indefatigable coach never missed a session.', 'story'],
    ['mellifluous', 'l', 'Sweet and smooth to hear.', 'The announcer had a mellifluous voice.', 'describe'],
    ['ineffable', 'l', 'Too great to be described in words.', 'The view from the hill was ineffable.', 'describe'],
    // more words (Dec 2026)
    ['brief', 'c', 'Short in time or words.', 'Keep the introduction brief.', 'speak'],
    ['engage', 'c', 'To hold someone\'s interest.', 'Ask a question to engage the audience.', 'speak'],
    ['persuade', 'c', 'To make someone agree or act.', 'Use facts to persuade the panel.', 'persuade'],
    ['confident', 'c', 'Sure of yourself.', 'Walk on stage looking confident.', 'speak'],
    ['curious', 'c', 'Eager to know or learn.', 'Curious minds ask better questions.', 'story'],
    ['honest', 'c', 'Telling the truth.', 'An honest answer builds trust.', 'persuade'],
    ['humble', 'c', 'Not proud; modest.', 'She stayed humble after winning.', 'story'],
    ['calm', 'c', 'Peaceful and not worried.', 'Take a breath and stay calm.', 'speak'],
    ['focus', 'c', 'To give all your attention to one thing.', 'Focus on one idea per slide.', 'speak'],
    ['pause', 'c', 'A short stop.', 'A pause lets your point sink in.', 'speak'],
    ['reflect', 'c', 'To think carefully about something.', 'Take a minute to reflect on your journey.', 'story'],
    ['brave', 'c', 'Ready to face fear.', 'It was brave of you to speak first.', 'story'],
    ['gentle', 'c', 'Kind and soft.', 'Her gentle tone calmed the room.', 'describe'],
    ['eager', 'c', 'Wanting to do something very much.', 'The freshers were eager to join.', 'describe'],
    ['sincere', 'c', 'Meaning what you say.', 'A sincere thank-you goes a long way.', 'speak'],
    ['fluent', 'c', 'Speaking smoothly and easily.', 'Practise daily to become fluent.', 'speak'],
    ['support', 'c', 'To help or back up.', 'Data can support your argument.', 'persuade'],
    ['impact', 'c', 'A strong effect.', 'Small habits have a big impact.', 'persuade'],
    ['journey', 'c', 'A long trip, or a process of change.', 'My journey started with one shaky speech.', 'story'],
    ['moment', 'c', 'A short point in time.', 'That was the moment I stopped being scared.', 'story'],
    ['dream', 'c', 'Something you hope for.', 'Every big project starts as a dream.', 'story'],
    ['challenge', 'c', 'Something hard that tests you.', 'Public speaking was my biggest challenge.', 'story'],
    ['mentor', 'c', 'An experienced guide.', 'My senior became my mentor.', 'story'],
    ['glimpse', 'c', 'A quick look.', 'We caught a glimpse of the sunrise.', 'describe'],
    ['radiant', 'c', 'Shining with joy or light.', 'She gave a radiant smile.', 'describe'],
    ['serene', 'c', 'Calm and peaceful.', 'The lake looked serene at dawn.', 'describe'],
    ['rugged', 'c', 'Rough and strong.', 'Rugged hills surround the town.', 'describe'],
    ['crisp', 'c', 'Fresh and sharp.', 'Give crisp answers in interviews.', 'speak'],
    ['lively', 'c', 'Full of energy.', 'The debate became lively.', 'describe'],
    ['steady', 'c', 'Firm and not shaking.', 'Keep a steady pace.', 'speak'],
    ['vital', 'c', 'Absolutely necessary.', 'Water is vital in summer.', 'persuade'],
    ['urgent', 'c', 'Needing attention now.', 'This is an urgent problem for our hostel.', 'persuade'],
    ['evidence', 'c', 'Facts that show something is true.', 'Bring evidence, not just opinions.', 'persuade'],
    ['benefit', 'c', 'An advantage or good result.', 'The main benefit is saving time.', 'persuade'],
    ['solution', 'c', 'An answer to a problem.', 'Let me offer a simple solution.', 'persuade'],
    ['improve', 'c', 'To make better.', 'Feedback helps you improve.', 'persuade'],
    ['imagine', 'c', 'To picture something in your mind.', 'Imagine a campus with no plastic.', 'persuade'],
    ['clever', 'c', 'Quick at learning and thinking.', 'That was a clever comeback.', 'describe'],
    ['cheerful', 'c', 'Happy and positive.', 'He gave a cheerful wave.', 'describe'],
    ['fragile', 'c', 'Easily broken.', 'Trust is fragile.', 'describe'],
    ['graceful', 'c', 'Moving in a smooth, beautiful way.', 'The dancer was graceful.', 'describe'],
    ['grateful', 'c', 'Thankful.', 'I am grateful to my parents.', 'speak'],
    ['kind', 'c', 'Caring about others.', 'A kind word can change someone\'s day.', 'story'],
    ['loyal', 'c', 'Faithful and supportive.', 'A loyal friend stays in tough times.', 'story'],
    ['polite', 'c', 'Having good manners.', 'Be polite but firm.', 'speak'],
    ['proud', 'c', 'Pleased about something you did.', 'I am proud of our team.', 'story'],
    ['quiet', 'c', 'Making little noise.', 'The hall went quiet.', 'describe'],
    ['rapid', 'c', 'Very fast.', 'Rapid speech is hard to follow.', 'speak'],
    ['simple', 'c', 'Easy to understand.', 'Simple words win.', 'speak'],
    ['strive', 'c', 'To try very hard.', 'We strive to do better every week.', 'story'],
    ['unique', 'c', 'One of a kind.', 'Every voice is unique.', 'describe'],
    ['wisdom', 'c', 'Good judgement from experience.', 'Grandparents share wisdom.', 'story'],
    ['explore', 'c', 'To travel or search to discover.', 'Let\'s explore new ideas.', 'story'],
    ['discover', 'c', 'To find something for the first time.', 'I discovered a love for debate.', 'story'],
    ['express', 'c', 'To show a thought or feeling.', 'Express one idea at a time.', 'speak'],
    ['listen', 'c', 'To pay attention to what you hear.', 'Listen before you reply.', 'speak'],
    ['connect', 'c', 'To join or relate.', 'Stories connect people.', 'speak'],
    ['vision', 'c', 'A clear idea of the future.', 'Our vision is a club for everyone.', 'persuade'],
    ['growth', 'c', 'Getting better or bigger.', 'Growth comes from practice.', 'persuade'],
    ['gather', 'c', 'To come or bring together.', 'Gather your thoughts before speaking.', 'speak'],
    ['coherent', 'r', 'Logical and well connected.', 'Make your argument coherent.', 'speak'],
    ['poignant', 'r', 'Sad in a touching way.', 'Her poignant story silenced the hall.', 'story'],
    ['diligent', 'r', 'Hard-working and careful.', 'Diligent practice beats talent.', 'story'],
    ['vigilant', 'r', 'Watchful and alert.', 'Stay vigilant about fillers.', 'speak'],
    ['tangible', 'r', 'Real and able to be measured.', 'Show tangible results.', 'persuade'],
    ['plausible', 'r', 'Seeming reasonable or likely.', 'That is a plausible explanation.', 'persuade'],
    ['versatile', 'r', 'Able to do many things well.', 'A versatile speaker adapts to any crowd.', 'describe'],
    ['gregarious', 'r', 'Fond of company; sociable.', 'Our gregarious host made everyone laugh.', 'describe'],
    ['intrepid', 'r', 'Fearless and adventurous.', 'The intrepid trekkers reached the peak.', 'story'],
    ['lucid', 'r', 'Clear and easy to understand.', 'He gave a lucid explanation.', 'speak'],
    ['novel', 'r', 'New and original.', 'That is a novel idea for the fest.', 'persuade'],
    ['optimistic', 'r', 'Hopeful about the future.', 'Stay optimistic about the results.', 'story'],
    ['resolute', 'r', 'Firm and determined.', 'She was resolute in her decision.', 'story'],
    ['spontaneous', 'r', 'Done without planning.', 'Impromptu speeches feel spontaneous.', 'speak'],
    ['tranquil', 'r', 'Calm and quiet.', 'The library felt tranquil.', 'describe'],
    ['vulnerable', 'r', 'Open to hurt; showing real feelings.', 'Being vulnerable on stage builds connection.', 'story'],
    ['zealous', 'r', 'Full of energy for a cause.', 'The zealous volunteers worked all night.', 'persuade'],
    ['benevolent', 'r', 'Kind and generous.', 'A benevolent alumnus funded the library.', 'story'],
    ['cogent', 'r', 'Clear, logical and convincing.', 'She made a cogent argument.', 'persuade'],
    ['deft', 'r', 'Quick and skilful.', 'A deft reply turned the debate.', 'speak'],
    ['earnest', 'r', 'Serious and sincere.', 'He spoke in an earnest voice.', 'speak'],
    ['frugal', 'r', 'Careful with money.', 'Hostel life makes you frugal.', 'describe'],
    ['holistic', 'r', 'Looking at the whole, not just the parts.', 'Take a holistic view of the problem.', 'persuade'],
    ['impartial', 'r', 'Fair to all sides.', 'Judges must be impartial.', 'persuade'],
    ['jubilant', 'r', 'Very happy after a success.', 'The team was jubilant after the final.', 'describe'],
    ['keen', 'r', 'Eager and enthusiastic.', 'I am keen to learn from feedback.', 'speak'],
    ['lament', 'r', 'To express sorrow.', 'Don\'t lament the mistake; learn from it.', 'story'],
    ['mundane', 'r', 'Ordinary and dull.', 'Turn a mundane topic into a story.', 'describe'],
    ['nostalgia', 'r', 'A warm longing for the past.', 'Old photos fill me with nostalgia.', 'story'],
    ['obscure', 'r', 'Not well known, or unclear.', 'Avoid obscure jargon.', 'speak'],
    ['prudent', 'r', 'Wise and careful.', 'It is prudent to rehearse.', 'persuade'],
    ['rapport', 'r', 'A friendly connection.', 'Build rapport with eye contact.', 'speak'],
    ['scrutinise', 'r', 'To examine closely.', 'The judges will scrutinise every claim.', 'persuade'],
    ['tactful', 'r', 'Careful not to upset others.', 'Be tactful when giving feedback.', 'speak'],
    ['unwavering', 'r', 'Steady and not changing.', 'Her focus was unwavering.', 'story'],
    ['verbose', 'r', 'Using more words than needed.', 'Cut verbose sentences.', 'speak'],
    ['whimsical', 'r', 'Playful and unusual.', 'The poster had a whimsical design.', 'describe'],
    ['adept', 'r', 'Very skilled.', 'He is adept at handling questions.', 'speak'],
    ['brevity', 'r', 'Using few words.', 'Brevity keeps the audience with you.', 'speak'],
    ['conviction', 'r', 'A firmly held belief.', 'Speak with conviction.', 'persuade'],
    ['dynamic', 'r', 'Full of energy and change.', 'A dynamic speaker moves the room.', 'describe'],
    ['enigma', 'r', 'A mystery.', 'The new professor was an enigma.', 'story'],
    ['fervent', 'r', 'Very passionate.', 'She made a fervent appeal for clean energy.', 'persuade'],
    ['gratitude', 'r', 'Thankfulness.', 'End your speech with gratitude.', 'speak'],
    ['humility', 'r', 'Not thinking you are better than others.', 'True leaders show humility.', 'story'],
    ['integrity', 'r', 'Being honest and having strong values.', 'Integrity matters more than winning.', 'persuade'],
    ['legacy', 'r', 'Something left behind for others.', 'What legacy will our batch leave?', 'persuade'],
    ['momentum', 'r', 'The force that keeps things moving.', 'Use the first win to build momentum.', 'persuade'],
    ['narrative', 'r', 'A story, or a way of telling events.', 'Every great talk has a narrative.', 'story'],
    ['paramount', 'r', 'More important than anything else.', 'Safety is paramount.', 'persuade'],
    ['reverie', 'r', 'A pleasant daydream.', 'The music put me in a reverie.', 'describe'],
    ['stoic', 'r', 'Calm and not showing feelings.', 'He stayed stoic under pressure.', 'describe'],
    ['tenacity', 'r', 'The quality of not giving up.', 'Her tenacity won the hackathon.', 'story'],
    ['luminous', 'r', 'Glowing with light.', 'Luminous lanterns lit the lawn.', 'describe'],
    ['intuitive', 'r', 'Easy to understand without explanation.', 'The new app is intuitive.', 'describe'],
    ['ameliorate', 'e', 'To make something bad better.', 'New benches ameliorate the long wait.', 'persuade'],
    ['cacophony', 'e', 'A harsh mix of loud sounds.', 'The traffic was a cacophony of horns.', 'describe'],
    ['didactic', 'e', 'Meant to teach, sometimes too much.', 'Keep stories engaging, not didactic.', 'speak'],
    ['ebullient', 'e', 'Cheerful and full of energy.', 'The ebullient host welcomed everyone.', 'describe'],
    ['fastidious', 'e', 'Very attentive to detail.', 'She is fastidious about timing.', 'describe'],
    ['gravitas', 'e', 'Seriousness that earns respect.', 'His calm voice added gravitas.', 'speak'],
    ['iconoclast', 'e', 'Someone who challenges traditions.', 'Every field needs an iconoclast.', 'story'],
    ['laconic', 'e', 'Using very few words.', 'His laconic reply said everything.', 'speak'],
    ['mitigate', 'e', 'To make less severe.', 'Practice can mitigate stage fright.', 'persuade'],
    ['nonchalant', 'e', 'Calm and relaxed, not worried.', 'She walked on stage, nonchalant.', 'describe'],
    ['obfuscate', 'e', 'To make unclear on purpose.', 'Don\'t obfuscate with jargon.', 'speak'],
    ['panacea', 'e', 'A cure for everything.', 'There is no panacea for nerves.', 'persuade'],
    ['quixotic', 'e', 'Idealistic but not practical.', 'It was a quixotic plan, yet it worked.', 'story'],
    ['rhetoric', 'e', 'The art of persuasive speaking.', 'Rhetoric without facts is empty.', 'persuade'],
    ['sagacious', 'e', 'Wise and shrewd.', 'A sagacious coach knows when to stay silent.', 'story'],
    ['tenuous', 'e', 'Very weak or slight.', 'That link is tenuous at best.', 'persuade'],
    ['undulating', 'e', 'Moving in gentle waves.', 'Undulating fields stretched to the hills.', 'describe'],
    ['venerable', 'e', 'Respected because of age or wisdom.', 'The venerable banyan tree shades the quad.', 'describe'],
    ['wistful', 'e', 'Gently longing or sad.', 'She gave a wistful look at the old hostel.', 'story'],
    ['zenith', 'e', 'The highest point.', 'Winning the final was the zenith of my year.', 'story'],
    ['alacrity', 'e', 'Cheerful readiness.', 'She accepted the challenge with alacrity.', 'story'],
    ['brusque', 'e', 'Short and abrupt.', 'Avoid sounding brusque in emails.', 'speak'],
    ['clandestine', 'e', 'Secret and hidden.', 'A clandestine plan for the surprise party.', 'story'],
    ['dichotomy', 'e', 'A split between two opposite things.', 'There is a dichotomy between theory and practice.', 'persuade'],
    ['epiphany', 'e', 'A sudden realisation.', 'I had an epiphany halfway through my speech.', 'story'],
    ['fortitude', 'e', 'Courage in pain or difficulty.', 'Exam week tests your fortitude.', 'story'],
    ['halcyon', 'e', 'Calm and happy (about the past).', 'Those were the halcyon days of first year.', 'describe'],
    ['idiosyncratic', 'e', 'Peculiar to one person.', 'His idiosyncratic style won fans.', 'describe'],
    ['eloquence', 'e', 'Fluent, persuasive speaking.', 'Her eloquence won the room.', 'speak'],
    ['labyrinth', 'e', 'A complicated maze.', 'The old library is a labyrinth.', 'describe'],
    ['metamorphosis', 'e', 'A complete change of form.', 'Her metamorphosis from shy to confident was amazing.', 'story'],
    ['oscillate', 'e', 'To swing back and forth.', 'Don\'t oscillate between two ideas.', 'speak'],
    ['pinnacle', 'e', 'The highest point of achievement.', 'Reaching nationals was our pinnacle.', 'story'],
    ['resonate', 'e', 'To strike a chord with people.', 'Personal stories resonate.', 'speak'],
    ['sanguine', 'e', 'Hopeful and positive.', 'The captain was sanguine about our chances.', 'story'],
    ['vicarious', 'e', 'Felt through someone else\'s experience.', 'I felt a vicarious thrill watching her win.', 'story'],
    ['visceral', 'e', 'Felt deeply in the body.', 'The drumbeat had a visceral power.', 'describe'],
    ['exemplary', 'e', 'Serving as a perfect example.', 'Her preparation was exemplary.', 'persuade'],
    ['sesquipedalian', 'l', 'Using very long words.', 'Sesquipedalian speeches lose the audience.', 'speak'],
    ['loquacious', 'l', 'Very talkative.', 'Our loquacious anchor never ran out of jokes.', 'speak'],
    ['pulchritudinous', 'l', 'Very beautiful.', 'The pulchritudinous sunset over the lake stopped us.', 'describe'],
    ['verisimilitude', 'l', 'The look of being true or real.', 'Small details give a story verisimilitude.', 'story'],
    ['grandiloquent', 'l', 'Using pompous, showy language.', 'Avoid grandiloquent openings.', 'speak'],
    ['obstreperous', 'l', 'Noisy and hard to control.', 'The obstreperous crowd finally settled.', 'describe'],
    ['effervescent', 'l', 'Bubbly and lively.', 'Her effervescent energy lifted the team.', 'describe'],
    ['sonorous', 'l', 'Deep and full in sound.', 'He has a sonorous voice for anchoring.', 'speak'],
    ['inexorable', 'l', 'Impossible to stop.', 'The inexorable march of deadlines.', 'persuade'],
    ['ineluctable', 'l', 'Impossible to escape.', 'Change is ineluctable.', 'persuade'],
    ['perspicuous', 'l', 'Clearly expressed.', 'A perspicuous argument needs no slides.', 'speak'],
    ['lugubrious', 'l', 'Sad and gloomy.', 'Don\'t end on a lugubrious note.', 'describe'],
    ['munificent', 'l', 'Very generous.', 'A munificent donor built the auditorium.', 'story'],
    ['defenestrate', 'l', 'To throw out of a window, or remove from power.', 'The committee voted to defenestrate the old rules.', 'story'],
    ['sycophant', 'l', 'Someone who flatters to gain favour.', 'Feedback from a sycophant is useless.', 'persuade'],
    ['insouciant', 'l', 'Casually unconcerned.', 'His insouciant smile hid the nerves.', 'describe'],
    ['apotheosis', 'l', 'The perfect form or highest point.', 'The finale was the apotheosis of our fest.', 'story'],
  ].map(([word, rarity, meaning, example, set]) => ({ word, rarity, meaning, example, set }));
  A.RARITY = {
    c: { name: 'Common', color: '#94A3B8', xp: 10 },
    r: { name: 'Rare', color: '#38BDF8', xp: 20 },
    e: { name: 'Epic', color: '#A78BFA', xp: 35 },
    l: { name: 'Legendary', color: '#FBBF24', xp: 60 },
  };
  A.WORD_SETS = { speak: 'The Speaker', persuade: 'The Persuader', story: 'The Storyteller', describe: 'The Painter' };

  /* ───────────────────────── Echo, the mascot: lines ───────────────────────── */
  A.ECHO = {
    hello: ['Mic check, one two! Ready to sound amazing?', 'Hey superstar! Your voice called. It wants a workout.', 'Back for more? Love that energy!', 'The stage is warm and so is the mic. Let\'s go!', 'Every legend started with one rep. Today\'s yours.'],
    streak: ['Streak on fire! Don\'t let it go out.', 'Look at that flame. You did that.', 'Consistency is your superpower.'],
    good: ['That was smooth!', 'Ooh, crisp delivery!', 'The crowd felt that one!', 'Mic. Dropped.', 'You\'re getting dangerous at this.'],
    ok: ['Nice work. A little polish and you\'re golden.', 'Solid! Want to beat it?', 'Good round. Your ghost is beatable.'],
    low: ['Every pro has rough rounds. Go again?', 'Shake it off. Breathe. Retry!', 'That one was practice. The next one counts.'],
    filler: ['Caught an "um"! Try a silent breath instead.', 'Fillers spotted. Pause, don\'t "uh"!'],
    sleepy: ['Zzz… wake me up with a round?', 'I missed you! Your streak did too.'],
    quiet: ['Speak up a little — I can barely hear you!'],
  };

  /* ───────────────────────── daily quests ───────────────────────── */
  A.QUESTS = [
    { id: 'play2', text: 'Play 2 rounds', goal: 2, stat: 'rounds' },
    { id: 'play3', text: 'Play 3 rounds', goal: 3, stat: 'rounds' },
    { id: 'star3', text: 'Get 3 stars in a round', goal: 1, stat: 'threeStar' },
    { id: 'speak2', text: 'Speak for 2 minutes in total', goal: 120, stat: 'speakSec' },
    { id: 'speak3', text: 'Speak for 3 minutes in total', goal: 180, stat: 'speakSec' },
    { id: 'clean', text: 'Finish a round with zero fillers', goal: 1, stat: 'cleanRound' },
    { id: 'pause5', text: 'Land 5 perfect pauses', goal: 5, stat: 'perfectPauses' },
    { id: 'xp100', text: 'Earn 100 XP', goal: 100, stat: 'xp' },
    { id: 'two', text: 'Play 2 different games', goal: 2, stat: 'games' },
    { id: 'journey', text: 'Clear a Journey level', goal: 1, stat: 'journey' },
  ];

  /* ───────────────────────── badges ───────────────────────── */
  A.BADGES = [
    { id: 'first', name: 'First Words', desc: 'Finish your first round', icon: 'mic' },
    { id: 'clean', name: 'Clean Sweep', desc: '45+ seconds with zero fillers', icon: 'broom' },
    { id: 'pause', name: 'Pause Master', desc: '8 perfect pauses in one round', icon: 'pause' },
    { id: 'sky', name: 'Sky High', desc: 'Fly 1,500 m in Voice Flight', icon: 'plane' },
    { id: 'pace', name: 'In The Zone', desc: '85% of a race in the pace zone', icon: 'car' },
    { id: 'room', name: 'Room Holder', desc: 'Hold 90% of the audience', icon: 'crowd' },
    { id: 'hot', name: 'Cool Head', desc: 'Handle every curveball in Hot Seat', icon: 'fire' },
    { id: 'words10', name: 'Wordsmith', desc: 'Forge 10 power words', icon: 'anvil' },
    { id: 'legend', name: 'Legendary Find', desc: 'Forge a legendary word', icon: 'gem' },
    { id: 'dragon', name: 'Dragon Slayer', desc: 'Defeat the Monotone Dragon', icon: 'dragon' },
    { id: 'blank', name: 'Mind Over Blank', desc: 'Defeat The Blank Mind', icon: 'brain' },
    { id: 'clock', name: 'Time Lord', desc: 'Defeat The Clock', icon: 'clock' },
    { id: 'heckler', name: 'Heckler Hushed', desc: 'Defeat The Heckler', icon: 'mega' },
    { id: 'streak7', name: 'On Fire', desc: 'Reach a 7-day streak', icon: 'flame' },
    { id: 'streak30', name: 'Unstoppable', desc: 'Reach a 30-day streak', icon: 'flame2' },
    { id: 'micdrop7', name: 'Mic Drop Regular', desc: 'Play 7 Daily Mic Drops', icon: 'drop' },
    { id: 'workout10', name: 'Workout Warrior', desc: 'Finish 10 Daily Workouts', icon: 'bolt' },
    { id: 'level10', name: 'Double Digits', desc: 'Reach level 10', icon: 'star' },
  ];

  /* ───────────────────────── the Journey ───────────────────────── */
  A.JOURNEY = [
    {
      id: 'c1', name: 'Back Bench', sub: 'Find your voice', color: '#FF8A4C', scene: 'bench',
      nodes: [
        { id: '1-1', game: 'flight', diff: 1, goal: 'Fly 800 m', target: { distance: 800 } },
        { id: '1-2', game: 'pause', diff: 1, goal: 'Land 3 good pauses', target: { good: 3 } },
        { id: '1-3', game: 'audience', diff: 1, goal: 'Hold 60% of the room', target: { attention: 60 } },
        { id: '1-4', game: 'mines', diff: 1, goal: 'Reach the flag', target: { finish: 1 } },
        { id: '1-5', game: 'flight', diff: 2, goal: 'Collect 12 stars', target: { stars: 12 } },
        { id: '1-6', game: 'pause', diff: 2, goal: 'Land 4 perfect pauses', target: { perfect: 4 } },
        { id: '1-B', game: 'flight', diff: 3, boss: 'dragon', goal: 'Defeat the Monotone Dragon', target: { win: 1 } },
      ],
    },
    {
      id: 'c2', name: 'Open Mic', sub: 'Flow without fillers', color: '#22C55E', scene: 'openmic',
      nodes: [
        { id: '2-1', game: 'racer', diff: 1, goal: 'Stay in the zone 60%', target: { zone: 60 } },
        { id: '2-2', game: 'mines', diff: 2, goal: 'Finish with 2 fillers or fewer', target: { maxFillers: 2 } },
        { id: '2-3', game: 'hotseat', diff: 1, goal: 'Reach the green light (1 minute)', target: { minSecs: 60 } },
        { id: '2-4', game: 'forge', diff: 1, goal: 'Forge 3 words', target: { forged: 3 } },
        { id: '2-5', game: 'racer', diff: 2, goal: 'Stay in the zone 70%', target: { zone: 70 } },
        { id: '2-6', game: 'audience', diff: 2, goal: 'Hold 70% of the room', target: { attention: 70 } },
        { id: '2-B', game: 'hotseat', diff: 3, boss: 'blank', goal: 'Defeat The Blank Mind', target: { win: 1 } },
      ],
    },
    {
      id: 'c3', name: 'Spotlight', sub: 'Command the room', color: '#A78BFA', scene: 'spotlight',
      nodes: [
        { id: '3-1', game: 'hotseat', diff: 2, goal: 'Handle 2 curveballs', target: { curveballs: 2 } },
        { id: '3-2', game: 'audience', diff: 3, goal: 'Tough crowd: hold 70%', target: { attention: 70 } },
        { id: '3-3', game: 'pause', diff: 3, goal: 'Land 6 perfect pauses', target: { perfect: 6 } },
        { id: '3-4', game: 'forge', diff: 2, goal: 'Forge a rare word', target: { rare: 1 } },
        { id: '3-5', game: 'mines', diff: 3, goal: 'Zero fillers', target: { maxFillers: 0 } },
        { id: '3-6', game: 'racer', diff: 3, goal: 'Stay in the zone 80%', target: { zone: 80 } },
        { id: '3-B', game: 'pause', diff: 3, boss: 'clock', goal: 'Defeat The Clock', target: { win: 1 } },
        { id: '3-F', game: 'audience', diff: 3, boss: 'heckler', goal: 'Final boss: The Heckler', target: { win: 1 } },
      ],
    },
  ];
  A.BOSSES = {
    dragon: {
      name: 'The Monotone Dragon', line: 'Flat voices feed me. Bore me and I breathe fire!', color: '#22C55E',
      taunts: ['Flat voices feed me…', 'Bore me, and I breathe FIRE!'], defeat: 'Your voice turned the dragon to stone!',
    },
    blank: {
      name: 'The Blank Mind', line: 'No preparation. No notes. Just you and the fog.', color: '#94A3B8',
      taunts: ['No notes. No plan.', 'Stop talking and my fog swallows you.'], defeat: 'Your words burned the fog away!',
    },
    clock: {
      name: 'The Clock', line: 'Finish at exactly sixty seconds. I hide after thirty.', color: '#FACC15',
      taunts: ['Tick… tock…', 'Exactly sixty seconds. I hide after thirty.'], defeat: 'Right on time. The Clock stops forever!',
    },
    heckler: {
      name: 'The Heckler', line: 'I interrupt. I doubt. I never stop. Can you keep your cool?', color: '#EF4444',
      taunts: ['Boring!', 'I interrupt. I doubt. I NEVER stop.'], defeat: 'The Heckler sat down. The room is yours!',
    },
  };

  /* ───────────────────────── round lengths (seconds) ───────────────────────── */
  // Long enough to get into flow. Free play lets the player choose.
  /** Continuous stars from a score and the 1/2/3-star thresholds (2.4 = well into two stars). Up to 3.5. */
  A.cstar = (v, t) => {
    v = Number(v) || 0;
    if (v <= t[0]) return Math.max(0, v / t[0]);
    if (v <= t[1]) return 1 + (v - t[0]) / (t[1] - t[0]);
    if (v <= t[2]) return 2 + (v - t[1]) / (t[2] - t[1]);
    return 3 + Math.min(0.5, ((v - t[2]) / (t[2] - t[1])) * 0.5);
  };
  A.ROUND = { choices: [60, 120, 180], free: 120, workout: 90, journey: { 1: 90, 2: 120, 3: 120 }, boss: 120, warmup: 10 };

  /* ───────────────────────── games (menu info) ───────────────────────── */
  A.GAMES = {
    audience: { name: 'Living Audience', short: 'Win over a live crowd', skill: 'presence', color: '#F472B6', grad: ['#7C2D5B', '#2A0F22'] },
    flight: { name: 'Voice Flight', short: 'Fly with your voice', skill: 'variety', color: '#38BDF8', grad: ['#0E4A6E', '#0A1B2E'] },
    pause: { name: 'Pause Rhythm', short: 'Master the power pause', skill: 'pauses', color: '#A78BFA', grad: ['#4C2A85', '#170D2E'] },
    mines: { name: 'Filler Minefield', short: 'Cross without an "um"', skill: 'fluency', color: '#F97316', grad: ['#7A2E0B', '#24100A'] },
    racer: { name: 'Pace Racer', short: 'Race at the perfect pace', skill: 'pace', color: '#22C55E', grad: ['#14532D', '#081A10'] },
    hotseat: { name: 'Hot Seat', short: 'Topics with curveballs', skill: 'impromptu', color: '#EF4444', grad: ['#7F1D1D', '#240A0A'] },
    forge: { name: 'Word Forge', short: 'Collect power words', skill: 'vocabulary', color: '#EAB308', grad: ['#6B4E0A', '#1E1606'] },
  };
})();
