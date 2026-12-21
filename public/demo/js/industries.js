// The same platform, set up for three different businesses. Everything that
// differs between them lives here: names, services, checklists, wording and the
// story. The code that runs the platform is identical for all three.

const AUSTIN = [['Congress Ave', '78701'], ['N Lamar Blvd', '78756'], ['Guadalupe St', '78705'], ['Burnet Rd', '78757'], ['S 1st St', '78704'], ['E Riverside Dr', '78741'], ['W Cesar Chavez St', '78703'], ['Airport Blvd', '78752'], ['E 6th St', '78702'], ['Barton Springs Rd', '78704'], ['W Anderson Ln', '78757'], ['Research Blvd', '78759']];
const HOMES = [['Shoal Creek Blvd', '78731'], ['Mesa Dr', '78731'], ['Bluebonnet Ln', '78704'], ['Wildflower Dr', '78745'], ['Pecan St', '78727'], ['Cypress Bend', '78750'], ['Live Oak St', '78704'], ['Ridgewood Rd', '78746'], ['Windsor Rd', '78703'], ['Mockingbird Ln', '78745']];

export const INDUSTRIES = {
  facilities: {
    key: 'facilities', label: 'Facilities maintenance', company: 'Corva Facilities', size: '62 people · Austin, TX', staffCount: 18,
    worker: 'technician', Worker: 'Technician', workers: 'technicians', Workers: 'Technicians',
    titles: ['Senior Technician', 'Technician'], skills: ['HVAC', 'Electrical', 'Plumbing', 'Fire & safety', 'HVAC · Plumbing', 'Electrical · Lighting'], t1Skills: 'HVAC · Electrical',
    customersLabel: 'Customers', siteNames: ['Head office', 'Site'], streets: AUSTIN,
    first: { name: 'Lakeside Hotels', kind: 'Hotel group', contact: 'Sarah Collins', email: 'sarah@lakesidehotels.example', phone: '(512) 555-0142' },
    clients: [['Atlas Coworking', 'Coworking'], ['Northside Clinics', 'Urgent care'], ['Bluebonnet Retail', 'Retail chain'], ['Ridgeline Offices', 'Office landlord'], ['Frontier Logistics', 'Warehousing'], ['Pinecrest Schools', 'Charter schools'], ['Lumen Gyms', 'Gym chain'], ['Campus Row', 'Student housing'], ['Copper Kitchen Group', 'Restaurant group'], ['Volta Labs', 'R&D labs'], ['Hill Country Bank', 'Bank branches'], ['Starlight Cinemas', 'Movie theaters'], ['Brightline Dental', 'Dental offices'], ['Eastside Lofts', 'Apartments'], ['Cedar Spas', 'Spa & wellness'], ['Capitol Museums', 'Museums'], ['Sunbelt Parking', 'Parking garages'], ['Greenleaf Pharmacy', 'Pharmacies'], ['Market Street Foods', 'Grocery stores'], ['Orbit Data', 'Data center'], ['Lake Travis Marinas', 'Marinas'], ['Oak Hollow Senior Living', 'Senior living'], ['Nexo Studios', 'Film studios']],
    services: [
      { name: 'Boiler service', price: [180, 320], hrs: 2 }, { name: 'AC unit repair', price: [240, 680], hrs: 3 },
      { name: 'Electrical inspection', price: [150, 260], hrs: 2 }, { name: 'Leak repair', price: [120, 420], hrs: 2 },
      { name: 'Fire alarm test', price: [200, 380], hrs: 2 }, { name: 'Elevator safety check', price: [260, 450], hrs: 3 },
      { name: 'LED lighting retrofit', price: [900, 2400], hrs: 6 }, { name: 'Ventilation clean', price: [300, 760], hrs: 4 },
      { name: 'Emergency service call', price: [220, 540], hrs: 2 }, { name: 'Water heater install', price: [650, 1400], hrs: 5 },
    ],
    checks: {
      'AC unit repair': ['Isolate power to the unit', 'Check refrigerant pressure', 'Clean filters and coils', 'Test cooling output'],
      'Leak repair': ['Shut off water supply', 'Find and fix the leak', 'Pressure test', 'Dry and clean the area'],
      default: ['Safety check on arrival', 'Do the work', 'Test that it works', 'Leave the area clean'],
    },
    portalSub: 'Maintenance by Corva Facilities',
    story: {
      main: { title: 'AC unit repair', price: 480, notes: 'Room 412 unit blowing warm air. Guest arriving this evening.' },
      second: { title: 'Leak repair', price: 260, notes: 'Kitchen, under the main sink.' },
      quote: { title: 'LED lighting retrofit', price: 1840, notes: 'Quote for lobby and corridors, floors 1–4.' },
      officeNote: 'Room 412 unit blowing warm air. Guest moved to room 415, unit there needs a check too.',
      techNote: 'Replaced the fan capacitor.',
      booking: 'an urgent AC repair', arrive: 'gets to the hotel', client: 'the hotel', Client: 'The hotel', lowSignal: 'goes down to the mechanical room and loses signal',
    },
  },

  logistics: {
    key: 'logistics', label: 'Logistics', company: 'Corva Freight', size: '74 people · Austin, TX', staffCount: 18,
    worker: 'driver', Worker: 'Driver', workers: 'drivers', Workers: 'Drivers',
    titles: ['Senior Driver', 'Driver'], skills: ['Class A CDL', 'Reefer', 'Box truck', 'Hazmat · Class A', 'Liftgate', 'Class A · Reefer'], t1Skills: 'Class A CDL · Reefer',
    customersLabel: 'Shippers', siteNames: ['Main warehouse', 'Store'], streets: AUSTIN,
    first: { name: 'Hill Country Grocers', kind: 'Grocery chain', contact: 'Sarah Collins', email: 'sarah@hillcountrygrocers.example', phone: '(512) 555-0142' },
    clients: [['Atlas Home Goods', 'Furniture retail'], ['Northside Medical Supply', 'Medical supplies'], ['Bluebonnet Brewing', 'Brewery'], ['Ridgeline Building Supply', 'Building materials'], ['Pinecrest Schools', 'School district'], ['Lumen Electronics', 'Electronics'], ['Copper Kitchen Group', 'Restaurant group'], ['Volta Labs', 'R&D labs'], ['Starlight Events', 'Event rentals'], ['Brightline Pharmacy', 'Pharmacies'], ['Eastside Florists', 'Florists'], ['Cedar Hardware', 'Hardware stores'], ['Capitol Office Supply', 'Office supplies'], ['Sunbelt Auto Parts', 'Auto parts'], ['Greenleaf Produce', 'Produce wholesale'], ['Market Street Foods', 'Grocery stores'], ['Orbit Data', 'Data center'], ['Lake Travis Marine', 'Boat dealer'], ['Oak Hollow Senior Living', 'Senior living'], ['Nexo Studios', 'Film studios'], ['Frontier Coffee', 'Coffee roaster'], ['Campus Row', 'Student housing'], ['Summit Fitness', 'Gym equipment']],
    services: [
      { name: 'Pallet delivery', price: [180, 420], hrs: 2 }, { name: 'Refrigerated delivery', price: [380, 900], hrs: 3 },
      { name: 'Same-day courier', price: [60, 180], hrs: 1 }, { name: 'Freight pickup', price: [150, 340], hrs: 2 },
      { name: 'Liftgate delivery', price: [220, 480], hrs: 2 }, { name: 'White-glove delivery', price: [340, 760], hrs: 3 },
      { name: 'Full truckload', price: [1200, 2800], hrs: 6 }, { name: 'Warehouse transfer', price: [420, 980], hrs: 4 },
      { name: 'Returns pickup', price: [90, 240], hrs: 1 }, { name: 'Expedited LTL', price: [520, 1300], hrs: 4 },
    ],
    checks: {
      'Refrigerated delivery': ['Check the seal number', 'Confirm reefer temperature log', 'Count pallets with the receiver', 'Note any damage'],
      'Pallet delivery': ['Check the seal number', 'Count pallets with the receiver', 'Note any damage', 'Get the dock stamp'],
      default: ['Confirm the pickup or delivery address', 'Check the load', 'Count items with the receiver', 'Note any damage'],
    },
    portalSub: 'Deliveries by Corva Freight',
    story: {
      main: { title: 'Refrigerated delivery', price: 640, notes: 'Dock 3. 18 pallets of dairy, keep at 36°F. Receiving closes at 6 PM.' },
      second: { title: 'Returns pickup', price: 140, notes: 'Two pallets of empty crates at the back door.' },
      quote: { title: 'Weekly dairy route', price: 4200, notes: 'Quote for a recurring Tuesday route, 4 stores.' },
      officeNote: 'Dock 3 is blocked. Use dock 5 instead. 18 pallets of dairy, keep at 36°F.',
      techNote: 'Delivered 18 pallets, reefer held 35°F the whole route.',
      booking: 'a refrigerated delivery', arrive: 'pulls up at the warehouse', client: 'the grocer', Client: 'The grocer', lowSignal: 'backs into the loading bay and loses signal',
    },
  },

  home: {
    key: 'home', label: 'Home services', company: 'Corva Home Services', size: '58 people · Austin, TX', staffCount: 18,
    worker: 'technician', Worker: 'Technician', workers: 'technicians', Workers: 'Technicians',
    titles: ['Senior Technician', 'Technician'], skills: ['HVAC', 'Plumbing', 'Electrical', 'HVAC · Plumbing', 'Water heaters', 'Electrical · Smart home'], t1Skills: 'HVAC · Electrical',
    customersLabel: 'Homeowners', siteNames: ['Home', 'Rental'], streets: HOMES, households: 36,
    first: { name: 'Sarah Collins', kind: 'Homeowner', contact: 'Sarah Collins', email: 'sarah.collins@example.com', phone: '(512) 555-0142' },
    clients: [],
    services: [
      { name: 'AC tune-up', price: [89, 149], hrs: 1 }, { name: 'AC repair', price: [240, 680], hrs: 2 },
      { name: 'Furnace service', price: [99, 189], hrs: 1 }, { name: 'Drain cleaning', price: [150, 350], hrs: 1 },
      { name: 'Leak repair', price: [180, 480], hrs: 2 }, { name: 'Water heater replacement', price: [1400, 2600], hrs: 4 },
      { name: 'Electrical panel upgrade', price: [1800, 3200], hrs: 6 }, { name: 'Ceiling fan install', price: [160, 320], hrs: 2 },
      { name: 'Smart thermostat install', price: [180, 290], hrs: 1 }, { name: 'Emergency call', price: [220, 540], hrs: 2 },
    ],
    checks: {
      'AC repair': ['Turn off power at the breaker', 'Check capacitor and contactor', 'Check refrigerant level', 'Test cooling at the vents'],
      'Leak repair': ['Shut off water to the house', 'Find and fix the leak', 'Pressure test', 'Dry and clean the area'],
      default: ['Shoe covers on', 'Do the work', 'Test it with the homeowner', 'Leave the area clean'],
    },
    portalSub: 'Your home, looked after by Corva',
    story: {
      main: { title: 'AC repair', price: 420, notes: 'Upstairs unit blowing warm air. Dog in the backyard, use the side gate.' },
      second: { title: 'Drain cleaning', price: 190, notes: 'Kitchen sink draining slowly.' },
      quote: { title: 'Water heater replacement', price: 1850, notes: 'Quote for a 50-gallon gas water heater, haul away the old one.' },
      officeNote: 'Upstairs unit blowing warm air. Sarah called: gate code is 4821, dog is inside today.',
      techNote: 'Replaced the capacitor and cleaned the coil.',
      booking: 'an urgent AC repair', arrive: 'gets to the house', client: 'Sarah', Client: 'Sarah', lowSignal: 'climbs into the attic and loses signal',
    },
  },
};

export const INDUSTRY_KEYS = Object.keys(INDUSTRIES);
