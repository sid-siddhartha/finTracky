// js/state.js — Global app state & constants
'use strict';

const STATE = {
  cryptoKey:        null,
  editIndex:        null,
  activeTagFilter:  'all',
  activeDateFilter: '',      // ISO date string 'YYYY-MM-DD', or '' for all
  currentPage:      1,
  isRec:            false,
  recFreq:          'monthly',
  recEndType:       'forever',
  pinBuf:           '',
  pinVisible:       false,
  lockTimer:        null,
  sessionEvents:    [],
  sortCol:          'date',
  sortDir:          'desc',
  entryType:        'expense',
  editingGoalId:    null,
  merchantCache:    [],
};

const CONSTANTS = {
  PAGE_SIZE: 15,
  IDLE_MS:   5 * 60 * 1000,
  MAX_LOG:   100,
  PIN_ATTEMPTS_WIPE: 5,
  PIN_COOLDOWN_MS:   60 * 60 * 1000, // 1 hour cooling period instead of wipe
};

// ── Income category map ───────────────────────────────
const INC_CAT_MAP = {
  'Employment':    ['Salary','Bonus','Overtime','Arrears','Incentive','Performance Pay','Commission','Gratuity','Leave Encashment','Medical Allowance','HRA','Travel Allowance','Joining Bonus','Severance Pay'],
  'Self-Employed': ['Freelance','Consulting','Business Income','Project Payment','Retainer','Stipend','Service Income','Professional Fee Received','Contract Payment'],
  'Investments':   ['Interest Income','FD Interest','RD Interest','Savings Account Interest','Dividends','Capital Gains','Rental Income','Mutual Fund Returns','Stock Sale','Crypto','Royalty Income','Bond Interest','PF Withdrawal','Insurance Maturity','PPF Maturity','NPS Withdrawal','ELSS Returns','Gold Returns'],
  'Side Income':   ['Tuition / Teaching','Content Creation','Referral Bonus','Cashback','Rewards','Survey Income','Affiliate Income','Reselling','Social Media Income','Part-Time Work'],
  'Transfers':     ['Transfer In','Received from Family','Received from Friend','Pocket Money','Spouse Transfer'],
  'Loans & Sale':  ['Loan Received','Asset Sale','Vehicle Sale','Property Sale','Old Items Sold'],
  'Other':         ['Gift Received','Refund','Reimbursement','Pension','Scholarship','Bursary','Insurance Claim','Lottery','Tax Refund','Advance Returned','Damage Compensation','Other Income'],
};

// ── Optional 3rd-level category detail ────────────────
// Keyed by the SUB-category value (e.g. "Uber"), not the top category, since
// the same detail options (vehicle type) apply across multiple ride apps.
// The picker only shows this extra step when the chosen sub-category has an
// entry here — most categories stay 2-level.
const SUB_CAT2_MAP = {
  'Uber':        ['Bike', 'Car', 'Auto'],
  'Ola':         ['Bike', 'Car', 'Auto'],
  'Rapido':      ['Bike', 'Car', 'Auto'],
  'Namma Yatri': ['Bike', 'Car', 'Auto'],
  'InDrive':     ['Bike', 'Car', 'Auto'],
  'BluSmart':    ['Car'],
  'Meru':        ['Car'],
};

// ── Expense sub-category map ──────────────────────────
const SUB_CAT_MAP = {
  // ── Food & Dining
  'Food':            ['Breakfast','Brunch','Lunch','Snacks','Dinner','Tiffin / Dabba','Street Food'],
  'Restaurant':      ['Dine In','Takeaway','Buffet','Drive Through','Fine Dining','Dhaba'],
  'Fast Food':       ['KFC','McDonald\'s','Domino\'s','Pizza Hut','Burger King','Subway','Taco Bell','Wendy\'s','Wow! Momo','Haldiram\'s','Jumboking','Other'],
  'Cafe':            ['Coffee','Tea','Cold Coffee','Snacks','Dessert','Starbucks','Cafe Coffee Day','Costa Coffee','Third Wave Coffee','Blue Tokai','Chai Point','Barista','Other Cafe'],
  'Food Delivery':   ['Swiggy','Zomato','Blinkit','Zepto','Instamart','BigBasket Now','Dunzo','Magicpin','EatSure','Other App'],
  'Drinks':          ['Water','Soda','Soft Drink','Fruit Juice','Coconut Water','Buttermilk','Milkshake','Smoothie','Energy Drink','Lassi','Tender Coconut','Beer','Wine','Spirits','Cocktail','Other'],

  // ── Groceries & Quick Commerce
  'Quick Commerce':  ['Blinkit','Zepto','Instamart (Swiggy)','BigBasket Now','Dunzo Daily','JioMart','DMart Ready','Flipkart Minutes','Other'],
  'Groceries':       ['Vegetables & Fruits','Dairy & Eggs','Meat & Fish','Grains & Pulses','Spices & Condiments','Snacks & Beverages','Oils & Ghee','Cleaning Supplies','Personal Items','Packaged Foods','Branded Store','Other'],

  // ── Transport
  'Travel':          ['Bus','Train','IRCTC','Flight','Metro / Bus','Auto','Boat / Ferry','Cycle Rickshaw'],
  'Taxi / Cab':      ['Uber','Ola','Rapido','BluSmart','Namma Yatri','InDrive','Meru','Ola Auto','Uber Auto','Other Cab'],
  'Fuel':            ['Petrol','Diesel','CNG','Electric Charge','HP Petrol Pump','Indian Oil','Bharat Petroleum'],
  'Parking':         ['Hourly','Daily','Monthly Pass','Valet','Airport Parking'],
  'Toll':            ['Highway Toll','FASTag Recharge','Bridge Toll','Expressway'],

  // ── Shopping
  'Shopping':        ['General Shopping','Household','Impulse Buy','Sale / Clearance','Other'],
  'Clothes':         ['Formal','Casual','Ethnic / Festive','Sports','Inner Wear','Winter Wear','Nightwear','Maternity','Children\'s Wear'],
  'Footwear':        ['Casual','Formal','Sports','Sandals & Slippers','Safety Shoes'],
  'Electronics':     ['Mobile','Laptop','Tablet','Smart Watch','Headphones','Earbuds','Camera','TV','Smart Speaker','Charger & Accessories','Other'],
  'Accessories':     ['Watch','Bag','Belt','Wallet','Sunglasses','Jewellery','Hair Accessories','Tie & Cufflinks'],
  'Home & Furniture':['Furniture','Home Appliances','Kitchen Accessories','Decor','Bedding & Linen','Lighting','Cleaning Tools','Repair / Maintenance','Plumbing','Electrical Work'],
  'Online Shopping': ['Amazon','Flipkart','Meesho','Myntra','Ajio','Nykaa','Snapdeal','Tata Cliq','Reliance Digital','Croma','Nykaa Fashion','Urbanic','Other'],
  'Fashion Brands':  ['H&M','Zara','Uniqlo','Levi\'s','Nike','Adidas','Puma','Reebok','Bata','Liberty','Campus','Woodland','Allen Solly','Van Heusen','U.S. Polo Assn.','Arrow','Peter England','Raymond','Manyavar','FabIndia','W','BIBA','Other Brand'],
  'Pharmacy':        ['Apollo Pharmacy','MedPlus','1mg','PharmEasy','Netmeds','Local Pharmacy','Other'],

  // ── Bills & Finance
  'Bills':           ['Electricity','Water','Gas / LPG','Internet','Mobile Recharge','Postpaid Bill','Broadband','Cable / DTH','Society Maintenance','Water Can','Piped Gas','Other'],
  'Rent':            ['Monthly Rent','Security Deposit','Brokerage','Maintenance Charges','Parking Charges'],
  'Loan EMI':        ['Home Loan','Car Loan','Personal Loan','Education Loan','Two-Wheeler Loan','Gold Loan','Credit Card EMI','Buy Now Pay Later (BNPL)'],
  'Insurance':       ['Health Insurance','Life Insurance','Vehicle Insurance','Home Insurance','Term Plan','ULIP','Critical Illness','Accidental Cover','Travel Insurance'],
  'Subscriptions':   ['Netflix','Hotstar','Prime Video','Spotify','YouTube Premium','JioCinema','Apple One','Apple Music','Audible','Google One','LinkedIn','Zee5','SonyLIV','Lenskart','Zomato Gold','Swiggy One','Other OTT','Cloud Storage','Software / SaaS','Newspaper / Magazine','Other'],
  'Bank Charges':    ['Annual Fee','Processing Fee','Late Payment Fee','Forex Charges','ATM Charges','Auto Debit','Standing Instruction','NACH','SIP','RD Installment','PPF','NPS Contribution','Other Deduction'],

  // ── Health
  'Health':          ['General Checkup','Blood Test','Health Package','Annual Health Screening','Vaccination'],
  'Medicine':        ['Prescription Medicine','OTC / General','Vitamins & Minerals','Supplements','Homeopathy','Ayurvedic / Herbal'],
  'Doctor Visit':    ['General Physician','Consultation Fee','Specialist','Cardiologist','Dermatologist','Gynaecologist','Orthopaedic','Paediatrician','Dental','Eye Care / Ophthalmologist','ENT','Neurologist','Psychiatrist','Physiotherapy','Dietician','Lab Test','Blood Work','Scan / X-Ray','MRI / CT Scan','Ultrasound','Surgery','Hospital Stay','Emergency'],
  'Gym / Fitness':   ['Gym Membership','Cult.fit','Gold\'s Gym','Anytime Fitness','Yoga Class','Pilates','Zumba','Swimming','Martial Arts','Sports Club','Fitness Equipment','Protein / Supplements','Personal Trainer'],
  'Mental Health':   ['Therapy / Counselling','Psychiatrist Fee','Meditation App','Headspace','Calm','Wellness Program','Other'],

  // ── Leisure
  'Movies':          ['PVR','INOX','Cinepolis','PVRINOX','Theatre','Drive-In','Online Rental','BookMyShow'],
  'Events':          ['Concert','Music Festival','Comedy Show','Sports Match','Exhibition','Art Show','Festival','Nightlife','Other'],
  'Vacations':       ['MakeMyTrip','Goibibo','Yatra','Cleartrip','Hotel / Stay','Flights','Train / Bus','Road Trip','Activities & Excursions','Food & Dining','Shopping','Visa & Documents','Travel Insurance','Other'],
  'Sports':          ['Match Tickets','Sports Gear','Club Membership','Cricket','Football','Tennis','Badminton','Swimming','Cycling','Running Gear'],
  'Entertainment':   ['Theme Park','Amusement Park','Gaming','Console Games','Board Games','Bowling','Escape Room','Karaoke','Laser Tag','Mini Golf','Other'],

  // ── Education & Growth
  'Books':           ['Fiction','Non-Fiction','Academic / Textbook','Self-Help','E-Book','Audiobook','Comics','Magazines','Children\'s Books'],
  'Courses':         ['Udemy','Coursera','upGrad','Unacademy','Byju\'s','WhiteHat Jr','Online Course','Workshop','Seminar','Certification','Exam Prep','Language Learning'],
  'Education':       ['School Fees','College Fees','Hostel Fees','Books & Stationery','Exam Fees','Coaching / Tuition','Uniform','School Supplies','Other'],
  'Stationery':      ['Pens & Pencils','Notebooks','Files & Folders','Art Supplies','Printer Ink & Paper','Whiteboard','Other'],

  // ── Personal Care
  'Personal Care':   ['Salon / Haircut','Haircut','Spa','Waxing','Facial','Threading','Manicure / Pedicure','Nail Art','Beard Grooming','Massage'],
  'Body Care':       ['Skincare','Face Wash','Moisturiser','Sunscreen','Toner & Serum','Perfume / Deodorant','Hair Care','Shampoo & Conditioner','Hair Oil','Body Wash','Beard Care','Cosmetics & Makeup','Nail Care','Razors & Blades','Feminine Hygiene','Other'],
  'Salon / Haircut': ['Haircut','Hair Colour','Hair Treatment','Beard Trim','Waxing','Bleach','Other'],

  // ── Family
  'Family':          ['Household Expenses','Groceries','Utilities','Daily Needs','Family Outing','Other'],
  'Kids':            ['School Fees','Stationery','Toys & Games','Children\'s Clothes','Activities & Classes','Healthcare','Baby Products','Formula / Baby Food','Childcare','Other'],
  'Parents':         ['Monthly Allowance','Medical Expenses','Gifts','Travel','Senior Care','Home Help','Other'],
  'Gifts':           ['Birthday','Anniversary','Festival / Diwali / Eid','Wedding','Baby Shower','Housewarming','Thank You','Corporate Gift','Other'],
  'Donations':       ['Charity / NGO','Temple / Religious','Mosque / Church','Crowdfunding','PM Relief Fund','Disaster Relief','Animal Welfare','Other'],

  // ── Pets
  'Pets':            ['Pet Food','Vet Consultation','Vaccination','Surgery / Treatment','Grooming','Pet Accessories','Pet Toys','Pet Insurance','Boarding / Daycare','Adoption Fee','Pet Medicines','Other'],

  // ── Stay
  'Hotel':           ['OYO','Treebo','Zostel','Hotel Room','Service Apartment','Hostel','Airbnb','MakeMyTrip Hotels','Guest House','Resort','Other'],
  'PG / Room Rent':  ['Monthly Rent','Security Deposit','Brokerage','Maintenance','Electricity','Water','Food Charges','Other'],

  // ── Work & Business
  'Office Expenses': ['Stationery','Internet','Co-working Space','Software Subscription','Hardware / Equipment','Team Meals','Courier / Delivery','Printing','Client Gifts','Other'],
  'Business':        ['Raw Material','Inventory','Marketing & Ads','Staff Salaries','Logistics','Professional Fees','Rent','Utilities','Packaging','Returns / Refunds','Other'],

  // ── Vehicle
  'Vehicle':         ['Service / Maintenance','Repair','Spare Parts','Car Wash','RC Renewal','Insurance Renewal','Pollution Check','Fastag Recharge','Accessories & Upgrades','Tyre Replacement','Battery Replacement','Other'],

  // ── Taxes & Legal
  'Taxes':           ['Income Tax','Advance Tax','Property Tax','GST Payment','Professional Tax','TDS','Capital Gains Tax','Stamp Duty','Other'],
  'Legal Fees':      ['Lawyer / Advocate Fees','Notary','Court Fees','Documentation','Property Registration','Stamp Paper','Other'],

  // ── Investments (outflow)
  'Investments':     ['Mutual Fund SIP','Lump Sum MF','Stocks Purchase','Fixed Deposit','Recurring Deposit','Gold / Silver','Digital Gold','Crypto Purchase','Bonds / Debentures','Real Estate','PPF Contribution','NPS','ELSS','SGBs (Gold Bonds)','Other'],
};

// ── Payment mode sub-options ──────────────────────────
const PAY_SUB_MAP = {
  'UPI':           ['PhonePe','Google Pay','Paytm','BHIM','Amazon Pay','CRED','Super.money','MobiKwik','Navi','WhatsApp Pay','Other UPI'],
  'Card':          ['Debit Card','Credit Card','Prepaid Card'],
  'Wallet':        ['Paytm Wallet','Amazon Pay Wallet','PhonePe Wallet','MobiKwik','Airtel Money','Jio Money','FreeCharge','Other Wallet'],
  'Bank Transfer': ['NEFT','RTGS','IMPS','Cheque'],
  'Bank App':      ['HDFC NetBanking','SBI YONO','ICICI iMobile','Axis Mobile','Kotak Net','IndusInd','PNB ONE','BOB World','Canara ai1','Union Bank Vyom','IDFC FIRST Mobile','Yes Bank','IDBI Bank','Federal FedMobile','RBL MoBank','Bandhan Bank','AU 0101','DBS Digibank','Standard Chartered','HSBC India','Citibank','Other Bank App'],
  'Auto Debit':    ['NACH/ECS','Standing Instruction','Auto Pay','Direct Debit'],
};
