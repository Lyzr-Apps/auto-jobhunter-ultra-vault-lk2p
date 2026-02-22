'use client'

import React, { useState, useEffect, useCallback } from 'react'
import { callAIAgent } from '@/lib/aiAgent'
import {
  listSchedules,
  getScheduleLogs,
  pauseSchedule,
  resumeSchedule,
  triggerScheduleNow,
  cronToHuman,
} from '@/lib/scheduler'
import type { Schedule, ExecutionLog } from '@/lib/scheduler'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { Badge } from '@/components/ui/badge'
import { Switch } from '@/components/ui/switch'
import { Label } from '@/components/ui/label'
import { ScrollArea } from '@/components/ui/scroll-area'
import { Separator } from '@/components/ui/separator'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import {
  FiHome,
  FiSearch,
  FiList,
  FiClock,
  FiBriefcase,
  FiExternalLink,
  FiChevronDown,
  FiChevronUp,
  FiPlay,
  FiRefreshCw,
  FiMail,
  FiUser,
  FiTag,
  FiCalendar,
  FiCheck,
  FiX,
  FiAlertCircle,
  FiInfo,
  FiLoader,
  FiFileText,
  FiActivity,
  FiTrendingUp,
  FiStar,
} from 'react-icons/fi'

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

const JOB_DISCOVERY_AGENT = '699a9ed2c668848b72d5fe02'
const APPLICATION_PREP_AGENT = '699a9ed367b05aafe1284857'
const STATUS_MONITOR_AGENT = '699a9ed4c668848b72d5fe04'

const DISCOVERY_SCHEDULE_ID = '699a9edb399dfadeac38221f'
const MONITOR_SCHEDULE_ID = '699a9edb399dfadeac382220'

// ---------------------------------------------------------------------------
// Interfaces
// ---------------------------------------------------------------------------

interface JobItem {
  id: string
  company: string
  title: string
  location: string
  job_type: string
  posted_date: string
  job_url: string
  description: string
  status: string
  cover_letter?: string
  foundAt: string
}

interface Notification {
  id: string
  company: string
  title: string
  previous_status: string
  new_status: string
  details: string
  detected_at: string
}

interface SearchCriteria {
  jobTitle: string
  location: string
  country: string
  jobType: string[]
  keywords: string[]
  experienceLevel: string
}

interface UserProfile {
  name: string
  email: string
  phone: string
  resume: string
  coverLetterTemplate: string
}

interface StatusMessage {
  type: 'success' | 'error' | 'info'
  text: string
}

// ---------------------------------------------------------------------------
// Error Boundary
// ---------------------------------------------------------------------------

class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  { hasError: boolean; error: string }
> {
  constructor(props: { children: React.ReactNode }) {
    super(props)
    this.state = { hasError: false, error: '' }
  }
  static getDerivedStateFromError(error: Error) {
    return { hasError: true, error: error.message }
  }
  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen flex items-center justify-center bg-background text-foreground">
          <div className="text-center p-8 max-w-md">
            <h2 className="text-xl font-semibold mb-2">Something went wrong</h2>
            <p className="text-muted-foreground mb-4 text-sm">{this.state.error}</p>
            <button
              onClick={() => this.setState({ hasError: false, error: '' })}
              className="px-4 py-2 bg-primary text-primary-foreground rounded-sm text-sm"
            >
              Try again
            </button>
          </div>
        </div>
      )
    }
    return this.props.children
  }
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function generateId(): string {
  return Math.random().toString(36).substring(2, 15) + Math.random().toString(36).substring(2, 15)
}

function renderMarkdown(text: string) {
  if (!text) return null
  return (
    <div className="space-y-1">
      {text.split('\n').map((line, i) => {
        if (line.startsWith('### '))
          return (
            <h4 key={i} className="font-semibold text-sm mt-2 mb-1">
              {line.slice(4)}
            </h4>
          )
        if (line.startsWith('## '))
          return (
            <h3 key={i} className="font-semibold text-base mt-2 mb-1">
              {line.slice(3)}
            </h3>
          )
        if (line.startsWith('# '))
          return (
            <h2 key={i} className="font-bold text-lg mt-3 mb-1">
              {line.slice(2)}
            </h2>
          )
        if (line.startsWith('- ') || line.startsWith('* '))
          return (
            <li key={i} className="ml-4 list-disc text-sm">
              {formatInline(line.slice(2))}
            </li>
          )
        if (/^\d+\.\s/.test(line))
          return (
            <li key={i} className="ml-4 list-decimal text-sm">
              {formatInline(line.replace(/^\d+\.\s/, ''))}
            </li>
          )
        if (!line.trim()) return <div key={i} className="h-1" />
        return (
          <p key={i} className="text-sm">
            {formatInline(line)}
          </p>
        )
      })}
    </div>
  )
}

function formatInline(text: string) {
  const parts = text.split(/\*\*(.*?)\*\*/g)
  if (parts.length === 1) return text
  return parts.map((part, i) =>
    i % 2 === 1 ? (
      <strong key={i} className="font-semibold">
        {part}
      </strong>
    ) : (
      part
    )
  )
}

function getStatusColor(status: string): string {
  const s = (status ?? '').toLowerCase()
  if (s === 'new' || s === 'discovered') return 'bg-blue-100 text-blue-800 border-blue-200'
  if (s === 'not applied') return 'bg-yellow-100 text-yellow-800 border-yellow-200'
  if (s === 'ready to apply') return 'bg-green-100 text-green-800 border-green-200'
  if (s === 'applied') return 'bg-purple-100 text-purple-800 border-purple-200'
  if (s === 'interview') return 'bg-orange-100 text-orange-800 border-orange-200'
  if (s === 'rejected') return 'bg-red-100 text-red-800 border-red-200'
  if (s === 'offer') return 'bg-emerald-100 text-emerald-800 border-emerald-200'
  return 'bg-muted text-muted-foreground border-border'
}

function formatDate(dateStr: string): string {
  if (!dateStr) return '--'
  try {
    const d = new Date(dateStr)
    if (isNaN(d.getTime())) return dateStr
    return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
  } catch {
    return dateStr
  }
}

function formatDateTime(dateStr: string): string {
  if (!dateStr) return '--'
  try {
    const d = new Date(dateStr)
    if (isNaN(d.getTime())) return dateStr
    return d.toLocaleString('en-US', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })
  } catch {
    return dateStr
  }
}

// ---------------------------------------------------------------------------
// Sample Data
// ---------------------------------------------------------------------------

const SAMPLE_JOBS: JobItem[] = [
  { id: 's1', company: 'Acme Corp', title: 'Senior Frontend Engineer', location: 'San Francisco, CA', job_type: 'Full-time', posted_date: '2026-02-20', job_url: 'https://example.com/j1', description: 'Build modern React applications with TypeScript.', status: 'New', foundAt: '2026-02-20T08:00:00Z' },
  { id: 's2', company: 'TechStart Inc', title: 'Full Stack Developer', location: 'Remote', job_type: 'Remote', posted_date: '2026-02-19', job_url: 'https://example.com/j2', description: 'Node.js and React position for a growing startup.', status: 'Not Applied', foundAt: '2026-02-19T08:00:00Z' },
  { id: 's3', company: 'DataFlow Systems', title: 'React Developer', location: 'Austin, TX', job_type: 'Full-time', posted_date: '2026-02-18', job_url: 'https://example.com/j3', description: 'Work on data visualization dashboards.', status: 'Applied', foundAt: '2026-02-18T08:00:00Z' },
  { id: 's4', company: 'CloudNine Labs', title: 'UI Engineer', location: 'Seattle, WA', job_type: 'Contract', posted_date: '2026-02-17', job_url: 'https://example.com/j4', description: 'Design system and component library work.', status: 'Interview', foundAt: '2026-02-17T08:00:00Z' },
  { id: 's5', company: 'FinServe Global', title: 'Frontend Architect', location: 'New York, NY', job_type: 'Full-time', posted_date: '2026-02-16', job_url: 'https://example.com/j5', description: 'Lead frontend architecture for fintech platform.', status: 'Ready to Apply', cover_letter: 'Dear Hiring Manager,\n\nI am excited to apply for the Frontend Architect role at FinServe Global. With over 8 years of experience building scalable web applications, I believe I can make a significant contribution to your team.\n\n**Key Highlights:**\n- Led frontend architecture for 3 enterprise applications\n- Expert in React, TypeScript, and modern build tools\n- Strong track record of mentoring junior engineers\n\nI look forward to discussing this opportunity further.\n\nBest regards', foundAt: '2026-02-16T08:00:00Z' },
]

const SAMPLE_NOTIFICATIONS: Notification[] = [
  { id: 'n1', company: 'DataFlow Systems', title: 'React Developer', previous_status: 'Applied', new_status: 'Interview', details: 'Interview scheduled for next week.', detected_at: '2026-02-21T14:00:00Z' },
  { id: 'n2', company: 'CloudNine Labs', title: 'UI Engineer', previous_status: 'Applied', new_status: 'Interview', details: 'Technical screen scheduled.', detected_at: '2026-02-20T10:00:00Z' },
  { id: 'n3', company: 'Acme Corp', title: 'Senior Frontend Engineer', previous_status: 'Discovered', new_status: 'New', details: 'Added to pipeline.', detected_at: '2026-02-20T08:00:00Z' },
]

// ---------------------------------------------------------------------------
// Inline Status Banner
// ---------------------------------------------------------------------------

function InlineStatus({ message, onDismiss }: { message: StatusMessage | null; onDismiss: () => void }) {
  if (!message) return null
  const colors =
    message.type === 'success'
      ? 'bg-green-50 border-green-200 text-green-800'
      : message.type === 'error'
        ? 'bg-red-50 border-red-200 text-red-800'
        : 'bg-blue-50 border-blue-200 text-blue-800'
  const Icon = message.type === 'success' ? FiCheck : message.type === 'error' ? FiAlertCircle : FiInfo
  return (
    <div className={`flex items-center gap-2 px-3 py-2 border rounded-sm text-sm mb-3 ${colors}`}>
      <Icon className="w-4 h-4 flex-shrink-0" />
      <span className="flex-1">{message.text}</span>
      <button onClick={onDismiss} className="flex-shrink-0 hover:opacity-70">
        <FiX className="w-3 h-3" />
      </button>
    </div>
  )
}

// ---------------------------------------------------------------------------
// Stat Card
// ---------------------------------------------------------------------------

function StatCard({
  label,
  value,
  icon,
  accent,
}: {
  label: string
  value: number
  icon: React.ReactNode
  accent: string
}) {
  return (
    <Card className="border rounded-sm">
      <CardContent className="p-3 flex items-center gap-3">
        <div className={`w-9 h-9 rounded-sm flex items-center justify-center flex-shrink-0 ${accent}`}>
          {icon}
        </div>
        <div className="min-w-0">
          <p className="text-xs text-muted-foreground truncate">{label}</p>
          <p className="text-xl font-semibold leading-tight">{value}</p>
        </div>
      </CardContent>
    </Card>
  )
}

// ---------------------------------------------------------------------------
// Dashboard Screen
// ---------------------------------------------------------------------------

function DashboardScreen({
  jobs,
  notifications,
  searchCriteria,
  userProfile,
  onAddJobs,
  onAddNotifications,
  onUpdateJobs,
  statusMessage,
  setStatusMessage,
  setActiveAgentId,
  sampleMode,
}: {
  jobs: JobItem[]
  notifications: Notification[]
  searchCriteria: SearchCriteria
  userProfile: UserProfile
  onAddJobs: (j: JobItem[]) => void
  onAddNotifications: (n: Notification[]) => void
  onUpdateJobs: (j: JobItem[]) => void
  statusMessage: StatusMessage | null
  setStatusMessage: (m: StatusMessage | null) => void
  setActiveAgentId: (id: string | null) => void
  sampleMode: boolean
}) {
  const [discoveryLoading, setDiscoveryLoading] = useState(false)
  const [prepLoading, setPrepLoading] = useState(false)

  const displayJobs = sampleMode && jobs.length === 0 ? SAMPLE_JOBS : jobs
  const displayNotifications = sampleMode && notifications.length === 0 ? SAMPLE_NOTIFICATIONS : notifications

  const totalJobs = displayJobs.length
  const pendingReview = displayJobs.filter((j) => (j.status ?? '').toLowerCase() === 'new').length
  const applicationsSent = displayJobs.filter((j) => ['applied', 'interview', 'offer'].includes((j.status ?? '').toLowerCase())).length
  const updatesToday = displayNotifications.length

  const handleDiscoverJobs = async () => {
    if (!searchCriteria.jobTitle) {
      setStatusMessage({ type: 'error', text: 'Please set job title in Search Criteria first.' })
      return
    }
    setDiscoveryLoading(true)
    setActiveAgentId(JOB_DISCOVERY_AGENT)
    try {
      const keywords = Array.isArray(searchCriteria.keywords) ? searchCriteria.keywords.join(', ') : ''
      const jobTypes = Array.isArray(searchCriteria.jobType) ? searchCriteria.jobType.join(', ') : ''
      const message = `Search for ${searchCriteria.jobTitle} jobs in ${searchCriteria.location || 'any location'}${searchCriteria.country ? ', ' + searchCriteria.country : ''}. Keywords: ${keywords || 'any'}. Job Type: ${jobTypes || 'Full-time'}. Experience Level: ${searchCriteria.experienceLevel || 'any'}. Find Easy Apply positions and send a summary email to ${userProfile.email || 'user@example.com'}.`
      const result = await callAIAgent(message, JOB_DISCOVERY_AGENT)
      if (result.success && result.response?.result) {
        const data = result.response.result
        const foundJobs = Array.isArray(data.jobs_found) ? data.jobs_found : []
        const newJobs: JobItem[] = foundJobs.map((j: Record<string, unknown>) => ({
          id: generateId(),
          company: (j.company as string) ?? '',
          title: (j.title as string) ?? '',
          location: (j.location as string) ?? '',
          job_type: (j.job_type as string) ?? '',
          posted_date: (j.posted_date as string) ?? '',
          job_url: (j.job_url as string) ?? '',
          description: (j.description as string) ?? '',
          status: (j.status as string) ?? 'New',
          foundAt: new Date().toISOString(),
        }))
        onAddJobs(newJobs)
        const total = data.total_found ?? newJobs.length
        const emailSent = data.email_sent ? ' Email summary sent.' : ''
        const summary = data.summary ? ` ${data.summary}` : ''
        setStatusMessage({ type: 'success', text: `Found ${total} jobs.${emailSent}${summary}` })
      } else {
        setStatusMessage({ type: 'error', text: result.error ?? 'Failed to discover jobs.' })
      }
    } catch {
      setStatusMessage({ type: 'error', text: 'Network error during job discovery.' })
    } finally {
      setDiscoveryLoading(false)
      setActiveAgentId(null)
    }
  }

  const handlePrepApplications = async () => {
    const notApplied = displayJobs.filter((j) => ['new', 'not applied'].includes((j.status ?? '').toLowerCase()))
    if (notApplied.length === 0) {
      setStatusMessage({ type: 'info', text: 'No jobs pending application prep. Discover jobs first.' })
      return
    }
    setPrepLoading(true)
    setActiveAgentId(APPLICATION_PREP_AGENT)
    try {
      const jobList = notApplied.slice(0, 5).map((j) => `- ${j.title} at ${j.company} (${j.job_url})`).join('\n')
      const message = `Prepare applications for these jobs:\n${jobList}\n\nCandidate: ${userProfile.name || 'Job Seeker'}\nResume: ${userProfile.resume || 'Experienced professional'}\nCover Letter Template: ${userProfile.coverLetterTemplate || 'Standard professional template'}\nEmail: ${userProfile.email || 'user@example.com'}`
      const result = await callAIAgent(message, APPLICATION_PREP_AGENT)
      if (result.success && result.response?.result) {
        const data = result.response.result
        const prepared = Array.isArray(data.prepared_applications) ? data.prepared_applications : []
        const updatedJobs = [...displayJobs]
        prepared.forEach((app: Record<string, unknown>) => {
          const idx = updatedJobs.findIndex(
            (j) => (j.company ?? '').toLowerCase() === ((app.company as string) ?? '').toLowerCase() && (j.title ?? '').toLowerCase() === ((app.title as string) ?? '').toLowerCase()
          )
          if (idx !== -1) {
            updatedJobs[idx] = {
              ...updatedJobs[idx],
              status: (app.status as string) ?? 'Ready to Apply',
              cover_letter: (app.cover_letter as string) ?? '',
              job_url: (app.job_url as string) ?? updatedJobs[idx].job_url,
            }
          }
        })
        onUpdateJobs(updatedJobs)
        const totalPrep = data.total_prepared ?? prepared.length
        const emailSent = data.email_sent ? ' Email sent.' : ''
        setStatusMessage({ type: 'success', text: `Prepared ${totalPrep} applications.${emailSent}` })
      } else {
        setStatusMessage({ type: 'error', text: result.error ?? 'Failed to prepare applications.' })
      }
    } catch {
      setStatusMessage({ type: 'error', text: 'Network error during application prep.' })
    } finally {
      setPrepLoading(false)
      setActiveAgentId(null)
    }
  }

  return (
    <div className="space-y-4">
      <InlineStatus message={statusMessage} onDismiss={() => setStatusMessage(null)} />

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <StatCard label="Total Jobs Found" value={totalJobs} icon={<FiBriefcase className="w-4 h-4 text-primary" />} accent="bg-primary/10" />
        <StatCard label="Pending Review" value={pendingReview} icon={<FiStar className="w-4 h-4 text-yellow-600" />} accent="bg-yellow-50" />
        <StatCard label="Applications Sent" value={applicationsSent} icon={<FiMail className="w-4 h-4 text-purple-600" />} accent="bg-purple-50" />
        <StatCard label="Status Updates" value={updatesToday} icon={<FiActivity className="w-4 h-4 text-green-600" />} accent="bg-green-50" />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
        <Card className="border rounded-sm">
          <CardHeader className="p-3 pb-2">
            <CardTitle className="text-sm font-medium flex items-center gap-2">
              <FiTrendingUp className="w-4 h-4 text-primary" />
              Recent Discoveries
            </CardTitle>
          </CardHeader>
          <CardContent className="p-0">
            <ScrollArea className="h-64">
              {displayJobs.length === 0 ? (
                <div className="p-4 text-center text-sm text-muted-foreground">
                  No jobs found yet. Click &quot;Discover Jobs Now&quot; to start.
                </div>
              ) : (
                <div className="divide-y divide-border">
                  {displayJobs.slice(0, 10).map((job) => (
                    <div key={job.id} className="px-3 py-2 hover:bg-muted/50 flex items-center justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-medium truncate">{job.title}</p>
                        <p className="text-xs text-muted-foreground truncate">{job.company} &middot; {job.location}</p>
                      </div>
                      <div className="flex items-center gap-2 flex-shrink-0">
                        <Badge variant="outline" className={`text-[10px] px-1.5 py-0 border ${getStatusColor(job.status)}`}>
                          {job.status}
                        </Badge>
                        <span className="text-[10px] text-muted-foreground whitespace-nowrap">{formatDate(job.posted_date)}</span>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </ScrollArea>
          </CardContent>
        </Card>

        <Card className="border rounded-sm">
          <CardHeader className="p-3 pb-2">
            <CardTitle className="text-sm font-medium flex items-center gap-2">
              <FiAlertCircle className="w-4 h-4 text-orange-500" />
              Recent Notifications
            </CardTitle>
          </CardHeader>
          <CardContent className="p-0">
            <ScrollArea className="h-64">
              {displayNotifications.length === 0 ? (
                <div className="p-4 text-center text-sm text-muted-foreground">
                  No notifications yet.
                </div>
              ) : (
                <div className="divide-y divide-border">
                  {displayNotifications.slice(0, 10).map((n) => (
                    <div key={n.id} className="px-3 py-2 hover:bg-muted/50">
                      <div className="flex items-center gap-2 mb-0.5">
                        <span className="text-sm font-medium">{n.company}</span>
                        <span className="text-xs text-muted-foreground">{n.title}</span>
                      </div>
                      <div className="flex items-center gap-1 text-xs flex-wrap">
                        <Badge variant="outline" className={`text-[10px] px-1 py-0 border ${getStatusColor(n.previous_status)}`}>
                          {n.previous_status}
                        </Badge>
                        <span className="text-muted-foreground">&rarr;</span>
                        <Badge variant="outline" className={`text-[10px] px-1 py-0 border ${getStatusColor(n.new_status)}`}>
                          {n.new_status}
                        </Badge>
                        <span className="ml-auto text-[10px] text-muted-foreground whitespace-nowrap">{formatDateTime(n.detected_at)}</span>
                      </div>
                      {n.details && <p className="text-xs text-muted-foreground mt-0.5">{n.details}</p>}
                    </div>
                  ))}
                </div>
              )}
            </ScrollArea>
          </CardContent>
        </Card>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <Button
          onClick={handleDiscoverJobs}
          disabled={discoveryLoading}
          className="h-10 rounded-sm font-medium"
        >
          {discoveryLoading ? (
            <>
              <FiLoader className="w-4 h-4 mr-2 animate-spin" />
              Discovering Jobs...
            </>
          ) : (
            <>
              <FiSearch className="w-4 h-4 mr-2" />
              Discover Jobs Now
            </>
          )}
        </Button>
        <Button
          onClick={handlePrepApplications}
          disabled={prepLoading}
          variant="outline"
          className="h-10 rounded-sm font-medium border-primary text-primary hover:bg-primary/5"
        >
          {prepLoading ? (
            <>
              <FiLoader className="w-4 h-4 mr-2 animate-spin" />
              Preparing Applications...
            </>
          ) : (
            <>
              <FiFileText className="w-4 h-4 mr-2" />
              Prepare Applications
            </>
          )}
        </Button>
      </div>
    </div>
  )
}

// ---------------------------------------------------------------------------
// Search Criteria Screen
// ---------------------------------------------------------------------------

function SearchCriteriaScreen({
  searchCriteria,
  setSearchCriteria,
  userProfile,
  setUserProfile,
  statusMessage,
  setStatusMessage,
}: {
  searchCriteria: SearchCriteria
  setSearchCriteria: React.Dispatch<React.SetStateAction<SearchCriteria>>
  userProfile: UserProfile
  setUserProfile: React.Dispatch<React.SetStateAction<UserProfile>>
  statusMessage: StatusMessage | null
  setStatusMessage: (m: StatusMessage | null) => void
}) {
  const [keywordInput, setKeywordInput] = useState('')

  const addKeyword = () => {
    const kw = keywordInput.trim()
    if (kw && !searchCriteria.keywords.includes(kw)) {
      setSearchCriteria((prev) => ({ ...prev, keywords: [...prev.keywords, kw] }))
      setKeywordInput('')
    }
  }

  const removeKeyword = (kw: string) => {
    setSearchCriteria((prev) => ({
      ...prev,
      keywords: prev.keywords.filter((k) => k !== kw),
    }))
  }

  const toggleJobType = (jt: string) => {
    setSearchCriteria((prev) => ({
      ...prev,
      jobType: prev.jobType.includes(jt)
        ? prev.jobType.filter((t) => t !== jt)
        : [...prev.jobType, jt],
    }))
  }

  const handleSave = () => {
    try {
      localStorage.setItem('jobpilot_search', JSON.stringify(searchCriteria))
      localStorage.setItem('jobpilot_profile', JSON.stringify(userProfile))
      setStatusMessage({ type: 'success', text: 'Configuration saved successfully.' })
    } catch {
      setStatusMessage({ type: 'error', text: 'Failed to save configuration.' })
    }
  }

  const jobTypes = ['Full-time', 'Part-time', 'Contract', 'Remote', 'Internship']

  return (
    <div className="space-y-4">
      <InlineStatus message={statusMessage} onDismiss={() => setStatusMessage(null)} />

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <Card className="border rounded-sm">
          <CardHeader className="p-3 pb-2">
            <CardTitle className="text-sm font-medium flex items-center gap-2">
              <FiSearch className="w-4 h-4 text-primary" />
              Job Search Criteria
            </CardTitle>
          </CardHeader>
          <CardContent className="p-3 pt-0 space-y-3">
            <div>
              <Label className="text-xs font-medium mb-1 block">Job Title *</Label>
              <Input
                placeholder="e.g. Frontend Engineer"
                value={searchCriteria.jobTitle}
                onChange={(e) => setSearchCriteria((prev) => ({ ...prev, jobTitle: e.target.value }))}
                className="h-8 text-sm rounded-sm"
              />
            </div>
            <div>
              <Label className="text-xs font-medium mb-1 block">Location</Label>
              <Input
                placeholder="e.g. San Francisco, CA"
                value={searchCriteria.location}
                onChange={(e) => setSearchCriteria((prev) => ({ ...prev, location: e.target.value }))}
                className="h-8 text-sm rounded-sm"
              />
            </div>
            <div>
              <Label className="text-xs font-medium mb-1 block">Country</Label>
              <Input
                placeholder="e.g. United States"
                value={searchCriteria.country}
                onChange={(e) => setSearchCriteria((prev) => ({ ...prev, country: e.target.value }))}
                className="h-8 text-sm rounded-sm"
              />
            </div>
            <div>
              <Label className="text-xs font-medium mb-1 block">Job Type</Label>
              <div className="flex flex-wrap gap-2">
                {jobTypes.map((jt) => (
                  <button
                    key={jt}
                    onClick={() => toggleJobType(jt)}
                    className={`px-2 py-1 text-xs border rounded-sm transition-colors ${searchCriteria.jobType.includes(jt) ? 'bg-primary text-primary-foreground border-primary' : 'bg-card text-foreground border-border hover:bg-muted'}`}
                  >
                    {jt}
                  </button>
                ))}
              </div>
            </div>
            <div>
              <Label className="text-xs font-medium mb-1 block">Keywords</Label>
              <div className="flex gap-2">
                <Input
                  placeholder="Add keyword"
                  value={keywordInput}
                  onChange={(e) => setKeywordInput(e.target.value)}
                  onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); addKeyword() } }}
                  className="h-8 text-sm rounded-sm flex-1"
                />
                <Button onClick={addKeyword} size="sm" className="h-8 rounded-sm text-xs">
                  Add
                </Button>
              </div>
              {searchCriteria.keywords.length > 0 && (
                <div className="flex flex-wrap gap-1 mt-2">
                  {searchCriteria.keywords.map((kw) => (
                    <span key={kw} className="inline-flex items-center gap-1 px-2 py-0.5 bg-primary/10 text-primary text-xs rounded-sm border border-primary/20">
                      <FiTag className="w-3 h-3" />
                      {kw}
                      <button onClick={() => removeKeyword(kw)} className="hover:text-destructive">
                        <FiX className="w-3 h-3" />
                      </button>
                    </span>
                  ))}
                </div>
              )}
            </div>
            <div>
              <Label className="text-xs font-medium mb-1 block">Experience Level</Label>
              <Select
                value={searchCriteria.experienceLevel}
                onValueChange={(val) => setSearchCriteria((prev) => ({ ...prev, experienceLevel: val }))}
              >
                <SelectTrigger className="h-8 text-sm rounded-sm">
                  <SelectValue placeholder="Select level" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="Entry">Entry Level</SelectItem>
                  <SelectItem value="Mid">Mid Level</SelectItem>
                  <SelectItem value="Senior">Senior Level</SelectItem>
                  <SelectItem value="Executive">Executive</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </CardContent>
        </Card>

        <Card className="border rounded-sm">
          <CardHeader className="p-3 pb-2">
            <CardTitle className="text-sm font-medium flex items-center gap-2">
              <FiUser className="w-4 h-4 text-primary" />
              Your Profile
            </CardTitle>
          </CardHeader>
          <CardContent className="p-3 pt-0 space-y-3">
            <div>
              <Label className="text-xs font-medium mb-1 block">Name</Label>
              <Input
                placeholder="Your full name"
                value={userProfile.name}
                onChange={(e) => setUserProfile((prev) => ({ ...prev, name: e.target.value }))}
                className="h-8 text-sm rounded-sm"
              />
            </div>
            <div>
              <Label className="text-xs font-medium mb-1 block">Email</Label>
              <Input
                type="email"
                placeholder="you@example.com"
                value={userProfile.email}
                onChange={(e) => setUserProfile((prev) => ({ ...prev, email: e.target.value }))}
                className="h-8 text-sm rounded-sm"
              />
            </div>
            <div>
              <Label className="text-xs font-medium mb-1 block">Phone</Label>
              <Input
                placeholder="+1 (555) 000-0000"
                value={userProfile.phone}
                onChange={(e) => setUserProfile((prev) => ({ ...prev, phone: e.target.value }))}
                className="h-8 text-sm rounded-sm"
              />
            </div>
            <div>
              <Label className="text-xs font-medium mb-1 block">Resume</Label>
              <Textarea
                placeholder="Paste your resume summary or key qualifications..."
                value={userProfile.resume}
                onChange={(e) => setUserProfile((prev) => ({ ...prev, resume: e.target.value }))}
                className="text-sm rounded-sm min-h-[100px]"
              />
            </div>
            <div>
              <Label className="text-xs font-medium mb-1 block">Default Cover Letter Template</Label>
              <Textarea
                placeholder="A reusable cover letter template..."
                value={userProfile.coverLetterTemplate}
                onChange={(e) => setUserProfile((prev) => ({ ...prev, coverLetterTemplate: e.target.value }))}
                className="text-sm rounded-sm min-h-[80px]"
              />
            </div>
          </CardContent>
        </Card>
      </div>

      <Button onClick={handleSave} className="rounded-sm h-9 font-medium">
        <FiCheck className="w-4 h-4 mr-2" />
        Save Configuration
      </Button>
    </div>
  )
}

// ---------------------------------------------------------------------------
// Application Tracker Screen
// ---------------------------------------------------------------------------

function ApplicationTrackerScreen({
  jobs,
  onUpdateJobs,
  onAddNotifications,
  statusMessage,
  setStatusMessage,
  setActiveAgentId,
  sampleMode,
}: {
  jobs: JobItem[]
  onUpdateJobs: (j: JobItem[]) => void
  onAddNotifications: (n: Notification[]) => void
  statusMessage: StatusMessage | null
  setStatusMessage: (m: StatusMessage | null) => void
  setActiveAgentId: (id: string | null) => void
  sampleMode: boolean
}) {
  const [statusFilter, setStatusFilter] = useState('All')
  const [searchText, setSearchText] = useState('')
  const [expandedId, setExpandedId] = useState<string | null>(null)
  const [monitorLoading, setMonitorLoading] = useState(false)

  const displayJobs = sampleMode && jobs.length === 0 ? SAMPLE_JOBS : jobs

  const filteredJobs = displayJobs.filter((j) => {
    const matchesStatus = statusFilter === 'All' || (j.status ?? '').toLowerCase() === statusFilter.toLowerCase()
    const searchLower = searchText.toLowerCase()
    const matchesSearch = !searchText || (j.company ?? '').toLowerCase().includes(searchLower) || (j.title ?? '').toLowerCase().includes(searchLower) || (j.location ?? '').toLowerCase().includes(searchLower)
    return matchesStatus && matchesSearch
  })

  const handleCheckStatus = async () => {
    if (displayJobs.length === 0) {
      setStatusMessage({ type: 'info', text: 'No jobs to check status for.' })
      return
    }
    setMonitorLoading(true)
    setActiveAgentId(STATUS_MONITOR_AGENT)
    try {
      const jobList = displayJobs.map((j) => `- ${j.title} at ${j.company} (Status: ${j.status}, URL: ${j.job_url})`).join('\n')
      const message = `Check for status updates on these job applications:\n${jobList}`
      const result = await callAIAgent(message, STATUS_MONITOR_AGENT)
      if (result.success && result.response?.result) {
        const data = result.response.result
        const updates = Array.isArray(data.status_updates) ? data.status_updates : []
        const newNotifications: Notification[] = updates.map((u: Record<string, unknown>) => ({
          id: generateId(),
          company: (u.company as string) ?? '',
          title: (u.title as string) ?? '',
          previous_status: (u.previous_status as string) ?? '',
          new_status: (u.new_status as string) ?? '',
          details: (u.details as string) ?? '',
          detected_at: (u.detected_at as string) ?? new Date().toISOString(),
        }))
        onAddNotifications(newNotifications)
        const updatedJobs = [...displayJobs]
        updates.forEach((u: Record<string, unknown>) => {
          const idx = updatedJobs.findIndex(
            (j) => (j.company ?? '').toLowerCase() === ((u.company as string) ?? '').toLowerCase()
          )
          if (idx !== -1 && u.new_status) {
            updatedJobs[idx] = { ...updatedJobs[idx], status: u.new_status as string }
          }
        })
        onUpdateJobs(updatedJobs)
        const totalUpdates = data.total_updates ?? updates.length
        const emailSent = data.email_sent ? ' Email sent.' : ''
        const summary = data.summary ? ` ${data.summary}` : ''
        setStatusMessage({ type: 'success', text: `Found ${totalUpdates} status updates.${emailSent}${summary}` })
      } else {
        setStatusMessage({ type: 'error', text: result.error ?? 'Failed to check status.' })
      }
    } catch {
      setStatusMessage({ type: 'error', text: 'Network error during status check.' })
    } finally {
      setMonitorLoading(false)
      setActiveAgentId(null)
    }
  }

  const statuses = ['All', 'New', 'Not Applied', 'Ready to Apply', 'Applied', 'Interview', 'Rejected', 'Offer']

  return (
    <div className="space-y-3">
      <InlineStatus message={statusMessage} onDismiss={() => setStatusMessage(null)} />

      <div className="flex flex-col sm:flex-row gap-2">
        <Select value={statusFilter} onValueChange={setStatusFilter}>
          <SelectTrigger className="h-8 text-sm rounded-sm w-full sm:w-44">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {statuses.map((s) => (
              <SelectItem key={s} value={s}>{s}</SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Input
          placeholder="Search company, title, location..."
          value={searchText}
          onChange={(e) => setSearchText(e.target.value)}
          className="h-8 text-sm rounded-sm flex-1"
        />
        <Button
          onClick={handleCheckStatus}
          disabled={monitorLoading}
          variant="outline"
          size="sm"
          className="h-8 rounded-sm text-xs border-primary text-primary"
        >
          {monitorLoading ? (
            <>
              <FiLoader className="w-3 h-3 mr-1 animate-spin" />
              Checking...
            </>
          ) : (
            <>
              <FiRefreshCw className="w-3 h-3 mr-1" />
              Check Status Updates
            </>
          )}
        </Button>
      </div>

      <Card className="border rounded-sm">
        <CardContent className="p-0">
          <ScrollArea className="h-[calc(100vh-280px)]">
            {filteredJobs.length === 0 ? (
              <div className="p-8 text-center">
                <FiBriefcase className="w-8 h-8 mx-auto text-muted-foreground mb-2" />
                <p className="text-sm text-muted-foreground">No jobs found yet. Configure your search criteria and run job discovery.</p>
              </div>
            ) : (
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b bg-muted/50 text-xs text-muted-foreground">
                    <th className="text-left p-2 font-medium">Date</th>
                    <th className="text-left p-2 font-medium">Company</th>
                    <th className="text-left p-2 font-medium">Job Title</th>
                    <th className="text-left p-2 font-medium hidden md:table-cell">Location</th>
                    <th className="text-left p-2 font-medium hidden lg:table-cell">Type</th>
                    <th className="text-left p-2 font-medium">Status</th>
                    <th className="text-left p-2 font-medium">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredJobs.map((job, idx) => (
                    <React.Fragment key={job.id}>
                      <tr className={`border-b hover:bg-muted/30 ${idx % 2 === 0 ? '' : 'bg-muted/20'}`}>
                        <td className="p-2 text-xs text-muted-foreground whitespace-nowrap">{formatDate(job.posted_date)}</td>
                        <td className="p-2 font-medium text-sm">{job.company}</td>
                        <td className="p-2 text-sm">{job.title}</td>
                        <td className="p-2 text-xs text-muted-foreground hidden md:table-cell">{job.location}</td>
                        <td className="p-2 text-xs hidden lg:table-cell">{job.job_type}</td>
                        <td className="p-2">
                          <Badge variant="outline" className={`text-[10px] px-1.5 py-0 border ${getStatusColor(job.status)}`}>
                            {job.status}
                          </Badge>
                        </td>
                        <td className="p-2">
                          <div className="flex items-center gap-1">
                            {job.cover_letter && (
                              <button
                                onClick={() => setExpandedId(expandedId === job.id ? null : job.id)}
                                className="p-1 hover:bg-muted rounded-sm text-muted-foreground hover:text-foreground"
                                title="View cover letter"
                              >
                                {expandedId === job.id ? <FiChevronUp className="w-3 h-3" /> : <FiChevronDown className="w-3 h-3" />}
                              </button>
                            )}
                            {job.job_url && (
                              <a
                                href={job.job_url}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="p-1 hover:bg-muted rounded-sm text-muted-foreground hover:text-primary"
                                title="Open job listing"
                              >
                                <FiExternalLink className="w-3 h-3" />
                              </a>
                            )}
                          </div>
                        </td>
                      </tr>
                      {expandedId === job.id && job.cover_letter && (
                        <tr className="bg-primary/5">
                          <td colSpan={7} className="p-3">
                            <div className="text-xs">
                              <p className="font-medium mb-1 text-primary">Cover Letter</p>
                              {renderMarkdown(job.cover_letter)}
                            </div>
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
                  ))}
                </tbody>
              </table>
            )}
          </ScrollArea>
        </CardContent>
      </Card>
    </div>
  )
}

// ---------------------------------------------------------------------------
// Schedules Screen
// ---------------------------------------------------------------------------

function SchedulesScreen({
  statusMessage,
  setStatusMessage,
}: {
  statusMessage: StatusMessage | null
  setStatusMessage: (m: StatusMessage | null) => void
}) {
  const [schedules, setSchedules] = useState<Schedule[]>([])
  const [logs, setLogs] = useState<ExecutionLog[]>([])
  const [schedulesLoading, setSchedulesLoading] = useState(false)
  const [logsLoading, setLogsLoading] = useState(false)
  const [actionLoading, setActionLoading] = useState<string | null>(null)

  const loadSchedules = useCallback(async () => {
    setSchedulesLoading(true)
    try {
      const result = await listSchedules()
      if (result.success) {
        setSchedules(result.schedules)
      } else {
        setStatusMessage({ type: 'error', text: result.error ?? 'Failed to load schedules.' })
      }
    } catch {
      setStatusMessage({ type: 'error', text: 'Network error loading schedules.' })
    }
    setSchedulesLoading(false)
  }, [setStatusMessage])

  const loadLogs = useCallback(async () => {
    setLogsLoading(true)
    try {
      const [discoveryLogs, monitorLogs] = await Promise.all([
        getScheduleLogs(DISCOVERY_SCHEDULE_ID, { limit: 5 }),
        getScheduleLogs(MONITOR_SCHEDULE_ID, { limit: 5 }),
      ])
      const allLogs: ExecutionLog[] = []
      if (discoveryLogs.success && Array.isArray(discoveryLogs.executions)) {
        allLogs.push(...discoveryLogs.executions)
      }
      if (monitorLogs.success && Array.isArray(monitorLogs.executions)) {
        allLogs.push(...monitorLogs.executions)
      }
      allLogs.sort((a, b) => {
        const da = a.executed_at ? new Date(a.executed_at).getTime() : 0
        const db = b.executed_at ? new Date(b.executed_at).getTime() : 0
        return db - da
      })
      setLogs(allLogs)
    } catch {
      setStatusMessage({ type: 'error', text: 'Failed to load execution logs.' })
    }
    setLogsLoading(false)
  }, [setStatusMessage])

  useEffect(() => {
    loadSchedules()
    loadLogs()
  }, [loadSchedules, loadLogs])

  const handleToggle = async (schedule: Schedule) => {
    const scheduleId = schedule.id
    setActionLoading(scheduleId)
    try {
      if (schedule.is_active) {
        await pauseSchedule(scheduleId)
      } else {
        await resumeSchedule(scheduleId)
      }
      await loadSchedules()
      setStatusMessage({ type: 'success', text: `Schedule ${schedule.is_active ? 'paused' : 'resumed'} successfully.` })
    } catch {
      setStatusMessage({ type: 'error', text: 'Failed to toggle schedule.' })
    }
    setActionLoading(null)
  }

  const handleTrigger = async (scheduleId: string) => {
    setActionLoading(scheduleId + '-trigger')
    try {
      const result = await triggerScheduleNow(scheduleId)
      if (result.success) {
        setStatusMessage({ type: 'success', text: 'Schedule triggered successfully. Results will appear shortly.' })
      } else {
        setStatusMessage({ type: 'error', text: result.error ?? 'Failed to trigger schedule.' })
      }
    } catch {
      setStatusMessage({ type: 'error', text: 'Network error triggering schedule.' })
    }
    setActionLoading(null)
  }

  const getScheduleInfo = (scheduleId: string) => {
    if (scheduleId === DISCOVERY_SCHEDULE_ID) {
      return { name: 'Job Discovery Agent', icon: <FiSearch className="w-4 h-4" />, description: 'Searches for new job listings matching your criteria' }
    }
    if (scheduleId === MONITOR_SCHEDULE_ID) {
      return { name: 'Status Monitor Agent', icon: <FiActivity className="w-4 h-4" />, description: 'Checks for status changes on tracked applications' }
    }
    return { name: 'Unknown Schedule', icon: <FiClock className="w-4 h-4" />, description: '' }
  }

  const knownSchedules = [
    { id: DISCOVERY_SCHEDULE_ID, data: schedules.find((s) => s.id === DISCOVERY_SCHEDULE_ID), cron: '0 8 * * *' },
    { id: MONITOR_SCHEDULE_ID, data: schedules.find((s) => s.id === MONITOR_SCHEDULE_ID), cron: '0 */12 * * *' },
  ]

  return (
    <div className="space-y-4">
      <InlineStatus message={statusMessage} onDismiss={() => setStatusMessage(null)} />

      <div className="flex items-center justify-between mb-2">
        <h3 className="text-sm font-medium">Automated Schedules</h3>
        <Button
          variant="outline"
          size="sm"
          onClick={() => { loadSchedules(); loadLogs() }}
          disabled={schedulesLoading}
          className="h-7 text-xs rounded-sm"
        >
          {schedulesLoading ? <FiLoader className="w-3 h-3 animate-spin" /> : <FiRefreshCw className="w-3 h-3" />}
          <span className="ml-1">Refresh</span>
        </Button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
        {knownSchedules.map((ks) => {
          const info = getScheduleInfo(ks.id)
          const schedule = ks.data
          const isActive = schedule?.is_active ?? false
          const cronExpr = schedule?.cron_expression ?? ks.cron
          const isToggling = actionLoading === ks.id
          const isTriggering = actionLoading === ks.id + '-trigger'

          return (
            <Card key={ks.id} className="border rounded-sm">
              <CardHeader className="p-3 pb-2">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <div className="text-primary">{info.icon}</div>
                    <CardTitle className="text-sm font-medium">{info.name}</CardTitle>
                  </div>
                  <div className="flex items-center gap-2">
                    <Badge variant="outline" className={`text-[10px] px-1.5 py-0 border ${isActive ? 'bg-green-50 text-green-700 border-green-200' : 'bg-muted text-muted-foreground border-border'}`}>
                      {isActive ? 'Active' : 'Paused'}
                    </Badge>
                    <Switch
                      checked={isActive}
                      onCheckedChange={() => { if (schedule) handleToggle(schedule) }}
                      disabled={isToggling || !schedule}
                    />
                  </div>
                </div>
              </CardHeader>
              <CardContent className="p-3 pt-0 space-y-2">
                <p className="text-xs text-muted-foreground">{info.description}</p>
                <Separator />
                <div className="grid grid-cols-2 gap-2 text-xs">
                  <div>
                    <span className="text-muted-foreground">Schedule:</span>
                    <p className="font-medium">{cronToHuman(cronExpr)}</p>
                  </div>
                  <div>
                    <span className="text-muted-foreground">Timezone:</span>
                    <p className="font-medium">{schedule?.timezone ?? 'UTC'}</p>
                  </div>
                  <div>
                    <span className="text-muted-foreground">Next Run:</span>
                    <p className="font-medium">{schedule?.next_run_time ? formatDateTime(schedule.next_run_time) : '--'}</p>
                  </div>
                  <div>
                    <span className="text-muted-foreground">Last Run:</span>
                    <p className="font-medium">{schedule?.last_run_at ? formatDateTime(schedule.last_run_at) : 'Never'}</p>
                  </div>
                </div>
                <Button
                  onClick={() => handleTrigger(ks.id)}
                  disabled={isTriggering}
                  variant="outline"
                  size="sm"
                  className="w-full h-7 text-xs rounded-sm mt-1"
                >
                  {isTriggering ? (
                    <>
                      <FiLoader className="w-3 h-3 mr-1 animate-spin" />
                      Triggering...
                    </>
                  ) : (
                    <>
                      <FiPlay className="w-3 h-3 mr-1" />
                      Trigger Now
                    </>
                  )}
                </Button>
              </CardContent>
            </Card>
          )
        })}
      </div>

      <Card className="border rounded-sm">
        <CardHeader className="p-3 pb-2">
          <CardTitle className="text-sm font-medium flex items-center gap-2">
            <FiCalendar className="w-4 h-4 text-primary" />
            Execution History
          </CardTitle>
        </CardHeader>
        <CardContent className="p-0">
          <ScrollArea className="h-64">
            {logsLoading ? (
              <div className="p-4 text-center text-sm text-muted-foreground flex items-center justify-center gap-2">
                <FiLoader className="w-4 h-4 animate-spin" />
                Loading logs...
              </div>
            ) : logs.length === 0 ? (
              <div className="p-4 text-center text-sm text-muted-foreground">
                No execution history available.
              </div>
            ) : (
              <table className="w-full text-xs">
                <thead>
                  <tr className="border-b bg-muted/50 text-muted-foreground">
                    <th className="text-left p-2 font-medium">Time</th>
                    <th className="text-left p-2 font-medium">Schedule</th>
                    <th className="text-left p-2 font-medium">Status</th>
                    <th className="text-left p-2 font-medium hidden md:table-cell">Attempt</th>
                    <th className="text-left p-2 font-medium hidden lg:table-cell">Message</th>
                  </tr>
                </thead>
                <tbody>
                  {logs.map((log, idx) => {
                    const schedInfo = getScheduleInfo(log.schedule_id)
                    return (
                      <tr key={log.id ?? String(idx)} className={`border-b ${idx % 2 === 0 ? '' : 'bg-muted/20'}`}>
                        <td className="p-2 whitespace-nowrap">{formatDateTime(log.executed_at)}</td>
                        <td className="p-2">{schedInfo.name}</td>
                        <td className="p-2">
                          <Badge variant="outline" className={`text-[10px] px-1 py-0 border ${log.success ? 'bg-green-50 text-green-700 border-green-200' : 'bg-red-50 text-red-700 border-red-200'}`}>
                            {log.success ? 'Success' : 'Failed'}
                          </Badge>
                        </td>
                        <td className="p-2 hidden md:table-cell">{log.attempt}/{log.max_attempts}</td>
                        <td className="p-2 hidden lg:table-cell truncate max-w-[200px]">{log.error_message ?? 'OK'}</td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            )}
          </ScrollArea>
        </CardContent>
      </Card>
    </div>
  )
}

// ---------------------------------------------------------------------------
// Agent Info Panel
// ---------------------------------------------------------------------------

function AgentInfoPanel({ activeAgentId }: { activeAgentId: string | null }) {
  const agents = [
    { id: JOB_DISCOVERY_AGENT, name: 'Job Discovery', purpose: 'Searches job boards for positions' },
    { id: APPLICATION_PREP_AGENT, name: 'Application Prep', purpose: 'Generates cover letters' },
    { id: STATUS_MONITOR_AGENT, name: 'Status Monitor', purpose: 'Tracks application changes' },
  ]
  return (
    <Card className="border rounded-sm">
      <CardHeader className="p-2 pb-1">
        <CardTitle className="text-[10px] font-medium text-muted-foreground uppercase tracking-wide">Agents</CardTitle>
      </CardHeader>
      <CardContent className="p-2 pt-0 space-y-1.5">
        {agents.map((a) => (
          <div key={a.id} className="flex items-center gap-2">
            <div className={`w-1.5 h-1.5 rounded-full flex-shrink-0 ${activeAgentId === a.id ? 'bg-green-500 animate-pulse' : 'bg-muted-foreground/30'}`} />
            <div className="min-w-0">
              <p className="text-[11px] font-medium truncate">{a.name}</p>
              <p className="text-[9px] text-muted-foreground truncate">{a.purpose}</p>
            </div>
          </div>
        ))}
      </CardContent>
    </Card>
  )
}

// ---------------------------------------------------------------------------
// Main Page Component
// ---------------------------------------------------------------------------

export default function Page() {
  const [activeView, setActiveView] = useState('dashboard')
  const [sampleMode, setSampleMode] = useState(false)
  const [activeAgentId, setActiveAgentId] = useState<string | null>(null)
  const [statusMessage, setStatusMessage] = useState<StatusMessage | null>(null)

  const [searchCriteria, setSearchCriteria] = useState<SearchCriteria>({
    jobTitle: '',
    location: '',
    country: '',
    jobType: [],
    keywords: [],
    experienceLevel: '',
  })

  const [userProfile, setUserProfile] = useState<UserProfile>({
    name: '',
    email: '',
    phone: '',
    resume: '',
    coverLetterTemplate: '',
  })

  const [jobs, setJobs] = useState<JobItem[]>([])
  const [notifications, setNotifications] = useState<Notification[]>([])

  // Load from localStorage on mount
  useEffect(() => {
    try {
      const savedSearch = localStorage.getItem('jobpilot_search')
      if (savedSearch) {
        const parsed = JSON.parse(savedSearch)
        setSearchCriteria((prev) => ({
          ...prev,
          ...parsed,
          jobType: Array.isArray(parsed.jobType) ? parsed.jobType : [],
          keywords: Array.isArray(parsed.keywords) ? parsed.keywords : [],
        }))
      }
      const savedProfile = localStorage.getItem('jobpilot_profile')
      if (savedProfile) {
        setUserProfile((prev) => ({ ...prev, ...JSON.parse(savedProfile) }))
      }
      const savedJobs = localStorage.getItem('jobpilot_jobs')
      if (savedJobs) {
        const parsed = JSON.parse(savedJobs)
        if (Array.isArray(parsed)) setJobs(parsed)
      }
      const savedNotifs = localStorage.getItem('jobpilot_notifications')
      if (savedNotifs) {
        const parsed = JSON.parse(savedNotifs)
        if (Array.isArray(parsed)) setNotifications(parsed)
      }
    } catch {
      // Ignore parse errors
    }
  }, [])

  // Save to localStorage on data changes
  useEffect(() => {
    try {
      localStorage.setItem('jobpilot_jobs', JSON.stringify(jobs))
    } catch {
      // ignore
    }
  }, [jobs])

  useEffect(() => {
    try {
      localStorage.setItem('jobpilot_notifications', JSON.stringify(notifications))
    } catch {
      // ignore
    }
  }, [notifications])

  // Auto-clear status message
  useEffect(() => {
    if (statusMessage) {
      const timer = setTimeout(() => setStatusMessage(null), 8000)
      return () => clearTimeout(timer)
    }
  }, [statusMessage])

  const handleAddJobs = (newJobs: JobItem[]) => {
    setJobs((prev) => [...newJobs, ...prev])
  }

  const handleUpdateJobs = (updatedJobs: JobItem[]) => {
    setJobs(updatedJobs)
  }

  const handleAddNotifications = (newNotifs: Notification[]) => {
    setNotifications((prev) => [...newNotifs, ...prev])
  }

  const navItems = [
    { key: 'dashboard', label: 'Dashboard', icon: FiHome },
    { key: 'criteria', label: 'Search Criteria', icon: FiSearch },
    { key: 'tracker', label: 'Application Tracker', icon: FiList },
    { key: 'schedules', label: 'Schedules', icon: FiClock },
  ]

  const viewTitles: Record<string, string> = {
    dashboard: 'Dashboard',
    criteria: 'Search Criteria',
    tracker: 'Application Tracker',
    schedules: 'Schedules',
  }

  return (
    <ErrorBoundary>
      <div className="min-h-screen bg-background text-foreground font-sans flex">
        {/* Sidebar */}
        <aside className="w-52 flex-shrink-0 border-r border-border bg-card flex flex-col h-screen sticky top-0">
          <div className="p-3 border-b border-border">
            <div className="flex items-center gap-2">
              <div className="w-7 h-7 rounded-sm bg-primary flex items-center justify-center">
                <FiBriefcase className="w-4 h-4 text-primary-foreground" />
              </div>
              <span className="font-semibold text-sm">JobPilot</span>
            </div>
          </div>

          <nav className="flex-1 p-2 space-y-0.5">
            {navItems.map((item) => {
              const Icon = item.icon
              const isActive = activeView === item.key
              return (
                <button
                  key={item.key}
                  onClick={() => { setActiveView(item.key); setStatusMessage(null) }}
                  className={`w-full flex items-center gap-2 px-2.5 py-1.5 rounded-sm text-sm transition-colors ${isActive ? 'bg-primary text-primary-foreground' : 'text-foreground hover:bg-muted'}`}
                >
                  <Icon className="w-4 h-4 flex-shrink-0" />
                  <span className="truncate">{item.label}</span>
                </button>
              )
            })}
          </nav>

          <div className="p-2 border-t border-border">
            <AgentInfoPanel activeAgentId={activeAgentId} />
          </div>
        </aside>

        {/* Main Content */}
        <main className="flex-1 min-w-0 h-screen overflow-y-auto">
          <div className="sticky top-0 z-10 bg-background border-b border-border px-4 py-2 flex items-center justify-between">
            <h1 className="text-base font-semibold">{viewTitles[activeView] ?? 'Dashboard'}</h1>
            <div className="flex items-center gap-2">
              <Label htmlFor="sample-toggle" className="text-xs text-muted-foreground cursor-pointer">Sample Data</Label>
              <Switch
                id="sample-toggle"
                checked={sampleMode}
                onCheckedChange={setSampleMode}
              />
            </div>
          </div>

          <div className="p-4">
            {activeView === 'dashboard' && (
              <DashboardScreen
                jobs={jobs}
                notifications={notifications}
                searchCriteria={searchCriteria}
                userProfile={userProfile}
                onAddJobs={handleAddJobs}
                onAddNotifications={handleAddNotifications}
                onUpdateJobs={handleUpdateJobs}
                statusMessage={statusMessage}
                setStatusMessage={setStatusMessage}
                setActiveAgentId={setActiveAgentId}
                sampleMode={sampleMode}
              />
            )}
            {activeView === 'criteria' && (
              <SearchCriteriaScreen
                searchCriteria={searchCriteria}
                setSearchCriteria={setSearchCriteria}
                userProfile={userProfile}
                setUserProfile={setUserProfile}
                statusMessage={statusMessage}
                setStatusMessage={setStatusMessage}
              />
            )}
            {activeView === 'tracker' && (
              <ApplicationTrackerScreen
                jobs={jobs}
                onUpdateJobs={handleUpdateJobs}
                onAddNotifications={handleAddNotifications}
                statusMessage={statusMessage}
                setStatusMessage={setStatusMessage}
                setActiveAgentId={setActiveAgentId}
                sampleMode={sampleMode}
              />
            )}
            {activeView === 'schedules' && (
              <SchedulesScreen
                statusMessage={statusMessage}
                setStatusMessage={setStatusMessage}
              />
            )}
          </div>
        </main>
      </div>
    </ErrorBoundary>
  )
}
