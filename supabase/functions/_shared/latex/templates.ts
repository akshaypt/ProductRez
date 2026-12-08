import type { ResumeData } from '../scoring/types.ts'
import { escapeLatex, escapeUrl, inline } from './escape.ts'

export type SectionKey = 'summary' | 'experience' | 'projects' | 'education' | 'skills' | 'extras'

export interface BuildOptions {
  paper: 'a4' | 'letter'
  fontSize: 10 | 11
  accent: string // hex without #
  boldMetrics: boolean
}

export interface TemplateMeta {
  id: string
  name: string
  tagline: string
  bestFor: string
  accentDefault: string
  accentChoices: string[]
  order: SectionKey[]
  /** CSS font stacks for the live preview */
  previewFont: string
  headingStyle: 'rule' | 'caps' | 'bar' | 'center' | 'plain'
  align: 'left' | 'center'
  dense?: boolean
  fontSize: 10 | 11
}

const DEFAULT_ORDER: SectionKey[] = ['summary', 'experience', 'projects', 'education', 'skills', 'extras']

export const TEMPLATES: TemplateMeta[] = [
  {
    id: 'ledger',
    name: 'Ledger',
    tagline: 'A book serif with a centred masthead',
    bestFor: 'Everyone · safest pick for big tech & enterprise',
    accentDefault: '111111',
    accentChoices: ['111111', '1F3A5F', '7A1F2B'],
    order: DEFAULT_ORDER,
    previewFont: '"Latin Modern Roman","CMU Serif","Computer Modern",Georgia,"Times New Roman",serif',
    headingStyle: 'rule',
    align: 'center',
    fontSize: 11,
  },
  {
    id: 'roadmap',
    name: 'Roadmap',
    tagline: 'Clean sans with a confident accent name',
    bestFor: 'PMs at startups & scale-ups',
    accentDefault: 'E8590C',
    accentChoices: ['E8590C', '1C7ED6', '2F9E44', '6741D9'],
    order: DEFAULT_ORDER,
    previewFont: '"TeX Gyre Heros","Helvetica Neue",Helvetica,Arial,sans-serif',
    headingStyle: 'caps',
    align: 'left',
    fontSize: 10,
  },
  {
    id: 'sprint',
    name: 'Sprint',
    tagline: 'Dense and tidy, built to fit one page',
    bestFor: '8+ years of experience that must fit one page',
    accentDefault: '1F3A5F',
    accentChoices: ['1F3A5F', '111111', '0B7285'],
    order: DEFAULT_ORDER,
    previewFont: '"TeX Gyre Heros","Helvetica Neue",Helvetica,Arial,sans-serif',
    headingStyle: 'rule',
    align: 'left',
    dense: true,
    fontSize: 10,
  },
  {
    id: 'northstar',
    name: 'Northstar',
    tagline: 'Refined serif with a double rule',
    bestFor: 'Senior PMs, Group PMs and Directors',
    accentDefault: '7A1F2B',
    accentChoices: ['7A1F2B', '1F3A5F', '111111'],
    order: DEFAULT_ORDER,
    previewFont: '"TeX Gyre Pagella","Palatino Linotype",Palatino,"Book Antiqua",Georgia,serif',
    headingStyle: 'center',
    align: 'center',
    fontSize: 11,
  },
  {
    id: 'launchpad',
    name: 'Launchpad',
    tagline: 'Solid section bars, education and projects first',
    bestFor: 'APMs, new grads and career switchers',
    accentDefault: '0B7285',
    accentChoices: ['0B7285', 'E8590C', '5F3DC4', '2B8A3E'],
    order: ['summary', 'education', 'projects', 'experience', 'skills', 'extras'],
    previewFont: '"Latin Modern Sans","CMU Sans Serif","Helvetica Neue",Helvetica,Arial,sans-serif',
    headingStyle: 'bar',
    align: 'left',
    fontSize: 10,
  },
  {
    id: 'signature',
    name: 'Signature',
    tagline: 'Green title, gold rules, Charter text and dash bullets',
    bestFor: 'A distinctive, hand-tuned look that still parses cleanly',
    accentDefault: '0E6E55',
    accentChoices: ['0E6E55', '1F3A5F', '7A1F2B'],
    order: DEFAULT_ORDER,
    previewFont: 'Charter,"Bitstream Charter","Iowan Old Style",Georgia,serif',
    headingStyle: 'rule',
    align: 'center',
    fontSize: 11,
  },
  {
    id: 'ink',
    name: 'Ink',
    tagline: 'Plain Times, no decoration, plenty of air',
    bestFor: 'Conservative companies, finance & consulting-heavy PM roles',
    accentDefault: '111111',
    accentChoices: ['111111'],
    order: DEFAULT_ORDER,
    previewFont: '"TeX Gyre Termes","Times New Roman",Times,serif',
    headingStyle: 'plain',
    align: 'left',
    fontSize: 11,
  },
]

export const templateById = (id: string) => TEMPLATES.find((t) => t.id === id) ?? TEMPLATES[0]

const nonEmpty = (s: string | undefined) => !!s && s.trim().length > 0

/** Everything that makes one template look like itself. The body generator only calls the macros defined here. */
interface Design {
  fonts: string
  margins: string
  /** Line spacing factor and body size in points (the size option 10/11 still picks the base class size). */
  spacing: number
  list: string
  /** Space between two roles in a section. */
  gap: string
  macros: string
}

const LIST = (left: string, item: string, top: string, label = '\\textbullet') => `\\setlist[itemize]{leftmargin=${left},itemsep=${item},topsep=${top},parsep=0pt,partopsep=0pt,label={${label}}}`

/** A function, not a constant: tagged templates (String.raw) count as side effects and would otherwise be bundled into the browser. */
const designs = (): Record<string, Design> => ({
  // Classic: a book serif, centred masthead, thin rules. The safe pick.
  ledger: {
    fonts: '\\usepackage{XCharter}',
    margins: 'top=0.6in,bottom=0.6in,left=0.8in,right=0.8in',
    spacing: 1.06,
    list: LIST('1.25em', '2.4pt', '3pt'),
    gap: '\\vspace{7pt}',
    macros: String.raw`
\newcommand{\rzname}[1]{{\centering{\fontsize{26}{30}\selectfont\bfseries #1}\par}\vspace{4pt}}
\newcommand{\rzheadline}[1]{{\centering{\large\color{black!70} #1}\par}\vspace{3pt}}
\newcommand{\rzcontact}[1]{{\centering{\small\color{black!70} #1}\par}\vspace{1pt}}
\newcommand{\rzsection}[1]{\vspace{13pt}\noindent{\large\scshape #1}\par\vspace{-7pt}\noindent{\color{accent}\rule{\linewidth}{0.5pt}}\par\vspace{5pt}}
\newcommand{\rzrole}[4]{\noindent\textbf{#1}\hfill{\small #2}\par\noindent\textit{#3}\hfill{\small\textit{#4}}\par\vspace{2.5pt}}
\newcommand{\rzroleone}[2]{\noindent\textbf{#1}\hfill{\small #2}\par\vspace{2.5pt}}
\newcommand{\rzskill}[2]{\noindent\textbf{#1:} #2\par\vspace{2pt}}
`,
  },
  // Modern: clean sans, big accent name, generous air.
  roadmap: {
    fonts: '\\usepackage[scale=0.97]{tgheros}\n\\renewcommand{\\familydefault}{\\sfdefault}',
    margins: 'top=0.65in,bottom=0.6in,left=0.8in,right=0.8in',
    spacing: 1.1,
    list: LIST('1.2em', '2.2pt', '3pt'),
    gap: '\\vspace{7pt}',
    macros: String.raw`
\newcommand{\rzname}[1]{{\fontsize{30}{32}\selectfont\bfseries\color{accent} #1}\par\vspace{3pt}}
\newcommand{\rzheadline}[1]{{\large\color{black!65} #1}\par\vspace{4pt}}
\newcommand{\rzcontact}[1]{{\small\color{black!75} #1}\par\vspace{2pt}}
\newcommand{\rzsection}[1]{\vspace{13pt}\noindent{\bfseries\color{accent}\MakeUppercase{#1}}\par\vspace{-6pt}\noindent{\color{accent}\rule{\linewidth}{1.1pt}}\par\vspace{5pt}}
\newcommand{\rzrole}[4]{\noindent\textbf{#1}\hfill{\small\color{black!75} #2}\par\noindent{\color{black!75}#3}\hfill{\small\color{black!75}#4}\par\vspace{2.5pt}}
\newcommand{\rzroleone}[2]{\noindent\textbf{#1}\hfill{\small\color{black!75} #2}\par\vspace{2.5pt}}
\newcommand{\rzskill}[2]{\noindent\textbf{#1:} #2\par\vspace{2pt}}
`,
  },
  // Compact: built to fit eight or more years on one page.
  sprint: {
    fonts: '\\usepackage[scale=0.95]{tgheros}\n\\renewcommand{\\familydefault}{\\sfdefault}',
    margins: 'top=0.45in,bottom=0.4in,left=0.55in,right=0.55in',
    spacing: 1.0,
    list: LIST('1.05em', '0.6pt', '1.5pt'),
    gap: '\\vspace{3pt}',
    macros: String.raw`
\newcommand{\rzname}[1]{{\fontsize{21}{23}\selectfont\bfseries #1}\par\vspace{1pt}}
\newcommand{\rzheadline}[1]{{\normalsize\color{accent}\bfseries #1}\par\vspace{1pt}}
\newcommand{\rzcontact}[1]{{\footnotesize\color{black!80} #1}\par\vspace{1pt}}
\newcommand{\rzsection}[1]{\vspace{6pt}\noindent{\small\bfseries\color{accent}\MakeUppercase{#1}}\par\vspace{-3.5pt}\noindent{\color{accent}\rule{\linewidth}{0.6pt}}\par\vspace{2.5pt}}
\newcommand{\rzrole}[4]{\noindent\textbf{#1}\hfill{\small #2}\par\noindent{\small\textit{#3}}\hfill{\small\textit{#4}}\par}
\newcommand{\rzroleone}[2]{\noindent\textbf{#1}\hfill{\small #2}\par}
\newcommand{\rzskill}[2]{\noindent\textbf{#1:} #2\par}
`,
  },
  // Executive: a refined text serif with a centred masthead and a double rule.
  northstar: {
    fonts: '\\usepackage{cochineal}',
    margins: 'top=0.6in,bottom=0.55in,left=0.8in,right=0.8in',
    spacing: 1.04,
    list: LIST('1.3em', '2.2pt', '3pt'),
    gap: '\\vspace{6pt}',
    macros: String.raw`
\newcommand{\rzname}[1]{{\centering{\fontsize{27}{30}\selectfont\scshape\color{accent} #1}\par}\vspace{3pt}}
\newcommand{\rzheadline}[1]{{\centering{\large\itshape\color{black!75} #1}\par}\vspace{3pt}}
\newcommand{\rzcontact}[1]{{\centering{\small #1}\par}\vspace{-1pt}\noindent{\color{accent}\rule{\linewidth}{1.2pt}}\par\vspace{-5pt}\noindent{\color{accent}\rule{\linewidth}{0.4pt}}\par}
\newcommand{\rzsection}[1]{\vspace{14pt}\noindent{\large\scshape\bfseries\color{accent} #1}\par\vspace{-6.5pt}\noindent{\color{accent!55}\rule{\linewidth}{0.4pt}}\par\vspace{5pt}}
\newcommand{\rzrole}[4]{\noindent\textbf{#1}\hfill{\small #2}\par\noindent\textit{#3}\hfill{\small\textit{#4}}\par\vspace{2.5pt}}
\newcommand{\rzroleone}[2]{\noindent\textbf{#1}\hfill{\small #2}\par\vspace{2.5pt}}
\newcommand{\rzskill}[2]{\noindent\textbf{#1:} #2\par\vspace{2pt}}
`,
  },
  // Bold: friendly sans with solid section bars. Education and projects come first.
  launchpad: {
    fonts: '\\usepackage{sourcesanspro}\n\\renewcommand{\\familydefault}{\\sfdefault}',
    margins: 'top=0.55in,bottom=0.55in,left=0.7in,right=0.7in',
    spacing: 1.08,
    list: LIST('1.15em', '2pt', '3pt'),
    gap: '\\vspace{6pt}',
    macros: String.raw`
\newcommand{\rzname}[1]{{\fontsize{28}{30}\selectfont\bfseries #1}\par\vspace{2pt}}
\newcommand{\rzheadline}[1]{{\large\color{accent}\bfseries #1}\par\vspace{3pt}}
\newcommand{\rzcontact}[1]{{\small #1}\par\vspace{2pt}}
\newcommand{\rzsection}[1]{\vspace{11pt}\noindent\colorbox{accent}{\parbox{\dimexpr\linewidth-2\fboxsep}{\strut\color{white}\bfseries\MakeUppercase{#1}\strut}}\par\vspace{5pt}}
\newcommand{\rzrole}[4]{\noindent\textbf{#1}\hfill{\small #2}\par\noindent{\color{accent}\textbf{#3}}\hfill{\small #4}\par\vspace{2pt}}
\newcommand{\rzroleone}[2]{\noindent\textbf{#1}\hfill{\small #2}\par\vspace{2pt}}
\newcommand{\rzskill}[2]{\noindent\textbf{#1:} #2\par\vspace{2pt}}
`,
  },
  // Signature: the look of a hand-tuned Overleaf resume. Green title and headings, gold rules, Charter text, dash bullets, tight margins.
  signature: {
    fonts: '\\usepackage{charter}',
    margins: 'top=0.4in,bottom=0.45in,left=0.5in,right=0.5in',
    spacing: 1.08,
    list: LIST('2.1em', '1.2pt', '2pt', '-'),
    gap: '\\vspace{5pt}',
    macros: String.raw`
\definecolor{accentline}{HTML}{A16F0B}
\newcommand{\rzname}[1]{{\centering{\Huge\color{accent} #1}\par}\vspace{7pt}{\color{accentline}\hrule}\vspace{3pt}}
\newcommand{\rzheadline}[1]{{\centering{\footnotesize\itshape #1}\par}\vspace{1pt}}
\newcommand{\rzcontact}[1]{{\centering{\footnotesize #1}\par}\vspace{3pt}{\color{accentline}\hrule}\vspace{2pt}}
\newcommand{\rzsection}[1]{\vspace{10pt}\noindent{\color{accent}\large\bfseries #1}\par\vspace{-5.5pt}\noindent{\color{accentline}\rule{\linewidth}{0.5pt}}\par\vspace{4pt}}
\newcommand{\rzrole}[4]{\hspace{10pt}\textbf{#1}\hfill\textbf{#2}\par\hspace{10pt}\textit{#3}\hfill\textit{#4}\par\vspace{1.5pt}}
\newcommand{\rzroleone}[2]{\hspace{10pt}\textbf{#1}\hfill\textbf{#2}\par\vspace{1.5pt}}
\newcommand{\rzskill}[2]{{\leftskip=10pt\noindent\textbf{#1:} #2\par}\vspace{2pt}}
`,
  },
  // Minimal: Times, black, no decoration. Space does the work.
  ink: {
    fonts: '\\usepackage{tgtermes}',
    margins: 'top=0.7in,bottom=0.65in,left=0.85in,right=0.85in',
    spacing: 1.08,
    list: LIST('1.3em', '2.4pt', '3.5pt'),
    gap: '\\vspace{8pt}',
    macros: String.raw`
\newcommand{\rzname}[1]{{\fontsize{23}{26}\selectfont\bfseries #1}\par\vspace{3pt}}
\newcommand{\rzheadline}[1]{{\large\itshape #1}\par\vspace{3pt}}
\newcommand{\rzcontact}[1]{{\small #1}\par\vspace{2pt}}
\newcommand{\rzsection}[1]{\vspace{15pt}\noindent{\bfseries\MakeUppercase{#1}}\par\vspace{4pt}}
\newcommand{\rzrole}[4]{\noindent\textbf{#1}\hfill{\small #2}\par\noindent\textit{#3}\hfill{\small\textit{#4}}\par\vspace{2.5pt}}
\newcommand{\rzroleone}[2]{\noindent\textbf{#1}\hfill{\small #2}\par\vspace{2.5pt}}
\newcommand{\rzskill}[2]{\noindent\textbf{#1:} #2\par\vspace{2pt}}
`,
  },
})

const designOf = (id: string): Design => designs()[id] ?? designs().ledger

function preamble(meta: TemplateMeta, o: BuildOptions, d: ResumeData) {
  const title = escapeLatex(`${d.basics.name || 'Resume'} - Resume`)
  const author = escapeLatex(d.basics.name || '')
  const g = designOf(meta.id)
  const paper = o.paper === 'a4' ? 'a4paper' : 'letterpaper'
  return String.raw`%% Generated by ProductRez - ${meta.name} template
%% Single column, standard fonts, real text layer: built to survive ATS parsing.
\documentclass[${o.fontSize}pt]{article}
\usepackage[T1]{fontenc}
\usepackage[utf8]{inputenc}
\usepackage{cmap}
${g.fonts}
\usepackage[${paper},${g.margins}]{geometry}
\usepackage{xcolor}
\usepackage{enumitem}
\usepackage[hidelinks,pdftitle={${title}},pdfauthor={${author}}]{hyperref}
\definecolor{accent}{HTML}{${/^[0-9a-fA-F]{6}$/.test(o.accent) ? o.accent.toUpperCase() : meta.accentDefault}}
\input{glyphtounicode}
\pdfgentounicode=1
\pagestyle{empty}
\setlength{\parindent}{0pt}
\linespread{${g.spacing}}
\raggedright
\raggedbottom
${g.list}
${g.macros.trim()}
`
}

function contactLine(d: ResumeData): string {
  const b = d.basics
  const parts: string[] = []
  if (nonEmpty(b.email)) parts.push(`\\href{mailto:${escapeUrl(b.email)}}{${escapeLatex(b.email)}}`)
  if (nonEmpty(b.phone)) parts.push(escapeLatex(b.phone))
  if (nonEmpty(b.location)) parts.push(escapeLatex(b.location))
  const link = (u: string) => (/^https?:\/\//i.test(u) ? u : `https://${u}`)
  const show = (u: string) => u.replace(/^https?:\/\/(www\.)?/i, '').replace(/\/$/, '')
  if (nonEmpty(b.linkedin)) parts.push(`\\href{${escapeUrl(link(b.linkedin))}}{${escapeLatex(show(b.linkedin))}}`)
  if (nonEmpty(b.github)) parts.push(`\\href{${escapeUrl(link(b.github!))}}{${escapeLatex(show(b.github!))}}`)
  if (nonEmpty(b.website)) parts.push(`\\href{${escapeUrl(link(b.website))}}{${escapeLatex(show(b.website))}}`)
  return parts.join(' \\textbar{} ')
}

function items(bullets: string[], o: BuildOptions): string {
  const rows = bullets.map((b) => b.trim()).filter(Boolean)
  if (!rows.length) return ''
  return `\\begin{itemize}\n${rows.map((b) => `  \\item ${inline(b, o.boldMetrics)}`).join('\n')}\n\\end{itemize}\n`
}

const dates = (s: string, e: string) => [s, e].filter(nonEmpty).map((x) => escapeLatex(x.trim())).join(' -- ')

export function buildLatex(d: ResumeData, templateId: string, opts?: Partial<BuildOptions>): string {
  const meta = templateById(templateId)
  const o: BuildOptions = {
    paper: opts?.paper ?? 'letter',
    fontSize: opts?.fontSize ?? meta.fontSize,
    accent: opts?.accent ?? meta.accentDefault,
    boldMetrics: opts?.boldMetrics ?? false,
  }
  const sections: Record<SectionKey, () => string> = {
    summary: () => (nonEmpty(d.summary) ? `\\rzsection{Summary}\n${inline(d.summary.trim(), o.boldMetrics)}\n` : ''),
    experience: () => {
      const xs = d.experience.filter((x) => nonEmpty(x.company) || nonEmpty(x.title) || x.bullets.some(nonEmpty))
      if (!xs.length) return ''
      return (
        '\\rzsection{Experience}\n' +
        xs
          .map((x) => {
            const head = nonEmpty(x.company)
              ? `\\rzrole{${escapeLatex(x.company)}}{${dates(x.start, x.end)}}{${escapeLatex(x.title)}}{${escapeLatex(x.location)}}`
              : `\\rzroleone{${escapeLatex(x.title)}}{${dates(x.start, x.end)}}`
            return `${head}\n${items(x.bullets, o)}`
          })
          .join(`${designOf(meta.id).gap}\n`)
      )
    },
    projects: () => {
      const ps = d.projects.filter((p) => nonEmpty(p.name) || p.bullets.some(nonEmpty))
      if (!ps.length) return ''
      return (
        '\\rzsection{Projects}\n' +
        ps
          .map((p) => {
            const title = escapeLatex(p.name) + (nonEmpty(p.tag) ? ` \\textbar{} \\textit{${escapeLatex(p.tag)}}` : '')
            const link = nonEmpty(p.link) ? `\\href{${escapeUrl(/^https?:\/\//i.test(p.link) ? p.link : `https://${p.link}`)}}{${escapeLatex(p.link.replace(/^https?:\/\/(www\.)?/i, ''))}}` : ''
            return `\\rzroleone{${title}}{${link}}\n${items(p.bullets, o)}`
          })
          .join(`${designOf(meta.id).gap}\n`)
      )
    },
    education: () => {
      const es = d.education.filter((e) => nonEmpty(e.school) || nonEmpty(e.degree))
      if (!es.length) return ''
      return (
        '\\rzsection{Education}\n' +
        es
          .map((e) => {
            const det = e.details
              .split(/[;\n]/)
              .map((x) => x.trim())
              .filter(Boolean)
            return `\\rzrole{${escapeLatex(e.school)}}{${dates(e.start, e.end)}}{${escapeLatex(e.degree)}}{${escapeLatex(e.location)}}\n${det.length ? items(det, o) : ''}`
          })
          .join(`${designOf(meta.id).gap}\n`)
      )
    },
    skills: () => {
      const ss = d.skills.filter((s) => nonEmpty(s.items))
      if (!ss.length) return ''
      return '\\rzsection{Skills}\n' + ss.map((s) => `\\rzskill{${escapeLatex(s.label || 'Skills')}}{${escapeLatex(s.items)}}`).join('\n') + '\n'
    },
    extras: () => {
      const xs = d.extras.filter((x) => x.items.some(nonEmpty))
      if (!xs.length) return ''
      return xs.map((x) => `\\rzsection{${escapeLatex(x.title || 'Additional')}}\n${items(x.items, o)}`).join('')
    },
  }

  const header = [
    `\\rzname{${escapeLatex(d.basics.name || 'Your Name')}}`,
    nonEmpty(d.basics.headline) ? `\\rzheadline{${escapeLatex(d.basics.headline)}}` : '',
    `\\rzcontact{${contactLine(d)}}`,
  ]
    .filter(Boolean)
    .join('\n')

  return [
    preamble(meta, o, d),
    '\\begin{document}',
    header,
    ...meta.order.map((k) => sections[k]()).filter(Boolean),
    '\\end{document}',
    '',
  ].join('\n')
}

/** Plain-text export (for ATS portals that ask you to paste your resume). */
export function buildPlainText(d: ResumeData): string {
  const b = d.basics
  const out: string[] = [b.name, b.headline, [b.email, b.phone, b.location, b.linkedin, b.github, b.website].filter(Boolean).join(' | ')].filter(Boolean)
  const section = (t: string, lines: string[]) => lines.length && out.push('', t.toUpperCase(), ...lines)
  if (d.summary) section('Summary', [d.summary])
  section(
    'Experience',
    d.experience.flatMap((x) => [`${[x.title, x.company].filter(Boolean).join(', ')}${x.start ? ` (${[x.start, x.end].filter(Boolean).join(' - ')})` : ''}`, ...x.bullets.map((t) => `- ${t.replace(/\*\*/g, '')}`)]),
  )
  section('Projects', d.projects.flatMap((p) => [p.name, ...p.bullets.map((t) => `- ${t.replace(/\*\*/g, '')}`)]))
  section('Education', d.education.map((e) => [e.degree, e.school, [e.start, e.end].filter(Boolean).join(' - ')].filter(Boolean).join(', ')))
  section('Skills', d.skills.map((s) => `${s.label}: ${s.items}`))
  return out.join('\n')
}

