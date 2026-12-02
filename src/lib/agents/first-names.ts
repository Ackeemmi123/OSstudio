/**
 * Common first names in Finland and Sweden, and common English ones, as data
 * for the prospect draft's privacy promise (public-only.ts removes them,
 * outgoing-check.ts refuses a message that still has one). A name found here
 * is a person's name in every inflected form ("Annalle", "Matin", "Eriks").
 *
 * Kept in lower case. Names shorter than three letters are left out, except
 * where noted, because they are mostly ordinary words.
 */

/** Names that are almost never an ordinary capitalised word: removed wherever they stand capitalised. */
export const FIRST_NAMES: readonly string[] = [
  // Finnish, women
  "aada", "aila", "aili", "aino", "aija", "aliisa", "anja", "anna", "anne", "anneli", "anni", "annika", "annikki", "anu", "arja", "aune",
  "eeva", "eija", "eila", "elina", "elisa", "ella", "elli", "ellen", "emilia", "emma", "enni", "erja", "hanna", "hannele", "heidi", "heli",
  "helena", "helka", "helmi", "henna", "hilja", "hilkka", "iida", "iina", "ilona", "inkeri", "irja", "irma", "jaana", "jenna", "jenni",
  "johanna", "jonna", "julia", "kaarina", "kaija", "kaisa", "katariina", "katja", "kerttu", "kirsi", "kirsti", "krista", "kristiina",
  "laura", "leena", "lea", "liisa", "lilja", "linnea", "lotta", "lumi", "maarit", "maija", "marika", "marjatta", "marjo", "marjut",
  "merja", "mervi", "mia", "miia", "milla", "minna", "mirja", "nella", "noora", "oona", "outi", "paula", "pauliina", "pia", "pihla",
  "piia", "pirjo", "pirkko", "päivi", "raija", "raili", "riikka", "riitta", "ritva", "ronja", "saara", "sanna", "sari", "satu", "seija",
  "siiri", "silja", "sini", "sirkka", "sirpa", "suvi", "taina", "taru", "tarja", "teija", "terhi", "tiina", "tuija", "tuula", "tuuli",
  "ulla", "venla", "vilma", "virpi",
  // Finnish, men
  "aapo", "aarne", "aaro", "aatu", "ahti", "aki", "aleksi", "antero", "antti", "ari", "arto", "asko", "atte", "eemeli", "eero", "eetu",
  "eino", "elias", "erkki", "esa", "esko", "hannu", "harri", "heikki", "henri", "ilkka", "ilmari", "jaakko", "jani", "janne", "jari",
  "jarmo", "jere", "jesse", "joni", "jorma", "jouko", "jouni", "juha", "juhani", "juho", "jukka", "jussi", "jyrki", "kalervo", "kalle",
  "kari", "kauko", "keijo", "kimmo", "kristian", "kyösti", "lasse", "lauri", "leevi", "markku", "marko", "markus", "martti", "matias",
  "matti", "mauri", "mika", "mikael", "mikko", "niilo", "niko", "olavi", "oliver", "olli", "onni", "osmo", "oskari", "ossi", "paavo",
  "pasi", "pauli", "pekka", "pentti", "pertti", "petri", "petteri", "raimo", "reijo", "reino", "risto", "roope", "sakari", "sami",
  "samuli", "santeri", "seppo", "simo", "tapani", "tapio", "tarmo", "teemu", "teppo", "timo", "toivo", "tommi", "toni", "topi",
  "tuomas", "tuomo", "unto", "urho", "valtteri", "veikko", "veli", "vesa", "ville", "vilho", "viljami", "väinö", "yrjö",
  // Swedish, women
  "agnes", "alice", "alma", "astrid", "barbro", "birgitta", "britt", "camilla", "carina", "caroline", "cecilia", "charlotta",
  "christina", "ebba", "elin", "elisabet", "elisabeth", "elsa", "erika", "ester", "frida", "freja", "gunilla", "ingrid", "irene",
  "jenny", "josefin", "karin", "katarina", "kerstin", "klara", "kristina", "lena", "linda", "lisa", "louise", "lovisa", "malin",
  "margareta", "maria", "marie", "matilda", "moa", "monica", "nora", "petra", "sara", "selma", "signe", "siv", "sofia", "stina",
  "susanne", "sylvia", "therese", "tove", "ulrika", "vera", "viktoria", "wilma", "åsa",
  // Swedish, men
  "adam", "albin", "alfred", "anders", "arvid", "axel", "bengt", "bertil", "björn", "börje", "christer", "emil", "erik", "fredrik",
  "gunnar", "gustav", "göran", "henrik", "hugo", "håkan", "ingvar", "isak", "jakob", "johan", "jonas", "jörgen", "karl", "kjell",
  "lars", "leif", "lennart", "linus", "magnus", "mattias", "mårten", "niklas", "nils", "olof", "oskar", "patrik", "pontus", "rasmus",
  "robin", "rolf", "sebastian", "simon", "stefan", "sven", "tobias", "tomas", "torbjörn", "ulf", "ulrik", "valter", "viktor",
  "vilhelm", "wilhelm", "åke", "örjan", "ove", "arne", "ola",
  // English, women
  "abigail", "alison", "amanda", "amelia", "amy", "andrea", "angela", "ann", "ashley", "barbara", "betty", "brenda", "carol",
  "catherine", "charlotte", "cheryl", "chloe", "christine", "claire", "cynthia", "danielle", "deborah", "denise", "diana", "diane",
  "donna", "doris", "dorothy", "elizabeth", "emily", "evelyn", "fiona", "gemma", "gloria", "hannah", "heather", "helen", "isabella",
  "isla", "jacqueline", "jane", "janet", "jennifer", "jessica", "joan", "joyce", "judith", "judy", "julie", "karen", "kate",
  "katherine", "kathleen", "kathryn", "kelly", "kimberly", "lauren", "lucy", "madison", "margaret", "marilyn", "martha", "mary",
  "megan", "melissa", "michelle", "nancy", "natalie", "nicole", "olivia", "pamela", "patricia", "rachel", "rebecca", "ruth",
  "samantha", "sandra", "sarah", "sharon", "shirley", "sophia", "sophie", "stephanie", "susan", "teresa", "victoria", "zoe",
  // English, men
  "aaron", "albert", "alexander", "andrew", "andy", "anthony", "archie", "arthur", "benjamin", "brandon", "brian", "bruce",
  "bryan", "callum", "carl", "charles", "charlie", "chris", "christopher", "colin", "connor", "craig", "daniel", "dave", "david",
  "dennis", "derek", "donald", "douglas", "duncan", "dylan", "edward", "eric", "ethan", "freddie", "gabriel", "gareth", "gary",
  "gavin", "george", "gerald", "graham", "gregory", "harold", "harry", "henry", "ian", "jacob", "james", "jason", "jeffrey",
  "jeremy", "jerry", "jim", "joe", "john", "jon", "jonathan", "jordan", "joseph", "joshua", "justin", "keith", "ken", "kenneth",
  "kevin", "kyle", "larry", "lawrence", "liam", "logan", "louis", "lucas", "martin", "mason", "matt", "matthew", "michael", "mike",
  "nathan", "neil", "nicholas", "nigel", "noah", "oscar", "owen", "patrick", "paul", "peter", "philip", "raymond", "rhys", "richard",
  "robert", "roger", "ronald", "rory", "russell", "ryan", "samuel", "scott", "sean", "stephen", "steve", "steven", "stuart",
  "ted", "terry", "theo", "thomas", "tim", "timothy", "tom", "trevor", "tyler", "vincent", "walter", "wayne", "william",
  // Other names common in Finland
  "aleksandr", "andrei", "dmitri", "elena", "fatima", "hassan", "irina", "ivan", "mohammed", "muhammad", "ahmed", "natalia", "olga",
  "omar", "sergei", "svetlana", "tatjana", "yusuf", "ali", "leo", "mari", "kim", "eva", "ida",
];

/**
 * Names that are also everyday words ("arvo", "May", "Will", "Per"): a name
 * only next to a capitalised surname, in a contact role, on a contact line or
 * capitalised in the middle of a sentence, and not next to a number ("1 May").
 */
export const FIRST_NAMES_ALSO_WORDS: readonly string[] = [
  "arvo", "into", "kai", "aamu", "meri", "marja", "maja", "saga", "tea", "valo", "usko", "rauha",
  "per", "bo", "hans", "dag", "sten", "stig", "mats", "gun",
  "will", "may", "june", "april", "august", "mark", "bill", "grace", "hope", "faith", "joy", "rose", "ruby", "lily", "ivy", "holly",
  "poppy", "daisy", "violet", "pearl", "amber", "summer", "dawn", "eve", "jack", "frank", "pat", "ray", "rob", "don", "guy", "max",
  "rich", "drew", "gene", "dean", "glen", "dale", "rod", "art", "sue", "nick", "iris", "jan", "dan", "sam", "alan",
];

/** Words that look like an inflected name but are a place ("Karis"). */
const NEVER_NAMES = new Set(["karis"]);

export type NameTier = "name" | "also_word";

/**
 * Letters folded for comparing names: accents go ("Ánna" is "anna"), the
 * Nordic letters å, ä and ö stay (Mikä is not Mika).
 */
export function foldName(word: string): string {
  return word
    .normalize("NFD")
    .replace(/([aAoO])̈|([aA])̊|[̀-ͯ]/g, (all, umlaut: string | undefined, ring: string | undefined) => (umlaut ? `${umlaut}̈` : ring ? `${ring}̊` : ""))
    .normalize("NFC")
    .toLocaleLowerCase("fi");
}

const VOWELS = "aeiouyäöå";

/** The stems a name inflects from: the name, its weak grade ("Matti" → "Mati", "Satu" → "Sadu"), and "Tuomas" → "Tuomakse". */
function stemsOf(name: string): string[] {
  const stems = [name];
  const weak = name.replace(/([kpt])\1([aeiouyäö])$/, "$1$2");
  if (weak !== name) stems.push(weak);
  const softT = name.replace(/([aeiouyäöh])t([aeiouyäö])$/, "$1d$2");
  if (softT !== name) stems.push(softT);
  if (/[aeiouyäö]s$/.test(name)) stems.push(`${name.slice(0, -1)}kse`);
  return stems;
}

const FIRST_NAMES_SET = new Set(FIRST_NAMES);
const ALSO_WORDS_SET = new Set(FIRST_NAMES_ALSO_WORDS);
const STEMS = new Map<string, { tier: NameTier; consonant: boolean }>();
for (const [list, tier] of [[FIRST_NAMES, "name"], [FIRST_NAMES_ALSO_WORDS, "also_word"]] as const) {
  for (const name of list) {
    for (const stem of stemsOf(name)) {
      if (!STEMS.has(stem) || tier === "name") STEMS.set(stem, { tier, consonant: !VOWELS.includes(stem.at(-1)!) });
    }
  }
}

/** Finnish case endings (and the Swedish and English genitive s), with an optional clitic ("Annallekin"). */
const ENDING = /^(?:n|a|ä|ta|tä|lle|lla|llä|lta|ltä|ssa|ssä|sta|stä|na|nä|ksi|an|en|in|on|un|yn|än|ön|h[aeiouyäö]n|seen|tta|ttä|ine|ineen|s)?(?:kin|kaan|kään|han|hän|pa|pä|ko|kö)?$/;

/**
 * Whether a single word (no spaces) is a first name in some form, and how
 * sure: "name" or "also_word". Case is ignored here; callers decide whether
 * the word must be capitalised.
 */
export function firstNameTier(word: string): NameTier | null {
  const w = foldName(word);
  if (w.length < 2 || NEVER_NAMES.has(w)) return null;
  const exact = STEMS.get(w);
  if (exact && FIRST_NAMES_SET.has(w)) return exact.tier;
  let found: NameTier | null = exact && ALSO_WORDS_SET.has(w) ? "also_word" : null;
  for (let i = 2; i < w.length; i++) {
    const stem = STEMS.get(w.slice(0, i));
    if (!stem) continue;
    let rest = w.slice(i);
    if (stem.consonant && rest.startsWith("i")) rest = rest.slice(1);
    if (!ENDING.test(rest) && !(stem.consonant && ENDING.test(w.slice(i)))) continue;
    if (stem.tier === "name") return "name";
    found = "also_word";
  }
  return found;
}

/** Whether a word is a listed first name as it stands, not inflected ("Anna", not "Annalle"). */
export function isExactFirstName(word: string): boolean {
  const w = foldName(word);
  return FIRST_NAMES_SET.has(w) || ALSO_WORDS_SET.has(w);
}

