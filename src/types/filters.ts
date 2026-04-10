export interface UserFilters {
  max_price_usd?: number
  min_price_usd?: number
  neighborhoods?: string[]
  min_rooms?: number
  max_rooms?: number
  property_type?: 'depto' | 'ph' | 'casa' | 'monoambiente'
  priorities?: string[]
  deal_breakers?: string[]
}
