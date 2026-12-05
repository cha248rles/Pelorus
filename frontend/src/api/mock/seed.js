// Builds a sample database for mock mode. Every table and column matches
// init/01-schema.sql, so the same rows could be inserted into MySQL.
// Dates are generated relative to "today" so the dashboard always has
// recent activity and upcoming interviews.

import { addDays } from '../../lib/format.js'

// Small seeded random generator so the sample data is the same on every reset.
function mulberry32(seed) {
  return function () {
    seed |= 0
    seed = (seed + 0x6d2b79f5) | 0
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const PLATFORMS = [
  ['NUworks', 'https://northeastern-csm.symplicity.com'],
  ['LinkedIn', 'https://www.linkedin.com/jobs'],
  ['Greenhouse', 'https://boards.greenhouse.io'],
  ['Lever', 'https://jobs.lever.co'],
  ['Ashby', 'https://jobs.ashbyhq.com'],
  ['Handshake', 'https://joinhandshake.com'],
  ['Company Website', null],
]

// Fictional companies, in the spirit of Faker-generated data.
const COMPANIES = [
  ['Harborline Robotics', 'Robotics'],
  ['Northwind Analytics', 'Data & Analytics'],
  ['Copperleaf Health', 'Healthcare'],
  ['Bluefin Capital', 'Finance'],
  ['Lumen Grid Energy', 'Energy'],
  ['Kestrel Aerospace', 'Aerospace'],
  ['Brightpath Learning', 'Education'],
  ['Mosaic Commerce', 'E-commerce'],
  ['Tidewater Insurance', 'Insurance'],
  ['Quillstack Software', 'Software'],
  ['Granite State Bank', 'Finance'],
  ['Vireo Biotech', 'Biotech'],
  ['Parcelpoint Logistics', 'Logistics'],
  ['Summit Media Group', 'Media'],
  ['Ironbark Security', 'Cybersecurity'],
  ['Cobalt Cloud', 'Software'],
  ['Fernway Games', 'Gaming'],
  ['Atlas Civic Labs', 'Government'],
]

const SKILLS = [
  ['Python', 'Programming Language'],
  ['Java', 'Programming Language'],
  ['JavaScript', 'Programming Language'],
  ['TypeScript', 'Programming Language'],
  ['C++', 'Programming Language'],
  ['C#', 'Programming Language'],
  ['SQL', 'Database'],
  ['MySQL', 'Database'],
  ['PostgreSQL', 'Database'],
  ['React', 'Framework'],
  ['Node.js', 'Framework'],
  ['FastAPI', 'Framework'],
  ['Spring Boot', 'Framework'],
  ['Pandas', 'Data'],
  ['Machine Learning', 'Data'],
  ['Data Analysis', 'Data'],
  ['Tableau', 'Data'],
  ['Excel', 'Tools'],
  ['Git', 'Tools'],
  ['Docker', 'Tools'],
  ['AWS', 'Cloud'],
  ['Linux', 'Tools'],
  ['REST APIs', 'Concepts'],
  ['Figma', 'Design'],
  ['Communication', 'Soft Skill'],
  ['Agile', 'Soft Skill'],
]

// Role templates: [title, skills it asks for, hourly pay range]
const ROLES = [
  ['Software Engineering Co-op', ['Java', 'Git', 'SQL', 'REST APIs', 'Agile'], [24, 38]],
  ['Full Stack Developer Co-op', ['JavaScript', 'React', 'Node.js', 'SQL', 'Git'], [25, 40]],
  ['Frontend Engineering Co-op', ['JavaScript', 'TypeScript', 'React', 'Figma', 'Git'], [24, 36]],
  ['Backend Engineering Co-op', ['Python', 'FastAPI', 'PostgreSQL', 'Docker', 'AWS'], [26, 42]],
  ['Data Analyst Co-op', ['SQL', 'Excel', 'Tableau', 'Data Analysis', 'Communication'], [20, 30]],
  ['Data Science Co-op', ['Python', 'Pandas', 'Machine Learning', 'SQL'], [26, 40]],
  ['Machine Learning Co-op', ['Python', 'Machine Learning', 'Pandas', 'Linux', 'Git'], [30, 45]],
  ['DevOps / Cloud Co-op', ['AWS', 'Docker', 'Linux', 'Python', 'Git'], [25, 38]],
  ['Embedded Software Co-op', ['C++', 'Linux', 'Git', 'Python'], [24, 36]],
  ['QA Automation Co-op', ['Python', 'JavaScript', 'Git', 'Agile'], [20, 30]],
  ['Business Intelligence Co-op', ['SQL', 'MySQL', 'Tableau', 'Excel'], [21, 31]],
  ['Software Developer Intern', ['C#', 'SQL', 'Git', 'REST APIs'], [24, 36]],
  ['Security Engineering Co-op', ['Python', 'Linux', 'Docker', 'Communication'], [25, 38]],
  ['Platform Engineering Co-op', ['Java', 'Spring Boot', 'Docker', 'AWS'], [27, 41]],
]

const CITIES = [
  'Boston, MA', 'Boston, MA', 'Cambridge, MA', 'Waltham, MA', 'Burlington, MA',
  'New York, NY', 'Providence, RI', 'Hartford, CT', 'Seattle, WA', 'San Francisco, CA', 'Remote',
]

const INTERVIEW_NOTES = [
  'Recruiter call: walked through resume, asked about team preferences.',
  'Two LeetCode-style questions (arrays, hash maps). Finished both with time left.',
  'Behavioral: STAR stories about teamwork and a project that failed.',
  'Pair programming on a small React component. Interviewer was friendly.',
  'Talked through the database design for a class project. Asked about indexing.',
  'Met the hiring manager. Asked a lot about the co-op team structure.',
  null,
]

const DESCRIPTION = (title, company) =>
  `${company} is looking for a ${title.replace(/ (Co-op|Intern)$/, '')} ${title.endsWith('Intern') ? 'intern' : 'co-op'} to join the team for a full cycle. ` +
  `You will work alongside full-time engineers on production projects, take part in code reviews and planning, ` +
  `and present your work at the end of the term.\n\n` +
  `What you'll do:\n• Build and ship features used by real customers\n• Write tests and documentation\n• Collaborate with design, product, and data teams`

const QUALIFICATION = (skills) =>
  `Currently enrolled in a Bachelor's or Master's program in Computer Science, Data Science, or a related field. ` +
  `Experience with ${skills.slice(0, -1).join(', ')} and ${skills.at(-1)}. Available for a full co-op cycle.`

/** The sample student's email. Signing in with it in sample-data mode shows their data. */
export const SAMPLE_STUDENT_EMAIL = 'jordan.rivera@example.edu'

export function buildSeed(today) {
  const rand = mulberry32(3200)
  const pick = (arr) => arr[Math.floor(rand() * arr.length)]
  const int = (lo, hi) => lo + Math.floor(rand() * (hi - lo + 1))
  const chance = (p) => rand() < p
  const time = () => `${String(int(9, 16)).padStart(2, '0')}:${pick(['00', '15', '30', '45'])}:00`

  const db = {
    User: [],
    'Coop Search': [],
    Company: [],
    Platform: [],
    'Job Posting': [],
    Skills: [],
    'User Skills': [],
    'Job Skills': [],
    Applications: [],
    'Status History': [],
    Application_Events: [],
    Interviews: [],
    Offers: [],
  }

  db.User.push({
    user_id: 1,
    first_name: 'Jordan',
    last_name: 'Rivera',
    email: SAMPLE_STUDENT_EMAIL,
    major: 'Computer Science',
    graduation_year: 2028,
    degree_level: "Bachelor's",
    school: 'Northeastern University',
  })

  db['Coop Search'].push(
    {
      search_id: 1, user_id: 1, coop_number: 1, search_type: 'Co-op',
      search_start_date: addDays(today, -460), search_status: 'Completed', search_end_date: addDays(today, -345),
    },
    {
      search_id: 2, user_id: 1, coop_number: 2, search_type: 'Co-op',
      search_start_date: addDays(today, -80), search_status: 'Active', search_end_date: null,
    },
  )

  PLATFORMS.forEach(([platform_name, platform_website], i) =>
    db.Platform.push({ platform_id: i + 1, platform_name, platform_website }))

  COMPANIES.forEach(([company_name, industry], i) =>
    db.Company.push({
      company_id: i + 1,
      company_name,
      industry,
      company_website: `https://www.${company_name.toLowerCase().replace(/[^a-z]/g, '')}.com`,
    }))

  SKILLS.forEach(([skill_name, skill_category], i) =>
    db.Skills.push({ skill_id: i + 1, skill_name, skill_category }))
  const skillId = (name) => db.Skills.find((s) => s.skill_name === name).skill_id

  // The sample student's skills.
  ;[
    ['Python', 'Advanced', 3], ['Java', 'Intermediate', 2], ['JavaScript', 'Intermediate', 1.5],
    ['React', 'Intermediate', 1], ['SQL', 'Advanced', 2], ['MySQL', 'Intermediate', 1],
    ['Git', 'Advanced', 3], ['Pandas', 'Intermediate', 1], ['Docker', 'Beginner', 0.5],
    ['Communication', 'Advanced', 4], ['Excel', 'Intermediate', 2],
  ].forEach(([name, proficiency_level, years_experience]) =>
    db['User Skills'].push({ user_id: 1, skill_id: skillId(name), proficiency_level, years_experience }))

  // ---- Job postings -------------------------------------------------------
  // Old postings belong to the first co-op search, recent ones to the current search.
  let postingId = 1
  function makePosting(datePosted, coopType) {
    const company = pick(db.Company)
    const [title, skills, [lo, hi]] = pick(ROLES)
    const location = pick(CITIES)
    const salaryMin = int(lo, hi - 4)
    const salaryMax = salaryMin + int(2, 8)
    const posting = {
      posting_id: postingId++,
      company_id: company.company_id,
      platform_id: pick(db.Platform).platform_id,
      job_title: title,
      job_description: DESCRIPTION(title, company.company_name),
      date_posted: datePosted,
      location,
      salary_min: salaryMin.toFixed(2),
      salary_max: salaryMax.toFixed(2),
      employment_type: title.endsWith('Intern') ? 'Internship' : 'Co-op',
      qualification: QUALIFICATION(skills),
      posting_url: `${company.company_website}/careers/${postingId - 1}`,
      salary_unit: 'hourly',
      job_duration: title.endsWith('Intern') ? '12 weeks' : '6 months',
      coop_type: coopType,
      work_arrangement: location === 'Remote' ? 'Remote' : pick(['On-site', 'Hybrid', 'Hybrid']),
    }
    db['Job Posting'].push(posting)
    skills.forEach((name, i) =>
      db['Job Skills'].push({
        posting_id: posting.posting_id,
        skill_id: skillId(name),
        requirement_type: i < 3 ? 'Required' : 'Preferred',
        minimum_proficiency: i < 2 ? pick(['Intermediate', 'Beginner']) : null,
      }))
    return posting
  }

  // ---- Applications and their history ------------------------------------
  let appId = 1, historyId = 1, eventId = 1, interviewId = 1, offerId = 1

  function addHistory(application_id, old_status, new_status, date) {
    db['Status History'].push({
      history_id: historyId++, application_id, old_status, new_status,
      change_time: `${date}T${time()}`,
    })
  }

  function addInterview(application_id, date, round, status, result) {
    db.Interviews.push({
      interview_id: interviewId++,
      application_id,
      interview_date: date,
      interview_time: time(),
      interview_notes: status === 'Completed' ? pick(INTERVIEW_NOTES) : null,
      interview_status: status,
      interview_round: round,
      interview_type: round === 1 ? 'Phone Screen' : pick(['Technical', 'Behavioral', 'Technical', 'Final Round']),
      interview_result: result,
    })
  }

  function addEvent(application_id, event_type, date, event_status, event_notes = null) {
    db.Application_Events.push({
      event_id: eventId++, application_id, event_type,
      event_date: `${date}T${time()}`, event_status, event_notes,
    })
  }

  /**
   * Creates one application and walks it through a random set of stages.
   * `isCurrent` keeps later stages open-ended (upcoming interviews, pending offers);
   * old searches get fully resolved outcomes.
   */
  function makeApplication(searchId, appDate, isCurrent, forced) {
    const posting = makePosting(addDays(appDate, -int(1, 14)), isCurrent ? 'Summer' : 'Spring')
    const id = appId++
    const app = { application_id: id, posting_id: posting.posting_id, application_date: appDate, application_status: 'Applied', search_id: searchId }
    db.Applications.push(app)
    addHistory(id, null, 'Applied', appDate)

    const limit = isCurrent ? addDays(today, -1) : addDays(appDate, 60)
    let status = 'Applied'
    let date = appDate
    const move = (next, minDays, maxDays) => {
      const d = addDays(date, int(minDays, maxDays))
      if (d > limit) return false
      addHistory(id, status, next, d)
      status = next
      date = d
      return true
    }

    const r = forced ?? rand()
    let round = 0
    if (r < 0.36) {
      // No response yet (or ever). Sometimes a follow-up is planned.
      if (chance(0.45)) {
        const fu = addDays(appDate, 14)
        addEvent(id, 'Follow-up', fu, fu < today ? 'Done' : 'Upcoming', 'Email the recruiter to check on application status.')
      }
    } else if (r < 0.58) {
      move('Rejected', 6, 28)
    } else if (r < 0.78) {
      if (move('Online Assessment', 2, 9)) {
        const due = forced != null && isCurrent ? addDays(today, int(2, 6)) : addDays(date, int(3, 7))
        const open = due >= today
        addEvent(id, 'Online Assessment', due, open ? 'Upcoming' : 'Done',
          pick(['HackerRank, 90 minutes, 3 questions.', 'CodeSignal General Coding Assessment.', 'Take-home SQL exercise.']))
        if (!open) {
          date = due
          if (chance(0.5)) move('Rejected', 4, 12)
          else if (move('Interviewing', 3, 10)) {
            const iv = addDays(date, 4)
            const done = iv < today
            addInterview(id, iv, ++round, done ? 'Completed' : 'Scheduled', done ? (isCurrent ? 'Passed' : 'Failed') : 'Pending')
            if (!isCurrent) {
              date = iv
              move('Rejected', 3, 8)
            } else if (done) {
              // Passed the first round; the next one is on the calendar.
              addInterview(id, addDays(today, int(1, 12)), ++round, 'Scheduled', 'Pending')
            }
          }
        }
      }
    } else if (move('Interviewing', 5, 18)) {
      const first = addDays(date, int(2, 6))
      if (first >= today) {
        addInterview(id, first, ++round, 'Scheduled', 'Pending')
      } else {
        addInterview(id, first, ++round, 'Completed', 'Passed')
        date = first
        const outcome = forced != null ? 'offer' : isCurrent ? pick(['rejected', 'pending', 'pending']) : 'rejected'
        const second = addDays(date, int(5, 10))
        if (outcome === 'pending' || second >= today || (outcome === 'rejected' && second > addDays(today, -8))) {
          addInterview(id, second >= today ? second : addDays(today, int(1, 9)), ++round, 'Scheduled', 'Pending')
        } else {
          addInterview(id, second, ++round, 'Completed', outcome === 'offer' ? 'Passed' : 'Failed')
          date = second
          if (outcome === 'offer' && move('Offer', 3, 8)) {
            const accepted = !isCurrent
            db.Offers.push({
              offer_id: offerId++,
              offer_date: date,
              decision_deadline: `${isCurrent ? addDays(today, int(4, 10)) : addDays(date, 10)}T17:00:00`,
              start_date: isCurrent ? '2027-01-11' : addDays(date, 40),
              end_date: isCurrent ? '2027-06-25' : addDays(date, 220),
              offer_status: accepted ? 'Accepted' : 'Pending',
              offer_notes: accepted ? 'Accepted! Relocation not needed.' : 'Offer includes a $1,500 housing stipend. Waiting to hear from other interviews.',
              application_id: id,
            })
          } else if (outcome === 'rejected') {
            move('Rejected', 2, 7)
          }
        }
      }
    }
    app.application_status = status
    return app
  }

  // First co-op search: finished, one accepted offer.
  for (let i = 0; i < 22; i++) {
    makeApplication(1, addDays(today, -455 + i * 4 + int(0, 3)), false, i === 6 ? 0.95 : undefined)
  }
  // A few fixed outcomes so the demo always shows one live offer and open assessments.
  const FORCED_CURRENT = { 4: 0.95, 29: 0.7, 31: 0.65 }
  // Current search: steady stream over the last ~10 weeks, with one live offer.
  for (let i = 0; i < 34; i++) {
    makeApplication(2, addDays(today, -74 + Math.floor(i * 2.15) + int(0, 1)), true, FORCED_CURRENT[i])
  }

  // A few untracked postings to browse on the Job Postings page.
  for (let i = 0; i < 14; i++) makePosting(addDays(today, -int(0, 20)), 'Summer')

  return db
}
