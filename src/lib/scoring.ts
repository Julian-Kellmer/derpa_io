// Score de compatibilidad — sección 6 del documento del proyecto
// Cada sub-score: 0-100. Score final: 0-100.
import type { UserFilters } from "@/types/filters";

import type { Property } from "@/types/property";
import type { NeighborhoodStats, ScoreBreakdown } from "@/types/scoring";

// --- Sub-scores ---

function budgetScore(property: Property, filters: UserFilters): number {
  const max = filters.max_price_usd;
  if (!max) return 100; // sin restricción de presupuesto → no penaliza

  const price = property.price_usd;
  if (price <= max) return 100;

  const overage = (price - max) / max; // 0.0 a N
  if (overage >= 0.3) return 0;
  return Math.round(100 - (overage / 0.3) * 100);
}

function locationScore(property: Property, filters: UserFilters): number {
  if (!filters.neighborhoods || filters.neighborhoods.length === 0) return 100;

  const normalize = (s: string) => s.toLowerCase().trim();
  const requested = filters.neighborhoods.map(normalize);
  const propNeighborhood = normalize(property.neighborhood);

  if (requested.includes(propNeighborhood)) return 100;

  // Barrios adyacentes conocidos de CABA (pares bidireccionales)
  const adjacent: [string, string][] = [
    ["palermo", "villa crespo"],
    ["palermo", "belgrano"],
    ["palermo", "recoleta"],
    ["villa crespo", "almagro"],
    ["almagro", "caballito"],
    ["caballito", "flores"],
    ["recoleta", "barrio norte"],
    ["san telmo", "monserrat"],
    ["san telmo", "la boca"],
    ["belgrano", "núñez"],
    ["colegiales", "palermo"],
    ["colegiales", "belgrano"],
  ];

  for (const [a, b] of adjacent) {
    if (
      (requested.includes(a) && propNeighborhood === b) ||
      (requested.includes(b) && propNeighborhood === a)
    ) {
      return 50;
    }
  }

  return 0;
}

function sizeScore(property: Property, filters: UserFilters): number {
  const { min_rooms, max_rooms } = filters;
  const rooms = property.rooms;

  if (!min_rooms && !max_rooms) return 100;

  const inRange =
    (!min_rooms || rooms >= min_rooms) && (!max_rooms || rooms <= max_rooms);
  if (inRange) return 100;

  const diff = min_rooms
    ? Math.max(0, min_rooms - rooms)
    : Math.max(0, rooms - (max_rooms ?? rooms));
  if (diff === 1) return 50;
  return 0;
}

function qualityScore(property: Property): number {
  let score = 0;

  // Fotos: máximo 40 pts (≥10 fotos = full)
  const photoScore = Math.min(40, (property.photo_count / 10) * 40);
  score += photoScore;

  // Descripción: máximo 30 pts (≥300 chars = full)
  const descLen = property.description?.length ?? 0;
  const descScore = Math.min(30, (descLen / 300) * 30);
  score += descScore;

  // Datos completos: 30 pts
  if (property.expensas_ars !== null) score += 15;
  if (property.sqm_total !== null) score += 15;

  return Math.round(score);
}

function redFlagScore(property: Property): number {
  // Empieza en 100, penaliza por cantidad de red flags
  // Estimación: cada flag promedio resta ~15 pts
  const penalty = property.red_flag_counts * 15;
  return Math.max(0, 100 - penalty);
}

function valueScore(property: Property, stats: NeighborhoodStats | null): number {
  if (!stats || !property.price_per_sqm) return 50; // sin datos suficientes: neutral

  const ratio = property.price_per_sqm / stats.median_price_per_sqm;

  if (ratio <= 0.85) return 100;  // 15%+ por debajo de la mediana: excelente valor
  if (ratio <= 1.0) return 85;   // por debajo de la mediana
  if (ratio <= 1.15) return 60;  // hasta 15% arriba: aceptable
  if (ratio <= 1.5) return 30;   // hasta 50% arriba: caro
  return 0;                       // outlier alto
}

// --- Score final ---

export function calculateScore(
  property: Property,
  filters: UserFilters,
  neighborhoodStats: NeighborhoodStats | null = null
): ScoreBreakdown {
  const budget = budgetScore(property, filters);
  const location = locationScore(property, filters);
  const size = sizeScore(property, filters);
  const quality = qualityScore(property);
  const red_flags = redFlagScore(property);
  const value = valueScore(property, neighborhoodStats);

  const total = Math.round(
    budget * 0.25 +
    location * 0.20 +
    size * 0.15 +
    quality * 0.15 +
    red_flags * 0.15 +
    value * 0.10
  );

  return { budget, location, size, quality, red_flags, value, total };
}
