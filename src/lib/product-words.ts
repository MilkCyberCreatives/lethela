// Words that product and menu names are checked against. A word in a name that is not here, and
// is one or two letters away from exactly one word here, is treated as a misspelling of it.
// Add a word when a real product, brand or dish is being "fixed" into something else.
// Lowercase, no apostrophes ("gordon's" is checked as "gordons").

const GENERAL = `
a an and the of with in for on to or no non free from by plus per
pack packs packet packets bottle bottles can cans box boxes bag bags tray trays case cases crate crates
loaf loaves slice slices sliced piece pieces portion portions roll rolls tub tubs jar jars tin tins
sachet sachets carton cartons pouch refill refills combo combos meal meals deal deals special specials
value family kids kid single double triple quad extra large small medium regular mini maxi jumbo giant big
half quarter full whole each dozen kilo kilos litre litres liter liters gram grams
hot cold iced ice chilled frozen fresh warm spicy mild sweet sour salty savoury savory plain original
classic premium select selected reserve special limited edition vintage new old style
flavour flavours flavoured flavor flavors flavored assorted mixed mix variety natural light lite diet zero
sugar sugarless unsweetened low fat full cream skim skimmed long life lactose
dry still sparkling carbonated pressed crushed crush smooth smoothie strong extra
street square storm twist mint hills crisp creamy pocket balls ship ships three twist
late early martins danie harvest best fine good great quality house home made homemade farm
country garden mountain river valley ocean sun moon star night day morning summer winter spring
african africa south north east west town city road kasi mama papa gogo boss chef kitchen grill
take away takeaway express quick fast easy tasty crunchy crispy soft hard thin thick long round
flat tall short wild bold royal crown king queen club gold
red white black brown blue green yellow pink purple orange golden gold silver amber dark ruby rose
`;

const FOOD = `
bread brown white wholewheat wheat rye roll rolls bun buns scone scones muffin muffins cake cakes
biscuit biscuits cookie cookies rusk rusks wafer wafers cracker crackers chips crisps fries
chicken beef pork lamb mutton goat fish hake tuna pilchards sardines viennas vienna russian russians
polony wors boerewors sausage sausages burger burgers patty patties steak steaks rib ribs chop chops
mince stew curry gravy wings wing drumstick drumsticks thigh thighs breast breasts fillet fillets
liver livers gizzards kidneys trotters tripe oxtail bacon ham salami
kota kotas bunny chow pap vetkoek fatcakes fatcake magwinya amagwinya makoenya chakalaka atchar achaar
mogodu mala ulusu dombolo ujeqe umleqwa inyama skopo walkie talkie spatlo sphatlo skhambane scambane
shisa nyama braai phuthu putu stywe krummel isidudu umngqusho samp beans mielie mielies mealie mealies
maize meal morvite morogo maotwana kip kippies biltong droewors sosatie sosaties bobotie potjie potjiekos
koeksister koeksisters melktert vetkoeks umqombothi sorghum mageu mahewu magewu amasi maas
rice pasta macaroni spaghetti noodles flour sugar salt pepper oil cooking sunflower margarine butter
cheese cheddar gouda mozzarella egg eggs milk yoghurt yogurt custard jelly jam peanut butter honey syrup
tomato tomatoes onion onions potato potatoes cabbage spinach carrot carrots pumpkin butternut beetroot
lettuce garlic ginger chilli chillies peri lemon lime banana bananas apple apples orange oranges
grape grapes avocado avocados pear pears peach peaches mango mangoes pineapple pineapples watermelon
melon strawberry strawberries raspberry raspberries cranberry cranberries berry berries cherry cherries
litchi lychee granadilla guava naartjie kiwi coconut passion fruit fruits fruity apricot
vegetable vegetables veg salad salads soup soups sauce sauces chutney mayonnaise mayo ketchup mustard
barbecue bbq smoked grilled fried roasted toasted baked steamed boiled stuffed crumbed spiced spicy
vinegar cheese onion sweet chilli cream cheesy salted salt
sandwich sandwiches toastie toasties wrap wraps pizza pizzas pie pies samoosa samoosas samosa
breakfast lunch dinner supper snack snacks sweets chocolate chocolates candy lollipop lollipops
popcorn peanuts nuts cashews almonds raisins
`;

const DRINKS = `
drink drinks water juice juices soda tonic lemonade cordial squash nectar concentrate
tea teas coffee rooibos cappuccino latte espresso chocolate cocoa
cola coke energy energising energizing energiser energizer sports isotonic shot shots shooter shooters
beer beers lager lagers ale ales stout pilsner pils draught draft brew craft radler malt malts
cider ciders wine wines spirit spirits liqueur liqueurs cocktail cocktails cooler coolers spritzer
spritzers mixer mixers punch alcohol alcoholic
vodka gin rum whisky whiskey brandy cognac tequila sambuca sambuka schnapps aperitif vermouth
sherry port champagne bubbly prosecco
cabernet sauvignon merlot shiraz pinotage chardonnay chenin blanc rosé rose rosato rouge semi
moscato muscadel sweet natural blush perle frizzante secco seche brut demi
mojito daiquiri colada pina margarita cosmopolitan mimosa sangria sunrise sunset martini
aged blended scotch irish bourbon single malt years year yrs
`;

const BRANDS = `
coca fanta sprite stoney sparletta creme schweppes appletiser grapetiser twizza jive pepsi mirinda
sprite krest tab lipton fuze ceres liqui oros halls score dragon play monster redbull bull burn
powerade energade bos aquelle valpre bonaqua thirsti tropika fruitree clover parmalat danone inkomazi
albany sasko blossom tastic spekko iwisa ace jungle kelloggs weetbix rama stork koo rhodes allgold
knorr royco aromat maggi lays simba niknaks doritos fritos chappies ouma bakers tennis marie romany
lunch kitkat nestle cadbury beacon sunlight omo surf ariel handy domestos jik colgate aquafresh
lifebuoy protex dettol vaseline nivea huggies pampers always kotex twinsaver kfc nandos
castle lite milk stout carling black label hansa pilsener amstel heineken windhoek corona stella
artois miller flying fish brutal fruit savanna hunters redds redd bernini belgravia smirnoff
gordons gordon tanqueray bombay beefeater hendricks bulldog inverroche musgrave
klipdrift richelieu viceroy oudemeester mellow wood olof bergh chateau commando
jameson jamesons johnnie walker jack daniels daniel bells grants chivas regal glenfiddich glenlivet
glenmorangie singleton jb haig ballantines famous grouse jagermeister jager meister amarula
hennessy martell courvoisier remy martin bisquit captain morgan bacardi malibu absolut ciroc skyy
durkov russian bear nostrovia cruz sedgwicks old brown sherry
nederburg drostdy hof autumn harvest four cousins overmeer tassenberg robertson kwv zonnebloem
fleur cap fleurette chateau libertas pongracz graca cellar cask cellars kanonkop durbanville
wolftrap rupert rothschild delheim spier simonsig boschendal fairview backsberg
two oceans namaqua douglas green obikwa mainstay cane spirit valley wild africa
belgravia sweet wild clubman mayfair mokador aquelle halls guinness strongbow bernini cerveza
sol desperados hansa black crown adelpracht raindance rain dance letta electric iron
claire celine chanson valpre three ships threeships firstwatch kadette rumours cruz
hugo infusion infusions harrier honor diemersdal tall horse bastard angry monkey shoulder
founders pioneer stag swift tot dop crackling crackle cape johannisberger johannisberg
`;

const ALL = [GENERAL, FOOD, DRINKS, BRANDS].join(" ");

export const PRODUCT_WORDS: ReadonlySet<string> = new Set(
  ALL.split(/\s+/)
    .map((word) => word.trim().toLowerCase().replace(/'/g, ""))
    .filter(Boolean),
);

// Misspellings too far from the right word to be caught by the distance check.
export const KNOWN_MISSPELLINGS: Readonly<Record<string, string>> = {
  ernegy: "energy",
  enrgy: "energy",
  enegry: "energy",
  chiken: "chicken",
  chikken: "chicken",
  chickn: "chicken",
  sandwhich: "sandwich",
  sandwitch: "sandwich",
  tomatoe: "tomato",
  potatoe: "potato",
  brocolli: "broccoli",
  biscut: "biscuit",
  biscits: "biscuits",
};

// Till-slip short forms, written out in full.
export const ABBREVIATIONS: Readonly<Record<string, string>> = {
  swt: "sweet",
  flav: "flavour",
  smth: "smooth",
  nat: "natural",
  yrs: "years",
  chkn: "chicken",
  choc: "chocolate",
};

// Short forms that stay in capitals when a name in capitals is tidied.
export const KEEP_UPPERCASE: ReadonlySet<string> = new Set([
  "kwv",
  "vsop",
  "xo",
  "kfc",
  "nrb",
  "abv",
  "bbq",
  "ipa",
  "jb",
  "sa",
  "uk",
  "usa",
  "pet",
  "mkl",
]);
