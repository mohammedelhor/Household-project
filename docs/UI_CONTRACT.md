# UI contract: what the API promises and what the screens must (not) show

This is the agreement between the backend and any front end (web first, later
mobile or an AI agent). The API enforces every permission itself; the UI only
*hides buttons* the user cannot use. Never rely on the UI for security.

Base path: `/api/v1`. Interactive reference: `/docs` (Swagger) on a running API.
Authentication: header `Authorization: Bearer <token>` (from `POST /auth/login`).
No cookies are used.

## 1. Status codes the UI must handle

| Code | Meaning | What the screen does |
|------|---------|----------------------|
| 401 | Missing/expired token | Go to login |
| 403 | Signed in but not allowed (e.g. a plain member managing members), OR the password typed to confirm an account action was wrong | Say "you don't have permission" / "that password is not correct". NEVER sign the person out on 403: only 401 means the session ended |
| 404 | Not found **or not yours** (the API never reveals which) | "Not found" screen |
| 409 | Conflicts with current state (already in a household, owner must transfer first, duplicate) | Show the `detail` text |
| 422 | Invalid input | Show field errors from `detail` |
| 202 | Add-member request received (see 4) | Refresh the member list |
| 503 | Suggestions file not built yet | "Suggestions are not available yet" |

## 2. Who am I, and what can I do

`GET /auth/me` returns `{id, email, household}` where `household` is
`{id, name, role}` or `null`. Call it once after login: it decides which
screens exist.

`GET /shopping-lists` returns the lists the user can open, each with
`can_manage` (may create/archive this list). Use `can_manage` to show or hide
"archive list"; do not recompute it from roles.

`GET /households/me` returns the household with `my_role` and `members`.
Use `my_role` to decide which buttons to show:

| Role | Can do |
|------|--------|
| member | view the household, edit items on lists, leave |
| admin | also: add members by e-mail, remove plain members, create/archive the household list |
| owner | also: change roles (admin/member), transfer ownership |

An owner who is not alone cannot leave: show "transfer ownership first".
The last member (owner) leaving **archives** the household and its list; the
user is then free to create a new household.

## 3. Households

- `POST /households` `{name}` → 201, the creator becomes owner. A user can be in
  **one** household only (409 otherwise).
- `GET /households/me` → the household, or 404 `You are not in a household.`
  (treat 404 here as "show the create-household screen", not as an error).
- `DELETE /households/{id}/members/me` → leave (204).
- `DELETE /households/{id}/members/{user_id}` → remove someone (204).
- `PATCH /households/{id}/members/{user_id}` `{role: "admin"|"member"}`.
  `"owner"` is rejected (422): ownership moves only by transfer.
- `POST /households/{id}/transfer-ownership` `{user_id}`; the old owner becomes admin.

## 4. Adding a member: the answer is deliberately always the same

`POST /households/{id}/members` `{email}` always answers **202** with the same
text, whether the e-mail has an account, is already in a household, or does not
exist. This stops the form from being used to discover who has an account.

So the UI must **not** say "user added" or "user not found". Say
"Request sent", then reload the member list: if the person appears, it worked.
Suggested wording when they do not appear: "If this e-mail belongs to a
registered account that is not already in a household, they will appear in the
list."

## 5. Lists and items

- `GET /shopping-lists` → lists you can open (personal + household).
- `GET /shopping-lists/{id}/items`, `POST /shopping-lists/{id}/items`
  `{product_id | product_name, quantity, unit?}`.
- `PATCH /shopping-list-items/{id}/status` `{status: "needed"|"purchased"}`.
- `DELETE /shopping-list-items/{id}`, `DELETE /shopping-lists/{id}` (archive).
- Any household member may edit items; only owner/admin create or archive the
  household list.
- Quantity is a decimal string/number > 0. Units are exactly:
  `kg`, `g`, `liter`, `ml`, `piece`. Offer these as a dropdown.
- A list item is marked "purchased" rather than removed: purchases feed the
  suggestions.

## 6. Finding products (search before you create)

`GET /products?search=milk&limit=20&offset=0` (limit at most 50).
Flow for "add item": search as the user types (debounce ~300 ms) → show matches
→ if one is chosen send its `product_id`; only when nothing matches offer
"create new product". Creating without searching splits one product's history
in two and weakens its suggestions. The catalog is shared by all users.

## 7. Suggestions: what each field means

`GET /suggestions` → `{generated_at, as_of_date, dataset_run_id, stale, suggestions[]}`.

| Field | Meaning | Rules for the UI |
|-------|---------|------------------|
| `status` | `overdue`, `due_soon`, `not_yet`, `unknown` | Computed from *today*, not from when the file was built. Drive the badge/colour from this |
| `days_until` | Days to the expected date; **negative = overdue** | Show "in 3 days" / "2 days late"; never show a raw negative number |
| `expected_date` | When it will probably be needed | Show as a date or "around …" |
| `typical_gap_days` | Usual days between purchases | Optional detail ("usually every ~14 days") |
| `last_purchase_date` | Last time it was bought | Optional detail |
| `history_strength` | `none`, `short`, `moderate`, `long`: **how much history exists** | See below |
| `gaps_used` | Number of purchase gaps behind the estimate | Detail view only |
| `already_on_list` / `on_list_id` | An item for this product is already waiting | Show "On your list" instead of an add button; link to the list |
| `scope_type` / `scope_id` | Whose rhythm: the household's or the user's own | Optional label ("household" / "you") |
| `stale` | The suggestions file is older than the allowed limit | Show a notice "suggestions may be out of date" |

### `history_strength` is NOT a confidence or a probability

It only says how many past purchases the date is based on. A product bought
every Tuesday for a year and a product bought 3 times can both be "long" or
"short" regardless of how reliable the date is.

Do **not**:
- show it as a percentage, a score, stars or a progress bar;
- label it "confidence", "accuracy" or "probability";
- hide or rank suggestions as if it were a quality score.

Do:
- show it as a quiet text hint such as "Based on a short history" (`short`),
  "Not enough history yet" (`none` / `unknown` status), "Based on a long
  history" (`long`);
- for `none`/`unknown`, show no expected date and no urgency colour.

### Always say it is an estimate
Use wording such as "likely needed around …" or "you usually buy this every ~N
days". Never "you will run out on …".

## 8. Things the UI must never do

- Decide permissions itself (the API decides; the UI follows `my_role` and
  `can_manage` only to hide buttons).
- Treat 404 on a household/list as "it does not exist" (it may just not be yours).
- Reveal whether an e-mail is registered.
- Store the token anywhere other than the chosen client storage policy (decide
  this when the web app is built; avoid putting it in URLs or logs).

## Account actions

`POST /auth/change-password` `{current_password, new_password}` (new: 12+ chars,
different from the current one) and `POST /auth/delete-account` `{password}`
both answer **204** on success.

- Wrong password: **403** (not 401, so the front end keeps the session).
- Change password, new one same as old: **422**.
- Delete account while owning a household that still has other members:
  **409**. Tell the person to transfer ownership first; nothing was changed.
- After a successful delete the old token stops working at once (401): the
  screen signs out and goes to login. The e-mail can be registered again.
- Deleting anonymizes the account (the row stays, e-mail scrubbed) because the
  purchase history is append-only. Never promise "all data erased".