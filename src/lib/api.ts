import { clearPageCache } from "@/lib/page-cache";

const API_BASE = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000";

class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.name = "ApiError";
    this.status = status;
  }
}

function readApiDetail(detail: unknown, status: number): string {
  if (typeof detail === "string" && detail.trim()) return detail.slice(0, 400);
  if (Array.isArray(detail)) {
    const parts = detail
      .map((item) => {
        if (typeof item === "string") return item;
        if (item && typeof item === "object" && "msg" in item) {
          const loc = "loc" in item ? String((item as { loc: unknown }).loc) : "";
          return `${loc} ${String((item as { msg: unknown }).msg)}`.trim();
        }
        return "";
      })
      .filter(Boolean);
    if (parts.length) return parts.join(". ");
  }
  if (detail && typeof detail === "object") return JSON.stringify(detail).slice(0, 400);
  return `Request failed with status ${status}`;
}

function getToken(): string | null {
  if (typeof window === "undefined") return null;
  return localStorage.getItem("automari_token");
}

function setToken(token: string): void {
  localStorage.setItem("automari_token", token);
  clearPageCache();
}

function clearToken(): void {
  localStorage.removeItem("automari_token");
  clearPageCache();
  if (typeof window !== "undefined") {
    sessionStorage.removeItem("automari_user");
  }
}

export function cacheUser(user: import("@/types").User): void {
  sessionStorage.setItem("automari_user", JSON.stringify(user));
}

/**
 * The user id (`sub`) written in a login token, or null if it can't be read. It only says whose
 * cached data this is; the server is what checks the token.
 */
export function tokenUserId(token: string): string | null {
  try {
    const payload = token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
    const { sub } = JSON.parse(atob(payload)) as { sub?: unknown };
    return typeof sub === "string" ? sub : null;
  } catch {
    return null;
  }
}

/** The cached user, but only if the current token is theirs: another tab may have switched accounts. */
export function getCachedUser(): import("@/types").User | null {
  const token = getToken();
  if (!token) return null;
  const raw = sessionStorage.getItem("automari_user");
  if (!raw) return null;
  try {
    const user = JSON.parse(raw) as import("@/types").User;
    return user.id === tokenUserId(token) ? user : null;
  } catch {
    return null;
  }
}

/** Wake the Render API (cold starts can take 30–60s). Fire-and-forget safe. */
export async function wakeApi(): Promise<boolean> {
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 45000);
    const res = await fetch(`${API_BASE}/health`, {
      method: "GET",
      cache: "no-store",
      signal: controller.signal,
    });
    clearTimeout(timer);
    return res.ok;
  } catch {
    return false;
  }
}

async function request<T>(
  path: string,
  options: RequestInit = {}
): Promise<T> {
  const token = getToken();
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    ...(options.headers as Record<string, string>),
  };

  if (token) {
    headers["Authorization"] = `Bearer ${token}`;
  }

  const response = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers,
  }).finally(() => {
    // A save can change any page, and a failed one may still have been applied
    if (options.method && options.method !== "GET") clearPageCache();
  });

  // A 401 from sign-in rejects that attempt; it says nothing about a login already stored
  if (response.status === 401 && path !== "/api/auth/login") {
    clearToken();
    if (typeof window !== "undefined") {
      // With no token to send, this tab was already signed out: don't add a history entry
      if (token) window.location.href = "/login";
      else window.location.replace("/login");
    }
    throw new ApiError("Unauthorized", 401);
  }

  if (!response.ok) {
    const body = await response.json().catch(() => ({}));
    throw new ApiError(
      // FastAPI validation errors use "detail"; Automari app errors use "error"
      readApiDetail(body.detail ?? body.error, response.status),
      response.status
    );
  }

  if (response.status === 204) return undefined as T;
  return response.json();
}

// ── Auth ──────────────────────────────────────────────

export async function login(email: string, password: string) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 60000);

  try {
    const data = await request<{
      access_token: string;
      token_type: string;
      user?: import("@/types").User;
    }>("/api/auth/login", {
      method: "POST",
      body: JSON.stringify({ email, password }),
      signal: controller.signal,
    });
    setToken(data.access_token);
    if (data.user) {
      cacheUser(data.user);
    }
    return data;
  } catch (err) {
    if (err instanceof DOMException && err.name === "AbortError") {
      throw new ApiError(
        "Sign-in is taking too long — the server may be waking up. Please try again.",
        408
      );
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

export async function getMe() {
  return request<import("@/types").User>("/api/auth/me");
}

export function logout() {
  clearToken();
  if (typeof window !== "undefined") {
    window.location.href = "/login";
  }
}

// ── Dashboard ─────────────────────────────────────────

export async function getDashboardStats() {
  return request<import("@/types").DashboardStats>("/api/dashboard/stats");
}

export async function getAdminStats() {
  return request<import("@/types").AdminStats>("/api/dashboard/admin-stats");
}

// ── BOLs ──────────────────────────────────────────────

export async function getBols(params?: { skip?: number; limit?: number }) {
  const query = new URLSearchParams();
  if (params?.skip) query.set("skip", String(params.skip));
  if (params?.limit) query.set("limit", String(params.limit));
  const qs = query.toString();
  return request<import("@/types").BOL[]>(`/api/bol/${qs ? `?${qs}` : ""}`);
}

export async function getBol(id: string) {
  return request<import("@/types").BOL>(`/api/bol/${id}`);
}

export async function uploadBol(file: File): Promise<import("@/types").BOL> {
  const token = getToken();
  const formData = new FormData();
  formData.append("file", file);

  const response = await fetch(`${API_BASE}/api/bol/upload`, {
    method: "POST",
    headers: token ? { Authorization: `Bearer ${token}` } : {},
    body: formData,
  }).finally(clearPageCache);

  if (response.status === 401) {
    clearToken();
    if (typeof window !== "undefined") {
      window.location.href = "/login";
    }
    throw new ApiError("Unauthorized", 401);
  }

  if (!response.ok) {
    const raw = await response.text();
    let detail: unknown;
    try {
      const parsed = JSON.parse(raw);
      detail = parsed.detail ?? parsed.error;
    } catch {
      detail = raw;
    }
    const message = readApiDetail(detail, response.status);
    const extra =
      message.startsWith("Request failed") && raw.trim()
        ? `: ${raw.trim().slice(0, 280)}`
        : "";
    throw new ApiError(`${message}${extra}`, response.status);
  }

  return response.json();
}

// ── Invoices ──────────────────────────────────────────

export async function getInvoices(params?: {
  skip?: number;
  limit?: number;
}) {
  const query = new URLSearchParams();
  if (params?.skip) query.set("skip", String(params.skip));
  if (params?.limit) query.set("limit", String(params.limit));
  const qs = query.toString();
  return request<import("@/types").Invoice[]>(
    `/api/invoices/${qs ? `?${qs}` : ""}`
  );
}

export async function getInvoice(id: string) {
  return request<import("@/types").Invoice>(`/api/invoices/${id}`);
}

export async function sendInvoice(id: string) {
  return request<import("@/types").Invoice>(`/api/invoices/${id}/send`, {
    method: "POST",
  });
}

export async function markInvoicePaid(id: string, paidAt?: string) {
  return request<import("@/types").Invoice>(`/api/invoices/${id}/paid`, {
    method: "POST",
    body: JSON.stringify({ paid_at: paidAt }),
  });
}

export async function updateInvoice(
  id: string,
  data: {
    rate?: number;
    accessorial_charges?: number;
    bill_to_name?: string;
    bill_to_email?: string;
    net_days?: number;
  }
) {
  return request<import("@/types").Invoice>(`/api/invoices/${id}`, {
    method: "PATCH",
    body: JSON.stringify(data),
  });
}

export async function downloadInvoicePdf(id: string): Promise<Blob> {
  const token = getToken();
  const headers: Record<string, string> = {};
  if (token) {
    headers["Authorization"] = `Bearer ${token}`;
  }

  const response = await fetch(`${API_BASE}/api/invoices/${id}/pdf`, {
    headers,
  });

  if (response.status === 401) {
    clearToken();
    if (typeof window !== "undefined") {
      window.location.href = "/login";
    }
    throw new ApiError("Unauthorized", 401);
  }

  if (!response.ok) {
    throw new ApiError("Failed to download PDF", response.status);
  }

  return response.blob();
}

/** A link that opens this one photo for a few minutes, so the login token never goes in a URL. */
export async function getBolImageUrl(bolId: string): Promise<string> {
  const { url } = await request<{ url: string; expires_in: number }>(`/api/bol/${bolId}/image-url`);
  return url;
}

// ── Compliance ────────────────────────────────────────

export async function getComplianceDocuments(params?: {
  holder_type?: string;
  document_type?: string;
  skip?: number;
  limit?: number;
}) {
  const query = new URLSearchParams();
  if (params?.holder_type) query.set("holder_type", params.holder_type);
  if (params?.document_type) query.set("document_type", params.document_type);
  if (params?.skip) query.set("skip", String(params.skip));
  if (params?.limit) query.set("limit", String(params.limit));
  const qs = query.toString();
  return request<import("@/types").ComplianceDocument[]>(
    `/api/compliance/${qs ? `?${qs}` : ""}`
  );
}

export async function getComplianceDocument(id: string) {
  return request<import("@/types").ComplianceDocument>(`/api/compliance/${id}`);
}

export async function createComplianceDocument(data: {
  document_type: string;
  holder_type: string;
  holder_name: string;
  document_number?: string;
  issuing_authority?: string;
  effective_date?: string;
  expiration_date?: string;
  notes?: string;
}) {
  return request<import("@/types").ComplianceDocument>("/api/compliance/", {
    method: "POST",
    body: JSON.stringify(data),
  });
}

export async function updateComplianceDocument(
  id: string,
  data: {
    document_type?: string;
    holder_type?: string;
    holder_name?: string;
    document_number?: string;
    issuing_authority?: string;
    effective_date?: string;
    expiration_date?: string;
    notes?: string;
  }
) {
  return request<import("@/types").ComplianceDocument>(`/api/compliance/${id}`, {
    method: "PATCH",
    body: JSON.stringify(data),
  });
}

export async function deleteComplianceDocument(id: string) {
  return request<void>(`/api/compliance/${id}`, {
    method: "DELETE",
  });
}

export async function getComplianceSummary() {
  return request<import("@/types").ComplianceSummary>("/api/compliance/summary");
}

// ── Recruiting ────────────────────────────────────────

export async function getApplicants(params?: {
  status?: string;
  skip?: number;
  limit?: number;
}) {
  const query = new URLSearchParams();
  if (params?.status) query.set("status", params.status);
  if (params?.skip) query.set("skip", String(params.skip));
  if (params?.limit) query.set("limit", String(params.limit));
  const qs = query.toString();
  return request<import("@/types").Applicant[]>(
    `/api/recruiting/${qs ? `?${qs}` : ""}`
  );
}

export async function getApplicant(id: string) {
  return request<import("@/types").Applicant>(`/api/recruiting/${id}`);
}

export async function createApplicant(data: {
  name: string;
  phone?: string;
  email?: string;
  cdl_class?: string;
  endorsements?: string[];
  years_experience?: number;
  accident_history?: string;
  preferred_routes?: string;
  availability?: string;
  status?: string;
  notes?: string;
}) {
  return request<import("@/types").Applicant>("/api/recruiting/", {
    method: "POST",
    body: JSON.stringify(data),
  });
}

export async function updateApplicant(
  id: string,
  data: {
    name?: string;
    phone?: string;
    email?: string;
    cdl_class?: string;
    endorsements?: string[];
    years_experience?: number;
    accident_history?: string;
    preferred_routes?: string;
    availability?: string;
    status?: string;
    notes?: string;
  }
) {
  return request<import("@/types").Applicant>(`/api/recruiting/${id}`, {
    method: "PATCH",
    body: JSON.stringify(data),
  });
}

export async function deleteApplicant(id: string) {
  return request<void>(`/api/recruiting/${id}`, {
    method: "DELETE",
  });
}

export async function getRecruitingSummary() {
  return request<import("@/types").RecruitingSummary>(
    "/api/recruiting/summary"
  );
}

// ── Loads ─────────────────────────────────────────────

export async function getLoads(params?: {
  status?: string;
  payment_status?: string;
  skip?: number;
  limit?: number;
}) {
  const query = new URLSearchParams();
  if (params?.status) query.set("status", params.status);
  if (params?.payment_status) query.set("payment_status", params.payment_status);
  if (params?.skip) query.set("skip", String(params.skip));
  if (params?.limit) query.set("limit", String(params.limit));
  const qs = query.toString();
  return request<import("@/types").LoadSummary[]>(
    `/api/loads/${qs ? `?${qs}` : ""}`
  );
}

export async function getLoad(id: string) {
  return request<import("@/types").LoadDetail>(`/api/loads/${id}`);
}

export async function uploadRateCon(file: File): Promise<{
  rate_con: import("@/types").RateConfirmation;
  duplicate: boolean;
}> {
  const token = getToken();
  const formData = new FormData();
  formData.append("file", file);

  const response = await fetch(`${API_BASE}/api/loads/rate-cons/upload`, {
    method: "POST",
    headers: token ? { Authorization: `Bearer ${token}` } : {},
    body: formData,
  }).finally(clearPageCache);

  if (response.status === 401) {
    clearToken();
    if (typeof window !== "undefined") {
      window.location.href = "/login";
    }
    throw new ApiError("Unauthorized", 401);
  }

  if (!response.ok) {
    const raw = await response.text();
    let detail: unknown;
    try {
      const parsed = JSON.parse(raw);
      detail = parsed.detail ?? parsed.error;
    } catch {
      detail = raw;
    }
    throw new ApiError(readApiDetail(detail, response.status), response.status);
  }

  return response.json();
}

export async function getRateCon(id: string) {
  return request<import("@/types").RateConfirmation>(
    `/api/loads/rate-cons/${id}`
  );
}

export async function downloadRateConFile(rateConId: string): Promise<Blob> {
  const token = getToken();
  const response = await fetch(
    `${API_BASE}/api/loads/rate-cons/${rateConId}/file`,
    {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    }
  );

  if (response.status === 401) {
    clearToken();
    if (typeof window !== "undefined") {
      window.location.href = "/login";
    }
    throw new ApiError("Unauthorized", 401);
  }

  if (!response.ok) {
    throw new ApiError("Failed to download file", response.status);
  }

  return response.blob();
}

export async function reviewRateCon(
  id: string,
  data: {
    approve?: boolean;
    load_number?: string;
    broker_name?: string;
    broker_email?: string;
    carrier_name?: string;
    origin?: string;
    destination?: string;
    pickup_at?: string;
    delivery_at?: string;
    payment_terms?: string;
    linehaul?: number;
    fuel_surcharge?: number;
    total_rate?: number;
    accessorials?: import("@/types").AccessorialItem[];
    expected_updated_at?: string;
  }
) {
  return request<import("@/types").RateConfirmation>(
    `/api/loads/rate-cons/${id}`,
    { method: "PATCH", body: JSON.stringify(data) }
  );
}

export async function rejectRateCon(id: string, reason?: string, expectedUpdatedAt?: string) {
  return request<import("@/types").RateConfirmation>(
    `/api/loads/rate-cons/${id}/reject`,
    { method: "POST", body: JSON.stringify({ reason, expected_updated_at: expectedUpdatedAt }) }
  );
}

export async function attachDocument(
  loadId: string,
  data: { bol_id: string; kind?: string }
) {
  return request<import("@/types").LoadDetail>(
    `/api/loads/${loadId}/documents`,
    { method: "POST", body: JSON.stringify(data) }
  );
}

export async function submitForPayment(
  loadId: string,
  data: { path: string; external_reference?: string }
) {
  return request<import("@/types").LoadDetail>(
    `/api/loads/${loadId}/submit`,
    { method: "POST", body: JSON.stringify(data) }
  );
}

export async function updatePaymentStatus(
  loadId: string,
  data: {
    status: string;
    external_reference?: string;
    note?: string;
    paid_at?: string;
  }
) {
  return request<import("@/types").LoadDetail>(
    `/api/loads/${loadId}/payment-status`,
    { method: "POST", body: JSON.stringify(data) }
  );
}

export async function getPacket(loadId: string) {
  return request<import("@/types").BillingPacket>(
    `/api/loads/${loadId}/packet`
  );
}

// ── Tenants (Admin) ───────────────────────────────────

export async function getTenants(params?: {
  skip?: number;
  limit?: number;
}) {
  const query = new URLSearchParams();
  if (params?.skip) query.set("skip", String(params.skip));
  if (params?.limit) query.set("limit", String(params.limit));
  const qs = query.toString();
  return request<import("@/types").Tenant[]>(
    `/api/tenants/${qs ? `?${qs}` : ""}`
  );
}

export async function getTenant(id: string) {
  return request<import("@/types").Tenant>(`/api/tenants/${id}`);
}

export async function createTenant(data: {
  company_name: string;
  contact_name: string;
  contact_email: string;
  contact_phone: string;
  default_rate?: number;
  billing_email?: string;
  default_broker_name?: string;
  default_broker_email?: string;
}) {
  return request<import("@/types").Tenant>("/api/tenants/", {
    method: "POST",
    body: JSON.stringify(data),
  });
}

export async function updateTenant(id: string, data: { twilio_phone?: string | null }) {
  return request<import("@/types").Tenant>(`/api/tenants/${id}`, {
    method: "PATCH",
    body: JSON.stringify(data),
  });
}

// ── Users ────────────────────────────────────────────

export async function createCarrierLogin(data: {
  email: string;
  password: string;
  name: string;
  tenant_id: string;
}) {
  return request<import("@/types").User>("/api/auth/users", {
    method: "POST",
    body: JSON.stringify({ ...data, role: "carrier" }),
  });
}

// ── Billing ──────────────────────────────────────────

export async function getBillingStatus(tenantId: string) {
  return request<import("@/types").BillingStatus>(
    `/api/tenants/${tenantId}/billing`
  );
}

export async function createCheckoutSession(data: {
  tenant_id: string;
  tier: "core" | "pro" | "elite";
  founding?: boolean;
}) {
  return request<{ checkout_url: string }>("/api/billing/checkout", {
    method: "POST",
    body: JSON.stringify(data),
  });
}

export async function createPortalSession(tenantId: string) {
  return request<{ portal_url: string }>(
    `/api/billing/portal/${tenantId}`,
    { method: "POST" }
  );
}

// Carrier-scoped: the backend resolves the tenant from the JWT
export async function getMyBillingStatus() {
  return request<import("@/types").CarrierBillingStatus>("/api/billing/my-status");
}

export async function createMyPortalSession() {
  return request<{ portal_url: string }>("/api/billing/my-portal", {
    method: "POST",
  });
}

// ── Payments ─────────────────────────────────────────

export async function getMoneyBoard() {
  return request<import("@/types").MoneyBoard>(
    "/api/loads/payments/summary"
  );
}

// ── Integrations ──────────────────────────────────────

export async function getIntegrations() {
  return request<import("@/types").IntegrationConnection[]>("/api/integrations");
}

/** Where to send the browser to log in to Motive. */
export async function startMotiveConnect() {
  return request<{ authorize_url: string }>("/api/integrations/motive/connect");
}

export async function syncMotive() {
  return request<import("@/types").MotiveSyncCounts>("/api/integrations/motive/sync", {
    method: "POST",
  });
}

export async function disconnectMotive() {
  return request<void>("/api/integrations/motive", { method: "DELETE" });
}

/** Check a Samsara API token the carrier created, save it, and bring in their fleet. */
export async function connectSamsara(apiToken: string) {
  return request<import("@/types").SamsaraConnectResult>("/api/integrations/samsara/connect", {
    method: "POST",
    body: JSON.stringify({ api_token: apiToken }),
  });
}

export async function syncSamsara() {
  return request<import("@/types").SyncCounts>("/api/integrations/samsara/sync", {
    method: "POST",
  });
}

export async function disconnectSamsara() {
  return request<void>("/api/integrations/samsara", { method: "DELETE" });
}

// ── Live map ──────────────────────────────────────────

/** Every truck's latest position from the carrier's connected ELDs. */
export async function getLiveMap() {
  return request<import("@/types").LiveMap>("/api/live-map/trucks");
}

export { ApiError, getToken, clearToken };
