/**
 * Every piece of text the person reads, per language, in ONE place.
 *
 * HOW IT STAYS COMPLETE
 * `en` is the model. `ar` is declared as `Messages`, the same shape as `en`, so
 * forgetting a key (or adding one only to English) is a compile error, not a
 * blank label found by a user. A test also checks it at run time.
 *
 * Text with a number in it is a FUNCTION (`(n) => ...`), because languages
 * differ in more than word order: Arabic has different forms for 1, 2, 3-10
 * and 11+. Each language writes its own rule inside its own function.
 *
 * WHAT IS NOT HERE: product names and the texts the server sends (see
 * errorText in ./errors.ts). Product names are catalog DATA; they stay as
 * stored until the catalog gets Arabic names.
 */

// ---------------------------------------------------------------------------
// Counting words
// ---------------------------------------------------------------------------

/** English: "1 day", "3 days". */
function enCount(n: number, one: string, many: string): string {
  return `${n} ${n === 1 ? one : many}`
}

/**
 * Arabic counting. The noun changes with the number:
 *   1       -> singular word on its own      (يوم واحد)
 *   2       -> dual form                      (يومين)
 *   3 to 10 -> number + plural                (3 أيام)
 *   11+     -> number + singular, accusative  (12 يومًا)
 * (0 is written like 11+: "0 يومًا".) Digits stay Western on purpose.
 */
function arCount(n: number, one: string, two: string, few: string, many: string): string {
  if (n === 1) return one
  if (n === 2) return two
  if (n >= 3 && n <= 10) return `${n} ${few}`
  return `${n} ${many}`
}

const arDays = (n: number) => arCount(n, 'يوم واحد', 'يومين', 'أيام', 'يومًا')
/** "every day / every 2 days / every 7 days" */
const arEvery = (n: number) => (n === 1 ? 'كل يوم' : n === 2 ? 'كل يومين' : `كل ${arDays(n)}`)
/** "today / yesterday / 3 days ago" */
const arAgo = (n: number) => (n <= 0 ? 'اليوم' : n === 1 ? 'أمس' : `منذ ${arDays(n)}`)
/**
 * Wrap a piece of DATA (a product name, an e-mail) so it keeps its own shape
 * inside an Arabic sentence. Without it the browser's bidi rules can pull the
 * neighbouring punctuation across the Latin word ("Milk: لماذا" -> ":Milk").
 * FSI/PDI are invisible "isolate" marks; they cost nothing in English.
 */
const iso = (text: string) => `\u2068${text}\u2069`
const enAgo = (n: number) => (n <= 0 ? 'today' : n === 1 ? 'yesterday' : `${n} days ago`)

const en = {
  appName: 'Household Intelligence',

  common: {
    loading: 'Loading…',
    tryAgain: 'Try again',
    trying: 'Trying…',
    creating: 'Creating…',
    pleaseWait: 'Please wait…',
    cancel: 'Cancel',
    close: 'Close',
    undo: 'Undo',
    somethingWrong: 'Something went wrong.',
  },

  nav: {
    label: 'Main',
    home: 'Home',
    suggestions: 'Suggestions',
    lists: 'Lists',
    household: 'Household',
    settings: 'Settings',
  },
  offline: "You're offline. Changes will be saved when you're back online.",
  language: {
    title: 'Language',
    hint: 'Applies to this device only.',
  },

  /** Wording for failures, chosen by HTTP status (0 = no answer at all). */
  errors: {
    status: (status: number): string => {
      if (status === 0) return 'Cannot reach the server. Check your connection.'
      return `Request failed (${status}).`
    },
    wrongLogin: 'Email or password is not correct.',
  },

  /** Short forms in rows and on paper, long forms in the unit picker. */
  units: {
    short: { kg: 'kg', g: 'g', liter: 'liter', ml: 'ml', piece: 'piece' } as Record<string, string>,
    long: { kg: 'kg', g: 'g', liter: 'liter', ml: 'ml', piece: 'piece' } as Record<string, string>,
  },

  /** Aisle names as the catalog stores them (English) -> shown name. */
  categories: {
    other: 'Other',
    // identity in English; listing every aisle here is what makes the test
    // "Arabic has a name for each aisle" possible (a new aisle in the catalog
    // must be added here AND in Arabic).
    names: {
      'Dairy & eggs': 'Dairy & eggs',
      'Bread & bakery': 'Bread & bakery',
      'Grains & cereals': 'Grains & cereals',
      'Pasta & noodles': 'Pasta & noodles',
      'Legumes': 'Legumes',
      'Vegetables': 'Vegetables',
      'Fruit': 'Fruit',
      'Meat & poultry': 'Meat & poultry',
      'Fish & seafood': 'Fish & seafood',
      'Oils & fats': 'Oils & fats',
      'Spices & seasonings': 'Spices & seasonings',
      'Condiments & spreads': 'Condiments & spreads',
      'Canned & jarred': 'Canned & jarred',
      'Snacks & sweets': 'Snacks & sweets',
      'Beverages': 'Beverages',
      'Tea & coffee': 'Tea & coffee',
      'Frozen': 'Frozen',
      'Baking': 'Baking',
      'Cleaning': 'Cleaning',
      'Household supplies': 'Household supplies',
      'Personal care': 'Personal care',
      'Baby': 'Baby',
      'Pets': 'Pets',
    } as Record<string, string>,
  },

  count: {
    days: (n: number) => enCount(n, 'day', 'days'),
    items: (n: number) => enCount(n, 'item', 'items'),
    ago: enAgo,
  },

  scope: { household: 'Household', you: 'You' },

  suggestion: {
    notEnoughHistory: 'Not enough history',
    late: (n: number) => `${enCount(n, 'day', 'days')} late`,
    today: 'Today',
    inDays: (n: number) => `In ${enCount(n, 'day', 'days')}`,
    history: {
      long: 'Based on a long history',
      moderate: 'Based on a moderate history',
      short: 'Based on a short history',
      none: 'Not enough history yet',
    },
    usuallyEvery: (gap: number, ago: string) => `Usually every ~${gap} days · last bought ${ago}`,
    likelyAround: (date: string) => `Likely needed around ${date}`,
    usuallyEveryShort: (gap: number) => `usually every ~${gap} days`,
    dataUpTo: (n: number) => `data up to ${enCount(n, 'day', 'days')} ago`,
    onList: 'On your list',
    add: 'Add',
    openLists: 'Open lists',
    notNeeded: 'Not needed',
    switchedOff: 'Switched off',
    turnOn: 'Turn back on',
    hiddenUntil: (date: string) => `Hidden until ${date}`,
    scopeHousehold: 'household',
    scopeYou: 'you',
  },

  feedback: {
    title: (name: string) => `${name}: why not needed?`,
    intro: 'Your answer helps us suggest better next time.',
    snoozeTitle: 'Not right now',
    snoozeHint: (days: number) => `Hide it for ${days} days, then it can come back`,
    elsewhereTitle: 'I bought it elsewhere',
    elsewhereHint: 'Counts as bought today, so the next estimate stays accurate',
    neverTitle: 'Stop suggesting this',
    neverHint: 'You can turn it back on from the Suggestions tab',
    snoozed: (name: string, days: number) => `${name} hidden for ${days} days`,
    never: (name: string) => `We will stop suggesting ${name}`,
    elsewhere: (name: string) => `${name} recorded as bought today`,
    resumed: (name: string) => `${name} will be suggested again`,
    undoFailed: "Couldn't undo that. You can turn it back on from the Suggestions tab.",
  },

  auth: {
    serverDown: "We can't reach the server",
    stillSignedIn: 'You are still signed in. Check your connection and try again.',
  },

  login: {
    heroTitle: 'Know what your home needs, before it runs out.',
    heroText: 'Shared lists for your household, with gentle estimates of when to buy next.',
    email: 'Email',
    password: 'Password',
    min12: 'At least 12 characters.',
    show: 'Show',
    hide: 'Hide',
    signIn: 'Sign in',
    createAccount: 'Create account',
    newHere: 'New here? ',
    haveAccount: 'Already have an account? ',
    createAnAccount: 'Create an account',
  },

  lists: {
    title: 'Lists',
    loadFailed: 'Could not load your lists.',
    namePrompt: 'Name your personal list',
    defaultName: 'Weekly shop',
    create: 'Create list',
  },

  list: {
    shopping: 'Shopping list',
    household: 'Household list',
    personal: 'Personal list',
    back: 'Back to lists',
    share: 'Share',
    shareAria: 'Share the shopping list as text',
    print: 'Print',
    printAria: 'Print the shopping list',
    copied: 'List copied. Paste it in a message.',
    shareFailed: 'Could not share the list.',
    notFound: 'This list was not found.',
    loadFailed: 'Could not load this list.',
    empty: 'Nothing here yet. Add your first item.',
    toBuy: 'To buy',
    purchased: 'Purchased',
    historyNote: 'Marking an item purchased keeps it in your history, which is what makes suggestions possible.',
    addItem: 'Add item',
    removed: (name: string) => `${name} removed`,
    moved: (name: string) => `${name} moved to Purchased`,
    markNeeded: (name: string) => `Mark ${name} as still needed`,
    markBought: (name: string) => `Mark ${name} as purchased`,
    remove: (name: string) => `Remove ${name}`,
    withCount: (label: string, n: number) => `${label} · ${n}`,
  },

  print: {
    anythingElse: 'Anything else:',
  },

  add: {
    title: 'Add item',
    question: 'What do you need?',
    searching: 'Searching…',
    usuallyIn: (unit: string) => `usually in ${unit}`,
    noDetails: 'No details yet',
    select: 'Select',
    noMatch: (term: string) => `No product matches "${term}" yet.`,
    notWhatYouMeant: 'Not what you meant?',
    advice:
      "Pick an existing product when you can. A new product starts with no history, and a duplicate splits one product's history in two.",
    createNew: (name: string) => `Create "${name}" as a new product`,
    amount: 'Amount',
    unit: 'Unit',
    addToList: 'Add to list',
    adding: 'Adding…',
  },

  suggestions: {
    title: 'Suggestions',
    intro: 'Estimates from what you bought before. They are guesses, not promises.',
    unavailable: 'Suggestions are not available yet.',
    loadFailed: 'Could not load suggestions.',
    stale: (n: number) => `Suggestions were last updated ${enCount(n, 'day', 'days')} ago and may be out of date.`,
    empty: 'Nothing to suggest yet. Mark items as purchased and suggestions will appear.',
    overdue: 'Overdue',
    dueSoon: 'Due soon',
    later: 'Later',
    unknown: 'Not enough history yet',
  },

  home: {
    title: 'Home',
    estimates: 'Estimates from what you bought before.',
    estimatesUpdated: (ago: string) => `Estimates from what you bought before. Updated ${ago}.`,
    loadingAria: 'Loading your home',
    cannotLoad: "We can't load your home",
    networkDown: 'The server did not answer. Check your connection and try again.',
    serverError: 'Something went wrong on our side. Try again in a moment.',
    nothingLost: 'Nothing you saved was lost.',
    emptyTitle: 'Nothing to estimate yet',
    emptyBody:
      'Add what you buy to a list and mark it purchased. After a couple of purchases of the same product, we can estimate when you will need it again.',
    addFirst: 'Add your first item',
    learningTitle: 'Still learning your routine',
    learningBody:
      'We need a few purchases of a product before we guess when you will need it. Keep marking items as purchased and estimates will appear here.',
    neededNow: 'Needed now',
    comingUp: 'Coming up',
    seeAll: (hidden: number) => (hidden > 0 ? `See all (+${hidden})` : 'See all'),
    nothingSoon: 'Nothing is expected soon. See all suggestions for what comes later.',
    notEnough: 'Not enough history yet',
    buyMore: "Buy it a couple more times and we can estimate when you'll need it.",
    yourLists: 'Your lists',
    createYourList: 'Create your list',
    householdList: 'Household list',
    onlyYou: 'Only you',
    stillLearning: (n: number) =>
      `${n} more ${n === 1 ? 'product is' : 'products are'} still learning: not enough history for a date yet.`,
    inviteTitle: 'Shop with someone?',
    inviteBody: 'Create a household to share one list. Your own list stays private.',
    createHousehold: 'Create a household',
    staleBanner: (n: number) =>
      `Suggestions were last updated ${enCount(n, 'day', 'days')} ago and may be out of date. Purchases since then are not counted.`,
  },

  household: {
    roles: { owner: 'Owner', admin: 'Admin', member: 'Member' },
    youAre: (role: string) => `You are ${/^[aeiou]/i.test(role) ? 'an' : 'a'} ${role}`,
    shopTogether: 'Shop together',
    createIntro:
      'Create a household to share one list with the people you live with. Your personal list stays yours.',
    name: 'Household name',
    create: 'Create household',
    someoneElse:
      'Someone else already has a household? Ask them to add your e-mail from their Household screen. You will appear in their member list and your lists will update.',
    members: 'Members',
    thatsYou: "That's you",
    manage: (email: string) => `Manage ${email}`,
    makeMember: 'Make plain member',
    makeAdmin: 'Make admin',
    transfer: 'Transfer ownership…',
    confirmTransfer: (email: string) => `Make ${email} the owner? You will become an admin.`,
    removeFrom: 'Remove from household',
    confirmRemove: (email: string) => `Remove ${email} from the household?`,
    addMember: 'Add a member',
    inviteLabel: 'E-mail of a registered account',
    add: 'Add',
    requestSent:
      "Request sent. If this e-mail belongs to a registered account that isn't already in a household, they'll appear in the list above.",
    leave: 'Leave household',
    confirmLeave: 'Leave this household?',
    leaveHint:
      'As owner, transfer ownership before leaving. If you are the last member, leaving archives the household.',
  },

  settings: {
    title: 'Settings',
    password: 'Password',
    current: 'Current password',
    newPassword: 'New password',
    again: 'New password again',
    changed: 'Password changed.',
    change: 'Change password',
    signOut: 'Sign out',
    deleteAccount: 'Delete my account…',
    deleteWarning:
      'This removes your email and signs you out for good. Your personal list is archived and you leave your household. This cannot be undone.',
    typePassword: 'Type your password to confirm',
    deleteConfirm: 'Delete account',
  },

  account: {
    wrongCurrent: 'Your current password is not correct.',
    wrongDeleteConfirm: 'That password is not correct. Your account was not deleted.',
    ownsHousehold:
      'You own a household that still has other members. Open Household and transfer ownership first, then try again.',
    tooShort: 'The new password needs at least 12 characters.',
    mustDiffer: 'The new password must be different from the current one.',
    mismatch: 'The two new passwords do not match.',
  },
}

/** The shape of `en` with every text widened from a literal to `string`. */
type Widen<T> = T extends string
  ? string
  : T extends (...args: infer A) => string
    ? (...args: A) => string
    : { [K in keyof T]: Widen<T[K]> }

export type Messages = Widen<typeof en>

const ar: Messages = {
  appName: 'ذكاء المنزل',

  common: {
    loading: 'جارٍ التحميل…',
    tryAgain: 'حاول مرة أخرى',
    trying: 'جارٍ المحاولة…',
    creating: 'جارٍ الإنشاء…',
    pleaseWait: 'يرجى الانتظار…',
    cancel: 'إلغاء',
    close: 'إغلاق',
    undo: 'تراجع',
    somethingWrong: 'حدث خطأ ما.',
  },

  nav: {
    label: 'التنقل الرئيسي',
    home: 'الرئيسية',
    suggestions: 'الاقتراحات',
    lists: 'القوائم',
    household: 'المنزل',
    settings: 'الإعدادات',
  },
  offline: 'أنت غير متصل بالإنترنت. ستُحفظ التغييرات عند عودة الاتصال.',
  language: {
    title: 'اللغة',
    hint: 'يسري على هذا الجهاز فقط.',
  },

  errors: {
    status: (status: number): string => {
      if (status === 0) return 'تعذّر الوصول إلى الخادم. تحقق من اتصالك بالإنترنت.'
      if (status === 400 || status === 422) return 'البيانات المدخلة غير صالحة. تحقق منها وحاول مرة أخرى.'
      if (status === 401) return 'تعذّر تسجيل الدخول. تحقق من بياناتك وحاول مرة أخرى.'
      if (status === 403) return 'ليست لديك صلاحية لتنفيذ هذا الإجراء.'
      if (status === 404) return 'العنصر المطلوب غير موجود.'
      if (status === 409) return 'تعذّر تنفيذ الطلب لأن الحالة تغيّرت. حدّث الصفحة وحاول مرة أخرى.'
      if (status === 429) return 'محاولات كثيرة. انتظر قليلًا ثم حاول مرة أخرى.'
      if (status >= 500) return 'حدث خطأ من جهتنا. حاول مرة أخرى بعد قليل.'
      return `تعذّر إكمال الطلب (${status}).`
    },
    wrongLogin: 'البريد الإلكتروني أو كلمة المرور غير صحيحة.',
  },

  units: {
    short: { kg: 'كغ', g: 'غ', liter: 'لتر', ml: 'مل', piece: 'قطعة' },
    long: { kg: 'كيلوغرام', g: 'غرام', liter: 'لتر', ml: 'مليلتر', piece: 'قطعة' },
  },

  categories: {
    other: 'أخرى',
    names: {
      'Dairy & eggs': 'الألبان والبيض',
      'Bread & bakery': 'الخبز والمخبوزات',
      'Grains & cereals': 'الحبوب والنشويات',
      'Pasta & noodles': 'المعكرونة والشعرية',
      Legumes: 'البقوليات',
      Vegetables: 'الخضروات',
      Fruit: 'الفواكه',
      'Meat & poultry': 'اللحوم والدواجن',
      'Fish & seafood': 'الأسماك والمأكولات البحرية',
      'Oils & fats': 'الزيوت والدهون',
      'Spices & seasonings': 'البهارات والتوابل',
      'Condiments & spreads': 'الصلصات والمربيات والمرطبات',
      'Canned & jarred': 'المعلّبات والمرطبانات',
      'Snacks & sweets': 'الوجبات الخفيفة والحلويات',
      Beverages: 'المشروبات',
      'Tea & coffee': 'الشاي والقهوة',
      Frozen: 'المجمّدات',
      Baking: 'مستلزمات الخَبز',
      Cleaning: 'مواد التنظيف',
      'Household supplies': 'مستلزمات المنزل',
      'Personal care': 'العناية الشخصية',
      Baby: 'مستلزمات الأطفال',
      Pets: 'الحيوانات الأليفة',
    },
  },

  count: {
    days: arDays,
    items: (n: number) => arCount(n, 'عنصر واحد', 'عنصران', 'عناصر', 'عنصرًا'),
    ago: arAgo,
  },

  scope: { household: 'المنزل', you: 'أنت' },

  suggestion: {
    notEnoughHistory: 'السجل غير كافٍ',
    late: (n: number) => `متأخر ${arDays(n)}`,
    today: 'اليوم',
    inDays: (n: number) => `بعد ${arDays(n)}`,
    history: {
      long: 'مبني على سجل شراء طويل',
      moderate: 'مبني على سجل شراء متوسط',
      short: 'مبني على سجل شراء قصير',
      none: 'السجل غير كافٍ بعد',
    },
    usuallyEvery: (gap: number, ago: string) => `عادةً ${arEvery(gap)} · آخر شراء ${ago}`,
    likelyAround: (date: string) => `يُرجَّح أن تحتاجه حوالي ${date}`,
    usuallyEveryShort: (gap: number) => `عادةً ${arEvery(gap)}`,
    dataUpTo: (n: number) => `آخر تحديث للبيانات منذ ${arDays(n)}`,
    onList: 'في قائمتك',
    add: 'إضافة',
    openLists: 'فتح القوائم',
    notNeeded: 'غير مطلوب',
    switchedOff: 'متوقف',
    turnOn: 'إعادة التشغيل',
    hiddenUntil: (date: string) => `مخفي حتى ${date}`,
    scopeHousehold: 'المنزل',
    scopeYou: 'أنت',
  },

  feedback: {
    title: (name: string) => `لماذا لا تحتاج ${iso(name)}؟`,
    intro: 'إجابتك تساعدنا على تحسين الاقتراحات في المرة القادمة.',
    snoozeTitle: 'ليس الآن',
    snoozeHint: (days: number) => `إخفاؤه لمدة ${arDays(days)} ثم قد يعود`,
    elsewhereTitle: 'اشتريته من مكان آخر',
    elsewhereHint: 'يُحتسب كمشترى اليوم لتبقى التقديرات القادمة دقيقة',
    neverTitle: 'أوقف اقتراح هذا',
    neverHint: 'يمكنك إعادة تشغيله من تبويب الاقتراحات',
    snoozed: (name: string, days: number) => `تم إخفاء ${iso(name)} لمدة ${arDays(days)}`,
    never: (name: string) => `لن نقترح ${iso(name)} بعد الآن`,
    elsewhere: (name: string) => `تم تسجيل ${iso(name)} كمشترى اليوم`,
    resumed: (name: string) => `سيُقترح ${iso(name)} مرة أخرى`,
    undoFailed: 'تعذّر التراجع. يمكنك إعادة تشغيله من تبويب الاقتراحات.',
  },

  auth: {
    serverDown: 'تعذّر الوصول إلى الخادم',
    stillSignedIn: 'ما زلت مسجّلًا الدخول. تحقق من اتصالك وحاول مرة أخرى.',
  },

  login: {
    heroTitle: 'اعرف ما يحتاجه منزلك قبل أن ينفد.',
    heroText: 'قوائم مشتركة لأسرتك، مع تقديرات هادئة لموعد الشراء القادم.',
    email: 'البريد الإلكتروني',
    password: 'كلمة المرور',
    min12: '12 حرفًا على الأقل.',
    show: 'إظهار',
    hide: 'إخفاء',
    signIn: 'تسجيل الدخول',
    createAccount: 'إنشاء حساب',
    newHere: 'مستخدم جديد؟ ',
    haveAccount: 'لديك حساب بالفعل؟ ',
    createAnAccount: 'أنشئ حسابًا',
  },

  lists: {
    title: 'القوائم',
    loadFailed: 'تعذّر تحميل قوائمك.',
    namePrompt: 'سمِّ قائمتك الشخصية',
    defaultName: 'تسوّق الأسبوع',
    create: 'إنشاء قائمة',
  },

  list: {
    shopping: 'قائمة تسوّق',
    household: 'قائمة المنزل',
    personal: 'قائمة شخصية',
    back: 'العودة إلى القوائم',
    share: 'مشاركة',
    shareAria: 'مشاركة قائمة التسوق كنص',
    print: 'طباعة',
    printAria: 'طباعة قائمة التسوق',
    copied: 'تم نسخ القائمة. الصقها في رسالة.',
    shareFailed: 'تعذّرت مشاركة القائمة.',
    notFound: 'لم يتم العثور على هذه القائمة.',
    loadFailed: 'تعذّر تحميل هذه القائمة.',
    empty: 'لا شيء هنا بعد. أضف أول عنصر.',
    toBuy: 'للشراء',
    purchased: 'تم شراؤها',
    historyNote: 'تحديد العنصر كمشترى يحفظه في سجلك، وهذا ما يجعل الاقتراحات ممكنة.',
    addItem: 'إضافة عنصر',
    removed: (name: string) => `تمت إزالة ${iso(name)}`,
    moved: (name: string) => `تم نقل ${iso(name)} إلى المشتريات`,
    markNeeded: (name: string) => `تحديد ${iso(name)} كمطلوب مجددًا`,
    markBought: (name: string) => `تحديد ${iso(name)} كمشترى`,
    remove: (name: string) => `إزالة ${iso(name)}`,
    withCount: (label: string, n: number) => `${label} · ${n}`,
  },

  print: {
    anythingElse: 'أي شيء آخر:',
  },

  add: {
    title: 'إضافة عنصر',
    question: 'ماذا تحتاج؟',
    searching: 'جارٍ البحث…',
    usuallyIn: (unit: string) => `عادةً بوحدة ${unit}`,
    noDetails: 'لا تفاصيل بعد',
    select: 'اختيار',
    noMatch: (term: string) => `لا يوجد منتج يطابق "${iso(term)}" بعد.`,
    notWhatYouMeant: 'ليس ما تقصده؟',
    advice:
      'اختر منتجًا موجودًا كلما أمكن. المنتج الجديد يبدأ بلا سجل، والمنتج المكرر يقسم سجل منتج واحد إلى قسمين.',
    createNew: (name: string) => `إنشاء "${iso(name)}" كمنتج جديد`,
    amount: 'الكمية',
    unit: 'الوحدة',
    addToList: 'إضافة إلى القائمة',
    adding: 'جارٍ الإضافة…',
  },

  suggestions: {
    title: 'الاقتراحات',
    intro: 'تقديرات مبنية على ما اشتريته سابقًا. هي تخمينات وليست وعودًا.',
    unavailable: 'الاقتراحات غير متاحة بعد.',
    loadFailed: 'تعذّر تحميل الاقتراحات.',
    stale: (n: number) => `آخر تحديث للاقتراحات كان منذ ${arDays(n)} وقد تكون قديمة.`,
    empty: 'لا توجد اقتراحات بعد. حدّد العناصر كمشتراة وستظهر الاقتراحات.',
    overdue: 'متأخرة',
    dueSoon: 'موعدها قريب',
    later: 'لاحقًا',
    unknown: 'السجل غير كافٍ بعد',
  },

  home: {
    title: 'الرئيسية',
    estimates: 'تقديرات مبنية على ما اشتريته سابقًا.',
    estimatesUpdated: (ago: string) => `تقديرات مبنية على ما اشتريته سابقًا. آخر تحديث ${ago}.`,
    loadingAria: 'جارٍ تحميل الصفحة الرئيسية',
    cannotLoad: 'تعذّر تحميل الصفحة الرئيسية',
    networkDown: 'لم يردّ الخادم. تحقق من اتصالك وحاول مرة أخرى.',
    serverError: 'حدث خطأ من جهتنا. حاول مرة أخرى بعد قليل.',
    nothingLost: 'لم يضِع شيء مما حفظته.',
    emptyTitle: 'لا توجد تقديرات بعد',
    emptyBody:
      'أضف ما تشتريه إلى قائمة وحدّده كمشترى. وبعد عدة مرات من شراء المنتج نفسه سنقدّر متى ستحتاجه مجددًا.',
    addFirst: 'أضف أول عنصر',
    learningTitle: 'ما زلنا نتعرّف على روتينك',
    learningBody:
      'نحتاج إلى عدة مشتريات من المنتج قبل أن نخمّن متى ستحتاجه. واصل تحديد العناصر كمشتراة وستظهر التقديرات هنا.',
    neededNow: 'مطلوب الآن',
    comingUp: 'قريبًا',
    seeAll: (hidden: number) => (hidden > 0 ? `عرض الكل (+${hidden})` : 'عرض الكل'),
    nothingSoon: 'لا يُتوقع أن تحتاج شيئًا قريبًا. اطّلع على كل الاقتراحات لمعرفة ما بعد ذلك.',
    notEnough: 'السجل غير كافٍ بعد',
    buyMore: 'اشتره مرتين أو أكثر وسنقدّر متى ستحتاجه.',
    yourLists: 'قوائمك',
    createYourList: 'أنشئ قائمتك',
    householdList: 'قائمة المنزل',
    onlyYou: 'لك وحدك',
    stillLearning: (n: number) => {
      const tail = 'ما زال قيد التعلّم: لا يوجد سجل كافٍ لتحديد موعد بعد.'
      if (n === 1) return `منتج واحد آخر ${tail}`
      if (n === 2) return 'منتجان آخران ما زالا قيد التعلّم: لا يوجد سجل كافٍ لتحديد موعد بعد.'
      if (n >= 3 && n <= 10) return `${n} منتجات أخرى ما زالت قيد التعلّم: لا يوجد سجل كافٍ لتحديد موعد بعد.`
      return `${n} منتجًا آخر ${tail}`
    },
    inviteTitle: 'تتسوّق مع أحد؟',
    inviteBody: 'أنشئ منزلًا لمشاركة قائمة واحدة. تبقى قائمتك الخاصة لك وحدك.',
    createHousehold: 'أنشئ منزلًا',
    staleBanner: (n: number) =>
      `آخر تحديث للاقتراحات كان منذ ${arDays(n)} وقد تكون قديمة. لا تُحتسب المشتريات منذ ذلك الحين.`,
  },

  household: {
    roles: { owner: 'المالك', admin: 'مشرف', member: 'عضو' },
    youAre: (role: string) => `دورك: ${role}`,
    shopTogether: 'تسوّقوا معًا',
    createIntro: 'أنشئ منزلًا لمشاركة قائمة واحدة مع من تعيش معهم. تبقى قائمتك الشخصية لك.',
    name: 'اسم المنزل',
    create: 'إنشاء المنزل',
    someoneElse:
      'هل لدى شخص آخر منزل بالفعل؟ اطلب منه إضافة بريدك الإلكتروني من شاشة المنزل. ستظهر في قائمة أعضائه وستتحدّث قوائمك.',
    members: 'الأعضاء',
    thatsYou: 'هذا أنت',
    manage: (email: string) => `إدارة ${iso(email)}`,
    makeMember: 'تحويله إلى عضو عادي',
    makeAdmin: 'ترقيته إلى مشرف',
    transfer: 'نقل الملكية…',
    confirmTransfer: (email: string) => `هل تريد جعل ${email} المالك؟ ستصبح أنت مشرفًا.`,
    removeFrom: 'إزالة من المنزل',
    confirmRemove: (email: string) => `إزالة ${email} من المنزل؟`,
    addMember: 'إضافة عضو',
    inviteLabel: 'البريد الإلكتروني لحساب مسجّل',
    add: 'إضافة',
    requestSent:
      'تم إرسال الطلب. إذا كان هذا البريد يخص حسابًا مسجّلًا ليس في منزل بعد، فسيظهر في القائمة أعلاه.',
    leave: 'مغادرة المنزل',
    confirmLeave: 'مغادرة هذا المنزل؟',
    leaveHint: 'إذا كنت المالك فانقل الملكية قبل المغادرة. وإذا كنت آخر عضو فإن المغادرة تؤرشف المنزل.',
  },

  settings: {
    title: 'الإعدادات',
    password: 'كلمة المرور',
    current: 'كلمة المرور الحالية',
    newPassword: 'كلمة المرور الجديدة',
    again: 'أعد إدخال كلمة المرور الجديدة',
    changed: 'تم تغيير كلمة المرور.',
    change: 'تغيير كلمة المرور',
    signOut: 'تسجيل الخروج',
    deleteAccount: 'حذف حسابي…',
    deleteWarning:
      'سيؤدي هذا إلى إزالة بريدك الإلكتروني وتسجيل خروجك نهائيًا. ستُؤرشف قائمتك الشخصية وتغادر منزلك. لا يمكن التراجع عن ذلك.',
    typePassword: 'اكتب كلمة المرور للتأكيد',
    deleteConfirm: 'حذف الحساب',
  },

  account: {
    wrongCurrent: 'كلمة المرور الحالية غير صحيحة.',
    wrongDeleteConfirm: 'كلمة المرور غير صحيحة. لم يُحذف حسابك.',
    ownsHousehold:
      'أنت تملك منزلًا ما زال فيه أعضاء آخرون. افتح شاشة المنزل وانقل الملكية أولًا، ثم حاول مرة أخرى.',
    tooShort: 'تحتاج كلمة المرور الجديدة إلى 12 حرفًا على الأقل.',
    mustDiffer: 'يجب أن تختلف كلمة المرور الجديدة عن الحالية.',
    mismatch: 'كلمتا المرور الجديدتان غير متطابقتين.',
  },
}

export const MESSAGES = { en, ar } as const
