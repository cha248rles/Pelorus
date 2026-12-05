// Values the app treats as fixed vocabularies. They are stored as plain
// VARCHAR(45) columns in MySQL, so the backend should accept exactly these.

// Application stages, in pipeline order (Applications.application_status).
export const STATUSES = ['Applied', 'Online Assessment', 'Interviewing', 'Offer', 'Rejected']

// Each status gets a fixed color (it never changes with filters) plus a CSS class.
// The order was checked for color-blind separation in light and dark mode.
export const STATUS_META = {
  Applied: { slug: 'applied', short: 'Applied' },
  'Online Assessment': { slug: 'oa', short: 'OA' },
  Interviewing: { slug: 'interviewing', short: 'Interviewing' },
  Offer: { slug: 'offer', short: 'Offer' },
  Rejected: { slug: 'rejected', short: 'Rejected' },
}

export const INTERVIEW_TYPES = ['Phone Screen', 'Technical', 'Behavioral', 'System Design', 'Case', 'Final Round', 'Other']
export const INTERVIEW_STATUSES = ['Scheduled', 'Completed', 'Cancelled', 'Rescheduled']
export const INTERVIEW_RESULTS = ['Pending', 'Passed', 'Failed']

export const EVENT_TYPES = ['Follow-up', 'Online Assessment', 'Recruiter Contact', 'Referral', 'Info Session', 'Note']
export const EVENT_STATUSES = ['Upcoming', 'Done', 'Missed']

export const OFFER_STATUSES = ['Pending', 'Accepted', 'Declined', 'Rescinded']

export const WORK_ARRANGEMENTS = ['On-site', 'Hybrid', 'Remote']
export const EMPLOYMENT_TYPES = ['Co-op', 'Internship', 'Part-time', 'Full-time']
export const COOP_TYPES = ['Spring', 'Summer', 'Fall']
export const JOB_DURATIONS = ['4 months', '6 months', '12 weeks', 'Ongoing']
export const SALARY_UNITS = ['hourly', 'monthly', 'yearly']

export const SEARCH_TYPES = ['Co-op', 'Internship', 'Full-time']
export const SEARCH_STATUSES = ['Active', 'Completed', 'Paused']

export const PROFICIENCY_LEVELS = ['Beginner', 'Intermediate', 'Advanced', 'Expert']
export const REQUIREMENT_TYPES = ['Required', 'Preferred']
