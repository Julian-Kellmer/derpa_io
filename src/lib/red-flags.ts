// Detector de red flags — sección 8 del documento del proyecto
// Corre sobre datos scrapeados. Sin IA, solo reglas determinísticas.

import type { PropertyForFlags } from "@/types/property";
import type { RedFlag } from "@/types/redFlags";

export function detectRedFlags(property: PropertyForFlags): RedFlag[] {
  const flags: RedFlag[] = [];

  // 1. Pocas fotos
  if (property.photo_count < 3) {
    flags.push({
      code: "few_photos",
      label: "Pocas fotos",
      severity: "high",
    });
  }

  // 2. Expensas no informadas
  if (property.expensas_ars === null) {
    flags.push({
      code: "no_expensas",
      label: "Expensas no informadas",
      severity: "high",
    });
  }

  // 3. Descripción corta
  if ((property.description?.length ?? 0) < 100) {
    flags.push({
      code: "short_description",
      label: "Descripción muy corta",
      severity: "medium",
    });
  }

  // 4. M2 inconsistentes
  if (
    property.sqm_covered !== null &&
    property.sqm_total !== null &&
    property.sqm_covered > property.sqm_total
  ) {
    flags.push({
      code: "inconsistent_sqm",
      label: "M2 cubiertos mayores al total",
      severity: "high",
    });
  }

  if (property.sqm_total !== null && property.sqm_total < 15) {
    flags.push({
      code: "sqm_too_small",
      label: "M2 totales sospechosamente bajos",
      severity: "high",
    });
  }

  // 5. Publicación vieja
  if (property.listing_date) {
    const daysSinceListing =
      (Date.now() - property.listing_date.getTime()) / (1000 * 60 * 60 * 24);
    if (daysSinceListing > 90) {
      flags.push({
        code: "old_listing",
        label: "Publicación con más de 90 días",
        severity: "medium",
      });
    }
  }

  return flags;
}
