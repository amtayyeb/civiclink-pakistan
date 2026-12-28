const includeDemo = import.meta.env.MODE !== 'live'

export const cities = {
  Islamabad: 'ISB',
  Karachi: 'KHI',
  Lahore: 'LHE',
  Peshawar: 'PEW',
  Quetta: 'UET',
  Rawalpindi: 'RWP',
}

export const categories = [
  { icon: 'road', title: 'Roads & streets', detail: 'Potholes, road damage', subject: 'a road or street issue' },
  { icon: 'trash', title: 'Waste & sanitation', detail: 'Garbage, blocked drains', subject: 'a waste or sanitation issue' },
  { icon: 'light', title: 'Street lighting', detail: 'Broken or missing lights', subject: 'a street lighting issue' },
  { icon: 'water', title: 'Water supply', detail: 'Leaks, supply problems', subject: 'a water supply issue' },
  { icon: 'clipboard', title: 'Other', subject: 'a public infrastructure issue' },
]

export const statuses = ['Reported', 'In Progress', 'Resolved']
export const demoAccount = includeDemo ? {
  name: 'Demo Citizen',
  email: 'citizen@civiclink.example',
  password: 'CivicDemo123',
} : {}

export const demoAdmins = includeDemo ? [
  {
    name: 'Karachi Demo Admin',
    email: 'karachi.admin@civiclink.example',
    password: 'CivicAdmin123',
    cities: ['Karachi', 'Quetta'],
  },
  {
    name: 'Lahore Demo Admin',
    email: 'lahore.admin@civiclink.example',
    password: 'CivicAdmin123',
    cities: ['Lahore', 'Islamabad', 'Peshawar', 'Rawalpindi'],
  },
] : []

export function adminFor(user) {
  return user?.role === 'admin' ? demoAdmins.find(admin => admin.email === user.email) : undefined
}

export const departments = [
  'Road Maintenance', 'Waste Management', 'Street Lighting', 'Water Services', 'Public Works',
]

export const cityStaff = includeDemo ? {
  Islamabad: ['Hina Ahmed', 'Saad Iqbal'],
  Karachi: ['Ayesha Ali', 'Bilal Khan'],
  Lahore: ['Fatima Noor', 'Hamza Malik'],
  Peshawar: ['Sana Khan', 'Omar Shah'],
  Quetta: ['Mariam Baloch', 'Usman Raza'],
  Rawalpindi: ['Zara Aslam', 'Hassan Akram'],
} : {}

export const demoComplaints = includeDemo ? [
  {
    id: 'PK-KHI-2025-1042',
    title: 'Damaged road surface on Shahrah-e-Faisal',
    category: 'Roads & streets',
    description: 'The road surface near Nursery has broken up. Please inspect the damaged section and arrange repairs.',
    created: '2025-12-10T00:00:00.000Z',
    city: 'Karachi',
    location: 'Shahrah-e-Faisal, near Nursery',
    status: 'In Progress',
    updated: '12 Dec 2025',
    progress: 'Road maintenance team has been assigned and work is underway.',
    department: 'Road Maintenance',
    staff: 'Ayesha Ali',
  },
  {
    id: 'PK-LHE-2025-2187',
    title: 'Overflowing waste bins near Liberty Market',
    category: 'Waste & sanitation',
    description: 'Waste bins near the market are overflowing. Please clear the area and check the collection schedule.',
    created: '2025-12-12T00:00:00.000Z',
    city: 'Lahore',
    location: 'Liberty Market, Gulberg',
    status: 'Resolved',
    updated: '15 Dec 2025',
    progress: 'Waste has been cleared and the collection schedule was reviewed.',
  },
  {
    id: 'PK-ISB-2025-3091',
    title: 'Streetlight not working in Sector F-7',
    category: 'Street lighting',
    description: 'A streetlight on Street 12 is out, leaving part of the street dark. Please inspect and repair it.',
    created: '2025-12-18T00:00:00.000Z',
    city: 'Islamabad',
    location: 'Street 12, Sector F-7/2',
    status: 'Reported',
    updated: '18 Dec 2025',
    progress: 'Complaint received. A city official will review it shortly.',
  },
] : []

const extraDemoIssues = includeDemo ? [
  ['PK-KHI-2025-1065', 'Karachi', 'Water supply', 'Low water pressure in North Nazimabad', 'Block H, North Nazimabad', 'Water pressure drops throughout the afternoon. Please check the local distribution line.'],
  ['PK-LHE-2025-2201', 'Lahore', 'Roads & streets', 'Pothole near Model Town Park', 'Model Town Park entrance', 'There is a pothole near the park entrance. Please inspect the affected section.'],
  ['PK-PEW-2025-4021', 'Peshawar', 'Waste & sanitation', 'Blocked drain in University Town', 'University Town commercial area', 'The roadside drain is blocked and water is collecting near the shops.'],
  ['PK-UET-2025-5102', 'Quetta', 'Street lighting', 'Streetlight out near Jinnah Road', 'Jinnah Road service lane', 'The streetlight beside the service lane is out. Please check the fixture.'],
  ['PK-RWP-2025-6120', 'Rawalpindi', 'Water supply', 'Water leak near Satellite Town Market', 'Satellite Town Market entrance', 'Water is leaking onto the road near the market entrance. Please inspect the pipe.'],
] : []

export const sampleComplaints = [
  ...demoComplaints,
  ...extraDemoIssues.map(([id, city, category, title, location, description], index) => {
    const created = `2025-12-${19 + index}T00:00:00.000Z`
    return { id, city, category, title, location, description, created, updated: formatDate(created), status: 'Reported', progress: 'Complaint received.' }
  }),
]

export function complaintTimeline(complaint) {
  const reported = formatDate(complaint.created)
  const initial = { status: 'Reported', date: reported, timestamp: complaint.created, note: 'Complaint received.' }
  if (complaint.publicUpdates) return complaint.publicUpdates
  if (complaint.status === 'Reported' && complaint.updated === reported) {
    return [{ ...initial, note: complaint.progress }]
  }
  return [{ status: complaint.status, date: complaint.updated, note: complaint.progress }, initial]
}

export function formatDate(date) {
  return new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Karachi' }).format(new Date(date))
}
