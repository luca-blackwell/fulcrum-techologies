// Corva Facilities: names, services, parts, checklists, wording and the story.
// Everything about the company itself lives here, apart from the code that runs it.

const AUSTIN = [['Congress Ave', '78701'], ['N Lamar Blvd', '78756'], ['Guadalupe St', '78705'], ['Burnet Rd', '78757'], ['S 1st St', '78704'], ['E Riverside Dr', '78741'], ['W Cesar Chavez St', '78703'], ['Airport Blvd', '78752'], ['E 6th St', '78702'], ['Barton Springs Rd', '78704'], ['W Anderson Ln', '78757'], ['Research Blvd', '78759']];

export const COMPANY = {
  company: 'Corva Facilities', size: '62 people · Austin, TX', staffCount: 18,
  worker: 'technician', Worker: 'Technician', workers: 'technicians', Workers: 'Technicians',
  titles: ['Senior Technician', 'Technician'], skills: ['HVAC', 'Electrical', 'Plumbing', 'Fire & safety', 'HVAC · Plumbing', 'Electrical · Lighting'], t1Skills: 'HVAC · Electrical',
  customersLabel: 'Customers', siteNames: ['Head office', 'Site'], streets: AUSTIN,
  first: { name: 'Lakeside Hotels', kind: 'Hotel group', contact: 'Sarah Collins', email: 'sarah@lakesidehotels.example', phone: '(512) 555-0142' },
  clients: [['Atlas Coworking', 'Coworking'], ['Northside Clinics', 'Urgent care'], ['Bluebonnet Retail', 'Retail chain'], ['Ridgeline Offices', 'Office landlord'], ['Frontier Logistics', 'Warehousing'], ['Pinecrest Schools', 'Charter schools'], ['Lumen Gyms', 'Gym chain'], ['Campus Row', 'Student housing'], ['Copper Kitchen Group', 'Restaurant group'], ['Volta Labs', 'R&D labs'], ['Hill Country Bank', 'Bank branches'], ['Starlight Cinemas', 'Movie theaters'], ['Brightline Dental', 'Dental offices'], ['Eastside Lofts', 'Apartments'], ['Cedar Spas', 'Spa & wellness'], ['Capitol Museums', 'Museums'], ['Sunbelt Parking', 'Parking garages'], ['Greenleaf Pharmacy', 'Pharmacies'], ['Market Street Foods', 'Grocery stores'], ['Orbit Data', 'Data center'], ['Lake Travis Marinas', 'Marinas'], ['Oak Hollow Senior Living', 'Senior living'], ['Nexo Studios', 'Film studios']],
  services: [
    { name: 'Boiler service', price: [180, 320], hrs: 2 }, { name: 'AC unit repair', price: [240, 680], hrs: 3 },
    { name: 'Electrical inspection', price: [150, 260], hrs: 2 }, { name: 'Leak repair', price: [120, 420], hrs: 2 },
    { name: 'Fire alarm test', price: [200, 380], hrs: 2 }, { name: 'Elevator safety check', price: [260, 450], hrs: 3 },
    { name: 'LED lighting retrofit', price: [1600, 3200], hrs: 6 }, { name: 'Ventilation clean', price: [300, 760], hrs: 4 },
    { name: 'Emergency service call', price: [220, 540], hrs: 2 }, { name: 'Water heater install', price: [1450, 2400], hrs: 5 },
    // Needs ducts from our own workshop, see shop.js. Not part of the made-up history.
    { name: 'Duct replacement', price: [1900, 3600], hrs: 6, made: true },
  ],
  checks: {
    'AC unit repair': ['Isolate power to the unit', 'Check refrigerant pressure', 'Clean filters and coils', 'Test cooling output'],
    'Leak repair': ['Shut off water supply', 'Find and fix the leak', 'Pressure test', 'Dry and clean the area'],
    'Duct replacement': ['Isolate the air handler', 'Remove the old duct run', 'Fit and seal the new sections', 'Test airflow and leakage'],
    default: ['Safety check on arrival', 'Do the work', 'Test that it works', 'Leave the area clean'],
  },
  parts: [
    ['CAP-45', 'Run capacitor 45/5 µF', 18, 4, 3, 'Johnstone Supply', { 'AC unit repair': 1 }],
    ['R410-LB', 'R-410A refrigerant, per lb', 14, 60, 25, 'Johnstone Supply', { 'AC unit repair': 2 }],
    ['FLT-2020', 'Air filters 20×20×1, 12-pack', 42, 9, 4, 'Johnstone Supply', { 'Ventilation clean': 1 }],
    ['BLR-KIT', 'Boiler service kit', 28, 7, 3, 'Johnstone Supply', { 'Boiler service': 1 }],
    ['PVC-075', 'PVC fittings kit, 3/4 in', 24, 14, 5, 'Ferguson', { 'Leak repair': 1 }],
    ['CPR-050', 'Copper pipe 1/2 in, 10 ft', 38, 11, 4, 'Ferguson', { 'Leak repair': 1, 'Water heater install': 2 }],
    ['WH-50', 'Water heater, 50 gal', 640, 2, 1, 'Ferguson', { 'Water heater install': 1 }],
    ['LED-24', 'LED panel 2×4 ft', 54, 40, 24, 'Graybar', { 'LED lighting retrofit': 12 }],
    ['BRK-20', 'Circuit breaker 20 A', 12, 25, 10, 'Graybar', { 'Electrical inspection': 1, 'Emergency service call': 1 }],
    ['SMK-HW', 'Smoke detector, hardwired', 31, 18, 8, 'Graybar', { 'Fire alarm test': 2 }],
    ['DCT-SEC', 'Duct section, made in our workshop', 58, 26, 4, 'Corva workshop', { 'Duct replacement': 6 }],
    ['DCT-PLN', 'Plenum box, made in our workshop', 140, 7, 1, 'Corva workshop', { 'Duct replacement': 1 }],
    ['VLV-BR', 'Valve motor, rooftop unit', 96, 3, 1, 'Johnstone Supply', {}],
    ['ELV-LUB', 'Elevator rail lubricant', 29, 6, 2, 'Graybar', { 'Elevator safety check': 1 }],
  ],
  contracts: [['Fire alarm test', 'quarterly'], ['Boiler service', 'quarterly'], ['Ventilation clean', 'monthly'], ['Elevator safety check', 'monthly'], ['Electrical inspection', 'quarterly']],
  firstContract: ['AC unit repair', 'quarterly', 'Quarterly HVAC maintenance', 690],
  request: { svc: 'Leak repair', text: 'Water stain spreading on the ceiling of the 2nd floor corridor, near room 214.' },
  portalSub: 'Maintenance by Corva Facilities',
  story: {
    main: { title: 'AC unit repair', price: 480, notes: 'Room 412 unit blowing warm air. Guest arriving this evening.' },
    second: { title: 'Leak repair', price: 260, notes: 'Kitchen, under the main sink.' },
    quote: { title: 'LED lighting retrofit', price: 1840, notes: 'Quote for lobby and corridors, floors 1–4.' },
    officeNote: 'Room 412 unit blowing warm air. Guest moved to room 415, unit there needs a check too.',
    techNote: 'Replaced the fan capacitor.',
    booking: 'an urgent AC repair', arrive: 'gets to the hotel', client: 'the hotel', Client: 'The hotel', lowSignal: 'goes down to the mechanical room and loses signal',
  },
};
