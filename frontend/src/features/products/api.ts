import { useMutation, useQuery } from '@tanstack/react-query'
import { api } from '../../api/client'
import type { Product } from '../../api/types'

/** البحث في الكتالوج المشترك. نص فارغ = لا بحث (لا يُرسل طلب). */
export function useProductSearch(term: string) {
  const text = term.trim()
  return useQuery({
    queryKey: ['products', text],
    queryFn: () =>
      api.get<Product[]>(`/api/v1/products?search=${encodeURIComponent(text)}&limit=10`),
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