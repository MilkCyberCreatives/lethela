// What Lethela Corner shows as products (owner, 30 Dec 2026: "Put products up please and have a buy
// for me option"). Lethela has no stock or price list of its own yet, so these are everyday goods
// a rider can buy at a shop nearby. They carry no price: the customer pays what the till slip says,
// inside the limit they set. To change what is offered, edit this list. Give an item a fixed price
// only once the owner has set one.
export const OWN_SHOP_SHELF = [
  {
    title: "Bread, milk and eggs",
    items: [
      "White bread 700g",
      "Brown bread 700g",
      "Fresh milk 2L",
      "Long-life milk 1L",
      "Eggs, tray of 30",
      "Eggs, 6 pack",
      "Margarine 500g",
      "Maas 2kg",
    ],
  },
  {
    title: "Pantry",
    items: [
      "Maize meal 5kg",
      "Rice 2kg",
      "White sugar 2.5kg",
      "Cake flour 2.5kg",
      "Cooking oil 2L",
      "Tea bags, box of 100",
      "Instant coffee 200g",
      "Salt 1kg",
      "Baked beans 410g",
      "Pilchards in tomato sauce 400g",
      "Soup powder",
      "Peanut butter 400g",
    ],
  },
  {
    title: "Fresh and frozen",
    items: [
      "Potatoes 2kg",
      "Onions 1kg",
      "Tomatoes 1kg",
      "Cabbage",
      "Bananas 1kg",
      "Frozen chicken pieces 2kg",
      "Polony 1kg",
      "Russians, pack",
    ],
  },
  {
    title: "Drinks and snacks",
    items: [
      "Cold drink 2L",
      "Still water 5L",
      "Fruit juice 1L",
      "Maize snack, large bag",
      "Potato chips, large bag",
      "Biscuits, pack",
    ],
  },
  {
    title: "Home and baby",
    items: [
      "Toilet paper, 9 rolls",
      "Washing powder 2kg",
      "Dishwashing liquid 750ml",
      "Bath soap, bar",
      "Toothpaste 100ml",
      "Candles, pack of 6",
      "Matches, pack of 10",
      "Nappies, pack",
      "Sanitary pads, pack",
    ],
  },
] as const;
