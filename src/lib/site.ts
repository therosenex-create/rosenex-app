// Content mirrored from rosenex.co. Edit here to update the public pages.
export const COMPANY = {
  name: "Rosenex",
  tagline: "Engineering & Construction",
  founded: 2024,
  address: "P.O. Box 720254, San Diego, CA 92172",
  phoneMain: "619-352-0303",
  phoneMobile: "858-366-3322",
  email: "info@rosenex.co",
  licenses: [
    { label: "Class A General Engineering Contractor", value: "CSLB #1135412" },
    { label: "DIR Registered Contractor", value: "#2000011009" },
    { label: "SB / SBPW certified (CA OSDS), set-aside eligible", value: "ID #2050880" },
  ],
  naics: [
    { code: "237310", label: "Highway, Street & Bridge Construction" },
    { code: "238910", label: "Site Preparation, Grading, Earthwork" },
    { code: "237990", label: "Other Heavy and Civil Engineering Construction" },
  ],
  social: [
    { label: "LinkedIn", href: "https://www.linkedin.com/company/rosenex" },
    { label: "Instagram", href: "https://www.instagram.com/rosenex.co/" },
    { label: "Facebook", href: "https://www.facebook.com/profile.php?id=61565015260848" },
    { label: "X", href: "https://x.com/rosenex_" },
    { label: "YouTube", href: "https://youtube.com/@rosenex_engineering" },
    { label: "Threads", href: "https://www.threads.net/@rosenex.co" },
  ],
};

export const CAPABILITIES = [
  {
    title: "Site Development & Improvements",
    body: "Grading, earthwork, drainage, ADA improvements, utility coordination, concrete flatwork, asphalt paving and site preparation.",
  },
  {
    title: "Site Restoration, Irrigation & Erosion Control",
    body: "Irrigation, planting and turf incidental to civil projects, plus erosion control, planter systems, wood fiber surfacing and restoration.",
  },
  {
    title: "Infrastructure & Public Works",
    body: "Roadways, sidewalks, curb and gutter, right-of-way construction, and concrete and asphalt paving.",
  },
];

export const SERVICES = [
  {
    title: "Civil Construction & Site Preparation",
    naics: "238910",
    items: ["Site grading & earthwork", "Drainage systems", "Curb & gutter", "Sidewalk construction", "Utility coordination", "ADA upgrades", "Concrete flatwork", "Complete site preparation"],
  },
  {
    title: "Site Restoration, Irrigation & Erosion Control",
    naics: "237990",
    items: ["Irrigation system installation", "Planter systems", "Wood fiber surfacing", "Erosion control", "Site restoration"],
  },
  {
    title: "Highway, Street & Infrastructure",
    naics: "237310",
    items: ["Road improvements", "Sidewalk replacement", "Curb outlet modifications", "Concrete removal & installation", "Catch basin work", "Public right-of-way projects"],
  },
  {
    title: "Public Agency & Prevailing Wage Work",
    items: ["DIR registered, prevailing wage compliant", "City, county and state public works eligible", "California SB and SB-PW certified, small business preference on eligible state contracts"],
  },
  {
    title: "Layout, As-Built & Construction Documentation",
    items: ["Construction staking & layout for work we build", "Record drawings", "Utility coordination", "As-built documentation for closeout"],
    note: "Boundary and topographic surveys are performed by licensed land surveyors.",
  },
  {
    title: "Project Management & Compliance",
    items: ["Scheduling & budgeting", "Permitting", "Subcontractor coordination", "Reporting", "Fast mobilization from our San Diego base"],
  },
];

export const VALUES = [
  { title: "Honesty", body: "Transparent communication and integrity with clients, in contracts and in project decisions." },
  { title: "Mutual Respect", body: "A positive, inclusive workplace and respectful relationships with clients and agencies." },
  { title: "Operational Excellence", body: "On-time, on-budget delivery at high safety and quality standards." },
  { title: "Safety", body: "Strict safety protocols on every job site." },
];

export type Project = { name: string; client: string; category: string; scope: string; status: string; year: number };
export const PROJECTS: Project[] = [
  { name: "Correia Middle School", client: "SDUSD", category: "Civil Works", scope: "Repair sink holes on slope embankment", status: "Completed Nov 2026", year: 2026 },
  { name: "Old Town Academy Fencing", client: "SDUSD", category: "Site Improvements", scope: "Security fencing retrofit", status: "Completed Oct 2026", year: 2026 },
  { name: "Miramar Ranch Elementary School", client: "SDUSD", category: "Civil Works", scope: "Repair D-25 storm drain & concrete", status: "Completed Jul 2026", year: 2026 },
  { name: "Mount Everest Academy", client: "SDUSD", category: "Civil Works", scope: "Remove/replace flatwork sidewalk concrete", status: "Completed Jun 2026", year: 2026 },
  { name: "Kumeyaay Elementary School", client: "SDUSD", category: "Civil Works", scope: "Flatwork concrete replacement", status: "Completed May 2026", year: 2026 },
  { name: "Kudu and Okapi Habitat Erosion Control", client: "San Diego Zoo Wildlife Alliance", category: "Erosion Control", scope: "Habitat improvements, drainage & fencing", status: "Active 2026", year: 2026 },
  { name: "Florence Elementary School", client: "SDUSD", category: "Civil Works", scope: "Sidewalk violation replacement & repour", status: "Completed Dec 2025", year: 2025 },
  { name: "Pupil Transportation Yard", client: "SDUSD", category: "Civil Works", scope: "Parking lot concrete removal, installation & reinforcement", status: "Completed Dec 2025", year: 2025 },
  { name: "Hearst Elementary School", client: "SDUSD", category: "Civil Works", scope: "Concrete replacement & D-25 curb outlet modification", status: "Completed Dec 2025", year: 2025 },
  { name: "Crown Point Elementary School", client: "SDUSD", category: "Civil Works", scope: "Sidewalk, curb & catch basin replacement", status: "Completed Nov 2025", year: 2025 },
  { name: "Fletcher Elementary School", client: "SDUSD", category: "Civil Works", scope: "D-25 curb outlet adjustment & manhole replacement", status: "Completed Nov 2025", year: 2025 },
  { name: "Balboa Elementary School", client: "SDUSD", category: "Civil Works", scope: "City sidewalk violation replacement", status: "Completed Nov 2025", year: 2025 },
  { name: "O'Farrell Community School", client: "SDUSD", category: "Civil Works", scope: "Sidewalk, curb & gutter replacement; D-25 curb outlet adjustment", status: "Completed Nov 2025", year: 2025 },
  { name: "Walker Elementary School", client: "SDUSD", category: "Site Restoration", scope: "Site restoration, irrigation, turf replacement, wood fiber resurfacing, ADA pathway, fencing", status: "Completed Jun 2025", year: 2025 },
  { name: "Collier Park Community Garden", client: "County of San Diego", category: "Site Development", scope: "Grading, irrigation, cedar planter boxes, wood fiber resurfacing, ADA concrete pathways, post-and-rail fencing, storage structure", status: "Completed May 2025", year: 2025 },
];

export const PROJECT_TYPES = [
  "Civil Construction / Site Preparation",
  "Concrete Work",
  "Asphalt Paving / Surfacing",
  "Erosion Control / Site Restoration",
  "Highway / Street / Infrastructure",
  "General Engineering Contractor Services",
  "Public Agency / Prevailing Wage",
  "Other",
];
