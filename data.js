/* Static content for the audit app: sample sites, set-up questions (from the
   Initiative #1 data dictionary), count tiles, badges and field-guide copy. */

// Demo sign-in codes. Prototype only: real codes would be issued by Ecology Action.
const DEMO_CODES = {
  'EA-1001': { level: 1, role: 'volunteer' },
  'EA-2001': { level: 2, role: 'volunteer' },
  'SUP-0001': { level: 2, role: 'supervisor' },
};
const L2_TRAINING_CODE = 'TRAIN-L2';

// Sample sites around Santa Cruz. Background = the "background data sheet" from the SOP.
const SEED_SITES = [
  { id: 'pac-cath', name: 'Pacific Ave & Cathcart St', kind: 'Intersection', lat: 36.97225, lng: -122.02583, level: 1, priority: false,
    dirs: 'NS', setting: '4-way intersection', ped: 'Sidewalk', bike: 'Shared lane', land: ['Commercial'],
    stand: 'NE corner, beside the bike racks. Count people crossing the north crosswalk line.',
    notes: 'Busy downtown block with outdoor dining. Signalized; heavy foot traffic on weekends.',
    last: { walk: 212, bike: 38, other: 17, hours: 2 } },
  { id: 'water-ocean', name: 'Water St & Ocean St', kind: 'Intersection', lat: 36.97905, lng: -122.01805, level: 2, priority: true,
    dirs: 'NSEW', setting: '4-way intersection', ped: 'Sidewalk', bike: 'Painted bike lane', land: ['Commercial', 'Residential'],
    stand: 'SW corner by the bus shelter. Stay behind the curb ramp.',
    notes: 'Priority site: high collision history, wide crossings, 5 through lanes on Ocean St.',
    last: { walk: 64, bike: 41, other: 6, hours: 2 } },
  { id: 'mission-bay', name: 'Mission St & Bay St', kind: 'Intersection', lat: 36.96255, lng: -122.04245, level: 2, priority: true,
    dirs: 'EW', setting: '4-way intersection', ped: 'Sidewalk', bike: 'Painted bike lane', land: ['Commercial', 'School'],
    stand: 'NW corner outside the shopping center. Do not stand in the right-turn lane.',
    notes: 'Highway 1 corridor. Students heading to UCSC on Bay St. Fast right turns.',
    last: { walk: 48, bike: 73, other: 9, hours: 2 } },
  { id: 'soquel-seabright', name: 'Soquel Ave & Seabright Ave', kind: 'Intersection', lat: 36.97735, lng: -122.00915, level: 1, priority: false,
    dirs: 'EW', setting: '4-way intersection', ped: 'Sidewalk', bike: 'Painted bike lane', land: ['Commercial', 'Residential'],
    stand: 'SE corner near the coffee shop.',
    notes: 'Neighborhood shopping street with steady commute cycling.',
    last: { walk: 96, bike: 54, other: 11, hours: 2 } },
  { id: 'westcliff-bay', name: 'West Cliff Dr & Bay St', kind: 'Path', lat: 36.95955, lng: -122.02775, level: 1, priority: false,
    dirs: 'EW', setting: 'Path or trail', ped: 'Shared-use path', bike: 'Shared-use path', land: ['Park / open space', 'Residential'],
    stand: 'On the ocean side of the path near the bench. Keep the path clear.',
    notes: 'Recreational path. Expect joggers, skaters and families on weekends.',
    last: { walk: 188, bike: 92, other: 34, hours: 2 } },
  { id: 'laurel-front', name: 'Laurel St & Front St', kind: 'Intersection', lat: 36.96985, lng: -122.02480, level: 1, priority: false,
    dirs: 'NS', setting: '4-way intersection', ped: 'Sidewalk', bike: 'Painted bike lane', land: ['Commercial', 'Residential'],
    stand: 'NW corner. Watch for people cutting through the parking lot.',
    notes: 'Link between downtown and the Beach Flats neighborhood.',
    last: { walk: 120, bike: 47, other: 8, hours: 2 } },
  { id: 'beach-pacific', name: 'Beach St & Pacific Ave', kind: 'Intersection', lat: 36.96395, lng: -122.02250, level: 1, priority: false,
    dirs: 'NSEW', setting: '3-way intersection', ped: 'Sidewalk', bike: 'Painted bike lane', land: ['Commercial', 'Park / open space'],
    stand: 'Wharf entrance side. Count people crossing toward the beach.',
    notes: 'Tourist hotspot near the wharf. Very busy on summer afternoons; bring a partner.',
    last: { walk: 340, bike: 66, other: 41, hours: 2 } },
  { id: 'bay-high', name: 'Bay St & High St', kind: 'Intersection', lat: 36.97770, lng: -122.05350, level: 2, priority: false,
    dirs: 'NS', setting: '3-way intersection', ped: 'Sidewalk', bike: 'Painted bike lane', land: ['School', 'Residential'],
    stand: 'Across from the campus entrance on the east side.',
    notes: 'Steep climb for cyclists heading to campus. Measure the grade if you are Level 2.',
    last: { walk: 75, bike: 110, other: 22, hours: 2 } },
  { id: 'arana-gulch', name: 'Arana Gulch Trail', kind: 'Trail', lat: 36.97920, lng: -121.99935, level: 1, priority: false,
    dirs: 'EW', setting: 'Path or trail', ped: 'Shared-use path', bike: 'Shared-use path', land: ['Park / open space'],
    stand: 'At the bridge overlook. Count people crossing the bridge midpoint.',
    notes: 'Multi-use trail connecting Harbor and Brommer St. Lower volumes; good first site.',
    last: { walk: 58, bike: 44, other: 5, hours: 2 } },
];

// Data-dictionary-backed set-up questions. level 1 = core (required), level 2 = add-on.
const QUESTIONS = [
  { id: 'setting', field: 'Audit Setting', section: 'Path classification', level: 1, type: 'single',
    title: 'What kind of spot is this?', help: 'Pick the one that fits best.',
    options: [
      { v: '3-way intersection', sub: 'T or Y shaped', icon: 'tee' },
      { v: '4-way intersection', sub: 'Two streets crossing', icon: 'plus' },
      { v: 'Roundabout', sub: 'Circular junction', icon: 'circle' },
      { v: 'Mid-block', sub: 'Between intersections', icon: 'minus' },
      { v: 'Path or trail', sub: 'Off-street route', icon: 'path' },
      { v: 'Under / overpass', sub: 'Bridge or tunnel', icon: 'bridge' },
    ] },
  { id: 'ped', field: 'Pedestrian Facility Type', section: 'Path classification', level: 1, type: 'single',
    title: 'Where do people walk here?', help: 'Select one',
    options: [
      { v: 'Sidewalk', sub: 'Raised walkway beside the road', icon: 'walk' },
      { v: 'Shared-use path', sub: 'Walkers and bikes share a path', icon: 'path' },
      { v: 'No pedestrian facility', sub: 'People walk on the road edge', icon: 'ban' },
    ] },
  { id: 'bike', field: 'Bike Facility Type', section: 'Path classification', level: 1, type: 'single',
    title: 'What bike facility does this road have?', help: 'Select one',
    options: [
      { v: 'Painted bike lane', sub: 'Marked with a painted line', icon: 'bike' },
      { v: 'Separated bike lane', sub: 'Physical barrier from cars', icon: 'shield' },
      { v: 'Shared lane', sub: 'Bikes and cars use the same lane', icon: 'swap' },
      { v: 'Shared-use path', sub: 'Off-road trail or path', icon: 'path' },
      { v: 'No bike facility', sub: 'Nothing marked for bikes', icon: 'ban' },
    ] },
  { id: 'land', field: 'Surrounding Land Use', section: 'Site context', level: 1, type: 'multi',
    title: 'What is around this site?', help: 'Select all that apply',
    options: [
      { v: 'Commercial', sub: 'Shops, offices, restaurants', icon: 'store' },
      { v: 'Residential', sub: 'Homes and apartments', icon: 'home' },
      { v: 'School', sub: 'K-12 or campus nearby', icon: 'school' },
      { v: 'Industrial', sub: 'Warehouses, factories', icon: 'factory' },
      { v: 'Park / open space', sub: 'Parks, beaches, trails', icon: 'tree' },
    ] },
  { id: 'dirs', field: 'Specified Directions', section: 'Site context', level: 1, type: 'dirs',
    title: 'Which directions will you count?', help: 'Directions are labelled A–D on your data.',
    options: [
      { v: 'NS', label: 'North & south', sub: 'A · Northbound   B · Southbound' },
      { v: 'EW', label: 'East & west', sub: 'C · Eastbound   D · Westbound' },
      { v: 'NSEW', label: 'All four', sub: 'A · B · C · D (busy sites, Level 2 or a partner)' },
    ] },
  { id: 'interval', field: 'Time Interval', section: 'Site context', level: 1, type: 'single',
    title: 'How should counts be grouped?', help: 'Your taps are bucketed into these intervals.',
    options: [
      { v: '15', label: '15-minute intervals', sub: 'Standard. Recommended.', icon: 'clock' },
      { v: '30', label: '30-minute intervals', sub: 'Quieter sites', icon: 'clock' },
    ] },
  { id: 'photo', field: 'Site Photo', section: 'Site context', level: 1, type: 'photo', optional: true,
    title: 'Take a photo of the site', help: 'Optional. Stand where you will count and frame the crossing.' },
  // ---- Level 2 add-ons ----
  { id: 'incline', field: 'Incline', section: 'Road & sidewalk', level: 2, type: 'single',
    title: 'How steep is the path?', help: 'Mainly matters for cyclists.',
    options: [
      { v: 'Flat', sub: 'No noticeable slope', icon: 'minus' },
      { v: 'Slight', sub: 'Gentle grade', icon: 'slope1' },
      { v: 'Steep', sub: 'Cyclists slow down or walk', icon: 'slope2' },
    ] },
  { id: 'speed', field: 'Posted Speed Limit', section: 'Road & sidewalk', level: 2, type: 'number',
    title: 'What is the posted speed limit?', help: 'Check the nearest speed sign.', unit: 'mph', min: 5, max: 65, step: 5, def: 25, none: 'No sign posted' },
  { id: 'lanes', field: 'Number of Through Lanes', section: 'Road & sidewalk', level: 2, type: 'number',
    title: 'How many through lanes cross here?', help: 'Count lanes that continue through the intersection, both ways.', unit: 'lanes', min: 1, max: 8, step: 1, def: 2 },
  { id: 'bikewidth', field: 'Bicycle Lane Width', section: 'Road & sidewalk', level: 2, type: 'number',
    title: 'How wide is the bike lane?', help: 'Use your measuring tape, line to curb.', unit: 'ft', min: 2, max: 12, step: 0.5, def: 5, none: 'No bike lane' },
  { id: 'features', field: 'Design Adjustments to Sidewalk', section: 'Road & sidewalk', level: 2, type: 'multi',
    title: 'Which features exist here today?', help: 'Record what exists now. Ideas go on the next screen.',
    options: [
      { v: 'Crosswalk markings', icon: 'zebra' }, { v: 'Control device (stop sign / signal)', icon: 'signal' },
      { v: 'Flashing beacon', icon: 'beacon' }, { v: 'Curb ramp', icon: 'ramp' },
      { v: 'Refuge island', icon: 'island' }, { v: 'Lighting', icon: 'light' },
    ] },
  { id: 'recs', field: 'Recommendations', section: 'Road & sidewalk', level: 2, type: 'text', optional: true,
    title: 'Anything you would improve?', help: 'Optional. Kept separate from existing features.' },
];

const DIR_LABELS = { N: ['A', 'Northbound', '↑'], S: ['B', 'Southbound', '↓'], E: ['C', 'Eastbound', '→'], W: ['D', 'Westbound', '←'] };

const MODES = [
  { id: 'walk', label: 'Walkers', icon: 'walk' },
  { id: 'run', label: 'Joggers & runners', icon: 'run' },
  { id: 'bike', label: 'Cyclists', icon: 'bike' },
  { id: 'scoot', label: 'Skaters & scooters', icon: 'scooter' },
  { id: 'other', label: 'Other modes', sub: 'Wheelchair, unicycle…', icon: 'wheel' },
  { id: 'helmet', label: 'Helmets worn', icon: 'helmet', note: true },
  { id: 'near', label: 'Crash or near miss', icon: 'alert', dark: true, note: true },
];
const PEOPLE_MODES = ['walk', 'run', 'bike', 'scoot', 'other'];

const BADGES = [
  { n: 1, name: 'First Step', icon: 'flag' },
  { n: 10, name: 'Street Scout', icon: 'eye' },
  { n: 25, name: 'Block Captain', icon: 'star' },
  { n: 50, name: 'Pathfinder', icon: 'compass' },
  { n: 100, name: 'Trailblazer', icon: 'mountain' },
  { n: 250, name: 'Neighborhood Hero', icon: 'shield' },
];

const MATERIALS = [
  'Phone, charged (bring a battery pack)', 'Portable chair or seat', 'Water', 'Weather-appropriate clothing',
  'Measuring tape (Level 2)', 'Compass or compass app', 'Camera for site and hazard photos', 'Background data sheet for this site',
];

const REPORT_TYPES = ['Road blockade', 'Damaged road or sidewalk', 'Suspicious or unsafe behavior', 'Crash or near miss', 'Other'];
