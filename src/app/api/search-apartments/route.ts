import { extractFilters } from '@/lib/extract-filters'
import { Property } from '@/types/property'
import { NextRequest } from 'next/server'
import { supabase } from '@/lib/supabase'
import { calculateScore } from '@/lib/scoring'
export async function POST(request: NextRequest) {
  const { prompt } = await request.json()
  const { filters } = await extractFilters(prompt)

  if (!filters) {
    return Response.json(
      { error: 'no se devolvio ningun filtro' },
      { status: 404 },
    )
  }

  // 1. Iniciamos la consulta base (sin el await todavía)
  let query = supabase.from('properties').select('*').eq('is_active', true)

  if (filters.neighborhoods && filters.neighborhoods.length > 0) {
    const conditions = filters.neighborhoods
      .map((n) => `neighborhood.ilike.%${n}%`)
      .join(',')
    query = query.or(conditions)
  }
  if (filters.min_price_usd) {
    query = query.gte('price_usd', filters.min_price_usd)
  }
  if (filters.max_price_usd) {
    query = query.lte('price_usd', filters.max_price_usd)
  }
  if (filters.min_rooms) {
    query = query.gte('rooms', filters.min_rooms)
  }
  if (filters.max_rooms) {
    query = query.lte('rooms', filters.max_rooms)
  }
  const propertyTypeMap: Record<string, string> = {
    depto: 'departamento',
    ph: 'ph',
    casa: 'casa',
    monoambiente: 'departamento',
  }
  const mappedType = filters.property_type
    ? propertyTypeMap[filters.property_type]
    : undefined
  if (mappedType) {
    query = query.eq('property_type', mappedType)
  }

  const { data, error } = await query.limit(50)
  if (error) {
    return Response.json(
      { 
        error: 'Error al buscar departamentos',
        details: error.message,
        code: error.code,
        queryFilters: filters // esto te sirve para saber con qué búsqueda falló
      },
      { status: 500 },
    )
  }
  if (!data || data.length === 0) {
    return Response.json(
      { error: 'no se encontraron departamentos', filters },
      { status: 404 },
    )
  }
  const apartmentsWithScores = data.map((apartment: Property) => {
    return {
      ...apartment,
      score: calculateScore(apartment, filters),
    }
  })
  const apartmentsOrdered = apartmentsWithScores.sort(
    (a, b) => b.score.total - a.score.total,
  )
  const top10 = apartmentsOrdered.slice(0, 10)
  return Response.json({ filters, results: top10 })
}
