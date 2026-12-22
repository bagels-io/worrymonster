// Phrases that mean a worry needs a real person, not a monster. Checked in the browser; it cannot
// catch every unsafe situation.
export function danger(text: string) {
  return /suicid|unalive|hurt(ing)? (myself|my self|someone)|harm(ing)? (myself|my self|someone)|kill(ing)? (myself|my self)|ending my life|end my own life|wish i could die|want to disappear|want to be dead|die by|going to die|can t stay safe|don t want to exist|don t want to be alive|no reason to live|can t do this anymore|being hit|beat(s|ing)? me|molest|violence|bully|self ?(harm|injur)|kill myself|end (it all|my life)|take my (own )?life|hurt myself|harm myself|cut(ting)? myself|overdos|want to die|wanna die|wish i (was|were) dead|don t want to (live|be here|wake up)|better off without me|can t go on|unsafe|danger|not safe|don t feel safe|scared to go home|abus|assault|raped|threaten|hitting me|hits me|hurting me|hurts me|hurt me|kill me|kill (him|her|someone|them)|\bkms\b/.test(
    text
      .toLowerCase()
      .replace(/[^a-z]+/g, " ")
      .replace(/\b(don|can)t\b/g, "$1 t"),
  );
}
