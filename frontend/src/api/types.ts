/** أشكال ردود الـ API (يدوية الآن؛ لاحقاً تُولَّد من openapi.json). */
export type Role = 'owner' | 'admin' | 'member'

export interface HouseholdBrief {
  id: number
  name: string
  role: Role
}

/** GET /api/v1/auth/me */
export interface CurrentUser {
  id: number
  email: string
  household: HouseholdBrief | null // null = ليس في أسرة
}

/** POST /api/v1/auth/login */
export interface TokenResponse {
  access_token: string
  token_type: string
}

/** GET /api/v1/shopping-lists (كل قائمة تستطيع فتحها) */
export interface ShoppingListSummary {
  id: number
  name: string
  scope_type: 'user' | 'household'
  scope_id: number
  /** هل أستطيع إنشاء/أرشفة هذه القائمة؟ (لإظهار/إخفاء الأزرار) */
  can_manage: boolean
}

/** POST /api/v1/shopping-lists */
export interface ShoppingListRead {
  id: number
  name: string
}

export type SuggestionStatus = 'overdue' | 'due_soon' | 'not_yet' | 'unknown'
export type HistoryStrength = 'none' | 'short' | 'moderate' | 'long'

export interface Suggestion {
  scope_type: 'household' | 'user'
  scope_id: number
  product_id: number
  product_name: string
  /** the name to SHOW, in the language asked for (?lang=); use shownName() */
  display_name?: string | null
  last_purchase_date: string | null
  typical_gap_days: number | null
  expected_date: string | null
  days_until: number | null // سالب = متأخر
  status: SuggestionStatus
  /** كمية التاريخ خلف التقدير. ليست احتمالاً. */
  history_strength: HistoryStrength
  gaps_used: number
  already_on_list: boolean
  on_list_id: number | null
}

/** GET /api/v1/suggestions */
export interface SuggestionsResponse {
  generated_at: string
  as_of_date: string
  dataset_run_id: string
  stale: boolean
  suggestions: Suggestion[]
}

/** عنصر في قائمة. الكمية تصل نصاً مثل "2.000" (عشري دقيق). */
export interface ShoppingListItem {
  id: number
  list_id: number
  product_name: string
  display_name?: string | null
  quantity: string
  unit: string
  product_id: number | null
  status: 'needed' | 'purchased'
  category: string | null
}

export interface Product {
  id: number
  name: string
  /** the name to SHOW, in the language asked for (?lang=); use shownProductName() */
  display_name?: string | null
  normalized_name: string
  default_unit: string | null
  category: string | null
  is_active: boolean
}

/** الوحدات التي يقبلها الـ API (نفس قائمة الـ backend). */
export const UNITS = ['kg', 'g', 'liter', 'ml', 'piece'] as const
export type Unit = (typeof UNITS)[number]

/** عضو في أسرة (GET /api/v1/households/me). */
export interface HouseholdMember {
  user_id: number
  email: string
  role: Role
  joined_at: string
}

export interface Household {
  id: number
  name: string
  my_role: Role // دور المستخدم نفسه: يحدد الأزرار التي تظهر
  members: HouseholdMember[]
}

// ---------------------------------------------------------------------------
// Answering a suggestion ("Not needed")
// ---------------------------------------------------------------------------

/** snooze = "not right now" (hidden 7 days) | never = "stop suggesting this" |
 *  bought_elsewhere = "I bought it somewhere else" (a real purchase) |
 *  resume = "start suggesting it again" */
export type FeedbackAction = 'snooze' | 'never' | 'bought_elsewhere' | 'resume'

/** POST /api/v1/suggestions/feedback */
export interface FeedbackRequest {
  scope_type: 'household' | 'user'
  scope_id: number
  product_id: number
  action: FeedbackAction
  /** only for bought_elsewhere: the list the purchase is recorded on */
  list_id?: number
}

/** GET /api/v1/suggestions/hidden: what the person switched off */
export interface HiddenSuggestion {
  scope_type: 'household' | 'user'
  scope_id: number
  product_id: number
  product_name: string
  display_name?: string | null
  action: 'snoozed' | 'never'
  snooze_until: string | null
}