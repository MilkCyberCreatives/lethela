// Text of the vendor onboarding guide. The printable PDF in public/docs carries the same
// content; update both together. Keep fee figures out of this file: it is shown publicly.

export const VENDOR_GUIDE_PDF = "/docs/lethela-vendor-onboarding-guide.pdf";

export const vendorGuide = {
  intro:
    "Lethela is a local delivery marketplace. Customers order and pay online, and Lethela riders collect from your store and deliver to their door. This guide covers everything you need to go live.",
  terms: [
    { title: "Free to join", text: "No sign-up fee and no monthly fee." },
    { title: "No commission", text: "You receive your full menu prices." },
    { title: "No cash", text: "Customers pay online by instant EFT before you prepare." },
    {
      title: "We deliver",
      text: "Lethela riders collect and deliver. The delivery fee goes to the rider.",
    },
  ],
  serviceFeeNote:
    "Lethela's service is built into the price customers see. You always receive the full price you set.",
  steps: [
    {
      title: "Create your vendor account",
      text: "Go to lethela.co.za/vendors/register and sign up with your email and a password.",
    },
    {
      title: "Complete your store profile",
      text: "Add your store name, phone number, street address and area. Pin your store on the map so riders find you and delivery fees are accurate. Upload your logo and a photo of your storefront.",
    },
    {
      title: "Set your trading hours",
      text: "Enter opening and closing times for each day. Customers can only order while you are open. Use Temporarily closed when you need a break.",
    },
    {
      title: "Add your products",
      text: "Add each item with its name, size, price and category, plus a clear photo. Prices must match your in-store prices. Mark items out of stock when they run out.",
    },
    {
      title: "Go live, then add bank details",
      text: "Once your address, trading hours and at least one priced item are in, your store is approved and customers can order. Add bank details and any documents that apply to you before your first payout. Liquor stays hidden until Lethela checks your licence.",
    },
  ],
  checklist: [
    {
      item: "Store name, phone and WhatsApp number",
      who: "Every store",
      everyone: true,
      why: "Shown to customers and used by Lethela and riders to reach you.",
    },
    {
      item: "Street address and map pin",
      who: "Every store",
      everyone: true,
      why: "Riders collect here; the pin sets accurate delivery fees.",
    },
    {
      item: "Trading hours for each day",
      who: "Every store",
      everyone: true,
      why: "Orders are only taken while you are open.",
    },
    {
      item: "Product list with prices, sizes and photos",
      who: "Every store",
      everyone: true,
      why: "Your menu. A spreadsheet helps Lethela load large lists quickly.",
    },
    {
      item: "Logo and storefront photo",
      who: "Every store",
      everyone: true,
      why: "Builds trust and helps customers recognise you.",
    },
    {
      item: "Bank account details and bank confirmation letter",
      who: "Before first payout",
      everyone: true,
      why: "Payouts go only to a verified account in the business or owner's name.",
    },
    {
      item: "Owner ID and proof of address (under 3 months old)",
      who: "If Lethela asks",
      everyone: true,
      why: "Confirms who owns the store and protects your payouts.",
    },
    {
      item: "Valid liquor licence for your premises",
      who: "Sells alcohol",
      everyone: false,
      why: "Liquor stays hidden until Lethela has checked the licence and its expiry date.",
    },
    {
      item: "Certificate of Acceptability (food premises)",
      who: "Prepares food",
      everyone: false,
      why: "Required by health regulations for places that prepare or handle food.",
    },
    {
      item: "Municipal trading or spaza shop registration",
      who: "Where required",
      everyone: false,
      why: "Shows your store trades legally in your municipality.",
    },
    {
      item: "CIPC registration and tax or VAT number",
      who: "Registered businesses",
      everyone: false,
      why: "Lets Lethela match payouts and statements to your business.",
    },
  ],
  orderFlow: [
    {
      title: "Order paid",
      text: "The customer pays online. You get the order in your dashboard.",
    },
    { title: "Accept", text: "Accept quickly and start preparing." },
    { title: "Pack", text: "Seal the bag and mark it with the order number." },
    { title: "Hand over", text: "Give it to the Lethela rider, who confirms collection." },
    { title: "Get paid", text: "Once delivered, the order counts toward your next payout." },
  ],
  payouts:
    "Payouts are paid by EFT to your verified bank account for delivered orders. Your dashboard shows what is paid, pending and settled, so you can match every rand. Lethela confirms your payout schedule when your bank details are verified.",
  standards: {
    title: "Our shared standards",
    points: [
      "Prices on Lethela match your in-store prices.",
      "Only accept orders you can fulfil; mark sold-out items.",
      "Pack food and drinks safely, sealed and the right way up.",
      "Treat riders and customers with respect.",
    ],
  },
  alcohol: {
    title: "Selling alcohol responsibly",
    points: [
      "Sales are for adults 18 and older only.",
      "Riders may ask for ID at the door and will not hand over without it.",
      "Trade only within the hours your licence allows.",
      "Keep your licence current and upload each renewal.",
    ],
  },
  photos: {
    title: "Photos that sell",
    points: [
      "One product per photo, on a plain light background.",
      "Good daylight, in focus, the whole item in frame.",
      "Show the real pack size and label you sell.",
      "Logo: square, at least 500 by 500 pixels.",
    ],
  },
  tips: {
    title: "Tips for a strong start",
    points: [
      "Start with your best sellers, then grow the list.",
      "Use clear names with sizes, for example Coke 2L.",
      "Keep your phone on and the dashboard open while trading.",
      "Keep stock levels current so orders are never refused.",
    ],
  },
  whatsapp: "+27 72 390 8919",
  email: "support@lethela.co.za",
} as const;
