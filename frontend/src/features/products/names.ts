/**
 * Which name to SHOW for a product.
 *
 * The server sends `display_name` (the name in the language the app asked for)
 * next to the stored English name. When it is missing or empty (the endpoint
 * did not send it, or the product has no translation yet) we show the stored
 * name, so a product is never shown blank.
 *
 * Use these everywhere a product name is printed. Do NOT use the display name
 * as a key, in a comparison or in a request body: those use ids or the stored name.
 */

/** A list item, a suggestion or a hidden suggestion. */
export function shownName(x: { display_name?: string | null; product_name: string }): string {
  return x.display_name?.trim() || x.product_name
}

/** A catalog product (search results, the chosen product). */
export function shownProductName(p: { display_name?: string | null; name: string }): string {
  return p.display_name?.trim() || p.name
}
