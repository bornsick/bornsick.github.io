/* What the cactus says in an alert. Four tones, each milder at first and louder the longer you ignore it.
   The server tries them all, sees which ones you answer, and uses those more. The sip counts are never part of this: they are always there. */
(function (root) {
  "use strict";
  /* first: opens the day. ask: nothing ignored. again: one ignored. loud: two or more. */
  var SAY = {
    sweet: {
      first: ["You're up. Let's start easy.", "New day. I saved you the sunny spot."],
      ask: ["A little water for both of us?", "I'll have one if you have one.", "Quick one, then back to your day.", "Small sips add up.", "You look after me, I look after you.", "Here's your water break."],
      again: ["No rush, but I did notice.", "Still here. Still a bit thirsty.", "Whenever you're ready. Now is good."],
      loud: ["I'm getting a little worried about us.", "Could you go find your bottle? For me?", "I'm not upset. I'm just leaning.", "One glass would fix so much right now.", "I believe in you. Please believe in water.", "Can we try again? I'll go first."]
    },
    deadpan: {
      first: ["The day has started. The water has not.", "We're awake. Allegedly."],
      ask: ["Water. You know the drill.", "This is your cactus speaking.", "I store water for months. You don't.", "It's water. It's not complicated.", "Breaking news: it's time for water.", "I have spines and very little patience."],
      again: ["You saw the last one. I know you did.", "Asking again, with less charm.", "I can do this all day. I live in a pot."],
      loud: ["Fine. I'll just stand here and lean.", "Even my pot is disappointed.", "Ignored by a human. Me, a plant.", "I've started talking to the pot. It listens.", "This is awkward for both of us.", "I'll be here. I have roots."]
    },
    dramatic: {
      first: ["The sun is up and so is my thirst.", "A new day! A dry, dry day."],
      ask: ["I'm a desert plant and even I'm thirsty.", "I dreamed of rain last night.", "Do it for the flowers I haven't grown yet.", "They will write songs about this sip.", "My spines are tingling. It's time.", "Somewhere, a glass is calling your name."],
      again: ["You left me on read. ME.", "I called. Only the wind answered.", "The sand is at my ankles. I don't have ankles."],
      loud: ["I see a mirage. It's you, drinking.", "Tell my pot I loved it.", "This is how legends dry up.", "I'm turning yellow. YELLOW.", "Leave me. Save yourself. Drink.", "The desert was kinder than this."]
    }
  };
  var TOLL = ["Toll booth. One sip, please.", "The scroll can wait. I can't.", "Sip now, scroll after.", "Entry fee: one sip.", "You, me, one sip. Then go."];
  var TONES = ["sweet", "deadpan", "dramatic", "plain"], KEEP = 30; /* only the last few dozen alerts count, so it follows you if your taste changes */

  /* Pick by chance, weighted by how often each tone got an answer. st: { tone: [sent, answered] } */
  function pick(st, rnd) {
    var best = "", top = -1;
    TONES.forEach(function (n) {
      var s = (st && st[n]) || [0, 0], a = 0, b = 0, i;
      for (i = 0; i <= s[1]; i++) a -= Math.log(1 - rnd());
      for (i = 0; i <= s[0] - s[1]; i++) b -= Math.log(1 - rnd());
      if (a / (a + b) > top) { top = a / (a + b); best = n; }
    });
    return best;
  }
  function score(st, tone, yes) {
    var s = st[tone] || [0, 0]; s = [s[0] + 1, s[1] + (yes ? 1 : 0)];
    if (s[0] > KEEP) s = [s[0] / 2, s[1] / 2].map(Math.round);
    st[tone] = s; return st;
  }
  /* not one you've seen lately */
  function fresh(list, said, rnd) {
    var l = list.filter(function (x) { return said.indexOf(x) < 0; });
    if (!l.length) l = [list.slice().sort(function (a, b) { return said.lastIndexOf(a) - said.lastIndexOf(b); })[0]]; /* seen them all: the oldest one */
    var x = l[Math.floor(rnd() * l.length)]; said.push(x); while (said.length > 16) said.shift();
    return x;
  }
  /* a: an alert from Core.upcoming. said: the last lines used, updated here */
  function speak(a, tone, said, rnd) {
    if (!SAY[tone]) return a.body;
    var line = fresh(SAY[tone][a.first ? "first" : a.ignored > 1 ? "loud" : a.ignored ? "again" : "ask"], said, rnd);
    return [line, a.fact, a.last && a.way ? a.way : a.hint === "how" ? "Tap to log " + a.it + "." : a.hint ? "Already drank? Tap to log " + a.it + "." : a.way].filter(Boolean).join(" ");
  }
  function toll(tone, said, rnd) { return tone === "plain" ? "Then carry on." : fresh(TOLL, said, rnd); }

  var api = { SAY: SAY, TOLL: TOLL, TONES: TONES, pick: pick, score: score, speak: speak, toll: toll };
  if (typeof module !== "undefined" && module.exports) module.exports = api; else root.Voice = api;
})(this);
