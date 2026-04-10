export interface NeighborhoodStats {
  median_price_per_sqm: number;
}

export interface ScoreBreakdown {
  budget: number;
  location: number;
  size: number;
  quality: number;
  red_flags: number;
  value: number;
  total: number;
}
