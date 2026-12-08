# Data Migration Review Report

## Overview

- **Rounds Extracted**: 11
- **Total Round Entries**: 227
- **Total Businesses**: 152
- **Status Breakdown**: {'active': 132, 'removed': 10, 'paused': 4, 'onRequest': 6}

## 1. Business Status Classifications

### Removed Businesses (5)
- **Ims Windows** (Castle Hill): No longer cleaned / finished
- **Douglass Hanly Moir** (St Marys): Contract terminated 27.7.26
- **Hair Trauma (Kylies) Hair Salon** (St Marys): Closed / unknown new name
- **Howard Storage** (Castle Hill): Finished according to Gary
- **Forty Winks Marsden Park** (Marsden Park): Closed site
- **Hungry Jacks North Parramatta** (North Parramatta): Gary handles this job (not contractor run)
- **St Marys News Agents** (St Marys): Removed from list
- **Phil Asian Supermarket** (St Marys): Asked not to do it
- **Sapphire Wood Auburn** (Auburn): Closed site 3/8/26
- **Optus St Marys** (St Marys): No longer wants window cleaning 3/7/26

### Paused Businesses (3 unique brands)
- **Dee's Charcoal Chicken Minchinbury** (Minchinbury): Temporary closed due to fire / waiting on reopen
- **JP Colour Bar** (St Marys): On pause due to personal life
- **St Marys Prestige Body Repairs** (St Marys): Closed temporary due to fire
- **Dee's Charcoal Chicken Ropes Crossing** (Ropes Crossing): Temporary closed due to fire / waiting on reopen

### On-Request Businesses
- **Cleopatra Fashion** (St Marys): Ask first / could not find site
- **Custom Design** (Castle Hill): Cleaned on request
- **Barber Haven** (St Marys): Cleaned on request
- **Mens Hairdresser** (St Marys): Cleaned on request
- **Golden Chop Sticks** (St Marys): ON REQUEST
- **Hairdresser** (St Marys): On Request- Ask

## 2. Merged & Normalized Business Names

| Round | Row | Original Spreadsheet Name | Canonical Clean Name | Suburb |
| --- | --- | --- | --- | --- |
| MON1 | 6 | BEACON LIGHTING | Beacon Lighting | Castle Hill |
| MON1 | 7 | FORTY WINKS | Forty Winks Castle Hill | Castle Hill |
| MON1 | 8 | WOODBURY HOUSE | Woodbury House | Castle Hill |
| MON1 | 9 | Nash BBQ & Fire | Nash Bbq & Fire | Castle Hill |
| MON1 | 10 | IMS WINDOWS | Ims Windows | Castle Hill |
| MON1 | 11 | CARPET CALL | Carpet Call | Castle Hill |
| MON1 | 13 | Xs Exspresso | Xs Espresso Plumpton | Plumpton |
| MON1 | 14 | POST OFFICE | Post Office Plumpton | Plumpton |
| MON1 | 15 | Thaitory | ThaiTory Plumpton | Plumpton |
| MON1 | 16 | Pizza Bakery | Pizza Bakery Plumpton | Plumpton |
| MON1 | 19 | INSTANT MEGA CASH | Instant Mega Cash Emerton | Emerton |
| MON1 | 21 | ROOTY HILL MEDICAL CENTRE INC SURGERY | Rooty Hill Medical Centre | Rooty Hill |
| MON1 | 22 | ROOTY HILL  IGA | Rooty Hill IGA | Rooty Hill |
| MON1 | 23 | MELCHRISHEL BAKERY | Melchrishel Bakery | Rooty Hill |
| MON1 | 26 | NOVA EMPLOYMENT Level 1 / 50 Chapel Street | NOVA Employment St Marys | St Marys |
| MON1 | 29 | Xs Exspresso | Xs Espresso Minchinbury | Minchinbury |
| MON1 | 30 | Dee's charcoal chicken | Dee's Charcoal Chicken Minchinbury | Minchinbury |
| MON1 | 31 | Product of Italy | Product of Italy Minchinbury | Minchinbury |
| FRI1 | 8 | SPECSAVER | Specsaver | St Marys |
| FRI1 | 9 | MODO HANDBAGS | Modo Handbags | St Marys |
| FRI1 | 10 | FRESH NAILS | Fresh Nails | St Marys |
| FRI1 | 12 | Priceline | Priceline Pharmacy St Marys | St Marys |
| FRI1 | 14 | ESSENTIAL LOCKSMITHS | Essential Locksmiths | St Marys |
| FRI1 | 15 | SKIN ESSENTIALS | Skin Essentials | St Marys |
| FRI1 | 17 | TAX TODAY | Tax Today | St Marys |
| FRI1 | 18 | MORTGAGE CHOICE | Mortgage Choice | St Marys |
| FRI1 | 19 | LAING & SIMMONS | Laing & Simmons St Marys | St Marys |
| FRI1 | 20 | LAING & SIMMONS | Laing & Simmons St Marys | St Marys |
| FRI1 | 21 | CENTURY 21 REAL ESTATE | Century 21 Real Estate | St Marys |
| FRI1 | 22 | FRENZ CAFE | Frenz Cafe | St Marys |
| FRI1 | 23 | StMarys Dental Surgery | Stmarys Dental Surgery | St Marys |
| FRI1 | 24 | SMTC (TOWN CENTRE) | Smtc (Town Centre) | St Marys |
| FRI1 | 25 | MONEY PLUS | Money Plus | St Marys |
| FRI1 | 26 | DOUGLASS HANLY MOIR | Douglass Hanly Moir | St Marys |
| FRI1 | 27 | TERRY WHITE CHEMIST | Terry White Chemist | St Marys |
| FRI1 | 28 | SKYES HAIR SALON | Skyes Hair Salon | St Marys |
| FRI1 | 29 | INSTANT MEGA CASH | Instant Mega Cash St Marys | St Marys |
| FRI1 | 30 | DENTIST ON QUEEN | Dentist On Queen | St Marys |
| FRI1 | 31 | STMARYS FISH MARKET | St Marys Fish Market | St Marys |
| FRI1 | 32 | RAY White REALESTATE | Ray White Real Estate | St Marys |
| FRI1 | 33 | BZ TECH COMPUTERS | Bz Tech Computers | St Marys |
| FRI1 | 34 | HEAVENLY CELEBRATIONS | Heavenly Celebrations | St Marys |
| FRI1 | 35 | UNTAMED FLOWERS | Untamed Flowers | St Marys |
| FRI1 | 36 | MARK KELADA CONVEY | Mark Kelada Convey | St Marys |
| FRI1 | 37 | AUSSIE Home Loans | Aussie Home Loans | St Marys |
| FRI1 | 38 | HAIR OPTIONS | Hair Options | St Marys |
| FRI1 | 39 | JP COLOUR BAR & HAIR | JP Colour Bar | St Marys |
| FRI1 | 40 | Enhanced Supplements | Enhance Supplements | St Marys |
| FRI1 | 41 | Anglicare opp/shop | Anglicare op/shop | St Marys |
| FRI1 | 42 | HUSTLED PILATES | Hustled Pilates | St Marys |
| FRI1 | 45 | PRECISION SPECS | Precision Specs | St Marys |
| FRI1 | 47 | RONNIES PIZZA | Ronnies Pizza | St Marys |
| FRI1 | 48 | MONFARVILLE POST OFFICE | Monfarville Post Office | St Marys |
| MON2 | 15 | Xs Exspresso | Xs Espresso Minchinbury | Minchinbury |
| MON2 | 16 | SOULTE BAKERY | Soulte Bakery | Minchinbury |
| MON2 | 19 | ADLER SHEET METAL | Adler Sheet Metal | St Marys |
| MON2 | 21 | Xs Espresso | Xs Espresso Plumpton | Plumpton |
| MON2 | 22 | ThaiTory | ThaiTory Plumpton | Plumpton |
| MON2 | 23 | Gongcha | Gongcha Plumpton | Plumpton |
| MON2 | 24 | Health Partner | Health Partner Plumpton | Plumpton |
| MON2 | 26 | Tobacconist | Bidwill Tobacconist | Bidwill |
| MON2 | 28 | INSTANT MEGA CASH | Instant Mega Cash St Marys | St Marys |
| MON2 | 29 | Phone Repairs | Morries Phone Repairs Emerton | Emerton |
| MON2 | 31 | CARTRIDGE WORLD | Cartridge World | St Marys |
| MON2 | 33 | BROASTERS CHICKEN | Broasters Chicken St Marys | St Marys |
| MON2 | 34 | TAG realestate St Marys | TAG Real Estate St Marys | St Marys |
| MON2 | 35 | Health smart Pharmacy | Health Smart Pharmacy | St Marys |
| MON2 | 37 | LAING & SIMMONS | Laing & Simmons Ropes Crossing | Ropes Crossing |
| MON2 | 38 | Dee's charcoal chicken | Dee's Charcoal Chicken Ropes Crossing | Ropes Crossing |
| MON2 | 40 | LAING & SIMMONS | Laing & Simmons Caddens Corner | Caddens |
| MON2 | 42 | Product of Italy | Product of Italy Minchinbury | Minchinbury |
| FRI2 | 8 | Product of Italy | Product of Italy Penrith | Penrith |
| FRI2 | 9 | NOVA. 8.30am | NOVA Employment Penrith | Penrith |
| FRI2 | 12 | CENTURY 21 REAL ESTATE | Century 21 Real Estate | St Marys |
| FRI2 | 13 | COMPASSIONATE FUNERALS | Compassionate Funerals | St Marys |
| FRI2 | 14 | MORTGAGE CHOICE | Mortgage Choice | St Marys |
| FRI2 | 15 | SMTC (TOWN CENTRE) | Smtc (Town Centre) | St Marys |
| FRI2 | 16 | INSTANT MEGA CASH | Instant Mega Cash St Marys | St Marys |
| FRI2 | 17 | JENNICA NAILS | Jennica Nails | St Marys |
| FRI2 | 18 | Ned's Butchery | Ned'S Butchery | St Marys |
| FRI2 | 19 | KINGSMAN SUPERMARKET | Kingsman Supermarket | St Marys |
| FRI2 | 20 | STMARYS FISH MARKET | St Marys Fish Market | St Marys |
| FRI2 | 25 | MORRIS PHARMACY | Morris Pharmacy | St Marys |
| FRI2 | 26 | SYDNEY ST MEDICAL CENTRE | Sydney St Medical Centre | St Marys |
| FRI2 | 27 | DIAMOND DOG | Diamond Dog | St Marys |
| FRI2 | 28 | TROYS SCHOOL CLOTHING | Troys School Clothing | St Marys |
| FRI2 | 30 | Enhanced Supplements | Enhance Supplements | St Marys |
| FRI2 | 31 | Anglicare opp/shop | Anglicare op/shop | St Marys |
| FRI2 | 32 | HEAVENLY CELEBRATIONS | Heavenly Celebrations | St Marys |
| FRI2 | 33 | MARK KELADA CONVEY | Mark Kelada Convey | St Marys |
| FRI2 | 34 | HAIR TRAUMA (KYLIES) HAIR SALON | Hair Trauma (Kylies) Hair Salon | St Marys |
| FRI2 | 35 | HAIR OPTIONS | Hair Options | St Marys |
| FRI2 | 38 | RONNIES PIZZA | Ronnies Pizza | St Marys |
| MON3 | 6 | OZ DESIGN FURNITURE | Oz Design Furniture | Castle Hill |
| MON3 | 7 | SNOOZE FURNITURE | Snooze Furniture | Castle Hill |
| MON3 | 8 | EARLY SETTLER | Early Settler | Castle Hill |
| MON3 | 9 | LOUNGE LOVERS | Lounge Lovers | Castle Hill |
| MON3 | 11 | Sapphire Wood | Sapphire Wood Castle Hill | Castle Hill |
| MON3 | 12 | HOWARD STORAGE | Howard Storage | Castle Hill |
| MON3 | 14 | BEACON LIGHTING | Beacon Lighting | Castle Hill |
| MON3 | 15 | BEDS & DREAMS | Beds & Dreams | Castle Hill |
| MON3 | 16 | IMS WINDOWS | Ims Windows | Castle Hill |
| MON3 | 17 | CARPET CALL | Carpet Call | Castle Hill |
| MON3 | 19 | Xs Espresso | Xs Espresso Plumpton | Plumpton |
| MON3 | 20 | POST OFFICE | Post Office Plumpton | Plumpton |
| MON3 | 21 | Thai Tory | ThaiTory Plumpton | Plumpton |
| MON3 | 22 | Pizza Bakery | Pizza Bakery Plumpton | Plumpton |
| MON3 | 24 | INSTANT MEGA CASH | Instant Mega Cash Emerton | Emerton |
| MON3 | 26 | ROOTY HILL MEDICAL CENTRE | Rooty Hill Medical Centre | Rooty Hill |
| MON3 | 28 | Xs Exspresso | Xs Espresso Minchinbury | Minchinbury |
| MON3 | 29 | Dee's charcoal chicken | Dee's Charcoal Chicken Minchinbury | Minchinbury |
| MON3 | 30 | Product of Italy | Product of Italy Minchinbury | Minchinbury |
| MON3 | 34 | Forty Winks | Forty Winks Prospect | Prospect |
| FRI3 | 8 | GLORIA JEANS | Gloria Jeans | St Marys |
| FRI3 | 9 | SPECSAVER | Specsaver | St Marys |
| FRI3 | 10 | FRESH NAILS | Fresh Nails | St Marys |
| FRI3 | 11 | PROFESSIONAL Nails | Professional Nails | St Marys |
| FRI3 | 12 | Doves Jewller | Doves Jeweller | St Marys |
| FRI3 | 15 | ESSENTIAL LOCKSMITHS | Essential Locksmiths | St Marys |
| FRI3 | 17 | MONEY PLUS | Money Plus | St Marys |
| FRI3 | 18 | DOUGLASS HANLY MOIR | Douglass Hanly Moir | St Marys |
| FRI3 | 19 | FRENZ CAFE | Frenz Cafe | St Marys |
| FRI3 | 20 | AUSSIE Home Loans | Aussie Home Loans | St Marys |
| FRI3 | 21 | MARK KELADA CONVEY | Mark Kelada Convey | St Marys |
| FRI3 | 22 | UNTAMED FLOWERS | Untamed Flowers | St Marys |
| FRI3 | 23 | MICHAEL O'DOHERTY SOLICITORS | Michael O'Doherty Solicitors | St Marys |
| FRI3 | 24 | HEAVENLY CELEBRATIONS | Heavenly Celebrations | St Marys |
| FRI3 | 25 | Ray White REALESTATE | Ray White Real Estate | St Marys |
| FRI3 | 26 | CENTURY 21 REAL ESTATE | Century 21 Real Estate | St Marys |
| FRI3 | 27 | TAX TODAY | Tax Today | St Marys |
| FRI3 | 28 | MORTGAGE CHOICE | Mortgage Choice | St Marys |
| FRI3 | 29 | LAING & SIMMONS | Laing & Simmons St Marys | St Marys |
| FRI3 | 30 | LAING & SIMMONS | Laing & Simmons St Marys | St Marys |
| FRI3 | 31 | SMTC (TOWN CENTRE) | Smtc (Town Centre) | St Marys |
| FRI3 | 33 | HAIR OPTIONS | Hair Options | St Marys |
| FRI3 | 34 | JP COLOUR BAR & HAIR | JP Colour Bar | St Marys |
| FRI3 | 36 | Anglicare opp/shop | Anglicare op/shop | St Marys |
| FRI3 | 38 | PRECISION SPECS | Precision Specs | St Marys |
| FRI3 | 39 | STMARYS FISH MARKET | St Marys Fish Market | St Marys |
| FRI3 | 40 | INSTANT MEGA CASH | Instant Mega Cash St Marys | St Marys |
| FRI3 | 41 | DENTIST ON QUEEN | Dentist On Queen | St Marys |
| FRI3 | 42 | SKYES HAIR SALON | Skyes Hair Salon | St Marys |
| FRI3 | 44 | RONNIES PIZZA | Ronnies Pizza | St Marys |
| MON4 | 7 | SOULTE BAKERY | Soulte Bakery | Minchinbury |
| MON4 | 8 | Xs Exspresso | Xs Espresso Minchinbury | Minchinbury |
| MON4 | 9 | Dee's charcoal chicken | Dee's Charcoal Chicken Minchinbury | Minchinbury |
| MON4 | 10 | Reni's | Reni'S | Minchinbury |
| MON4 | 11 | Product of Italy | Product of Italy Minchinbury | Minchinbury |
| MON4 | 13 | FORTY WINKS | Forty Winks Marsden Park | Marsden Park |
| MON4 | 15 | Hungy Jacks | Hungry Jacks North Parramatta | North Parramatta |
| MON4 | 17 | Xs Espresso | Xs Espresso Plumpton | Plumpton |
| MON4 | 18 | ThaiTory | ThaiTory Plumpton | Plumpton |
| MON4 | 19 | Gongcha | Gongcha Plumpton | Plumpton |
| MON4 | 20 | Health Partner | Health Partner Plumpton | Plumpton |
| MON4 | 22 | INSTANT MEGA CASH | Instant Mega Cash Emerton | Emerton |
| MON4 | 23 | Morries Phone repairs | Morries Phone Repairs Emerton | Emerton |
| MON4 | 25 | ADLER SHEET METAL | Adler Sheet Metal | St Marys |
| MON4 | 27 | LAING & SIMMONS | Laing & Simmons Ropes Crossing | Ropes Crossing |
| MON4 | 29 | BROASTERS CHICKEN | Broasters Chicken St Marys | St Marys |
| MON4 | 30 | Lang& Simmons Caddends | Laing & Simmons Caddens Corner | Caddens |
| MON4 | 32 | Cassandra cafe | Cassandra Cafe | St Marys |
| FRI4 | 8 | Hungy Jacks | Hungry Jacks St Marys | St Marys |
| FRI4 | 9 | MARK KELADA CONVEY | Mark Kelada Convey | St Marys |
| FRI4 | 10 | HEAVENLY CELEBRATIONS | Heavenly Celebrations | St Marys |
| FRI4 | 11 | CENTURY 21 REAL ESTATE | Century 21 Real Estate | St Marys |
| FRI4 | 12 | COMPASSIONATE FUNERALS | Compassionate Funerals | St Marys |
| FRI4 | 13 | MORTGAGE CHOICE | Mortgage Choice | St Marys |
| FRI4 | 15 | SMTC (TOWN CENTRE) | Smtc (Town Centre) | St Marys |
| FRI4 | 18 | HAIR OPTIONS | Hair Options | St Marys |
| FRI4 | 19 | Enhanced Supplements | Enhance Supplements | St Marys |
| FRI4 | 20 | INSTANT MEGA CASH | Instant Mega Cash St Marys | St Marys |
| FRI4 | 22 | ST MARYS News Agents | St Marys News Agents | St Marys |
| FRI4 | 24 | CENTRECARE PHARMACY (9:00) | Centrecare Pharmacy (9:00) | St Marys |
| FRI4 | 25 | OMID ALTERATIONS | Omid Alterations | St Marys |
| FRI4 | 26 | ST MARYS FISH MARKET | St Marys Fish Market | St Marys |
| FRI4 | 27 | ANGELINAS HAIR SALON | Angelinas Hair Salon | St Marys |
| FRI4 | 28 | Ned's Butchery | Ned'S Butchery | St Marys |
| FRI4 | 29 | ST MARYS PHARMACY | St Marys Pharmacy | St Marys |
| FRI4 | 34 | MORRIS PHARMACY | Morris Pharmacy | St Marys |
| FRI4 | 35 | SYDNEY ST MEDICAL CENTRE | Sydney St Medical Centre | St Marys |
| FRI4 | 36 | DIAMOND DOG | Diamond Dog | St Marys |
| FRI4 | 37 | TROYS SCHOOL CLOTHING | Troys School Clothing | St Marys |
| FRI4 | 39 | RONNIES PIZZA | Ronnies Pizza | St Marys |
| FRI4 | 40 | CHICKEN SHOP | Chicken Shop | St Marys |
| FRI4 | 41 | RABz Tobacco | Rabz Tobacco | St Marys |
| FRI4 | 43 | Reni's | Reni'S | Minchinbury |
| MON5 | 5 | Xs Espresso | Xs Espresso Plumpton | Plumpton |
| MON5 | 6 | ThaiTory | ThaiTory Plumpton | Plumpton |
| MON5 | 8 | INSTANT MEGA CASH | Instant Mega Cash Emerton | Emerton |
| MON5 | 9 | BROASTERS CHICKEN | Broasters Chicken Emerton | Emerton |
| MON5 | 11 | Xs Exspresso | Xs Espresso Minchinbury | Minchinbury |
| MON5 | 12 | Dee's charcoal chicken | Dee's Charcoal Chicken Minchinbury | Minchinbury |
| FRI5 | 8 | CENTURY 21 REAL ESTATE | Century 21 Real Estate | St Marys |
| FRI5 | 9 | MORTGAGE CHOICE | Mortgage Choice | St Marys |
| FRI5 | 10 | SMTC (TOWN CENTRE) | Smtc (Town Centre) | St Marys |
| FRI5 | 11 | INSTANT MEGA CASH | Instant Mega Cash St Marys | St Marys |
| FRI5 | 12 | ST MARYS FISH MARKET | St Marys Fish Market | St Marys |
| FRI5 | 13 | ANGELINAS HAIR SALON | Angelinas Hair Salon | St Marys |
| FRI5 | 15 | HEAVENLY CELEBRATIONS | Heavenly Celebrations | St Marys |
| FRI5 | 16 | MARK KELADA CONVEY | Mark Kelada Convey | St Marys |
| FRI5 | 17 | HAIR OPTIONS | Hair Options | St Marys |
| FRI5 | 18 | Enhance Suppements | Enhance Supplements | St Marys |
| FRI5 | 21 | RONNIES PIZZA | Ronnies Pizza | St Marys |
| MONTHLY1 | 8 | PRODUCT OF ITALY | Product of Italy Box Hill | Box Hill |
| MONTHLY1 | 9 | DURKS CAFE | Durks Cafe | Box Hill |
| MONTHLY1 | 12 | PRODUCT OF ITALY | Product of Italy Kellyville | Kellyville |
| MONTHLY1 | 13 | PRODUCT OF ITALY | Product of Italy Kellyville | Kellyville |
| MONTHLY1 | 15 | TAG realestate STH WENTWORTHVLLE | TAG Real Estate South Wentworthville | South Wentworthville |
| MONTHLY1 | 17 | Sapphire Wood- AUBURN CENTRE | Sapphire Wood Auburn | Auburn |
| MONTHLY1 | 19 | COURTYARD ARCADE (Raine & Horne) | Courtyard Arcade (Raine & Horne) | St Marys |
| MONTHLY1 | 20 | GREATER WEST PHYSIO | Greater West Physio | St Marys |

## 3. Price Differences (Round Sheet Wins)

| Business | Suburb | Round | Round Price | Reference Price | Decision |
| --- | --- | --- | --- | --- | --- |
| Beacon Lighting | Castle Hill | MON1 | $15.00 | $45.00 | Round price adopted (round sheet wins) |
| Forty Winks Castle Hill | Castle Hill | MON1 | $30.00 | $50.00 | Round price adopted (round sheet wins) |
| Woodbury House | Castle Hill | MON1 | $25.00 | $10.00 | Round price adopted (round sheet wins) |
| Nash Bbq & Fire | Castle Hill | MON1 | $80.00 | $35.00 | Round price adopted (round sheet wins) |
| Ims Windows | Castle Hill | MON1 | $25.00 | $40.00 | Round price adopted (round sheet wins) |
| Carpet Call | Castle Hill | MON1 | $30.00 | $60.00 | Round price adopted (round sheet wins) |
| Xs Espresso Plumpton | Plumpton | MON1 | $35.00 | $15.00 | Round price adopted (round sheet wins) |
| Post Office Plumpton | Plumpton | MON1 | $25.00 | $30.00 | Round price adopted (round sheet wins) |
| ThaiTory Plumpton | Plumpton | MON1 | $30.00 | $35.00 | Round price adopted (round sheet wins) |
| Plumpton Dental | Plumpton | MON1 | $15.00 | $40.00 | Round price adopted (round sheet wins) |
| Instant Mega Cash Emerton | Emerton | MON1 | $10.00 | $20.00 | Round price adopted (round sheet wins) |
| Rooty Hill Medical Centre | Rooty Hill | MON1 | $75.00 | $30.00 | Round price adopted (round sheet wins) |
| Rooty Hill IGA | Rooty Hill | MON1 | $45.00 | $75.00 | Round price adopted (round sheet wins) |
| Melchrishel Bakery | Rooty Hill | MON1 | $20.00 | $45.00 | Round price adopted (round sheet wins) |
| NOVA Employment St Marys | St Marys | MON1 | $75.00 | $30.00 | Round price adopted (round sheet wins) |
| Revolution Gym | St Marys | MON1 | $35.00 | $10.00 | Round price adopted (round sheet wins) |
| Xs Espresso Minchinbury | Minchinbury | MON1 | $65.00 | $30.00 | Round price adopted (round sheet wins) |
| Dee's Charcoal Chicken Minchinbury | Minchinbury | MON1 | $30.00 | $35.00 | Round price adopted (round sheet wins) |
| Modo Handbags | St Marys | FRI1 | $5.00 | $10.00 | Round price adopted (round sheet wins) |
| Fresh Nails | St Marys | FRI1 | $10.00 | $35.00 | Round price adopted (round sheet wins) |
| Doves Jeweller | St Marys | FRI1 | $30.00 | $10.00 | Round price adopted (round sheet wins) |
| Essential Locksmiths | St Marys | FRI1 | $15.00 | $10.00 | Round price adopted (round sheet wins) |
| Tax Today | St Marys | FRI1 | $15.00 | $10.00 | Round price adopted (round sheet wins) |
| Laing & Simmons St Marys | St Marys | FRI1 | $15.00 | $5.00 | Round price adopted (round sheet wins) |
| Laing & Simmons St Marys | St Marys | FRI1 | $15.00 | $5.00 | Round price adopted (round sheet wins) |
| Century 21 Real Estate | St Marys | FRI1 | $55.00 | $10.00 | Round price adopted (round sheet wins) |
| Frenz Cafe | St Marys | FRI1 | $15.00 | $10.00 | Round price adopted (round sheet wins) |
| Stmarys Dental Surgery | St Marys | FRI1 | $15.00 | $5.00 | Round price adopted (round sheet wins) |
| Smtc (Town Centre) | St Marys | FRI1 | $25.00 | $10.00 | Round price adopted (round sheet wins) |
| Money Plus | St Marys | FRI1 | $50.00 | $20.00 | Round price adopted (round sheet wins) |
| Douglass Hanly Moir | St Marys | FRI1 | $20.00 | $10.00 | Round price adopted (round sheet wins) |
| Skyes Hair Salon | St Marys | FRI1 | $20.00 | $15.00 | Round price adopted (round sheet wins) |
| Instant Mega Cash St Marys | St Marys | FRI1 | $15.00 | $12.00 | Round price adopted (round sheet wins) |
| St Marys Fish Market | St Marys | FRI1 | $8.00 | $10.00 | Round price adopted (round sheet wins) |
| Ray White Real Estate | St Marys | FRI1 | $25.00 | $10.00 | Round price adopted (round sheet wins) |
| Bz Tech Computers | St Marys | FRI1 | $7.00 | $25.00 | Round price adopted (round sheet wins) |
| Heavenly Celebrations | St Marys | FRI1 | $15.00 | $25.00 | Round price adopted (round sheet wins) |
| Untamed Flowers | St Marys | FRI1 | $15.00 | $30.00 | Round price adopted (round sheet wins) |
| Mark Kelada Convey | St Marys | FRI1 | $5.00 | $10.00 | Round price adopted (round sheet wins) |
| Aussie Home Loans | St Marys | FRI1 | $20.00 | $15.00 | Round price adopted (round sheet wins) |
| Hair Options | St Marys | FRI1 | $15.00 | $10.00 | Round price adopted (round sheet wins) |
| Enhance Supplements | St Marys | FRI1 | $15.00 | $8.00 | Round price adopted (round sheet wins) |
| Anglicare op/shop | St Marys | FRI1 | $30.00 | $15.00 | Round price adopted (round sheet wins) |
| Hustled Pilates | St Marys | FRI1 | $25.00 | $10.00 | Round price adopted (round sheet wins) |
| Phone Centre | St Marys | FRI1 | $15.00 | $10.00 | Round price adopted (round sheet wins) |
| Precision Specs | St Marys | FRI1 | $10.00 | $20.00 | Round price adopted (round sheet wins) |
| Ronnies Pizza | St Marys | FRI1 | $15.00 | $25.00 | Round price adopted (round sheet wins) |
| Coco Beautibar | Minchinbury | MON2 | $35.00 | $90.00 | Round price adopted (round sheet wins) |
| Xs Espresso Minchinbury | Minchinbury | MON2 | $65.00 | $30.00 | Round price adopted (round sheet wins) |
| Soulte Bakery | Minchinbury | MON2 | $100.00 | $70.00 | Round price adopted (round sheet wins) |
| Adler Sheet Metal | St Marys | MON2 | $35.00 | $5.00 | Round price adopted (round sheet wins) |
| Xs Espresso Plumpton | Plumpton | MON2 | $35.00 | $15.00 | Round price adopted (round sheet wins) |
| ThaiTory Plumpton | Plumpton | MON2 | $30.00 | $35.00 | Round price adopted (round sheet wins) |
| Gongcha Plumpton | Plumpton | MON2 | $30.00 | $35.00 | Round price adopted (round sheet wins) |
| Health Partner Plumpton | Plumpton | MON2 | $35.00 | $25.00 | Round price adopted (round sheet wins) |
| Instant Mega Cash St Marys | St Marys | MON2 | $10.00 | $12.00 | Round price adopted (round sheet wins) |
| St Marys Prestige Body Repairs | St Marys | MON2 | $30.00 | $15.00 | Round price adopted (round sheet wins) |
| Broasters Chicken St Marys | St Marys | MON2 | $40.00 | $35.00 | Round price adopted (round sheet wins) |
| TAG Real Estate St Marys | St Marys | MON2 | $25.00 | $40.00 | Round price adopted (round sheet wins) |
| Health Smart Pharmacy | St Marys | MON2 | $15.00 | $10.00 | Round price adopted (round sheet wins) |
| Laing & Simmons Caddens Corner | Caddens | MON2 | $25.00 | $15.00 | Round price adopted (round sheet wins) |
| Product of Italy Penrith | Penrith | FRI2 | $145.00 | $40.00 | Round price adopted (round sheet wins) |
| NOVA Employment Penrith | Penrith | FRI2 | $40.00 | $30.00 | Round price adopted (round sheet wins) |
| Century 21 Real Estate | St Marys | FRI2 | $30.00 | $10.00 | Round price adopted (round sheet wins) |
| Smtc (Town Centre) | St Marys | FRI2 | $25.00 | $10.00 | Round price adopted (round sheet wins) |
| Instant Mega Cash St Marys | St Marys | FRI2 | $15.00 | $12.00 | Round price adopted (round sheet wins) |
| Jennica Nails | St Marys | FRI2 | $25.00 | $15.00 | Round price adopted (round sheet wins) |
| Ned'S Butchery | St Marys | FRI2 | $20.00 | $30.00 | Round price adopted (round sheet wins) |
| Kingsman Supermarket | St Marys | FRI2 | $15.00 | $10.00 | Round price adopted (round sheet wins) |
| St Marys Fish Market | St Marys | FRI2 | $8.00 | $10.00 | Round price adopted (round sheet wins) |
| Finders Keepers | St Marys | FRI2 | $15.00 | $10.00 | Round price adopted (round sheet wins) |
| Revolution Gym | St Marys | FRI2 | $35.00 | $10.00 | Round price adopted (round sheet wins) |
| Better Financial Tomorrow | St Marys | FRI2 | $15.00 | $50.00 | Round price adopted (round sheet wins) |
| Morris Pharmacy | St Marys | FRI2 | $25.00 | $5.00 | Round price adopted (round sheet wins) |
| Sydney St Medical Centre | St Marys | FRI2 | $25.00 | $20.00 | Round price adopted (round sheet wins) |
| Troys School Clothing | St Marys | FRI2 | $10.00 | $20.00 | Round price adopted (round sheet wins) |
| Enhance Supplements | St Marys | FRI2 | $15.00 | $8.00 | Round price adopted (round sheet wins) |
| Heavenly Celebrations | St Marys | FRI2 | $15.00 | $25.00 | Round price adopted (round sheet wins) |
| Mark Kelada Convey | St Marys | FRI2 | $5.00 | $10.00 | Round price adopted (round sheet wins) |
| Hair Options | St Marys | FRI2 | $15.00 | $10.00 | Round price adopted (round sheet wins) |
| The Kai Drop | St Marys | FRI2 | $15.00 | $10.00 | Round price adopted (round sheet wins) |
| Ronnies Pizza | St Marys | FRI2 | $15.00 | $25.00 | Round price adopted (round sheet wins) |
| Chemist | St Marys | FRI2 | $8.00 | $10.00 | Round price adopted (round sheet wins) |
| Oz Design Furniture | Castle Hill | MON3 | $35.00 | $30.00 | Round price adopted (round sheet wins) |
| Snooze Furniture | Castle Hill | MON3 | $45.00 | $20.00 | Round price adopted (round sheet wins) |
| Early Settler | Castle Hill | MON3 | $55.00 | $30.00 | Round price adopted (round sheet wins) |
| Lounge Lovers | Castle Hill | MON3 | $40.00 | $20.00 | Round price adopted (round sheet wins) |
| Sapphire Wood Castle Hill | Castle Hill | MON3 | $30.00 | $45.00 | Round price adopted (round sheet wins) |
| Howard Storage | Castle Hill | MON3 | $30.00 | $25.00 | Round price adopted (round sheet wins) |
| Beacon Lighting | Castle Hill | MON3 | $15.00 | $45.00 | Round price adopted (round sheet wins) |
| Beds & Dreams | Castle Hill | MON3 | $45.00 | $30.00 | Round price adopted (round sheet wins) |
| Ims Windows | Castle Hill | MON3 | $25.00 | $40.00 | Round price adopted (round sheet wins) |
| Carpet Call | Castle Hill | MON3 | $30.00 | $60.00 | Round price adopted (round sheet wins) |
| Xs Espresso Plumpton | Plumpton | MON3 | $35.00 | $15.00 | Round price adopted (round sheet wins) |
| Post Office Plumpton | Plumpton | MON3 | $25.00 | $30.00 | Round price adopted (round sheet wins) |
| ThaiTory Plumpton | Plumpton | MON3 | $30.00 | $35.00 | Round price adopted (round sheet wins) |
| Instant Mega Cash Emerton | Emerton | MON3 | $10.00 | $20.00 | Round price adopted (round sheet wins) |
| Rooty Hill Medical Centre | Rooty Hill | MON3 | $55.00 | $30.00 | Round price adopted (round sheet wins) |
| Xs Espresso Minchinbury | Minchinbury | MON3 | $65.00 | $30.00 | Round price adopted (round sheet wins) |
| Dee's Charcoal Chicken Minchinbury | Minchinbury | MON3 | $30.00 | $35.00 | Round price adopted (round sheet wins) |
| Nick Scali Store | Prospect | MON3 | $60.00 | $35.00 | Round price adopted (round sheet wins) |
| Plush | Prospect | MON3 | $35.00 | $30.00 | Round price adopted (round sheet wins) |
| Forty Winks Prospect | Prospect | MON3 | $50.00 | $30.00 | Round price adopted (round sheet wins) |
| Beaumont Tiles | Prospect | MON3 | $50.00 | $40.00 | Round price adopted (round sheet wins) |
| Gloria Jeans | St Marys | FRI3 | $35.00 | $5.00 | Round price adopted (round sheet wins) |
| Fresh Nails | St Marys | FRI3 | $10.00 | $35.00 | Round price adopted (round sheet wins) |
| Professional Nails | St Marys | FRI3 | $40.00 | $10.00 | Round price adopted (round sheet wins) |
| Doves Jeweller | St Marys | FRI3 | $30.00 | $10.00 | Round price adopted (round sheet wins) |
| Essential Locksmiths | St Marys | FRI3 | $15.00 | $10.00 | Round price adopted (round sheet wins) |
| Douglass Hanly Moir | St Marys | FRI3 | $20.00 | $10.00 | Round price adopted (round sheet wins) |
| Frenz Cafe | St Marys | FRI3 | $15.00 | $10.00 | Round price adopted (round sheet wins) |
| Aussie Home Loans | St Marys | FRI3 | $20.00 | $15.00 | Round price adopted (round sheet wins) |
| Mark Kelada Convey | St Marys | FRI3 | $5.00 | $10.00 | Round price adopted (round sheet wins) |
| Untamed Flowers | St Marys | FRI3 | $15.00 | $30.00 | Round price adopted (round sheet wins) |
| Heavenly Celebrations | St Marys | FRI3 | $15.00 | $25.00 | Round price adopted (round sheet wins) |
| Ray White Real Estate | St Marys | FRI3 | $25.00 | $10.00 | Round price adopted (round sheet wins) |
| Century 21 Real Estate | St Marys | FRI3 | $30.00 | $10.00 | Round price adopted (round sheet wins) |
| Tax Today | St Marys | FRI3 | $15.00 | $10.00 | Round price adopted (round sheet wins) |
| Laing & Simmons St Marys | St Marys | FRI3 | $15.00 | $5.00 | Round price adopted (round sheet wins) |
| Laing & Simmons St Marys | St Marys | FRI3 | $15.00 | $5.00 | Round price adopted (round sheet wins) |
| Smtc (Town Centre) | St Marys | FRI3 | $25.00 | $10.00 | Round price adopted (round sheet wins) |
| Hair Options | St Marys | FRI3 | $15.00 | $10.00 | Round price adopted (round sheet wins) |
| Enhance Supplements | St Marys | FRI3 | $15.00 | $8.00 | Round price adopted (round sheet wins) |
| Precision Specs | St Marys | FRI3 | $10.00 | $20.00 | Round price adopted (round sheet wins) |
| St Marys Fish Market | St Marys | FRI3 | $8.00 | $10.00 | Round price adopted (round sheet wins) |
| Instant Mega Cash St Marys | St Marys | FRI3 | $15.00 | $12.00 | Round price adopted (round sheet wins) |
| Ronnies Pizza | St Marys | FRI3 | $15.00 | $25.00 | Round price adopted (round sheet wins) |
| Soulte Bakery | Minchinbury | MON4 | $100.00 | $70.00 | Round price adopted (round sheet wins) |
| Xs Espresso Minchinbury | Minchinbury | MON4 | $65.00 | $30.00 | Round price adopted (round sheet wins) |
| Dee's Charcoal Chicken Minchinbury | Minchinbury | MON4 | $30.00 | $35.00 | Round price adopted (round sheet wins) |
| Forty Winks Marsden Park | Marsden Park | MON4 | $150.00 | $35.00 | Round price adopted (round sheet wins) |
| Xs Espresso Plumpton | Plumpton | MON4 | $35.00 | $15.00 | Round price adopted (round sheet wins) |
| ThaiTory Plumpton | Plumpton | MON4 | $30.00 | $35.00 | Round price adopted (round sheet wins) |
| Gongcha Plumpton | Plumpton | MON4 | $30.00 | $35.00 | Round price adopted (round sheet wins) |
| Health Partner Plumpton | Plumpton | MON4 | $35.00 | $25.00 | Round price adopted (round sheet wins) |
| Instant Mega Cash Emerton | Emerton | MON4 | $10.00 | $20.00 | Round price adopted (round sheet wins) |
| Adler Sheet Metal | St Marys | MON4 | $35.00 | $5.00 | Round price adopted (round sheet wins) |
| Broasters Chicken St Marys | St Marys | MON4 | $40.00 | $35.00 | Round price adopted (round sheet wins) |
| Laing & Simmons Caddens Corner | Caddens | MON4 | $25.00 | $15.00 | Round price adopted (round sheet wins) |
| Hungry Jacks St Marys | St Marys | FRI4 | $130.00 | $110.00 | Round price adopted (round sheet wins) |
| Mark Kelada Convey | St Marys | FRI4 | $5.00 | $10.00 | Round price adopted (round sheet wins) |
| Heavenly Celebrations | St Marys | FRI4 | $15.00 | $25.00 | Round price adopted (round sheet wins) |
| Century 21 Real Estate | St Marys | FRI4 | $30.00 | $10.00 | Round price adopted (round sheet wins) |
| Better Financial Tomorrow | St Marys | FRI4 | $15.00 | $50.00 | Round price adopted (round sheet wins) |
| Smtc (Town Centre) | St Marys | FRI4 | $25.00 | $10.00 | Round price adopted (round sheet wins) |
| Hair Options | St Marys | FRI4 | $15.00 | $10.00 | Round price adopted (round sheet wins) |
| Enhance Supplements | St Marys | FRI4 | $15.00 | $8.00 | Round price adopted (round sheet wins) |
| Instant Mega Cash St Marys | St Marys | FRI4 | $15.00 | $12.00 | Round price adopted (round sheet wins) |
| The Kai Drop | St Marys | FRI4 | $15.00 | $10.00 | Round price adopted (round sheet wins) |
| Omid Alterations | St Marys | FRI4 | $15.00 | $25.00 | Round price adopted (round sheet wins) |
| St Marys Fish Market | St Marys | FRI4 | $8.00 | $10.00 | Round price adopted (round sheet wins) |
| Angelinas Hair Salon | St Marys | FRI4 | $15.00 | $30.00 | Round price adopted (round sheet wins) |
| Ned'S Butchery | St Marys | FRI4 | $20.00 | $30.00 | Round price adopted (round sheet wins) |
| St Marys Pharmacy | St Marys | FRI4 | $15.00 | $3.00 | Round price adopted (round sheet wins) |
| Finders Keepers | St Marys | FRI4 | $15.00 | $10.00 | Round price adopted (round sheet wins) |
| Phil Asian Supermarket | St Marys | FRI4 | $30.00 | $10.00 | Round price adopted (round sheet wins) |
| Morris Pharmacy | St Marys | FRI4 | $25.00 | $5.00 | Round price adopted (round sheet wins) |
| Sydney St Medical Centre | St Marys | FRI4 | $25.00 | $20.00 | Round price adopted (round sheet wins) |
| Troys School Clothing | St Marys | FRI4 | $10.00 | $20.00 | Round price adopted (round sheet wins) |
| Ronnies Pizza | St Marys | FRI4 | $15.00 | $25.00 | Round price adopted (round sheet wins) |
| Chicken Shop | St Marys | FRI4 | $15.00 | $10.00 | Round price adopted (round sheet wins) |
| Rabz Tobacco | St Marys | FRI4 | $45.00 | $15.00 | Round price adopted (round sheet wins) |
| Xs Espresso Plumpton | Plumpton | MON5 | $35.00 | $15.00 | Round price adopted (round sheet wins) |
| ThaiTory Plumpton | Plumpton | MON5 | $30.00 | $35.00 | Round price adopted (round sheet wins) |
| Instant Mega Cash Emerton | Emerton | MON5 | $10.00 | $20.00 | Round price adopted (round sheet wins) |
| Xs Espresso Minchinbury | Minchinbury | MON5 | $65.00 | $30.00 | Round price adopted (round sheet wins) |
| Dee's Charcoal Chicken Minchinbury | Minchinbury | MON5 | $30.00 | $35.00 | Round price adopted (round sheet wins) |
| Century 21 Real Estate | St Marys | FRI5 | $30.00 | $10.00 | Round price adopted (round sheet wins) |
| Smtc (Town Centre) | St Marys | FRI5 | $25.00 | $10.00 | Round price adopted (round sheet wins) |
| Instant Mega Cash St Marys | St Marys | FRI5 | $15.00 | $12.00 | Round price adopted (round sheet wins) |
| St Marys Fish Market | St Marys | FRI5 | $8.00 | $10.00 | Round price adopted (round sheet wins) |
| Angelinas Hair Salon | St Marys | FRI5 | $15.00 | $30.00 | Round price adopted (round sheet wins) |
| Heavenly Celebrations | St Marys | FRI5 | $15.00 | $25.00 | Round price adopted (round sheet wins) |
| Mark Kelada Convey | St Marys | FRI5 | $5.00 | $10.00 | Round price adopted (round sheet wins) |
| Hair Options | St Marys | FRI5 | $15.00 | $10.00 | Round price adopted (round sheet wins) |
| Enhance Supplements | St Marys | FRI5 | $15.00 | $8.00 | Round price adopted (round sheet wins) |
| Ronnies Pizza | St Marys | FRI5 | $15.00 | $25.00 | Round price adopted (round sheet wins) |
| TAG Real Estate South Wentworthville | South Wentworthville | MONTHLY1 | $25.00 | $130.00 | Round price adopted (round sheet wins) |
| Greater West Physio | St Marys | MONTHLY1 | $60.00 | $20.00 | Round price adopted (round sheet wins) |

## 4. Other Discrepancies and Observations

- Removed business omitted from round MON1: Ims Windows (Castle Hill)
- Removed business omitted from round FRI1: Douglass Hanly Moir (St Marys)
- Spurious/inactive entry omitted from round FRI2: Zahra's Pizza (St Marys)
- Spurious/inactive entry omitted from round FRI2: Revolution Gym (St Marys)
- Removed business omitted from round FRI2: Hair Trauma (Kylies) Hair Salon (St Marys)
- Removed business omitted from round MON3: Howard Storage (Castle Hill)
- Removed business omitted from round MON3: Ims Windows (Castle Hill)
- Spurious/inactive entry omitted from round MON3: Product of Italy Minchinbury (Minchinbury)
- Spurious/inactive entry omitted from round FRI3: Essential Locksmiths (St Marys)
- Removed business omitted from round FRI3: Douglass Hanly Moir (St Marys)
- Removed business omitted from round MON4: Forty Winks Marsden Park (Marsden Park)
- Removed business omitted from round MON4: Hungry Jacks North Parramatta (North Parramatta)
- Spurious/inactive entry omitted from round MON4: Adler Sheet Metal (St Marys)
- Spurious/inactive entry omitted from round FRI4: Zahra's Pizza (St Marys)
- Removed business omitted from round FRI4: St Marys News Agents (St Marys)
- Removed business omitted from round FRI4: Phil Asian Supermarket (St Marys)
- Removed business omitted from round MONTHLY1: Sapphire Wood Auburn (Auburn)
- Business present in reference sheet but not assigned to regular round: Hills Palace Chinese Kitchen (Box Hill)
- Business present in reference sheet but not assigned to regular round: Custom Design (Castle Hill)
- Business present in reference sheet but not assigned to regular round: Gloria Jeans (Castle Hill)
- Business present in reference sheet but not assigned to regular round: Reni'S Bar & Grill (Minchinbury)
- Business present in reference sheet but not assigned to regular round: Decor Rugs (Prospect)
- Business present in reference sheet but not assigned to regular round: Knebel Kitchens (Prospect)
- Business present in reference sheet but not assigned to regular round: Courtyard Arcade (St Marys)
- Business present in reference sheet but not assigned to regular round: Bakery (St Marys)
- Business present in reference sheet but not assigned to regular round: Barber Haven (St Marys)
- Business present in reference sheet but not assigned to regular round: Best Value Real Estate (St Marys)
- Business present in reference sheet but not assigned to regular round: Centrecare Pharmacy (St Marys)
- Business present in reference sheet but not assigned to regular round: Kylies Hair Salon (St Marys)
- Business present in reference sheet but not assigned to regular round: Mens Hairdresser (St Marys)
- Business present in reference sheet but not assigned to regular round: Nakita Fashion (St Marys)
- Business present in reference sheet but not assigned to regular round: St Marys Shoe Shop (St Marys)
- Business present in reference sheet but not assigned to regular round: Optus St Marys (St Marys)
- Business present in reference sheet but not assigned to regular round: Price Line Pharmacy (St Marys)
- Business present in reference sheet but not assigned to regular round: Golden Chop Sticks (St Marys)
- Business present in reference sheet but not assigned to regular round: Healthsense Pharmacy (St Marys)
- Business present in reference sheet but not assigned to regular round: The New Diamond Dog (St Marys)
- Business present in reference sheet but not assigned to regular round: Hairdresser (St Marys)
