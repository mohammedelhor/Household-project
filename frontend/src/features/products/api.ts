import { useMutation, useQuery } from '@tanstack/react-query'
import { api } from '../../api/client'
import { withLang } from '../../api/lang'
import { useLocale } from '../../i18n/LocaleProvider'
import type { Product } from '../../api/types'

/** البحث في الكتالوج المشترك. نص فارغ = لا بحث (لا يُرسل طلب). */
export function useProductSearch(term: string) {
  const text = term.trim()
  // The text typed is searched as it is (Arabic or English). The language only
  // decides which name is SHOWN, and it is part of the key so a language switch refetches.
  const { locale } = useLocale()
  return useQuery({
    queryKey: ['products', text, locale],
    queryFn: () =>
      api.get<Product[]>(
        withLang(`/api/v1/products?search=${encodeURIComponent(text)}&limit=10`, locale),
      ),
    enabled: text.length > 0,
  })
}

/** إنشاء منتج (فقط بعد أن لم يجد البحث شيئاً مناسباً). */
export function useCreateProduct() {
  return useMutation({
    mutationFn: (input: { name: string; default_unit?: string }) =>
      api.post<Product>('/api/v1/products', input),
  })
}