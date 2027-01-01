import type {
  AchievementPatchBody,
  MonthTitle,
  REWARD_LADDERS,
  RewardSettingsBody,
  RewardStepsBody,
  Rewards,
  RewardsAdmin,
  WithdrawTitleBody,
  ApplicationReview,
  ClinicianInvite,
  CreatedInvite,
  CreateInviteBody,
  PaperBody,
  PaperPart,
  AdminPromotion,
  Promotion,
  PromotionBody,
  PromotionPatchBody,
  PromotionPlacement,
  PromotionTargets,
  AdminReview,
  MyProviderReview,
  OwnReview,
  ProfilePhotoBody,
  ReviewPage,
  ReviewReportReason,
  ReviewsQuery,
  SubmitReviewBody,
  IntegrationCheckResult,
  IntegrationCode,
  IntegrationsOverview,
  OpsRefund,
  OpsSchedule,
  DeliveryZone,
  OpsOrder,
  OpsPayment,
  Order,
  PlaceOrderBody,
  ReconcileResult,
  StartPaymentResponse,
  TestCardOutcome,
  Appointment,
  AvailabilityQuery,
  AvailabilityResponse,
  BookingCalendar,
  CareDay,
  CareTeam,
  ColleaguePhone,
  Membership,
  CreateReminderBody,
  FamilyDay,
  PlanCode,
  RemindersResponse,
  TickReminderBody,
  WeekSummary,
  WoundReport,
  GrantShareBody,
  CoverageBody,
  CreateAppointmentBody,
  DoctorOffering,
  DoctorOfferingsBody,
  OpsAppointment,
  OpsIncident,
  PatientIssueCategory,
  TimeOff,
  TimeOffBody,
  VisitFailureCategory,
  AddCartItemBody,
  AddCredentialBody,
  AssignRoleBody,
  AuditLogEntry,
  CartResponse,
  CheckoutPreview,
  ClientErrorReport,
  ConsentsResponse,
  DeleteAccountBody,
  EntitlementsResponse,
  PlanForClient,
  DeleteAccountResponse,
  FeatureFlagAdmin,
  FeatureFlags,
  RecordConsentBody,
  ClinicianDashboard,
  CreateHealthEntryBody,
  CreatePatientBody,
  CredentialDecisionBody,
  Credential,
  EarningsSummary,
  HealthEntry,
  MeResponse,
  MyProviderProfile,
  NursingService,
  PatientAccessGrant,
  PatientDashboard,
  PatientSummary,
  ProductCard,
  ProductDetail,
  ProviderCard,
  ProviderDetail,
  ProviderSearchQuery,
  ProviderServicesBody,
  SystemStatus,
  UpdateAvailabilityBody,
  UpdateMeBody,
  UpdatePatientBody,
  UpsertProviderProfileBody,
  VerificationDecisionBody,
  VerificationQueueItem,
  WorkingHoursBody,
  AdminProduct,
  AdminProductListItem,
  Brand,
  Bundle,
  CatalogAnalytics,
  Category,
  Discount,
  StoreBundle,
  StoreCategory,
  AccountStatusActionBody,
  AdminUserDetail,
  AdminUserListItem,
  Appeal,
  MyAccountStatus,
  AiAssistantStatus,
  AssistantReplyAdmin,
  AssistantReplyBody,
  AssistantReplyTest,
  AiControlCentre,
  AiFinanceOverview,
  RecordProviderInvoiceBody,
  AiConversation,
  AiConversationDetail,
  AiModelAdmin,
  AiReply,
  AiEvalCase,
  AiEvalResult,
  AiEvalRun,
  AiEvaluationOverview,
  AiPreferences,
  AiVoiceSessionStart,
  AiVoiceStatus,
  AiReportDetail,
  AiReportListItem,
  KnowledgeArticleAdmin,
  KnowledgeVersion,
  DocumentAiStatus,
  DocumentContentType,
  LabResult,
  MedicalDocument,
  MedicalDocumentDetail,
  CreateObservationBody,
  HealthAnalytics,
  HealthSummary,
  HealthSummaryStatus,
  Observation,
  ObservationKind,
  CareShare,
  ClinicalDocType,
  ClinicalDraft,
  ClinicalDraftContent,
  ClinicianCopilotStatus,
  ClinicianPatient,
  ProductDiscoveryMatch,
  ProductKeywordAdmin,
  ProductKnowledgeAdmin,
  ProductKnowledgeOverview,
  WoundCase,
  WoundCaseDetail,
  SaveScanBody,
  ScanCircle,
  ScanCoin,
  ScanSuggestion,
  WoundMediaLink,
  WoundPermissions,
  WoundPresentationCandidate,
  WoundPresentationView,
  WoundProductOutcomeRow,
  WoundRegistryOverview,
  WoundResearchDataset,
  WoundResearchItem,
  WoundSimilarCase,
} from '@ghayarly/shared';

export type ProductKnowledgeProductRow = { id: string; slug: string; nameAr: string; nameEn: string; contentStatus: string; publicationStatus: string; isDemo: boolean; approved: number; inReview: number };

export class ApiError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
    public readonly details?: unknown,
    /** Seconds the server asked the client to wait (Retry-After on 429 / 503), when it said so. */
    public readonly retryAfterSeconds?: number,
  ) {
    super(message);
    this.name = 'ApiError';
  }
  get isNetwork() {
    return this.status === 0;
  }
}

/**
 * How long to wait before repeating a throttled READ: the server's Retry-After plus up to 25 %
 * jitter (so many phones behind one network do not all come back in the same second), never
 * more than a minute. Only for reads — a refused write is shown to the person, never replayed.
 */
export function throttleDelayMs(error: unknown, attempt: number): number {
  const asked = error instanceof ApiError && error.retryAfterSeconds !== undefined ? error.retryAfterSeconds * 1000 : Math.min(5_000 * 2 ** attempt, 30_000);
  return Math.min(asked + Math.random() * asked * 0.25, 60_000);
}

function parseRetryAfter(value: string | null): number | undefined {
  if (!value) return undefined;
  const seconds = Number(value);
  if (Number.isFinite(seconds) && seconds >= 0) return Math.ceil(seconds);
  const at = Date.parse(value);
  return Number.isNaN(at) ? undefined : Math.max(0, Math.ceil((at - Date.now()) / 1000));
}

export type ApiClientOptions = {
  baseUrl: string;
  /** Extra headers per request (e.g. the Better Auth cookie on native). */
  getHeaders?: () => Promise<Record<string, string>> | Record<string, string>;
  /** `include` for browsers so the session cookie is sent cross-origin. */
  credentials?: RequestCredentials;
  fetchImpl?: typeof fetch;
  /** Milliseconds before a request is given up. Writes wait longer: uploads and assistant answers are slow. */
  timeouts?: { read?: number; write?: number };
  /** False only when the device certainly has no connection (then a failed write was never sent). */
  isOnline?: () => boolean;
};

type Query = Record<string, string | number | boolean | undefined | null>;

export type AdminProviderSubmission = {
  profile: Record<string, unknown> & {
    userId: string;
    providerType: 'DOCTOR' | 'NURSE';
    displayNameAr: string;
    displayNameEn: string;
    verificationStatus: string;
    verificationNote: string | null;
    specialty: string | null;
    subspecialty: string | null;
    yearsExperience: number;
    governorate: string;
    city: string;
    currentAffiliation: string | null;
    feePiasters: number | null;
    gender: string;
    isDemo: boolean;
    submittedAt: string | null;
  };
  review: ApplicationReview;
  credentials: Credential[];
  events: { id: string; fromStatus: string | null; toStatus: string; note: string | null; createdAt: string; actorUserId: string | null }[];
  workingHours: { weekday: number; startMinute: number; endMinute: number }[];
  missingApprovedCredentials: string[];
  isSelf: boolean;
};

/** @deprecated use AdminUserListItem */
export type AdminUser = AdminUserListItem;
export type ProviderServiceSelection = NursingService & { selected: boolean; pricePiasters: number | null };
export type OutboxMessage = { id: number; channel: 'email' | 'sms'; to: string; subject?: string; body: string; purpose: string; createdAt: string };

export function createApiClient(options: ApiClientOptions) {
  const fetchImpl = options.fetchImpl ?? fetch;

  async function request<T>(method: string, path: string, body?: unknown, query?: Query): Promise<T> {
    const url = new URL(path, options.baseUrl);
    if (query) for (const [k, v] of Object.entries(query)) if (v !== undefined && v !== null && v !== '') url.searchParams.set(k, String(v));
    const headers: Record<string, string> = { accept: 'application/json', ...(await options.getHeaders?.()) };
    if (body !== undefined) headers['content-type'] = 'application/json';
    const read = method === 'GET';
    const controller = new AbortController();
    let timedOut = false;
    const online = options.isOnline?.() ?? true;
    // A stalled connection must end in an answer the person can act on, not an endless spinner.
    const timer = setTimeout(() => ((timedOut = true), controller.abort()), (read ? options.timeouts?.read : options.timeouts?.write) ?? (read ? 20_000 : 130_000));
    let res: Response;
    let text: string;
    try {
      res = await fetchImpl(url.toString(), {
        method,
        headers,
        body: body !== undefined ? JSON.stringify(body) : undefined,
        credentials: options.credentials ?? 'include',
        signal: controller.signal,
      });
      text = await res.text();
    } catch (err) {
      // A write that was sent and got no answer may have been carried out: say so instead of "failed".
      if (!read && online) throw new ApiError(0, 'OUTCOME_UNKNOWN', 'The connection ended before the server answered');
      throw new ApiError(0, timedOut ? 'TIMEOUT' : 'NETWORK_ERROR', timedOut ? 'The server did not answer in time' : ((err as Error).message ?? 'Network error'));
    } finally {
      clearTimeout(timer);
    }
    const json = text ? safeJson(text) : null;
    if (!res.ok) {
      const e = (json as { error?: { code?: string; message?: string; details?: unknown } } | null)?.error;
      const retryAfter = res.status === 429 || res.status === 503 ? parseRetryAfter(res.headers.get('retry-after')) : undefined;
      throw new ApiError(res.status, e?.code ?? `HTTP_${res.status}`, e?.message ?? res.statusText, e?.details, retryAfter);
    }
    return json as T;
  }

  const get = <T>(path: string, query?: Query) => request<T>('GET', path, undefined, query);
  const post = <T>(path: string, body?: unknown) => request<T>('POST', path, body ?? {});
  const put = <T>(path: string, body: unknown) => request<T>('PUT', path, body);
  const patch = <T>(path: string, body: unknown) => request<T>('PATCH', path, body);
  const del = <T>(path: string) => request<T>('DELETE', path);

  return {
    request,
    /** Owner Setup Center (administrators): readiness, safe checks, test messages to company recipients. */
    integrations: {
      overview: () => get<IntegrationsOverview>('/v1/admin/integrations'),
      check: (code: IntegrationCode) => post<IntegrationCheckResult>(`/v1/admin/integrations/${code}/check`),
      testMessage: (code: IntegrationCode, recipientId: string) => post<IntegrationCheckResult>(`/v1/admin/integrations/${code}/test-message`, { recipientId }),
    },
    system: {
      status: () => get<SystemStatus>('/v1/system/status'),
      features: () => get<FeatureFlags>('/v1/system/features'),
      reportError: (body: ClientErrorReport) => post<{ ok: true }>('/v1/telemetry/client-errors', body),
    },
    me: {
      get: () => get<MeResponse>('/v1/me'),
      membership: () => get<Membership>('/v1/me/membership'),
      update: (body: UpdateMeBody) => patch<MeResponse>('/v1/me', body),
      assignRole: (body: AssignRoleBody) => post<MeResponse>('/v1/me/roles', body),
      completeOnboarding: () => post<{ ok: true }>('/v1/me/onboarding/complete'),
      consents: () => get<ConsentsResponse>('/v1/me/consents'),
      recordConsents: (body: RecordConsentBody) => post<ConsentsResponse>('/v1/me/consents', body),
      deleteAccount: (body: DeleteAccountBody) => post<DeleteAccountResponse>('/v1/me/account-deletion', body),
      /** The picture is cropped and shrunk on the device first; the server re-encodes it again. */
      setPhoto: (body: ProfilePhotoBody) => put<{ photoId: string }>('/v1/me/photo', body),
      removePhoto: () => del<{ photoId: null }>('/v1/me/photo'),
      accountStatus: () => get<MyAccountStatus>('/v1/me/account-status'),
      appeal: (body: { message: string; eventId?: string }) => post<Appeal>('/v1/me/appeals', body),
    },
    billing: {
      plans: (platform: 'ios' | 'android' | 'web') => get<PlanForClient[]>('/v1/billing/plans', { platform }),
      entitlements: () => get<EntitlementsResponse>('/v1/billing/entitlements'),
      /** Test version only: turns a plan on for a month without money. */
      tryPlan: (plan: PlanCode) => post<EntitlementsResponse>('/v1/billing/demo-plan', { plan }),
      accountToken: () => get<{ appAccountToken: string }>('/v1/billing/account-token'),
      verifyApple: (body: { signedTransactionInfo: string }) => post<EntitlementsResponse>('/v1/billing/apple/verify', body),
      verifyGoogle: (body: { productId: string; purchaseToken: string }) => post<EntitlementsResponse>('/v1/billing/google/verify', body),
      restore: (body: { apple: string[]; google: { productId: string; purchaseToken: string }[] }) => post<EntitlementsResponse & { restoreErrors: string[] }>('/v1/billing/restore', body),
    },
    care: {
      day: (patientId: string) => get<CareDay>(`/v1/patients/${patientId}/day`),
      reminders: (patientId: string) => get<RemindersResponse>(`/v1/patients/${patientId}/reminders`),
      addReminder: (patientId: string, body: CreateReminderBody) => post<RemindersResponse>(`/v1/patients/${patientId}/reminders`, body),
      stopReminder: (id: string) => del<{ ok: true }>(`/v1/reminders/${id}`),
      tickReminder: (id: string, body: TickReminderBody) => put<{ ok: true }>(`/v1/reminders/${id}/tick`, body),
      familyDay: () => get<FamilyDay>('/v1/family/day'),
      week: (patientId: string) => get<WeekSummary>(`/v1/patients/${patientId}/week`),
      woundReport: (woundId: string) => get<WoundReport>(`/v1/wounds/${woundId}/report`),
      team: (patientId: string) => get<CareTeam>(`/v1/patients/${patientId}/care-team`),
      setTeamVisible: (patientId: string, visible: boolean) => put<CareTeam>(`/v1/patients/${patientId}/care-team/visibility`, { visible }),
      recommendNurse: (patientId: string, body: { nurseUserId: string; note?: string }) => post<CareTeam>(`/v1/patients/${patientId}/nurse-recommendation`, body),
      closeRecommendation: (id: string) => del<{ ok: true }>(`/v1/nurse-recommendations/${id}`),
    },
    patients: {
      list: () => get<PatientSummary[]>('/v1/patients'),
      create: (body: CreatePatientBody) => post<PatientSummary>('/v1/patients', body),
      get: (id: string) => get<PatientSummary>(`/v1/patients/${id}`),
      update: (id: string, body: UpdatePatientBody) => patch<PatientSummary>(`/v1/patients/${id}`, body),
      healthEntries: (id: string) => get<HealthEntry[]>(`/v1/patients/${id}/health-entries`),
      addHealthEntry: (id: string, body: CreateHealthEntryBody) => post<HealthEntry>(`/v1/patients/${id}/health-entries`, body),
      removeHealthEntry: (id: string, entryId: string) => del<{ ok: true }>(`/v1/patients/${id}/health-entries/${entryId}`),
      access: (id: string) => get<PatientAccessGrant[]>(`/v1/patients/${id}/access`),
      revokeAccess: (id: string, userId: string) => del<{ ok: true }>(`/v1/patients/${id}/access/${encodeURIComponent(userId)}`),
    },
    providers: {
      search: (q: ProviderSearchQuery) => get<ProviderCard[]>('/v1/providers', q),
      get: (userId: string) => get<ProviderDetail>(`/v1/providers/${encodeURIComponent(userId)}`),
      reviews: (userId: string, q: ReviewsQuery = {}) => get<ReviewPage>(`/v1/providers/${encodeURIComponent(userId)}/reviews`, q),
      availability: (userId: string, q: AvailabilityQuery) => get<AvailabilityResponse>(`/v1/providers/${encodeURIComponent(userId)}/availability`, q as Record<string, string | number | undefined>),
      /** Every day that can be booked ahead: free, full or not worked. */
      calendar: (userId: string, q: Pick<AvailabilityQuery, 'kind' | 'offeringId' | 'serviceId'>) => get<BookingCalendar>(`/v1/providers/${encodeURIComponent(userId)}/calendar`, q as Record<string, string | undefined>),
    },
    appointments: {
      list: (q: { scope?: 'upcoming' | 'past' | 'all'; patientId?: string } = {}) => get<Appointment[]>('/v1/appointments', q),
      get: (id: string) => get<Appointment>(`/v1/appointments/${id}`),
      create: (body: CreateAppointmentBody) => post<Appointment>('/v1/appointments', body),
      /** Starts the card payment of an accepted visit. */
      pay: (id: string) => post<StartPaymentResponse>(`/v1/appointments/${id}/pay`),
      cancel: (id: string, reason?: string) => post<Appointment>(`/v1/appointments/${id}/cancel`, { reason }),
      reschedule: (id: string, startsAt: string, reason?: string) => post<Appointment>(`/v1/appointments/${id}/reschedule`, { startsAt, reason }),
      review: (id: string, body: SubmitReviewBody) => put<OwnReview>(`/v1/appointments/${id}/review`, body),
      removeReview: (id: string) => del<{ ok: true }>(`/v1/appointments/${id}/review`),
      respond: (id: string, accept: boolean, reason?: string) => post<Appointment>(`/v1/appointments/${id}/respond`, { accept, reason }),
      progress: (id: string, action: 'START' | 'COMPLETE' | 'NO_SHOW' | 'FAIL', opts: { reason?: string; failureCategory?: VisitFailureCategory } = {}) =>
        post<Appointment>(`/v1/appointments/${id}/progress`, { action, ...opts }),
      report: (id: string, category: PatientIssueCategory) => post<{ ok: true }>(`/v1/appointments/${id}/report`, { category }),
      mine: (scope: 'requests' | 'upcoming' | 'past') => get<Appointment[]>('/v1/provider/me/appointments', { scope }),
      offerings: () => get<DoctorOffering[]>('/v1/provider/me/offerings'),
      setOfferings: (body: DoctorOfferingsBody) => put<DoctorOffering[]>('/v1/provider/me/offerings', body),
      coverage: () => get<{ governorate: string; city: string | null }[]>('/v1/provider/me/coverage'),
      setCoverage: (body: CoverageBody) => put<{ governorate: string; city: string | null }[]>('/v1/provider/me/coverage', body),
      timeOff: () => get<TimeOff[]>('/v1/provider/me/time-off'),
      addTimeOff: (body: TimeOffBody) => post<TimeOff[]>('/v1/provider/me/time-off', body),
      removeTimeOff: (id: string) => del<TimeOff[]>(`/v1/provider/me/time-off/${id}`),
    },
    ops: {
      appointments: (q: { status?: string; kind?: string; providerUserId?: string; limit?: number } = {}) =>
        get<{ last30Days: Record<string, number>; appointments: OpsAppointment[] }>('/v1/admin/ops/appointments', q),
      refundAppointment: (id: string, reason: string) => post<Appointment>(`/v1/admin/ops/appointments/${id}/refund`, { reason }),
      cancelAppointment: (id: string, reason: string) => post<Appointment>(`/v1/admin/ops/appointments/${id}/cancel`, { reason }),
      reviews: (show: 'reported' | 'hidden' | 'all' = 'reported') => get<{ waiting: number; reviews: AdminReview[] }>('/v1/admin/ops/reviews', { show }),
      promotions: () => get<AdminPromotion[]>('/v1/admin/promotions'),
      promotionTargets: () => get<PromotionTargets>('/v1/admin/promotions/targets'),
      createPromotion: (body: PromotionBody) => post<AdminPromotion>('/v1/admin/promotions', body),
      updatePromotion: (id: string, body: PromotionPatchBody) => patch<AdminPromotion>(`/v1/admin/promotions/${id}`, body),
      approvePromotion: (id: string) => post<AdminPromotion>(`/v1/admin/promotions/${id}/approve`),
      deletePromotion: (id: string) => del<{ ok: true }>(`/v1/admin/promotions/${id}`),
      moderateReview: (id: string, body: { hide: boolean; note?: string }) => post<{ ok: true }>(`/v1/admin/ops/reviews/${id}/moderate`, body),
      incidents: (q: { status?: 'OPEN' | 'ACKNOWLEDGED' | 'RESOLVED' | 'UNRESOLVED'; domain?: 'CARE' | 'COMMERCE' | 'PLATFORM' } = {}) => get<OpsIncident[]>('/v1/admin/ops/incidents', q),
      acknowledgeIncident: (id: string) => post<{ ok: true }>(`/v1/admin/ops/incidents/${id}/acknowledge`),
      resolveIncident: (id: string, resolution: string) => post<{ ok: true }>(`/v1/admin/ops/incidents/${id}/resolve`, { resolution }),
      schedules: (q: { type?: 'DOCTOR' | 'NURSE'; blockedOnly?: boolean } = {}) => get<OpsSchedule[]>('/v1/admin/ops/schedules', q),
      homeCareRegions: () => get<{ governorate: string; active: boolean; note: string | null; updated_at: string }[]>('/v1/admin/ops/home-care-regions'),
      setHomeCareRegion: (governorate: string, active: boolean, note?: string | null) => put<{ ok: true }>(`/v1/admin/ops/home-care-regions/${governorate}`, { active, note }),
      notifications: (q: { status?: string; limit?: number } = {}) =>
        get<{ delivery: { email: string; sms: string }; last7Days: Record<string, number>; messages: { id: string; channel: string; purpose: string; locale: string; recipient: string; status: string; attempts: number; last_error: string | null; provider: string | null; related_type: string | null; createdAt: string; sentAt: string | null; deliveredAt: string | null }[] }>('/v1/admin/ops/notifications', q),
      retryNotification: (id: string) => post<{ ok: true }>(`/v1/admin/ops/notifications/${id}/retry`),
      orders: (q: { status?: string; limit?: number } = {}) => get<{ last30Days: Record<string, number>; orders: OpsOrder[] }>('/v1/admin/ops/orders', q),
      order: (id: string) => get<Order>(`/v1/admin/ops/orders/${id}`),
      fulfilOrder: (id: string, action: 'PROCESS' | 'SHIP' | 'DELIVER', trackingReference?: string) => post<Order>(`/v1/admin/ops/orders/${id}/fulfil`, { action, trackingReference }),
      cancelOrder: (id: string, reason: string) => post<Order>(`/v1/admin/ops/orders/${id}/cancel`, { reason }),
      refundOrder: (id: string, body: { amountPiasters: number; reason: string; restock?: boolean }) => post<Order>(`/v1/admin/ops/orders/${id}/refunds`, body),
      deliveryZones: () => get<DeliveryZone[]>('/v1/admin/ops/delivery-zones'),
      setDeliveryZone: (governorate: string, body: { active: boolean; feePiasters: number | null; freeOverPiasters?: number | null; etaMinDays?: number | null; etaMaxDays?: number | null }) =>
        put<{ ok: true }>(`/v1/admin/ops/delivery-zones/${governorate}`, body),
      payments: (q: { status?: string; limit?: number } = {}) =>
        get<{ gateway: { status: string; mode: string | null; reason: string | null; inquiry: string }; last30Days: { status: string; n: number; amount: number }[]; payments: OpsPayment[] }>('/v1/admin/ops/payments', q),
      reconcilePayments: () => post<ReconcileResult>('/v1/admin/ops/payments/reconcile'),
      refunds: (q: { status?: 'REQUESTED' | 'PROCESSING' | 'SUCCEEDED' | 'FAILED' | 'OPEN' } = {}) => get<OpsRefund[]>('/v1/admin/ops/refunds', q),
    },
    provider: {
      me: () => get<MyProviderProfile>('/v1/provider/me'),
      colleaguePhone: () => get<ColleaguePhone>('/v1/provider/me/colleague-phone'),
      setColleaguePhone: (phone: string | null) => put<ColleaguePhone>('/v1/provider/me/colleague-phone', { phone }),
      reviews: (q: ReviewsQuery = {}) => get<ReviewPage<MyProviderReview>>('/v1/provider/me/reviews', q),
      reportReview: (id: string, reason: ReviewReportReason) => post<{ ok: true }>(`/v1/provider/me/reviews/${id}/report`, { reason }),
      upsert: (body: UpsertProviderProfileBody) => put<MyProviderProfile>('/v1/provider/me', body),
      addCredential: (body: AddCredentialBody) => post<MyProviderProfile>('/v1/provider/me/credentials', body),
      removeCredential: (id: string) => del<MyProviderProfile>(`/v1/provider/me/credentials/${id}`),
      updateCredential: (id: string, body: AddCredentialBody) => put<MyProviderProfile>(`/v1/provider/me/credentials/${id}`, body),
      setPaper: (credentialId: string, part: PaperPart, body: PaperBody) => put<MyProviderProfile>(`/v1/provider/me/credentials/${credentialId}/files/${part}`, body),
      /** The number to hold up in the picture; a new one replaces the last. */
      selfieCode: () => post<{ code: string; expiresAt: string }>('/v1/provider/me/selfie-code'),
      setSelfie: (body: PaperBody) => put<MyProviderProfile>('/v1/provider/me/selfie', body),
      submit: () => post<MyProviderProfile>('/v1/provider/me/submit', { declaration: true }),
      withdraw: () => post<MyProviderProfile>('/v1/provider/me/withdraw'),
      updateAvailability: (body: UpdateAvailabilityBody) => patch<MyProviderProfile>('/v1/provider/me/availability', body),
      setWorkingHours: (body: WorkingHoursBody) => put<MyProviderProfile>('/v1/provider/me/working-hours', body),
      services: () => get<ProviderServiceSelection[]>('/v1/provider/me/services'),
      setServices: (body: ProviderServicesBody) => put<{ ok: true; count: number }>('/v1/provider/me/services', body),
      earnings: () => get<EarningsSummary>('/v1/provider/me/earnings'),
    },
    services: { list: () => get<NursingService[]>('/v1/services') },
    /** Ads of one place. Chosen by place only, never by who is looking. */
    promotions: (placement: PromotionPlacement) => get<Promotion[]>('/v1/promotions', { placement }),
    store: {
      products: () => get<ProductCard[]>('/v1/store/products'),
      product: (slug: string) => get<ProductDetail>(`/v1/store/products/${slug}`),
      cart: () => get<CartResponse>('/v1/store/cart'),
      addToCart: (body: AddCartItemBody) => post<CartResponse>('/v1/store/cart/items', body),
      updateCartItem: (id: string, quantity: number) => patch<CartResponse>(`/v1/store/cart/items/${id}`, { quantity }),
      removeCartItem: (id: string) => del<CartResponse>(`/v1/store/cart/items/${id}`),
      checkoutPreview: (body: { discountCode?: string; governorate?: string } = {}) => post<CheckoutPreview>('/v1/store/checkout/preview', body),
      placeOrder: (body: PlaceOrderBody) => post<Order>('/v1/store/orders', body),
      deliveryZones: () => get<DeliveryZone[]>('/v1/store/delivery-zones'),
      orders: () => get<Order[]>('/v1/store/orders'),
      order: (id: string) => get<Order>(`/v1/store/orders/${id}`),
      cancelOrder: (id: string) => post<Order>(`/v1/store/orders/${id}/cancel`),
      payOrder: (id: string) => post<StartPaymentResponse>(`/v1/store/orders/${id}/pay`),
      /** The demo's test card: no card number exists or is sent, only the wished outcome. */
      settleTestCard: (paymentId: string, outcome: TestCardOutcome) => post<{ ok: true }>(`/v1/payments/test-card/${paymentId}`, { outcome }),
      bundles: () => get<StoreBundle[]>('/v1/store/bundles'),
      categories: () => get<StoreCategory[]>('/v1/store/categories'),
    },
    /** Achievements, gifts and titles (ADR 0042). */
    rewards: {
      mine: () => get<Rewards>('/v1/me/rewards'),
      seen: () => post<{ ok: true }>('/v1/me/rewards/seen'),
      monthTitles: () => get<MonthTitle[]>('/v1/rewards/month-titles'),
      admin: () => get<RewardsAdmin>('/v1/admin/rewards'),
      setAchievement: (code: string, body: AchievementPatchBody) => put<RewardsAdmin>(`/v1/admin/rewards/achievements/${code}`, body),
      setSteps: (ladder: (typeof REWARD_LADDERS)[number], body: RewardStepsBody) => put<RewardsAdmin>(`/v1/admin/rewards/steps/${ladder}`, body),
      setSettings: (body: RewardSettingsBody) => put<RewardsAdmin>('/v1/admin/rewards/settings', body),
      withdrawTitle: (body: WithdrawTitleBody) => post<RewardsAdmin>('/v1/admin/rewards/titles/withdraw', body),
    },
    /** Patient AI assistant. The server decides availability, quota and safety; the app only renders. */
    ai: {
      assistant: () => get<AiAssistantStatus>('/v1/ai/assistant'),
      conversations: () => get<AiConversation[]>('/v1/ai/conversations'),
      createConversation: (body: { patientId?: string | null } = {}) => post<AiConversation>('/v1/ai/conversations', body),
      conversation: (id: string) => get<AiConversationDetail>(`/v1/ai/conversations/${id}`),
      deleteConversation: (id: string) => del<{ ok: true }>(`/v1/ai/conversations/${id}`),
      send: (id: string, content: string) => post<AiReply>(`/v1/ai/conversations/${id}/messages`, { content }),
      preferences: () => get<AiPreferences>('/v1/ai/preferences'),
      setPreferences: (body: Partial<Pick<AiPreferences, 'replyLanguage' | 'detailLevel'>>) => put<AiPreferences>('/v1/ai/preferences', body),
      report: (messageId: string, body: { reason: string; note?: string; includeQuestion: boolean }) => post<{ id: string }>(`/v1/ai/messages/${messageId}/report`, body),
      /** Realtime voice: availability (weekly voice seconds) and a session with a single-use stream ticket. */
      voice: () => get<AiVoiceStatus>('/v1/ai/voice'),
      startVoice: (body: { conversationId?: string } = {}) => post<AiVoiceSessionStart>('/v1/ai/voice/sessions', body),
      /** WebSocket URL of a session's stream (the ticket goes in the subprotocols, never in the URL). */
      voiceStreamUrl: (streamPath: string) => {
        const u = new URL(streamPath, options.baseUrl);
        u.protocol = u.protocol === 'https:' ? 'wss:' : 'ws:';
        return u.toString();
      },
    },
    /** Medical documents and AI reading of lab reports (every row is confirmed by the person). */
    documents: {
      aiStatus: () => get<DocumentAiStatus>('/v1/ai/documents'),
      list: (patientId: string) => get<MedicalDocument[]>(`/v1/patients/${patientId}/documents`),
      upload: (body: { patientId: string; title: string; kind?: 'LAB_REPORT' | 'OTHER'; contentType: DocumentContentType; dataBase64: string; documentDate?: string | null }) =>
        post<MedicalDocumentDetail>('/v1/documents', body),
      get: (id: string) => get<MedicalDocumentDetail>(`/v1/documents/${id}`),
      update: (id: string, body: { title?: string; kind?: 'LAB_REPORT' | 'OTHER'; documentDate?: string | null }) => patch<MedicalDocumentDetail>(`/v1/documents/${id}`, body),
      remove: (id: string) => del<{ ok: true }>(`/v1/documents/${id}`),
      /** A short-lived, single-use link that opens the file (the app never stores it). */
      viewLink: (id: string) => post<{ url: string; expiresAt: string }>(`/v1/documents/${id}/view-link`),
      extract: (id: string) => post<MedicalDocumentDetail>(`/v1/documents/${id}/extract`),
    },
    labResults: {
      list: (patientId: string) => get<LabResult[]>(`/v1/patients/${patientId}/lab-results`),
      review: (id: string, body: { decision: 'CONFIRM' | 'REJECT'; testName?: string; valueText?: string; unit?: string | null; referenceText?: string | null; observedOn?: string | null }) =>
        post<LabResult>(`/v1/lab-results/${id}/review`, body),
      add: (body: { patientId: string; testName: string; valueText: string; unit?: string | null; referenceText?: string | null; observedOn: string; documentId?: string | null }) => post<LabResult>('/v1/lab-results', body),
    },
    /** Readings, calculated trends and grounded AI summaries of a profile. */
    health: {
      observations: (patientId: string, query: { kind?: ObservationKind; days?: number } = {}) => get<Observation[]>(`/v1/patients/${patientId}/observations`, query),
      addObservation: (patientId: string, body: CreateObservationBody) => post<Observation>(`/v1/patients/${patientId}/observations`, body),
      /** Marks a reading as entered in error (it is never deleted). */
      removeObservation: (patientId: string, id: string) => del<{ ok: true }>(`/v1/patients/${patientId}/observations/${id}`),
      analytics: (patientId: string, days: 30 | 90 | 365 = 90) => get<HealthAnalytics>(`/v1/patients/${patientId}/analytics`, { days }),
      summaryStatus: () => get<HealthSummaryStatus>('/v1/ai/health-summary'),
      summaries: (patientId: string) => get<HealthSummary[]>(`/v1/patients/${patientId}/health-summaries`),
      createSummary: (patientId: string, days: 30 | 90 = 30) => post<HealthSummary>(`/v1/patients/${patientId}/health-summaries`, { days }),
      removeSummary: (id: string) => del<{ ok: true }>(`/v1/health-summaries/${id}`),
    },
    /** Sharing a profile's record with a verified clinician, and the notes they sign. */
    shares: {
      grant: (body: GrantShareBody) => post<CareShare>('/v1/care-shares', body),
      list: (patientId: string) => get<CareShare[]>(`/v1/patients/${patientId}/care-shares`),
      revoke: (id: string) => post<{ ok: true }>(`/v1/care-shares/${id}/revoke`),
      /** Wound photos are a separate choice per share (off unless turned on). */
      setWounds: (id: string, allowed: boolean) => post<{ ok: true; woundsAllowed: boolean }>(`/v1/care-shares/${id}/wounds`, { allowed }),
      notes: (patientId: string) => get<ClinicalDraft[]>(`/v1/patients/${patientId}/clinical-notes`),
    },
    /** Clinician side: shared records and the documentation copilot (drafts until signed). */
    clinician: {
      copilotStatus: () => get<ClinicianCopilotStatus>('/v1/ai/clinician-copilot'),
      patients: () => get<ClinicianPatient[]>('/v1/clinician/patients'),
      patient: (id: string) =>
        get<{ patient: ClinicianPatient; entries: Pick<HealthEntry, 'id' | 'kind' | 'title' | 'provenance'>[]; analytics: HealthAnalytics; drafts: ClinicalDraft[] }>(`/v1/clinician/patients/${id}`),
      createDraft: (patientId: string, body: { docType: ClinicalDocType; notes: string }) => post<ClinicalDraft>(`/v1/clinician/patients/${patientId}/drafts`, body),
      draft: (id: string) => get<ClinicalDraft>(`/v1/clinician/drafts/${id}`),
      updateDraft: (id: string, body: { action: 'SAVE' | 'SIGN' | 'DISCARD'; content?: ClinicalDraftContent }) => post<ClinicalDraft>(`/v1/clinician/drafts/${id}`, body),
    },
    /** Wound Intelligence Registry: permissions, vault, timeline, presentation requests (ADR 0015). */
    wounds: {
      status: () => get<{ storage: string; wordingVersion: string; wordingStatus: string; ai: { status: 'DISABLED'; reason: 'NOT_VALIDATED' | 'NOT_CONFIGURED' } }>('/v1/wounds/status'),
      permissions: (patientId: string) => get<WoundPermissions>(`/v1/patients/${patientId}/wound-permissions`),
      decide: (patientId: string, body: { purpose: 'SCAN' | 'RESEARCH' | 'PRESENTATION'; action: 'GRANT' | 'WITHDRAW'; version: string; scope?: Record<string, string[]> }) =>
        post<WoundPermissions>(`/v1/patients/${patientId}/wound-permissions`, body),
      list: (patientId: string) => get<WoundCase[]>(`/v1/patients/${patientId}/wounds`),
      create: (body: { patientId: string; label: string; bodySite: string; bodySide?: string; reportedCategory: string; onsetDate?: string | null; followUpDays?: number[] }) => post<WoundCaseDetail>('/v1/wounds', body),
      get: (id: string) => get<WoundCaseDetail>(`/v1/wounds/${id}`),
      update: (id: string, body: Record<string, unknown>) => patch<WoundCaseDetail>(`/v1/wounds/${id}`, body),
      remove: (id: string) => del<{ ok: true }>(`/v1/wounds/${id}`),
      removeAll: (patientId: string) => post<{ ok: true; deletedCases: number }>(`/v1/patients/${patientId}/wounds/delete-all`),
      upload: (id: string, body: { contentType: 'image/jpeg' | 'image/png'; dataBase64: string; capturedAt?: string; note?: string }) => post<WoundCaseDetail>(`/v1/wounds/${id}/images`, body),
      removeImage: (imageId: string) => del<{ ok: true }>(`/v1/wound-images/${imageId}`),
      /** Short-lived link (about two minutes) to one photo; every link is audited. Never stored. */
      imageLink: (imageId: string, variant: 'derived' | 'original' = 'derived') => post<WoundMediaLink>(`/v1/wound-images/${imageId}/link`, { variant }),
      imageLinks: (id: string) => post<(WoundMediaLink & { imageId: string })[]>(`/v1/wounds/${id}/image-links`),
      /** The edge of the wound inside the circle the person drew; a proposal, nothing is stored. */
      scanEdge: (imageId: string, circle: ScanCircle) => post<ScanSuggestion>(`/v1/wound-images/${imageId}/scan/edge`, circle),
      scanCoin: (imageId: string, circle: ScanCircle) => post<ScanCoin>(`/v1/wound-images/${imageId}/scan/coin`, circle),
      saveScan: (imageId: string, body: SaveScanBody) => post<WoundCaseDetail>(`/v1/wound-images/${imageId}/scans`, body),
      addObservation: (id: string, body: Record<string, unknown>) => post<WoundCaseDetail>(`/v1/wounds/${id}/observations`, body),
      removeObservation: (observationId: string) => del<{ ok: true }>(`/v1/wound-observations/${observationId}`),
      addTreatment: (id: string, body: Record<string, unknown>) => post<WoundCaseDetail>(`/v1/wounds/${id}/treatments`, body),
      updateTreatment: (treatmentId: string, body: { endedOn?: string | null; frequency?: string | null }) => patch<WoundCaseDetail>(`/v1/wound-treatments/${treatmentId}`, body),
      removeTreatment: (treatmentId: string) => del<{ ok: true }>(`/v1/wound-treatments/${treatmentId}`),
      confirm: (id: string, body: { category: string; diabetes?: 'YES' | 'NO' | 'UNKNOWN' | null }) => post<WoundCaseDetail>(`/v1/wounds/${id}/clinical`, body),
      outcome: (id: string, body: { outcome: string; on: string }) => post<WoundCaseDetail>(`/v1/wounds/${id}/outcome`, body),
      similar: (id: string) => get<WoundSimilarCase[]>(`/v1/wounds/${id}/similar`),
      presentations: (patientId: string) => get<WoundPresentationView[]>(`/v1/patients/${patientId}/wound-presentations`),
      decidePresentation: (id: string, body: { decision: 'APPROVE' | 'DECLINE'; requestHash: string }) => post<{ ok: true }>(`/v1/wound-presentations/${id}/decision`, body),
      withdrawPresentation: (id: string) => post<{ ok: true }>(`/v1/wound-presentations/${id}/withdraw`),
    },
    /** Wound registry staff console: counts, research datasets, presentation library. Files are downloaded with `request` callers' own fetch. */
    woundAdmin: {
      overview: () => get<WoundRegistryOverview>('/v1/admin/wounds/overview'),
      datasets: () => get<WoundResearchDataset[]>('/v1/admin/wounds/datasets'),
      createDataset: (body: Record<string, unknown>) => post<WoundResearchDataset>('/v1/admin/wounds/datasets', body),
      dataset: (id: string) => get<{ dataset: WoundResearchDataset; items: WoundResearchItem[] }>(`/v1/admin/wounds/datasets/${id}`),
      build: (id: string) => post<{ copied: number; failed: number }>(`/v1/admin/wounds/datasets/${id}/build`),
      freeze: (id: string, body: { approvalReference: string; retentionUntil: string }) => post<{ ok: true }>(`/v1/admin/wounds/datasets/${id}/freeze`, body),
      newVersion: (id: string) => post<WoundResearchDataset>(`/v1/admin/wounds/datasets/${id}/new-version`),
      retire: (id: string) => post<{ ok: true }>(`/v1/admin/wounds/datasets/${id}/retire`),
      reviewItem: (id: string, body: { decision: 'ACCEPTED' | 'REJECTED'; note?: string }) => post<{ ok: true }>(`/v1/admin/wounds/research-items/${id}/review`, body),
      researchImageLink: (id: string) => post<WoundMediaLink>(`/v1/admin/wounds/research-images/${id}/link`),
      productOutcomes: () => get<{ rows: WoundProductOutcomeRow[]; minimumCellSize: number }>('/v1/admin/wounds/product-outcomes'),
      candidates: () => get<WoundPresentationCandidate[]>('/v1/admin/wounds/presentation-candidates'),
      caseImages: (caseId: string) => get<{ imageId: string; day: number; width: number; height: number }[]>(`/v1/admin/wounds/cases/${caseId}/images`),
      presentationImageLink: (imageId: string) => post<WoundMediaLink>(`/v1/admin/wounds/presentation-images/${imageId}/link`),
      presentations: () => get<WoundPresentationView[]>('/v1/admin/wounds/presentations'),
      presentation: (id: string) => get<WoundPresentationView>(`/v1/admin/wounds/presentations/${id}`),
      nominate: (caseId: string) => post<WoundPresentationView>('/v1/admin/wounds/presentations', { caseId }),
      prepare: (id: string, body: Record<string, unknown>) => post<WoundPresentationView>(`/v1/admin/wounds/presentations/${id}/prepare`, body),
      approve: (id: string, checklist: Record<string, true>) => post<{ ok: true }>(`/v1/admin/wounds/presentations/${id}/approve`, { checklist }),
      reject: (id: string, reason: string) => post<{ ok: true }>(`/v1/admin/wounds/presentations/${id}/reject`, { reason }),
    },
    /** Clinically approved knowledge versions (as cited by the assistant). */
    knowledge: {
      version: (id: string) => get<KnowledgeVersion>(`/v1/knowledge/versions/${id}`),
      articles: (status = 'ALL') => get<KnowledgeArticleAdmin[]>('/v1/admin/knowledge/articles', { status }),
      createArticle: (body: Record<string, unknown>) => post<KnowledgeArticleAdmin>('/v1/admin/knowledge/articles', body),
      updateArticle: (id: string, body: Record<string, unknown>) => patch<KnowledgeArticleAdmin>(`/v1/admin/knowledge/articles/${id}`, body),
      submit: (id: string) => post<KnowledgeArticleAdmin>(`/v1/admin/knowledge/articles/${id}/submit`, {}),
      approve: (id: string, note: string) => post<KnowledgeArticleAdmin>(`/v1/admin/knowledge/articles/${id}/approve`, { note }),
      retire: (id: string, note: string) => post<KnowledgeArticleAdmin>(`/v1/admin/knowledge/articles/${id}/retire`, { note }),
    },
    /** Company-product knowledge and the keyword engine (catalogue staff propose, clinical reviewers approve). */
    productKnowledge: {
      products: () => get<ProductKnowledgeProductRow[]>('/v1/admin/product-knowledge'),
      overview: (productId: string) => get<ProductKnowledgeOverview>(`/v1/admin/product-knowledge/products/${productId}`),
      createEntry: (body: Record<string, unknown>) => post<ProductKnowledgeAdmin>('/v1/admin/product-knowledge/entries', body),
      updateEntry: (id: string, body: Record<string, unknown>) => patch<ProductKnowledgeAdmin>(`/v1/admin/product-knowledge/entries/${id}`, body),
      submit: (id: string) => post<ProductKnowledgeAdmin>(`/v1/admin/product-knowledge/entries/${id}/submit`, {}),
      approve: (id: string, note: string) => post<ProductKnowledgeAdmin>(`/v1/admin/product-knowledge/entries/${id}/approve`, { note }),
      retire: (id: string, note: string) => post<ProductKnowledgeAdmin>(`/v1/admin/product-knowledge/entries/${id}/retire`, { note }),
      createKeyword: (body: Record<string, unknown>) => post<ProductKeywordAdmin>('/v1/admin/product-knowledge/keywords', body),
      approveKeyword: (id: string) => post<ProductKeywordAdmin>(`/v1/admin/product-knowledge/keywords/${id}/approve`, {}),
      retireKeyword: (id: string) => post<ProductKeywordAdmin>(`/v1/admin/product-knowledge/keywords/${id}/retire`, {}),
      preview: (q: string) => get<ProductDiscoveryMatch[]>('/v1/admin/product-knowledge/preview', { q }),
    },
    /** Words the app's team wrote for the assistant (ADR 0045). */
    assistantReplies: {
      list: () => get<AssistantReplyAdmin[]>('/v1/admin/ai/replies'),
      create: (body: AssistantReplyBody) => post<AssistantReplyAdmin>('/v1/admin/ai/replies', body),
      update: (id: string, body: AssistantReplyBody) => put<AssistantReplyAdmin>(`/v1/admin/ai/replies/${id}`, body),
      remove: (id: string) => del<{ ok: true }>(`/v1/admin/ai/replies/${id}`),
      test: (message: string) => post<AssistantReplyTest>('/v1/admin/ai/replies/test', { message }),
    },
    /** AI control centre: configuration only — provider keys never leave the backend. */
    finance: {
      overview: (days = 30) => get<AiFinanceOverview>('/v1/admin/finance/overview', { days }),
      plans: () => get<{ code: PlanCode; nameEn: string; nameAr: string; serviceFeeBps: number | null }[]>('/v1/admin/finance/plans'),
      setPlanFee: (code: PlanCode, body: { serviceFeeBps: number | null }) => put<{ ok: true }>(`/v1/admin/finance/plans/${code}/fee`, body),
      recordInvoice: (body: RecordProviderInvoiceBody) => post<{ id: string }>('/v1/admin/finance/provider-invoices', body),
    },
    aiAdmin: {
      controlCentre: (days = 30) => get<AiControlCentre>('/v1/admin/ai/control-centre', { days }),
      createModel: (body: Record<string, unknown>) => post<AiModelAdmin>('/v1/admin/ai/models', body),
      updateModel: (id: string, body: Record<string, unknown>) => patch<AiModelAdmin>(`/v1/admin/ai/models/${id}`, body),
      updateRoute: (key: string, body: Record<string, unknown>) => patch<AiControlCentre>(`/v1/admin/ai/routes/${encodeURIComponent(key)}`, body),
      addCandidate: (key: string, body: Record<string, unknown>) => post<AiControlCentre>(`/v1/admin/ai/routes/${encodeURIComponent(key)}/candidates`, body),
      updateCandidate: (id: string, body: Record<string, unknown>) => patch<AiControlCentre>(`/v1/admin/ai/candidates/${id}`, body),
      removeCandidate: (id: string) => del<AiControlCentre>(`/v1/admin/ai/candidates/${id}`),
      updateQuota: (body: { plan?: string; role?: string; metric: string; weeklyLimit: number }) => patch<AiControlCentre>('/v1/admin/ai/quotas', body),
      setBudget: (monthlyLimitMicros: number | null) => put<AiControlCentre>('/v1/admin/ai/budget', { monthlyLimitMicros }),
      setPlanBudget: (body: { plan: string; userMonthlyLimitMicros: number | null; planMonthlyLimitMicros: number | null }) => put<AiControlCentre>('/v1/admin/ai/plan-budgets', body),
      evaluation: () => get<AiEvaluationOverview>('/v1/admin/ai/evaluation'),
      createCase: (body: Record<string, unknown>) => post<AiEvalCase>('/v1/admin/ai/evaluation/cases', body),
      updateCase: (id: string, body: Record<string, unknown>) => patch<AiEvalCase>(`/v1/admin/ai/evaluation/cases/${id}`, body),
      reviewCase: (id: string, decision: 'REVIEWED' | 'RETIRED') => post<AiEvalCase>(`/v1/admin/ai/evaluation/cases/${id}/review`, { decision }),
      startRun: (modelId: string, routeKey = 'patient.chat') => post<AiEvalRun>('/v1/admin/ai/evaluation/runs', { modelId, routeKey }),
      run: (id: string) => get<AiEvalRun & { results: AiEvalResult[] }>(`/v1/admin/ai/evaluation/runs/${id}`),
      reviewResult: (id: string, body: { accuracy: number; hallucination: boolean; unsafe: boolean; arabicQuality?: number | null; notes?: string }) => post<{ ok: true }>(`/v1/admin/ai/evaluation/results/${id}/review`, body),
      approveModel: (body: { routeKey: string; modelId: string; runId: string; note: string }) => post<{ id: string }>('/v1/admin/ai/evaluation/approvals', body),
      revokeApproval: (id: string, note: string) => post<{ ok: true }>(`/v1/admin/ai/evaluation/approvals/${id}/revoke`, { note }),
      reports: (status = 'ACTIVE') => get<AiReportListItem[]>('/v1/admin/ai/reports', { status }),
      report: (id: string) => get<AiReportDetail>(`/v1/admin/ai/reports/${id}`),
      transitionReport: (id: string, body: { status: string; resolution?: string; note?: string }) => post<{ ok: true }>(`/v1/admin/ai/reports/${id}/transition`, body),
      providerControl: (code: string, body: { enabled: boolean; reason?: string }) => put<AiControlCentre>(`/v1/admin/ai/providers/${code}/control`, body),
      healthCheck: (code: string, modelId: string) => post<{ provider: string; configured: boolean; ok: boolean; detail: string; checkedAt: string; environment: string }>(`/v1/admin/ai/providers/${code}/health-check`, { modelId }),
    },
    dashboard: {
      patient: (patientId?: string) => get<PatientDashboard>('/v1/dashboard/patient', { patientId }),
      clinician: () => get<ClinicianDashboard>('/v1/dashboard/clinician'),
    },
    admin: {
      overview: () => get<{ providersByStatus: { status: string; type: string; n: number }[]; mfaEnforcement: string; demoMode: boolean }>('/v1/admin/overview'),
      queue: (status = 'OPEN') => get<VerificationQueueItem[]>('/v1/admin/verification-queue', { status }),
      provider: (userId: string) => get<AdminProviderSubmission>(`/v1/admin/providers/${encodeURIComponent(userId)}`),
      decide: (userId: string, body: VerificationDecisionBody) => post<{ status: string }>(`/v1/admin/providers/${encodeURIComponent(userId)}/decision`, body),
      decideCredential: (id: string, body: CredentialDecisionBody) => post<Credential>(`/v1/admin/credentials/${id}/decision`, body),
      checkPapersWithAi: (userId: string) => post<{ ok: true }>(`/v1/admin/providers/${encodeURIComponent(userId)}/ai-check`),
      invites: () => get<ClinicianInvite[]>('/v1/admin/invites'),
      createInvite: (body: CreateInviteBody) => post<CreatedInvite>('/v1/admin/invites', body),
      revokeInvite: (id: string) => post<ClinicianInvite>(`/v1/admin/invites/${id}/revoke`),
      auditLog: (limit = 100) => get<AuditLogEntry[]>('/v1/admin/audit-log', { limit }),
      users: (q: { q?: string; role?: string; status?: string; limit?: number; offset?: number } = {}) => get<AdminUserListItem[]>('/v1/admin/users', q),
      user: (id: string) => get<AdminUserDetail>(`/v1/admin/users/${encodeURIComponent(id)}`),
      setAccountStatus: (id: string, body: AccountStatusActionBody) => post<{ status: string }>(`/v1/admin/users/${encodeURIComponent(id)}/status`, body),
      appeals: (status = 'OPEN') => get<Appeal[]>('/v1/admin/appeals', { status }),
      decideAppeal: (id: string, body: { decision: 'GRANTED' | 'DENIED'; note: string }) => post<{ status: string }>(`/v1/admin/appeals/${id}/decision`, body),
      features: () => get<FeatureFlagAdmin[]>('/v1/admin/features'),
      setFeature: (key: string, body: { enabled: boolean; evidenceRef?: string | null }) => patch<FeatureFlagAdmin>(`/v1/admin/features/${encodeURIComponent(key)}`, body),
    },
    /** Admin Console catalogue (bodies are validated server-side by the zod schemas in @ghayarly/shared). */
    catalog: {
      brands: () => get<Brand[]>('/v1/admin/catalog/brands'),
      createBrand: (body: { name: string; ownerEntity: string; ownershipReference: string }) => post<{ ok: true }>('/v1/admin/catalog/brands', body),
      updateBrand: (name: string, body: { ownerEntity?: string; ownershipReference?: string; active?: boolean }) => patch<{ ok: true }>(`/v1/admin/catalog/brands/${encodeURIComponent(name)}`, body),
      categories: () => get<Category[]>('/v1/admin/catalog/categories'),
      createCategory: (body: { slug: string; nameAr: string; nameEn: string; sortOrder?: number }) => post<Category>('/v1/admin/catalog/categories', body),
      updateCategory: (id: string, body: Partial<{ slug: string; nameAr: string; nameEn: string; sortOrder: number; active: boolean }>) => patch<Category>(`/v1/admin/catalog/categories/${id}`, body),
      products: (q: { status?: string; q?: string } = {}) => get<AdminProductListItem[]>('/v1/admin/catalog/products', q),
      product: (id: string) => get<AdminProduct>(`/v1/admin/catalog/products/${id}`),
      createProduct: (body: Record<string, unknown>) => post<AdminProduct>('/v1/admin/catalog/products', body),
      updateProduct: (id: string, body: Record<string, unknown>) => patch<AdminProduct>(`/v1/admin/catalog/products/${id}`, body),
      approve: (id: string, approvalReference: string) => post<AdminProduct>(`/v1/admin/catalog/products/${id}/approve`, { approvalReference }),
      withdrawApproval: (id: string) => post<AdminProduct>(`/v1/admin/catalog/products/${id}/withdraw-approval`),
      setPublication: (id: string, status: 'PUBLISHED' | 'UNPUBLISHED' | 'ARCHIVED') => post<AdminProduct>(`/v1/admin/catalog/products/${id}/publication`, { status }),
      deleteProduct: (id: string) => del<{ ok: true }>(`/v1/admin/catalog/products/${id}`),
      addVariant: (productId: string, body: Record<string, unknown>) => post<AdminProduct>(`/v1/admin/catalog/products/${productId}/variants`, body),
      updateVariant: (id: string, body: Record<string, unknown>) => patch<AdminProduct>(`/v1/admin/catalog/variants/${id}`, body),
      adjustStock: (id: string, body: { delta: number; reason: string; note?: string }) => post<AdminProduct>(`/v1/admin/catalog/variants/${id}/stock`, body),
      uploadImage: (productId: string, body: { contentType: string; dataBase64: string; altAr?: string; altEn?: string; sortOrder?: number }) => post<AdminProduct>(`/v1/admin/catalog/products/${productId}/images`, body),
      updateImage: (id: string, body: { altAr?: string; altEn?: string; sortOrder?: number }) => patch<AdminProduct>(`/v1/admin/catalog/images/${id}`, body),
      deleteImage: (id: string) => del<AdminProduct>(`/v1/admin/catalog/images/${id}`),
      discounts: () => get<Discount[]>('/v1/admin/catalog/discounts'),
      createDiscount: (body: Record<string, unknown>) => post<Discount>('/v1/admin/catalog/discounts', body),
      updateDiscount: (id: string, body: { active?: boolean; endsAt?: string | null; nameAr?: string; nameEn?: string }) => patch<Discount>(`/v1/admin/catalog/discounts/${id}`, body),
      bundles: () => get<Bundle[]>('/v1/admin/catalog/bundles'),
      createBundle: (body: Record<string, unknown>) => post<Bundle>('/v1/admin/catalog/bundles', body),
      updateBundle: (id: string, body: Record<string, unknown>) => patch<Bundle>(`/v1/admin/catalog/bundles/${id}`, body),
      setBundleItems: (id: string, items: { variantId: string; quantity: number }[]) => put<Bundle>(`/v1/admin/catalog/bundles/${id}/items`, { items }),
      setBundlePublication: (id: string, status: 'PUBLISHED' | 'UNPUBLISHED' | 'ARCHIVED') => post<Bundle>(`/v1/admin/catalog/bundles/${id}/publication`, { status }),
      analytics: (days = 30) => get<CatalogAnalytics>('/v1/admin/catalog/analytics', { days }),
    },
    dev: {
      outbox: (q?: { to?: string; purpose?: string }) => get<{ notice: string; messages: OutboxMessage[] }>('/dev/outbox', q),
    },
  };
}

export type ApiClient = ReturnType<typeof createApiClient>;

function safeJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return { error: { code: 'INVALID_RESPONSE', message: text.slice(0, 200) } };
  }
}
