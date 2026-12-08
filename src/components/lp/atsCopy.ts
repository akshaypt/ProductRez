// Words on the ATS checker page (src/pages/AtsChecker.tsx), kept apart so the build can also write the questions into the
// page's structured data (src/seo/static.tsx). Every check listed here is one the resume score really makes
// (packages/ats-engine-v2: the ATS parseability part of the score and the job description match).

export const ATS_TITLE = 'Free ATS resume checker for product managers | ProductRez'
export const ATS_DESCRIPTION = 'Check if your PM resume gets through applicant tracking systems: layout, headings, contact details and dates, plus a score for your target PM level. Free.'

export const ATS_CHECKS: [string, string][] = [
  ['Text an ATS can read', 'Scanned PDFs and designs exported as images come through empty. We check there’s real text in your file, and enough of it.'],
  ['A single column', 'Sidebars, tables and text boxes make a parser read across columns and mix your skills into your job history.'],
  ['Standard section headings', 'Experience, Education and Skills, named so an ATS can find them. Headings like “My Journey” break that.'],
  ['Contact details as plain text', 'Email, phone and LinkedIn in the body of the page. In a header, an image or icons, they often get dropped.'],
  ['Dates on every role', 'An ATS works out your years of experience from start and end dates, so every role needs both, in one format.'],
  ['Clean characters', 'Letter-spaced headings and decorative fonts can turn into gibberish when the text is pulled out of your file.'],
  ['Length and file size', 'The page count expected at your level and in your market, and files over 2.5 MB, which some systems skip.'],
  ['Personal details', 'For US and remote roles: no date of birth, marital status, gender or nationality on the page.'],
  ['Titles recruiters search for', 'Recruiters search for “Product Manager”. A resume that only ever says “PM” can be missed.'],
  ['The job description’s terms', 'Paste a job description to see which of the skills and terms it asks for your resume doesn’t show yet.'],
]

export const ATS_STEPS: [string, string][] = [
  ['Upload your resume', 'A PDF or DOCX: the same file you send to companies.'],
  ['Check what we filled in', 'We read your target level, PM focus and company type from your resume. Change anything that’s off, and add a job description if you have one.'],
  ['Get your report', 'Your ATS check, PM resume score and salary check in about 30 seconds, with the fixes that matter most first.'],
]

export const ATS_FAQ: [string, string][] = [
  ['What is an ATS?', 'An applicant tracking system is the software companies use to receive and search job applications, such as Workday, Greenhouse, Lever and Ashby. It turns your resume into text and fields that recruiters filter and search, so anything it can’t read, a recruiter may never see.'],
  ['Will an ATS reject my resume automatically?', 'Rarely for keywords alone. Resumes usually get lost when the layout scrambles the text, when the exact terms a recruiter searches for are missing, or on screening questions such as years of experience or location. The check covers the layout, and the terms too when you add a job description.'],
  ['Is the ATS checker free?', 'Yes. The ATS check, resume score and salary check are free as often as you like, with no sign-up.'],
  ['Which files can I check?', 'PDF or DOCX. Check the file you actually send, exported from your editor rather than scanned: a scanned PDF has no text for an ATS to read.'],
  ['What happens to my resume?', 'It is read and scored in your browser, and the file itself is never uploaded. Our Privacy Policy explains what we keep from a check, and you can ask us to delete it at any time.'],
  ['How is this different from other ATS checkers?', 'It is built only for product managers. Besides the ATS basics, it checks what PM hiring managers look for: outcomes, metrics, experiments and ownership in every bullet, calibrated to the level and company type you are aiming for.'],
]
