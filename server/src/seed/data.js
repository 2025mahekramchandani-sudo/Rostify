/**
 * Fictional demonstration dataset for RostIfy.
 * 32 active employees across 4 pods, 18 brands (15 single-resource ~83%, 3 multi-resource),
 * 3 process types plus Customer Support, Retention and Non-Delivery Report processes.
 * Every email, brand and person here is fictional.
 */

const ALL_DAYS = [0, 1, 2, 3, 4, 5, 6];
const MON_SAT = [1, 2, 3, 4, 5, 6];
const TUE_SUN = [0, 2, 3, 4, 5, 6];
const MON_FRI = [1, 2, 3, 4, 5];
const SUN = 0;
const MON = 1;
const TUE = 2;
const WED = 3;
const THU = 4;
const FRI = 5;
const SAT = 6;

const SKILLS = {
  CS: 'Customer Support',
  ECOM: 'Ecommerce Ops',
  CRM: 'CRM',
  LOG: 'Logistics',
  OPS: 'Operations Management',
  COACH: 'Coaching',
};

const pods = [
  { code: 'POD-ALPHA', name: 'Alpha', focus: 'D2C Retail · Single-resource brands', description: 'Owns high-touch single-resource D2C accounts across customer support and cart recovery.' },
  { code: 'POD-BRAVO', name: 'Bravo', focus: 'Always-on brands · Multi-resource', description: 'Runs 7-day operations for always-on brands with shared process ownership.' },
  { code: 'POD-CHARLIE', name: 'Charlie', focus: 'Marketplace operations · Multi-resource', description: 'Marketplace support, NDR resolution and shared queue coverage.' },
  { code: 'POD-DELTA', name: 'Delta', focus: 'Emerging brands · Single-resource', description: 'Handles emerging and regional single-resource brands with alternate week calendars.' },
];

const employees = [
  // ---- Pod Alpha (7) ----
  { empId: 'EMP-001', name: 'Aditya Kulkarni', email: 'aditya.kulkarni@rostify.work', designation: 'Pod Lead – Client Operations', pod: 'POD-ALPHA', isPodLead: true, skills: [SKILLS.CS, SKILLS.ECOM, SKILLS.OPS], weeklyOffDays: [SUN], maxDailyWorkload: 8, preferred: ['B-SAF:CS', 'B-SAF:ACC'], notes: 'Prefers CS mornings; handles Saffron Thread end to end.', joinedAt: '2023-04-10' },
  { empId: 'EMP-002', name: 'Riya Sharma', email: 'riya.sharma@rostify.work', designation: 'Associate – Client Operations', pod: 'POD-ALPHA', skills: [SKILLS.CS, SKILLS.CRM], weeklyOffDays: [SUN], preferred: ['B-KUM:CS'], notes: 'Enjoys retention conversations and repeat-order follow-ups.', joinedAt: '2024-01-15' },
  { empId: 'EMP-003', name: 'Mohit Agarwal', email: 'mohit.agarwal@rostify.work', designation: 'Senior Associate – Client Operations', pod: 'POD-ALPHA', skills: [SKILLS.CS, SKILLS.ECOM, SKILLS.CRM], weeklyOffDays: [SUN], maxDailyWorkload: 12, preferred: ['B-MEH:CS', 'B-MEH:ACC'], notes: 'Single point of contact for all three Mehndi Mandi processes (12-unit capacity).', joinedAt: '2023-08-21' },
  { empId: 'EMP-004', name: 'Sneha Deshmukh', email: 'sneha.deshmukh@rostify.work', designation: 'Associate – Client Operations', pod: 'POD-ALPHA', skills: [SKILLS.CS, SKILLS.ECOM], weeklyOffDays: [SUN], preferred: ['B-DES:CS'], notes: 'Covers holiday-season orders for Desi Drip Coffee.', joinedAt: '2024-03-04' },
  { empId: 'EMP-005', name: 'Pooja Bhatt', email: 'pooja.bhatt@rostify.work', designation: 'Associate – Client Operations', pod: 'POD-ALPHA', skills: [SKILLS.CS, SKILLS.LOG], weeklyOffDays: [SUN], preferred: ['B-PAG:CS'], notes: 'Handles NDR follow-ups for Pagdi & Co.', joinedAt: '2024-06-17' },
  { empId: 'EMP-006', name: 'Harsh Vardhan', email: 'harsh.vardhan@rostify.work', designation: 'Associate – Client Operations', pod: 'POD-ALPHA', skills: [SKILLS.CS, SKILLS.ECOM], weeklyOffDays: [SUN], preferred: ['B-MIT:ACC'], notes: 'Weekend cart-recovery focus not required; standard Mon–Sat.', joinedAt: '2024-09-02' },
  { empId: 'EMP-007', name: 'Ritu Bansal', email: 'ritu.bansal@rostify.work', designation: 'Associate – Client Operations', pod: 'POD-ALPHA', skills: [SKILLS.CS], weeklyOffDays: [SUN], preferred: ['B-CHA:CS'], notes: 'Single-process brand; available for cross-training.', joinedAt: '2025-01-06' },

  // ---- Pod Delta (8) ----
  { empId: 'EMP-008', name: 'Deepak Chauhan', email: 'deepak.chauhan@rostify.work', designation: 'Pod Lead – Client Operations', pod: 'POD-DELTA', isPodLead: true, skills: [SKILLS.CS, SKILLS.OPS, SKILLS.COACH], weeklyOffDays: [MON], preferred: ['B-RAS:CS'], notes: 'Leads Delta and owns Rasoi Rituals (Tue–Sun calendar).', joinedAt: '2022-11-14' },
  { empId: 'EMP-009', name: 'Anjali Nair', email: 'anjali.nair@rostify.work', designation: 'Associate – Client Operations', pod: 'POD-DELTA', skills: [SKILLS.CS, SKILLS.CRM], weeklyOffDays: [MON], preferred: ['B-TUL:RET'], notes: 'Retention specialist for Tulsi Trails.', joinedAt: '2024-02-19' },
  { empId: 'EMP-010', name: 'Sandeep Yadav', email: 'sandeep.yadav@rostify.work', designation: 'Associate – Client Operations', pod: 'POD-DELTA', skills: [SKILLS.CS, SKILLS.CRM], weeklyOffDays: [SUN], preferred: ['B-VEL:CS'], notes: 'Owns Veda Veda end to end.', joinedAt: '2024-04-08' },
  { empId: 'EMP-011', name: 'Nidhi Kapoor', email: 'nidhi.kapoor@rostify.work', designation: 'Associate – Client Operations', pod: 'POD-DELTA', skills: [SKILLS.CS, SKILLS.LOG], weeklyOffDays: [SUN], preferred: ['B-NAK:CS'], notes: 'Handles NDR for Nakkashi Jewels.', joinedAt: '2024-07-22' },
  { empId: 'EMP-012', name: 'Aman Khanna', email: 'aman.khanna@rostify.work', designation: 'Associate – Client Operations', pod: 'POD-DELTA', skills: [SKILLS.CS, SKILLS.ECOM], weeklyOffDays: [MON], preferred: ['B-BAN:ACC'], notes: 'Banyan Threads cart recovery; Tue–Sun calendar.', joinedAt: '2024-10-14' },
  { empId: 'EMP-013', name: 'Shreya Ghosh', email: 'shreya.ghosh@rostify.work', designation: 'Junior Associate – Client Operations', pod: 'POD-DELTA', skills: [SKILLS.CS], weeklyOffDays: [SUN], preferred: ['B-IND:CS'], notes: 'Indigo Ink is a Mon–Fri brand.', joinedAt: '2025-02-03' },
  { empId: 'EMP-014', name: 'Manish Tiwari', email: 'manish.tiwari@rostify.work', designation: 'Associate – Client Operations', pod: 'POD-DELTA', skills: [SKILLS.CS, SKILLS.CRM], weeklyOffDays: [SUN], preferred: ['B-GUL:CS'], notes: 'Gulmohar Decor owner.', joinedAt: '2024-08-12' },
  { empId: 'EMP-015', name: 'Payal Mehta', email: 'payal.mehta@rostify.work', designation: 'Associate – Client Operations', pod: 'POD-DELTA', skills: [SKILLS.CS, SKILLS.ECOM], weeklyOffDays: [SUN], preferred: ['B-RAJ:CS'], notes: 'Rajwadi Pickles stays open on public holidays.', joinedAt: '2023-12-01' },

  // ---- Pod Bravo (10) ----
  { empId: 'EMP-016', name: 'Suresh Menon', email: 'suresh.menon@rostify.work', designation: 'Pod Lead – Client Operations', pod: 'POD-BRAVO', isPodLead: true, skills: [SKILLS.OPS, SKILLS.COACH], weeklyOffDays: [SUN], preferred: [], notes: 'People leader for always-on brands; no client allocations.', joinedAt: '2022-06-20' },
  { empId: 'EMP-017', name: 'Priya Nair', email: 'priya.nair@rostify.work', designation: 'Process Specialist – Customer Support', pod: 'POD-BRAVO', skills: [SKILLS.CS], weeklyOffDays: [WED], preferred: ['B-NIM:CS'], notes: 'Prefers Nimbu & Co. customer support.', joinedAt: '2024-01-08' },
  { empId: 'EMP-018', name: 'Neha Kulkarni', email: 'neha.kulkarni@rostify.work', designation: 'Process Specialist – Customer Support', pod: 'POD-BRAVO', skills: [SKILLS.CS], weeklyOffDays: [THU], preferred: ['B-NIM:CS'], notes: 'Second CS resource for Nimbu & Co.', joinedAt: '2024-05-27' },
  { empId: 'EMP-019', name: 'Rahul Verma', email: 'rahul.verma@rostify.work', designation: 'Process Specialist – Cart Recovery', pod: 'POD-BRAVO', skills: [SKILLS.ECOM], weeklyOffDays: [TUE], preferred: ['B-NIM:ACC'], notes: 'Owns abandoned cart conversions for Nimbu & Co.', joinedAt: '2024-02-12' },
  { empId: 'EMP-020', name: 'Karan Mehta', email: 'karan.mehta@rostify.work', designation: 'Process Specialist – Cart Recovery', pod: 'POD-BRAVO', skills: [SKILLS.ECOM], weeklyOffDays: [FRI], preferred: ['B-NIM:ACC'], notes: 'Shares Nimbu & Co. ACC with Rahul.', joinedAt: '2024-09-16' },
  { empId: 'EMP-021', name: 'Kabir Singh', email: 'kabir.singh@rostify.work', designation: 'Process Specialist – Retention', pod: 'POD-BRAVO', skills: [SKILLS.CRM], weeklyOffDays: [SUN], preferred: ['B-NIM:RET'], notes: 'Retention runs Mon–Sat only.', joinedAt: '2023-10-09' },
  { empId: 'EMP-022', name: 'Meera Joshi', email: 'meera.joshi@rostify.work', designation: 'Process Specialist – Customer Support', pod: 'POD-BRAVO', skills: [SKILLS.CS], weeklyOffDays: [FRI], preferred: ['B-POO:CS'], notes: 'Poorvai Essentials CS.', joinedAt: '2024-03-18' },
  { empId: 'EMP-023', name: 'Tanvi Shah', email: 'tanvi.shah@rostify.work', designation: 'Process Specialist – Customer Support', pod: 'POD-BRAVO', skills: [SKILLS.CS], weeklyOffDays: [SAT], preferred: ['B-POO:CS'], notes: 'Poorvai Essentials CS.', joinedAt: '2024-11-04' },
  { empId: 'EMP-024', name: 'Dev Malhotra', email: 'dev.malhotra@rostify.work', designation: 'Process Specialist – Retention', pod: 'POD-BRAVO', skills: [SKILLS.CRM], weeklyOffDays: [WED], preferred: ['B-POO:RET'], notes: 'Poorvai Essentials retention.', joinedAt: '2023-07-17' },
  { empId: 'EMP-025', name: 'Nisha Pillai', email: 'nisha.pillai@rostify.work', designation: 'Process Specialist – Retention', pod: 'POD-BRAVO', skills: [SKILLS.CRM], weeklyOffDays: [THU], preferred: ['B-POO:RET'], notes: 'Poorvai Essentials retention.', joinedAt: '2024-06-03' },

  // ---- Pod Charlie (7) ----
  { empId: 'EMP-026', name: 'Kavita Krishnan', email: 'kavita.krishnan@rostify.work', designation: 'Pod Lead – Client Operations', pod: 'POD-CHARLIE', isPodLead: true, skills: [SKILLS.OPS, SKILLS.CS, SKILLS.COACH], weeklyOffDays: [SUN], preferred: [], notes: 'Leads the marketplace operations pod.', joinedAt: '2022-09-05' },
  { empId: 'EMP-027', name: 'Ananya Iyer', email: 'ananya.iyer@rostify.work', designation: 'Senior Process Specialist – CS & ACC', pod: 'POD-CHARLIE', skills: [SKILLS.CS, SKILLS.ECOM], weeklyOffDays: [MON], preferred: ['B-URB:CS'], notes: 'Cross-skilled across CS and ACC for UrbanKart.', joinedAt: '2023-05-22' },
  { empId: 'EMP-028', name: 'Vikram Rao', email: 'vikram.rao@rostify.work', designation: 'Process Specialist – Customer Support', pod: 'POD-CHARLIE', skills: [SKILLS.CS], weeklyOffDays: [TUE], preferred: ['B-URB:CS'], notes: 'UrbanKart CS queue.', joinedAt: '2024-01-29' },
  { empId: 'EMP-029', name: 'Sneha Patil', email: 'sneha.patil@rostify.work', designation: 'Process Specialist – Customer Support', pod: 'POD-CHARLIE', skills: [SKILLS.CS], weeklyOffDays: [WED], preferred: ['B-URB:CS'], notes: 'UrbanKart CS queue.', joinedAt: '2024-04-15' },
  { empId: 'EMP-030', name: 'Arjun Desai', email: 'arjun.desai@rostify.work', designation: 'Process Specialist – Customer Support', pod: 'POD-CHARLIE', skills: [SKILLS.CS], weeklyOffDays: [THU], preferred: ['B-URB:CS'], notes: 'UrbanKart CS queue.', joinedAt: '2024-08-26' },
  { empId: 'EMP-031', name: 'Rohan Gupta', email: 'rohan.gupta@rostify.work', designation: 'Senior Process Specialist – NDR & ACC', pod: 'POD-CHARLIE', skills: [SKILLS.LOG, SKILLS.ECOM], weeklyOffDays: [SAT], preferred: ['B-URB:NDR'], notes: 'NDR owner who also covers ACC on Mondays.', joinedAt: '2023-09-11' },
  { empId: 'EMP-032', name: 'Isha Reddy', email: 'isha.reddy@rostify.work', designation: 'Process Specialist – NDR', pod: 'POD-CHARLIE', skills: [SKILLS.LOG], weeklyOffDays: [SUN], preferred: ['B-URB:NDR'], notes: 'Covers weekend NDR for UrbanKart.', joinedAt: '2024-07-08' },

  // ---- Inactive record kept for history ----
  { empId: 'EMP-033', name: 'Nitin Joshi', email: 'nitin.joshi@rostify.work', designation: 'Associate – Client Operations', pod: 'POD-DELTA', status: 'inactive', skills: [SKILLS.CS], weeklyOffDays: [SUN], preferred: [], notes: 'Exited the organisation; record retained for historical rosters.', joinedAt: '2023-02-13', exitedAt: '2026-03-31' },
];

const brands = [
  { code: 'B-SAF', name: 'Saffron Thread', description: 'Handloom sarees and ethnic wear.', resourceModel: 'single', operatingDays: MON_SAT, closedOnPublicHolidays: true, priority: 'standard', coverageNotes: 'Mon–Sat operations; owner handles CS and ACC.' },
  { code: 'B-KUM', name: 'Kumkum Organics', description: 'Ayurvedic beauty and personal care.', resourceModel: 'single', operatingDays: MON_SAT, closedOnPublicHolidays: true, priority: 'standard', coverageNotes: 'Owner handles CS and Retention.' },
  { code: 'B-MEH', name: 'Mehndi Mandi', description: 'Festive ethnic fashion marketplace brand.', resourceModel: 'single', operatingDays: MON_SAT, closedOnPublicHolidays: true, priority: 'priority', coverageNotes: 'Three processes owned by one senior associate with 12-unit capacity.' },
  { code: 'B-RAS', name: 'Rasoi Rituals', description: 'Premium cookware and kitchenware.', resourceModel: 'single', operatingDays: TUE_SUN, closedOnPublicHolidays: true, priority: 'standard', coverageNotes: 'Closed Mondays; weekly off for the owner is Monday.' },
  { code: 'B-DES', name: 'Desi Drip Coffee', description: 'Small-batch filter coffee brand.', resourceModel: 'single', operatingDays: MON_SAT, closedOnPublicHolidays: false, priority: 'priority', coverageNotes: 'Operates on public holidays for festive gifting orders.' },
  { code: 'B-PAG', name: 'Pagdi & Co', description: 'Contemporary menswear label.', resourceModel: 'single', operatingDays: MON_SAT, closedOnPublicHolidays: true, priority: 'standard', coverageNotes: 'CS plus NDR follow-ups.' },
  { code: 'B-TUL', name: 'Tulsi Trails', description: 'Experiential travel and stays.', resourceModel: 'single', operatingDays: TUE_SUN, closedOnPublicHolidays: true, priority: 'standard', coverageNotes: 'Closed Mondays.' },
  { code: 'B-MIT', name: 'Mitti Home', description: 'Terracotta home decor.', resourceModel: 'single', operatingDays: MON_SAT, closedOnPublicHolidays: true, priority: 'standard', coverageNotes: 'Cart recovery is a priority on Saturdays.' },
  { code: 'B-CHA', name: 'Chai Chronicles', description: 'Single-origin tea subscription.', resourceModel: 'single', operatingDays: MON_SAT, closedOnPublicHolidays: false, priority: 'standard', coverageNotes: 'Open on public holidays.' },
  { code: 'B-VEL', name: 'Veda Veda', description: 'Wellness and herbal supplements.', resourceModel: 'single', operatingDays: MON_SAT, closedOnPublicHolidays: true, priority: 'standard', coverageNotes: 'CS and Retention with one owner.' },
  { code: 'B-NAK', name: 'Nakkashi Jewels', description: 'Silver and temple jewellery.', resourceModel: 'single', operatingDays: MON_SAT, closedOnPublicHolidays: true, priority: 'standard', coverageNotes: 'High NDR volume; owner manages both processes.' },
  { code: 'B-BAN', name: 'Banyan Threads', description: 'Sustainable everyday clothing.', resourceModel: 'single', operatingDays: TUE_SUN, closedOnPublicHolidays: true, priority: 'standard', coverageNotes: 'Closed Mondays.' },
  { code: 'B-IND', name: 'Indigo Ink', description: 'Stationery and desk accessories.', resourceModel: 'single', operatingDays: MON_FRI, closedOnPublicHolidays: true, priority: 'standard', coverageNotes: 'Weekday-only operations (Mon–Fri).' },
  { code: 'B-GUL', name: 'Gulmohar Decor', description: 'Festive decor and gifting.', resourceModel: 'single', operatingDays: MON_SAT, closedOnPublicHolidays: true, priority: 'standard', coverageNotes: 'Standard Mon–Sat.' },
  { code: 'B-RAJ', name: 'Rajwadi Pickles', description: 'Regional pickles and spice mixes.', resourceModel: 'single', operatingDays: MON_SAT, closedOnPublicHolidays: false, priority: 'standard', coverageNotes: 'Open on public holidays.' },

  { code: 'B-NIM', name: 'Nimbu & Co', description: 'Sparkling fruit beverages with a 7-day subscription base.', resourceModel: 'multi', operatingDays: ALL_DAYS, closedOnPublicHolidays: false, priority: 'critical', coverageNotes: 'Always-on. CS, ACC and Retention run with paired specialists.' },
  { code: 'B-URB', name: 'UrbanKart', description: 'Marketplace seller operations and logistics support.', resourceModel: 'multi', operatingDays: ALL_DAYS, closedOnPublicHolidays: true, priority: 'priority', coverageNotes: 'CS needs 2 agents Mon–Sat and 1 on Sundays; NDR runs daily; ACC Mon–Sat.' },
  { code: 'B-POO', name: 'Poorvai Essentials', description: 'Daily-use personal care brand with always-on support.', resourceModel: 'multi', operatingDays: ALL_DAYS, closedOnPublicHolidays: false, priority: 'priority', coverageNotes: 'CS and Retention each staffed by two specialists.' },
];

const PROCESS_DEFS = {
  CS: { name: 'Customer Support', skillsRequired: [SKILLS.CS], sla: 'First response < 4 hours', description: 'Inbound customer queries across email, chat and marketplace messaging.' },
  ACC: { name: 'Abandoned Cart Conversions', skillsRequired: [SKILLS.ECOM], sla: 'Cart follow-up < 6 hours', description: 'Recover abandoned checkouts through calls, WhatsApp and email nudges.' },
  RET: { name: 'Retention', skillsRequired: [SKILLS.CRM], sla: 'Save offer within 24 hours', description: 'Win-back and cancellation-prevention conversations.' },
  NDR: { name: 'Non-Delivery Report', skillsRequired: [SKILLS.LOG], sla: 'NDR closed in 24 hours', description: 'Resolve failed deliveries, re-attempt scheduling and address corrections.' },
};

const processes = [
  // Single-resource brands
  { brand: 'B-SAF', code: 'CS', operatingDays: MON_SAT, closedOnPublicHolidays: true, minStaffing: 1 },
  { brand: 'B-SAF', code: 'ACC', operatingDays: MON_SAT, closedOnPublicHolidays: true, minStaffing: 1 },
  { brand: 'B-KUM', code: 'CS', operatingDays: MON_SAT, closedOnPublicHolidays: true, minStaffing: 1 },
  { brand: 'B-KUM', code: 'RET', operatingDays: MON_SAT, closedOnPublicHolidays: true, minStaffing: 1 },
  { brand: 'B-MEH', code: 'CS', operatingDays: MON_SAT, closedOnPublicHolidays: true, minStaffing: 1 },
  { brand: 'B-MEH', code: 'ACC', operatingDays: MON_SAT, closedOnPublicHolidays: true, minStaffing: 1 },
  { brand: 'B-MEH', code: 'RET', operatingDays: MON_SAT, closedOnPublicHolidays: true, minStaffing: 1 },
  { brand: 'B-RAS', code: 'CS', operatingDays: TUE_SUN, closedOnPublicHolidays: true, minStaffing: 1 },
  { brand: 'B-DES', code: 'CS', operatingDays: MON_SAT, closedOnPublicHolidays: false, minStaffing: 1 },
  { brand: 'B-DES', code: 'ACC', operatingDays: MON_SAT, closedOnPublicHolidays: false, minStaffing: 1 },
  { brand: 'B-PAG', code: 'CS', operatingDays: MON_SAT, closedOnPublicHolidays: true, minStaffing: 1 },
  { brand: 'B-PAG', code: 'NDR', operatingDays: MON_SAT, closedOnPublicHolidays: true, minStaffing: 1 },
  { brand: 'B-TUL', code: 'CS', operatingDays: TUE_SUN, closedOnPublicHolidays: true, minStaffing: 1 },
  { brand: 'B-TUL', code: 'RET', operatingDays: TUE_SUN, closedOnPublicHolidays: true, minStaffing: 1 },
  { brand: 'B-MIT', code: 'CS', operatingDays: MON_SAT, closedOnPublicHolidays: true, minStaffing: 1 },
  { brand: 'B-MIT', code: 'ACC', operatingDays: MON_SAT, closedOnPublicHolidays: true, minStaffing: 1 },
  { brand: 'B-CHA', code: 'CS', operatingDays: MON_SAT, closedOnPublicHolidays: false, minStaffing: 1 },
  { brand: 'B-VEL', code: 'CS', operatingDays: MON_SAT, closedOnPublicHolidays: true, minStaffing: 1 },
  { brand: 'B-VEL', code: 'RET', operatingDays: MON_SAT, closedOnPublicHolidays: true, minStaffing: 1 },
  { brand: 'B-NAK', code: 'CS', operatingDays: MON_SAT, closedOnPublicHolidays: true, minStaffing: 1 },
  { brand: 'B-NAK', code: 'NDR', operatingDays: MON_SAT, closedOnPublicHolidays: true, minStaffing: 1 },
  { brand: 'B-BAN', code: 'CS', operatingDays: TUE_SUN, closedOnPublicHolidays: true, minStaffing: 1 },
  { brand: 'B-BAN', code: 'ACC', operatingDays: TUE_SUN, closedOnPublicHolidays: true, minStaffing: 1 },
  { brand: 'B-IND', code: 'CS', operatingDays: MON_FRI, closedOnPublicHolidays: true, minStaffing: 1 },
  { brand: 'B-GUL', code: 'CS', operatingDays: MON_SAT, closedOnPublicHolidays: true, minStaffing: 1 },
  { brand: 'B-GUL', code: 'RET', operatingDays: MON_SAT, closedOnPublicHolidays: true, minStaffing: 1 },
  { brand: 'B-RAJ', code: 'CS', operatingDays: MON_SAT, closedOnPublicHolidays: false, minStaffing: 1 },
  { brand: 'B-RAJ', code: 'ACC', operatingDays: MON_SAT, closedOnPublicHolidays: false, minStaffing: 1 },

  // Multi-resource brands
  { brand: 'B-NIM', code: 'CS', operatingDays: ALL_DAYS, closedOnPublicHolidays: false, minStaffing: 1 },
  { brand: 'B-NIM', code: 'ACC', operatingDays: ALL_DAYS, closedOnPublicHolidays: false, minStaffing: 1 },
  { brand: 'B-NIM', code: 'RET', operatingDays: MON_SAT, closedOnPublicHolidays: true, minStaffing: 1, description: 'Retention desk does not operate on Sundays or public holidays.' },
  { brand: 'B-URB', code: 'CS', operatingDays: ALL_DAYS, closedOnPublicHolidays: true, minStaffing: 2, minStaffingByDay: { 0: 1 } },
  { brand: 'B-URB', code: 'NDR', operatingDays: ALL_DAYS, closedOnPublicHolidays: true, minStaffing: 1 },
  { brand: 'B-URB', code: 'ACC', operatingDays: MON_SAT, closedOnPublicHolidays: true, minStaffing: 1 },
  { brand: 'B-POO', code: 'CS', operatingDays: ALL_DAYS, closedOnPublicHolidays: false, minStaffing: 1 },
  { brand: 'B-POO', code: 'RET', operatingDays: ALL_DAYS, closedOnPublicHolidays: false, minStaffing: 1 },
];

// [employee, process key, isPrimary]
const allocationDefs = [
  ['EMP-001', 'B-SAF:CS', true], ['EMP-001', 'B-SAF:ACC', false],
  ['EMP-002', 'B-KUM:CS', true], ['EMP-002', 'B-KUM:RET', false],
  ['EMP-003', 'B-MEH:CS', true], ['EMP-003', 'B-MEH:ACC', false], ['EMP-003', 'B-MEH:RET', false],
  ['EMP-004', 'B-DES:CS', true], ['EMP-004', 'B-DES:ACC', false],
  ['EMP-005', 'B-PAG:CS', true], ['EMP-005', 'B-PAG:NDR', false],
  ['EMP-006', 'B-MIT:CS', true], ['EMP-006', 'B-MIT:ACC', false],
  ['EMP-007', 'B-CHA:CS', true],
  ['EMP-008', 'B-RAS:CS', true],
  ['EMP-009', 'B-TUL:CS', true], ['EMP-009', 'B-TUL:RET', false],
  ['EMP-010', 'B-VEL:CS', true], ['EMP-010', 'B-VEL:RET', false],
  ['EMP-011', 'B-NAK:CS', true], ['EMP-011', 'B-NAK:NDR', false],
  ['EMP-012', 'B-BAN:CS', true], ['EMP-012', 'B-BAN:ACC', false],
  ['EMP-013', 'B-IND:CS', true],
  ['EMP-014', 'B-GUL:CS', true], ['EMP-014', 'B-GUL:RET', false],
  ['EMP-015', 'B-RAJ:CS', true], ['EMP-015', 'B-RAJ:ACC', false],

  // Nimbu & Co - different employees on different processes, two sharing CS and two sharing ACC
  ['EMP-017', 'B-NIM:CS', true], ['EMP-018', 'B-NIM:CS', true],
  ['EMP-019', 'B-NIM:ACC', true], ['EMP-020', 'B-NIM:ACC', true],
  ['EMP-021', 'B-NIM:RET', true],

  // Poorvai Essentials - two specialists per process
  ['EMP-022', 'B-POO:CS', true], ['EMP-023', 'B-POO:CS', true],
  ['EMP-024', 'B-POO:RET', true], ['EMP-025', 'B-POO:RET', true],

  // UrbanKart - four sharing CS, two sharing NDR, two cross-skilled on ACC
  ['EMP-027', 'B-URB:CS', true], ['EMP-027', 'B-URB:ACC', false],
  ['EMP-028', 'B-URB:CS', true], ['EMP-029', 'B-URB:CS', true], ['EMP-030', 'B-URB:CS', true],
  ['EMP-031', 'B-URB:NDR', true], ['EMP-031', 'B-URB:ACC', false],
  ['EMP-032', 'B-URB:NDR', true],
];

const HOLIDAYS_BY_MONTH_DAY = {
  '01-01': 'New Year Holiday',
  '01-26': 'Republic Day',
  '08-15': 'Independence Day',
  '10-02': 'Gandhi Jayanti',
  '12-25': 'Christmas',
};

module.exports = {
  pods,
  employees,
  brands,
  processes,
  PROCESS_DEFS,
  allocationDefs,
  HOLIDAYS_BY_MONTH_DAY,
  SKILLS,
  ALL_DAYS,
  MON_SAT,
  MON_FRI,
};
