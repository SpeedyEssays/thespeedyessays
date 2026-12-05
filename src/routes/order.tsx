import { useRef, useState } from 'react'
import { createFileRoute, Link, redirect } from '@tanstack/react-router'
import { ArrowLeft, ArrowRight, Check, CheckCircle2, FileUp, Paperclip, X } from 'lucide-react'
import { toast } from 'sonner'

import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Textarea } from '@/components/ui/textarea'
import { PortalShell } from '@/components/portal-shell'
import { DiscountCodeField } from '@/components/discount-code-field'
import { OrderLengthField, OrderServiceField, PaperTypeField, SpeakerNotesField } from '@/components/order-options'
import { OrderLanguageField, OrderSoftwareField } from '@/components/order-requirement-fields'
import { getPortalSession } from '@/lib/identity.functions'
import { handlePortalSessionError, showPortalSuccessOnNextPage } from '@/lib/portal-toasts'
import { uploadCustomerOrderFile } from '@/lib/customer-file-upload'
import { discountCodeInput, inactiveDiscountMessage, minimumDiscountMessage, type DiscountQuote } from '@/lib/discount-codes'
import { lookupDiscountCode } from '@/lib/discount-codes.functions'
import { createOrder } from '@/lib/orders.functions'
import { isCheckoutAvailable, startCheckout } from '@/lib/payments.functions'
import { formatBytes } from '@/lib/orders'
import {
  orderLanguages,
  orderSoftware,
  orderSoftwareIds,
  selectedSoftware,
  softwareSelectionError,
  type OrderLanguage,
  type OrderSoftware,
  type SoftwareSelection,
} from '@/lib/order-requirements'
import {
  academicLevels,
  assignmentTypes,
  assignmentTypeLabel,
  deadlines,
  estimatePrice,
  extraPrices,
  formatUSD,
  formatOrderLength,
  formattingStyles,
  lengthError,
  lengthForAssignment,
  MIN_CHECKOUT_CENTS,
  orderServiceIds,
  orderServices,
  parseOrderLength,
  PRESENTATION_TYPE,
  quoteLength,
  type AcademicLevelId,
  type AssignmentType,
  type DeadlineId,
  type Extras,
  type OrderLength,
  type OrderService,
} from '@/lib/pricing'
import { useCustomerActivity } from '@/lib/use-customer-activity'
import { cn } from '@/lib/utils'

type OrderSearch = {
  level?: AcademicLevelId
  deadline?: DeadlineId
  type?: AssignmentType
  service?: OrderService
  pages?: number
  words?: number
  slides?: number
  software?: OrderSoftware
  speakerNotes?: boolean
  discount?: string
}

export const Route = createFileRoute('/order')({
  validateSearch: (search: Record<string, unknown>): OrderSearch => ({
    level: academicLevels.some((l) => l.id === search.level) ? (search.level as AcademicLevelId) : undefined,
    deadline: deadlines.some((d) => d.id === search.deadline) ? (search.deadline as DeadlineId) : undefined,
    type: assignmentTypes.find((type) => type === search.type),
    service: orderServiceIds.find((service) => service === search.service),
    software: orderSoftwareIds.find((software) => software === search.software),
    pages: parseOrderLength(search.pages, 'pages'),
    words: parseOrderLength(search.words, 'words'),
    slides: parseOrderLength(search.slides, 'slides'),
    speakerNotes: search.speakerNotes === true ? true : undefined,
    discount: discountCodeInput.safeParse(search.discount).data,
  }),
  beforeLoad: async ({ location }) => {
    const { user, problem } = await getPortalSession()
    if (!user) throw redirect({ to: '/account', search: { next: location.href, session: problem } })
    if (user.isWriter) throw redirect({ to: '/writers' })
    if (user.isAdmin)
      throw redirect({ to: '/account', search: { next: location.href, denied: true } })
    return { user }
  },
  loaderDeps: ({ search }) => ({ discount: search.discount }),
  loader: async ({ deps }) => {
    const [checkout, discount] = await Promise.all([
      isCheckoutAvailable(),
      deps.discount ? lookupDiscountCode({ data: deps.discount }).catch(() => null) : null,
    ])
    return { checkout, discount }
  },
  headers: () => ({ 'Cache-Control': 'private, no-store' }),
  head: () => ({ meta: [{ title: 'Place an order — SpeedyEssays' }] }),
  component: OrderPage,
})

const subjects = [
  'Accounting',
  'Agriculture',
  'Anatomy and Physiology',
  'Anthropology',
  'Architecture',
  'Art and Design',
  'Art History',
  'Astronomy',
  'Biochemistry',
  'Biology',
  'Biotechnology',
  'Business',
  'Business Administration',
  'Chemistry',
  'Civil Engineering',
  'Communication Studies',
  'Computer Science',
  'Counseling',
  'Creative Writing',
  'Criminal Justice',
  'Criminology',
  'Cybersecurity',
  'Data Science',
  'Dentistry',
  'Economics',
  'Education',
  'Electrical Engineering',
  'Engineering',
  'English Language',
  'English Literature',
  'Environmental Science',
  'Ethics',
  'Film and Media Studies',
  'Finance',
  'Geography',
  'Geology',
  'Graphic Design',
  'Health and Social Care',
  'Healthcare Administration',
  'History',
  'Hospitality and Tourism',
  'Human Resources',
  'Information Technology',
  'International Relations',
  'Journalism',
  'Law',
  'Linguistics',
  'Management',
  'Marketing',
  'Mathematics',
  'Mechanical Engineering',
  'Medicine',
  'Music',
  'Music Theory',
  'Neuroscience',
  'Nursing',
  'Nutrition',
  'Occupational Health and Safety',
  'Operations Management',
  'Pharmacy',
  'Philosophy',
  'Physics',
  'Political Science',
  'Project Management',
  'Psychology',
  'Public Administration',
  'Public Health',
  'Religion and Theology',
  'Social Work',
  'Sociology',
  'Software Engineering',
  'Sports Science',
  'Statistics',
  'Supply Chain Management',
  'Sustainability',
  'Theatre and Performing Arts',
  'Veterinary Science',
  'Other',
]

const steps = ['Assignment', 'Length & deadline', 'Instructions', 'Review'] as const

type FormState = {
  type: AssignmentType
  service: OrderService
  language: OrderLanguage
  software: SoftwareSelection
  softwareDetails: string
  subject: string
  topic: string
  level: AcademicLevelId
  style: string
  sources: string
  length: OrderLength
  deadline: DeadlineId
  extras: Extras
  instructions: string
  files: { file: File; id: string }[]
  agree: boolean
}

function initialOrderLength(search: OrderSearch, type: AssignmentType): OrderLength {
  const written = search.words !== undefined
    ? { unit: 'words' as const, amount: String(search.words) }
    : { unit: 'pages' as const, amount: String(search.pages ?? 3) }
  if (type === PRESENTATION_TYPE) {
    return {
      unit: 'slides',
      amount: String(search.slides ?? 3),
      additional: search.words !== undefined || search.pages !== undefined ? written : undefined,
    }
  }
  return {
    ...written,
    additional: search.slides === undefined ? undefined : { unit: 'slides', amount: String(search.slides) },
  }
}

function OrderPage() {
  const search = Route.useSearch()
  const { checkout, discount: initialDiscount } = Route.useLoaderData()
  const [discount, setDiscount] = useState<DiscountQuote | null>(initialDiscount)
  const [step, setStep] = useState(0)
  const { user } = Route.useRouteContext()
  useCustomerActivity(!user.isAdmin)
  const [placed, setPlaced] = useState<{
    code: string
    failedFiles: string[]
    checkoutFailed: boolean
  } | null>(null)
  const submission = useRef<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const startingType = search.type ?? (
    search.slides !== undefined && search.pages === undefined && search.words === undefined
      ? PRESENTATION_TYPE : 'Essay'
  )
  const [form, setForm] = useState<FormState>({
    type: startingType,
    service: search.service ?? 'writing',
    language: 'en-US',
    software: search.software ?? 'none',
    softwareDetails: '',
    subject: '',
    topic: '',
    level: search.level ?? 'undergraduate',
    style: 'APA 7',
    sources: '5',
    length: initialOrderLength(search, startingType),
    deadline: search.deadline ?? '7d',
    extras: { speakerNotes: search.speakerNotes },
    instructions: '',
    files: [],
    agree: false,
  })
  const length = quoteLength(form.length)
  const software = selectedSoftware(form.software)
  const quote = estimatePrice({ ...form, ...length, software, discountPercent: discount?.percent })
  const primaryLengthError = lengthError(form.length)
  const extraLengthError = form.length.additional && lengthError(form.length.additional, true)
  const validLength = !primaryLengthError && !extraLengthError
  const belowMinimum = Boolean(discount && Math.round(quote.total * 100) < MIN_CHECKOUT_CENTS)

  function set<K extends keyof FormState>(key: K, value: FormState[K]) {
    setForm((f) => ({ ...f, [key]: value }))
    setErrors((e) => ({ ...e, [key]: '' }))
  }

  function selectAssignment(type: AssignmentType) {
    setForm((previous) => ({
      ...previous,
      type,
      length: lengthForAssignment(type, previous.length),
    }))
    setErrors((previous) => ({ ...previous, length: '' }))
  }

  function validate(s: number) {
    const e: Record<string, string> = {}
    if (s === 0) {
      if (!form.subject) e.subject = 'Choose a subject'
      if (form.topic.trim().length < 4) e.topic = 'Add a topic or working title'
      const softwareError = softwareSelectionError(form.software, form.softwareDetails)
      if (softwareError) e.software = softwareError
    }
    if (s === 1) {
      if (primaryLengthError) e.length = primaryLengthError
      if (extraLengthError) e.extraLength = extraLengthError
    }
    if (s === 2 && form.instructions.trim().length < 20 && form.files.length === 0) {
      e.instructions = 'Add at least a sentence of instructions or upload your prompt'
    }
    if (s === 3) {
      if (!form.agree) e.agree = 'Please accept the terms to continue'
      if (belowMinimum) e.discount = minimumDiscountMessage
    }
    setErrors(e)
    const firstError = Object.values(e)[0]
    if (firstError) toast.warning(firstError)
    return !firstError
  }

  function addFiles(files: File[]) {
    set('files', [...form.files, ...files.map((file) => ({ file, id: crypto.randomUUID() }))])
  }

  async function next(continueToPayment: boolean) {
    if (busy || !validate(step)) return
    if (step < steps.length - 1) {
      setStep(step + 1)
      window.scrollTo({ top: 0, behavior: 'smooth' })
      return
    }

    setBusy(true)
    submission.current ??= crypto.randomUUID()
    try {
      const { code } = await createOrder({ data: {
        type: form.type,
        service: form.service,
        language: form.language,
        software,
        softwareDetails: software === 'other' ? form.softwareDetails : undefined,
        style: form.style as (typeof formattingStyles)[number],
        topic: form.topic,
        subject: form.subject,
        pages: quote.pages,
        wordCount: length.wordCount,
        slideCount: length.slideCount,
        level: form.level,
        deadline: form.deadline,
        sources: Number(form.sources),
        instructions: form.instructions,
        extras: form.extras,
        discountCode: discount?.code,
        agree: true,
        hasFiles: form.files.length > 0,
        placementFileIds: form.files.map(({ id }) => id),
        submissionId: submission.current,
      } })
      const failedFiles: string[] = []
      for (const { file, id } of form.files) {
        try {
          await uploadCustomerOrderFile(code, id, file)
        } catch (error) {
          failedFiles.push(error instanceof Error ? `${file.name} · ${error.message}` : file.name)
        }
      }
      let checkoutFailed = false
      if (continueToPayment && failedFiles.length === 0) {
        try {
          const { url } = await startCheckout({ data: { code } })
          showPortalSuccessOnNextPage(`Order ${code} saved.`)
          window.location.assign(url)
        } catch {
          checkoutFailed = true
        }
      }
      setPlaced({ code, failedFiles, checkoutFailed })
      if (!continueToPayment || failedFiles.length || checkoutFailed)
        toast.success(`Order ${code} saved.`)
      if (failedFiles.length)
        toast.warning('Some attachments couldn’t be uploaded. Add them from your saved order.')
      if (checkoutFailed)
        toast.warning('Checkout couldn’t open. Try again from your saved order.')
    } catch (error) {
      if (handlePortalSessionError(error)) return
      const message = error instanceof Error ? error.message : ''
      if ([inactiveDiscountMessage, minimumDiscountMessage].includes(message))
        toast.warning(message)
      else toast.error('Your order couldn’t be saved. Check your details or try again.')
    } finally {
      setBusy(false)
    }
  }

  if (placed) {
    return (
      <PortalShell>
        <div className="mx-auto max-w-reading px-4 py-20 text-center sm:px-6">
          <CheckCircle2 className="mx-auto size-14 text-success" />
          <h1 className="mt-6 text-4xl font-semibold">Order {placed.code} saved</h1>
          <p className="mt-4 text-muted-foreground">
            Your order is listed under Awaiting payment. Return to it in your customer portal when
            you’re ready to pay.
          </p>
          {placed.checkoutFailed && (
            <p className="mt-3 text-sm text-destructive" role="alert">
              We couldn’t open checkout. You can try again from your saved order. Please contact
              support if checkout still fails.
            </p>
          )}
          {placed.failedFiles.length > 0 && <p className="mt-3 text-sm text-destructive" role="alert">These attachments could not be uploaded. Please add them from the order in your customer portal. {placed.failedFiles.join(', ')}</p>}
          <div className="mt-8 flex justify-center gap-3">
            <Button asChild>
              <Link to="/dashboard" search={{ order: placed.code }}>Open my order</Link>
            </Button>
            <Button variant="outline" asChild>
              <Link to="/">Back to home</Link>
            </Button>
          </div>
        </div>
      </PortalShell>
    )
  }

  return (
    <PortalShell>
      <div className="paper-grain border-b">
        <div className="mx-auto max-w-content px-4 py-10 sm:px-6">
          <h1 className="text-3xl font-semibold sm:text-4xl">Place your order</h1>
          <p className="mt-2 text-muted-foreground">Takes about 4 minutes. Your price updates as you go.</p>
          <ol className="mt-8 grid grid-cols-4 gap-2" aria-label="Order steps">
            {steps.map((label, i) => (
              <li key={label}>
                <button
                  type="button"
                  disabled={busy || i > step}
                  onClick={() => setStep(i)}
                  className="group w-full text-left disabled:cursor-not-allowed"
                  aria-current={i === step ? 'step' : undefined}
                >
                  <span className={cn('block h-1.5 rounded-full', i <= step ? 'bg-primary' : 'bg-border')} />
                  <span className="mt-2 flex items-center gap-1.5 text-xs font-medium sm:text-sm">
                    <span
                      className={cn(
                        'grid size-5 place-items-center rounded-full text-[10px]',
                        i < step ? 'bg-primary text-primary-foreground' : i === step ? 'border-2 border-primary' : 'border text-muted-foreground',
                      )}
                    >
                      {i < step ? <Check className="size-3" /> : i + 1}
                    </span>
                    <span className={cn('hidden sm:inline', i > step && 'text-muted-foreground')}>{label}</span>
                  </span>
                </button>
              </li>
            ))}
          </ol>
        </div>
      </div>

      <div className="mx-auto grid max-w-content gap-8 px-4 py-10 sm:px-6 lg:grid-cols-[1fr_22rem]">
        <form
          noValidate
          onSubmit={(e) => {
            e.preventDefault()
            void next(checkout)
          }}
          className="rounded-2xl border bg-card p-6 sm:p-8"
        >
          <h2 className="mb-6 text-2xl font-semibold">{steps[step]}</h2>

          {step === 0 && (
            <div className="grid gap-5 sm:grid-cols-2">
              <OrderServiceField id="service" value={form.service} onChange={(service) => set('service', service)} />
              <PaperTypeField id="type" value={form.type} onChange={selectAssignment} />
              <OrderLanguageField
                id="order-language"
                value={form.language}
                onChange={(language) => { if (language) set('language', language) }}
              />
              <Field label="Subject" id="subject" error={errors.subject}>
                <Select value={form.subject} onValueChange={(v) => set('subject', v)}>
                  <SelectTrigger id="subject" className="w-full" aria-invalid={!!errors.subject}>
                    <SelectValue placeholder="Select a subject" />
                  </SelectTrigger>
                  <SelectContent>
                    {subjects.map((t) => (
                      <SelectItem key={t} value={t}>{t}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </Field>
              <Field label="Topic or working title" id="topic" error={errors.topic} className="sm:col-span-2">
                <Input
                  id="topic"
                  value={form.topic}
                  aria-invalid={!!errors.topic}
                  onChange={(e) => set('topic', e.target.value)}
                  placeholder="e.g. The impact of nurse staffing ratios on patient outcomes"
                />
              </Field>
              <fieldset className="sm:col-span-2">
                <legend className="mb-2 text-sm font-medium">Academic level</legend>
                <RadioGroup
                  value={form.level}
                  onValueChange={(v) => set('level', v as AcademicLevelId)}
                  className="grid grid-cols-2 gap-2 sm:grid-cols-4"
                >
                  {academicLevels.map((l) => (
                    <Label
                      key={l.id}
                      htmlFor={`level-${l.id}`}
                      className={cn(
                        'flex cursor-pointer items-center gap-2 rounded-md border p-3 font-medium',
                        form.level === l.id && 'border-primary bg-secondary',
                      )}
                    >
                      <RadioGroupItem id={`level-${l.id}`} value={l.id} />
                      {l.label}
                    </Label>
                  ))}
                </RadioGroup>
              </fieldset>
              <Field label="Formatting style" id="style">
                <Select value={form.style} onValueChange={(v) => set('style', v)}>
                  <SelectTrigger id="style" className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {formattingStyles.map((t) => (
                      <SelectItem key={t} value={t}>{t}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </Field>
              <Field label="Number of sources" id="sources">
                <Input id="sources" type="number" min={0} max={100} value={form.sources} onChange={(e) => set('sources', e.target.value)} />
              </Field>
              <div className="sm:col-span-2">
                <OrderSoftwareField
                  id="order-software"
                  value={form.software}
                  fee={quote.softwareRate}
                  onChange={(value) => set('software', value)}
                  details={{ value: form.softwareDetails, onChange: (value) => {
                    set('softwareDetails', value)
                    setErrors((previous) => ({ ...previous, software: '' }))
                  } }}
                  error={errors.software}
                />
              </div>
            </div>
          )}

          {step === 1 && (
            <div className="space-y-6">
              <OrderLengthField
                id="order-length"
                length={form.length}
                onChange={(value) => {
                  if (value.unit === 'slides') set('type', PRESENTATION_TYPE)
                  set('length', value)
                }}
                quote={quote}
                error={errors.length}
              />
              {(form.length.unit === 'slides' || quote.slideCount !== undefined) && (
                <SpeakerNotesField id="order-speaker-notes" checked={Boolean(form.extras.speakerNotes)}
                  onChange={(speakerNotes) => set('extras', { ...form.extras, speakerNotes })} />
              )}
              <fieldset>
                <legend className="mb-2 text-sm font-medium">Deadline</legend>
                <RadioGroup
                  value={form.deadline}
                  onValueChange={(v) => set('deadline', v as DeadlineId)}
                  className="grid grid-cols-2 gap-2 sm:grid-cols-3"
                >
                  {deadlines.map((d) => {
                    const price = estimatePrice({ ...form, ...length, software, deadline: d.id, extras: {} }).total
                    return (
                      <Label
                        key={d.id}
                        htmlFor={`dl-${d.id}`}
                        className={cn(
                          'flex cursor-pointer items-center justify-between gap-2 rounded-md border p-3',
                          form.deadline === d.id && 'border-primary bg-secondary',
                        )}
                      >
                        <span className="flex items-center gap-2 font-medium">
                          <RadioGroupItem id={`dl-${d.id}`} value={d.id} />
                          {d.label}
                        </span>
                        <span className="text-xs text-muted-foreground tabular-nums">{validLength ? formatUSD(price) : '—'}</span>
                      </Label>
                    )
                  })}
                </RadioGroup>
              </fieldset>
              <fieldset>
                <legend className="mb-2 text-sm font-medium">Optional extras</legend>
                <div className="space-y-2">
                  {(Object.keys(extraPrices) as (keyof typeof extraPrices)[]).map((key) => {
                    const extra = extraPrices[key]
                    return (
                      <Label key={key} htmlFor={`x-${key}`} className="flex cursor-pointer items-start gap-3 rounded-md border p-3">
                        <Checkbox
                          id={`x-${key}`}
                          checked={!!form.extras[key]}
                          onCheckedChange={(c) => set('extras', { ...form.extras, [key]: c === true })}
                          className="mt-0.5"
                        />
                        <span className="flex-1">
                          <span className="block font-medium">{extra.label}</span>
                          <span className="block text-xs font-normal text-muted-foreground">{extra.description}</span>
                        </span>
                        <span className="text-sm font-medium">{'percent' in extra ? `+${extra.percent * 100}%` : `+${formatUSD(extra.flat)}`}</span>
                      </Label>
                    )
                  })}
                </div>
              </fieldset>
            </div>
          )}

          {step === 2 && (
            <div className="space-y-6">
              <Field
                label="Paper instructions"
                id="instructions"
                error={errors.instructions}
                hint="Include your thesis, required readings, rubric criteria — anything your professor expects."
              >
                <Textarea
                  id="instructions"
                  rows={8}
                  value={form.instructions}
                  aria-invalid={!!errors.instructions}
                  onChange={(e) => set('instructions', e.target.value)}
                  placeholder="Paste your prompt here or describe what you need…"
                />
              </Field>
              <div>
                <p className="mb-2 text-sm font-medium">Upload prompt, rubric or reading materials</p>
                <label
                  htmlFor="files"
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={(e) => {
                    e.preventDefault()
                    addFiles(Array.from(e.dataTransfer.files))
                  }}
                  className="flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed bg-muted/40 px-6 py-10 text-center transition-colors hover:bg-muted motion-reduce:transition-none"
                >
                  <FileUp className="size-8 text-muted-foreground" />
                  <span className="mt-3 text-sm font-medium">Drag files here or click to browse</span>
                  <span className="mt-1 text-xs text-muted-foreground">Select as many supporting files as you need.</span>
                  <input
                    id="files"
                    type="file"
                    multiple
                    className="sr-only"
                    onChange={(e) => {
                      addFiles(Array.from(e.target.files ?? []))
                      e.target.value = ''
                    }}
                  />
                </label>
                {form.files.length > 0 && (
                  <ul className="mt-3 space-y-2">
                    {form.files.map(({ file: f, id }) => (
                      <li key={id} className="flex items-center gap-2 rounded-md border px-3 py-2 text-sm">
                        <Paperclip className="size-4 text-muted-foreground" />
                        <span className="flex-1 truncate">{f.name}</span>
                        <span className="text-xs text-muted-foreground">{formatBytes(f.size)}</span>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon-xs"
                          aria-label={`Remove ${f.name}`}
                          onClick={() => set('files', form.files.filter((entry) => entry.id !== id))}
                        >
                          <X />
                        </Button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          )}

          {step === 3 && (
            <div className="space-y-6">
              <dl className="grid gap-x-6 gap-y-3 rounded-xl bg-muted/50 p-5 text-sm sm:grid-cols-2">
                <Summary label="Assignment" value={`${assignmentTypeLabel(form.type)} · ${form.subject}`} />
                <Summary label="Service" value={orderServices[form.service].label} />
                <Summary label="Topic" value={form.topic} />
                <Summary label="Level" value={academicLevels.find((l) => l.id === form.level)?.label} />
                <Summary label="Language" value={orderLanguages[form.language]} />
                <Summary label="Software" value={software === 'other' ? form.softwareDetails.trim() : software ? orderSoftware[software] : 'None required'} />
                <Summary label="Style" value={`${form.style} · ${form.sources} sources`} />
                <Summary label="Length" value={formatOrderLength(quote.pages, length.wordCount, quote.slideCount)} />
                {quote.speakerNotesFee > 0 && <Summary label="Speaker notes" value="Separate Word document" />}
                <Summary label="Deadline" value={deadlines.find((d) => d.id === form.deadline)?.label} />
                <Summary label="Attachments" value={form.files.length ? `${form.files.length} file(s)` : 'None'} />
              </dl>
              <p className="text-sm">
                Ordering as <span className="font-medium">{user.email}</span>.{' '}
                {checkout
                  ? 'Choose whether to pay now or return to the saved order later.'
                  : 'You can view the saved order and contact support from your customer portal.'}
              </p>
              <div>
                <Label htmlFor="agree" className="flex items-start gap-3 font-normal">
                  <Checkbox id="agree" checked={form.agree} onCheckedChange={(c) => set('agree', c === true)} aria-invalid={!!errors.agree} />
                  <span>
                    I agree to the{' '}
                    <Link to="/policies/$slug" params={{ slug: 'revision-policy' }} className="underline">revision policy</Link>,{' '}
                    <Link to="/policies/$slug" params={{ slug: 'money-back-guarantee' }} className="underline">refund terms</Link> and{' '}
                    <Link to="/policies/$slug" params={{ slug: 'privacy-policy' }} className="underline">privacy policy</Link>.
                  </span>
                </Label>
                {errors.agree && <p className="mt-1 text-sm text-destructive">{errors.agree}</p>}
              </div>
            </div>
          )}

          <div className="mt-8 flex flex-wrap items-center justify-between gap-3 border-t pt-6">
            <Button type="button" variant="ghost" onClick={() => setStep((s) => Math.max(0, s - 1))} disabled={busy || step === 0}>
              <ArrowLeft /> Back
            </Button>
            <div className="flex flex-wrap gap-3">
              {step === steps.length - 1 && checkout && (
                <Button type="button" variant="outline" size="lg" disabled={busy || belowMinimum} onClick={() => void next(false)}>
                  Save and pay later
                </Button>
              )}
              <Button type="submit" size="lg" disabled={busy || (step === steps.length - 1 && belowMinimum)}>
                {step === steps.length - 1 ? (
                  busy ? 'Saving order…' : checkout ? 'Continue to payment' : 'Save order'
                ) : (
                  <>
                    Continue <ArrowRight />
                  </>
                )}
              </Button>
            </div>
          </div>
        </form>

        <aside className="lg:sticky lg:top-24 lg:self-start">
          <div className="rounded-2xl border bg-card p-6">
            <h2 className="text-lg font-semibold">Order summary</h2>
            <dl className="mt-4 space-y-2 text-sm">
              <Row label="Service" value={orderServices[form.service].label} />
              {validLength && quote.pages > 0 && (
                <Row
                  label={`${formatOrderLength(quote.pages)} × ${formatUSD(quote.perPage)}`}
                  value={formatUSD(quote.pageBase)}
                />
              )}
              {validLength && quote.slideCount !== undefined && (
                <Row
                  label={`${formatOrderLength(0, null, quote.slideCount)} × ${formatUSD(quote.perSlide)}`}
                  value={formatUSD(quote.slideBase)}
                />
              )}
              {quote.extras > 0 && <Row label="Extras" value={formatUSD(quote.extras)} />}
              {quote.softwareFee > 0 && <Row label="Software work" value={formatUSD(quote.softwareFee)} />}
              {quote.speakerNotesFee > 0 && <Row label="Speaker notes (Word)" value={formatUSD(quote.speakerNotesFee)} />}
              {quote.discount > 0 && !belowMinimum && <Row label="Discount" value={`−${formatUSD(quote.discount)}`} />}
              <Row label="Originality report" value="Free" />
              <Row label="Title page & bibliography" value="Free" />
              <Row label="Revisions (14 days)" value="Free" />
            </dl>
            <div className="mt-4 flex items-baseline justify-between border-t pt-4">
              <span className="font-medium">Total</span>
              <span className="font-display text-3xl font-semibold tabular-nums" aria-live="polite">{validLength && !belowMinimum ? formatUSD(quote.total) : '—'}</span>
            </div>
            <div className="mt-4 space-y-2 border-t pt-4">
              <DiscountCodeField id="order-discount" discount={discount} onChange={setDiscount} initialCode={search.discount} disabled={busy} />
              {belowMinimum && <p role="alert" className="text-sm text-destructive">{minimumDiscountMessage}</p>}
            </div>
          </div>
        </aside>
      </div>
    </PortalShell>
  )
}

function Field({
  label,
  id,
  error,
  hint,
  className,
  children,
}: {
  label: string
  id: string
  error?: string
  hint?: string
  className?: string
  children: React.ReactNode
}) {
  return (
    <div className={cn('space-y-2', className)}>
      <Label htmlFor={id}>{label}</Label>
      {children}
      {error ? <p className="text-sm text-destructive">{error}</p> : hint && <p className="text-xs text-muted-foreground">{hint}</p>}
    </div>
  )
}

function Summary({ label, value }: { label: string; value?: string }) {
  return (
    <div>
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="font-medium">{value || '—'}</dd>
    </div>
  )
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between gap-4">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className={cn('font-medium tabular-nums', value === 'Free' && 'text-success')}>{value}</dd>
    </div>
  )
}
