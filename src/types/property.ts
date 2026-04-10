export interface Property {
  price_usd: number;
  neighborhood: string;
  rooms: number;
  photo_count: number;
  description: string;
  expensas_ars: number | null;
  sqm_total: number | null;
  red_flag_counts: number;
  price_per_sqm: number | null;
}

export interface PropertyForFlags {
  photo_count: number;
  expensas_ars: number | null;
  description: string;
  sqm_total: number | null;
  sqm_covered: number | null;
  price_per_sqm: number | null;
  listing_date: Date | null;
  scraped_at: Date;
}