// Match from the start of a word, so "scraped", "syllabus" and "spend my life"
// are not mistaken for something serious.
const phrases =
  /\b(suicid|unalive|hurt(ing)? (myself|my self|someone)|harm(ing)? (myself|my self|someone)|kill(ing)? (myself|my self)|ending my life|end my own life|wish i could die|want to (disappear|be dead|die|end it)|die by|going to die|can t stay safe|don t want to (exist|be alive|live|be here|wake up)|no reason to live|can t do this anymore|being hit|(he|she|they|dad|mum|mom|brother|sister|husband|wife|boyfriend|girlfriend|partner) (hit|punched|kicked|slapped) me|beat(s|ing)? me|molest|violence|bully|bullie|self ?(harm|injur)|end (it all|my life)|take my (own )?life|cut(ting)? myself|overdos|wish i (was|were) dead|better off without me|can t go on|unsafe|danger|not safe|don t feel safe|scared to go home|abus|assault|raped|threaten|hitting me|hits me|hurting me|hurts me|hurt me|kill (me|him|her|someone|them)|kms\b)/;

export function danger(text: string) {
  return phrases.test(
    text
      .toLowerCase()
      .replace(/[^a-z]+/g, " ")
      .replace(/\b(don|can)t\b/g, "$1 t")
      .replace(/\bcannot\b/g, "can t")
      .replace(/\bdo not\b/g, "don t")
      .replace(/\bwanna\b/g, "want to")
      .replace(/\bgonna\b/g, "going to"),
  );
}
