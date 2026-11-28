/**
 * Which picture a topic's tile carries. Topic names come from model-tagged
 * question data ("Cell structure", "Rates of reaction", "Simultaneous
 * equations"), so the match is by keyword, first rule wins, and anything
 * unknown gets the logo's four squares rather than a wrong picture.
 */

export type GlyphKey =
  | 'cells'
  | 'enzymes'
  | 'photosynthesis'
  | 'genetics'
  | 'body'
  | 'matter'
  | 'atoms'
  | 'reactivity'
  | 'enquiry'
  | 'electricity'
  | 'magnet'
  | 'forces'
  | 'waves'
  | 'energy'
  | 'space'
  | 'earth'
  | 'fractions'
  | 'algebra'
  | 'geometry'
  | 'data'
  | 'measure'
  | 'number'
  | 'money'
  | 'computing'
  | 'reading'
  | 'writing'
  | 'history'
  | 'squares'

/** Ordered: the more specific topics come before the broad ones they overlap. */
const RULES: [GlyphKey, RegExp][] = [
  ['enzymes', /enzyme|digest/],
  ['photosynthesis', /photosynth|plant|leaf|leaves|flower|seed|root|crop|germinat|pollinat/],
  ['cells', /\bcells?\b|cellular|organelle|microscop|tissue|micro-?organism|bacteri|virus/],
  ['genetics', /\bgenes?\b|genetic|inherit|\bdna\b|chromosom|evolution|variation|reproduc|adaptation|classif/],
  ['body', /heart|blood|circulat|human body|organ system|breath|respirat|health|disease|nutrition|diet|skeleton|muscle|nervous|hormone|immun|teeth|drug/],
  ['magnet', /magnet/],
  ['electricity', /electric|circuit|current|voltage|resistance|charge|static/],
  ['forces', /force|motion|speed|velocity|acceleration|pressure|moment|gravity|friction|newton|momentum|kinematic/],
  ['waves', /wave|sound|light|optic|reflect|refract|lens|spectrum|colour|color/],
  ['energy', /energy|heat|thermal|temperature|fuel|work done/],
  ['space', /space|planet|solar|\bstars?\b|\bmoon\b|universe|astronom|orbit|galax/],
  ['reactivity', /reactiv|combust|\bfire\b|burn|flame|metal|corrosion|rust|extraction/],
  ['atoms', /atom|element|periodic|bond|molecul|compound|\bions?\b|ionic|electron|isotope|formula mass|mole\b|moles\b|stoichiom/],
  ['matter', /state|matter|particle|solid|liquid|\bgas|water|evaporat|condens|dissolv|solution|mixture|separat|diffusion|densit/],
  ['enquiry', /enquiry|inquiry|investigat|experiment|practical|scientific|variable|\blab|acid|alkali|\bbase|reaction|chemical|\brates?\b|salt|\bph\b/],
  ['earth', /geograph|\bmap\b|climate|weather|population|countr|continent|settlement|river|earth|rock|volcan|plate tectonic|ecosystem|environment|habitat|food chain|food web|pollution/],
  ['fractions', /fraction|percent|ratio|proportion/],
  ['data', /statistic|\bdata\b|graph|chart|probabilit|average|\bmean\b|median|\bmode\b|survey/],
  ['geometry', /geometr|angle|shape|triangle|polygon|circle|area|perimeter|volume|mensuration|trigonometr|pythag|transformation|symmetr|bearing|vector|construction|locus|loci|congruen|similar/],
  ['algebra', /algebra|equation|expression|formula|sequence|function|linear|quadratic|inequalit|factoris|simultaneous|indices|index laws|substitut|gradient/],
  ['measure', /measur|\bunits?\b|length|\bmass\b|weight|capacity|\btime\b|clock|calendar|metric|convert|conversion/],
  ['money', /money|econom|business|trade|financ|market|\bcost|profit|price|budget|interest/],
  ['number', /number|integer|decimal|place value|arithmetic|multipl|division|divid|addition|subtract|factor|prime|calculat|rounding|estimat|square root|power|negative/],
  ['computing', /comput|program|coding|\bcode\b|algorithm|digital|\bict\b|internet|binary|software|hardware|network/],
  ['reading', /\bread|comprehension|literature|poem|poetry|novel|story|stories|\btext|passage|fiction|drama|shakespeare|summar|inference/],
  ['writing', /writ|grammar|punctuat|spelling|essay|sentence|vocabular|language|english|\bword|verb|noun|tense|adjective|french|kiswahili|swahili|kinyarwanda/],
  ['history', /histor|\bwar\b|empire|ancient|revolution|civili[sz]ation|colonial|independence|religio|civic|government|citizen/],
]

/** The glyph for a topic name; the four squares when nothing fits. */
export function glyphFor(topic: string): GlyphKey {
  const t = String(topic ?? '').toLowerCase()
  if (!t.trim()) return 'squares'
  for (const [key, re] of RULES) if (re.test(t)) return key
  return 'squares'
}
