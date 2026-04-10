# COPILOTO INMOBILIARIO — Guía Técnica del MVP

> **Documento de arquitectura, stack, ejecución y plan de acción**
> Mercado: CABA • Equipo: 1 dev • Presupuesto: Mínimo • Marzo 2026

---

## 1. Definición Exacta del MVP

### Problema que resuelve

Buscar departamento en CABA es una experiencia fragmentada y agotadora. El usuario entra a ZonaProp, Argenprop y MercadoLibre, aplica los mismos filtros básicos, recibe cientos de resultados genéricos, y pierde horas descartando avisos malos, calculando costos reales, y comparando opciones sin herramientas. El MVP resuelve esto: el usuario describe qué busca en lenguaje natural, y el sistema le devuelve una selección rankeada con scores, costo total estimado y alertas sobre posibles red flags.

### Usuario inicial

Persona de 25 a 40 años buscando alquilar en CABA. Perfil tech-savvy, frustrándose con portales. Probablemente trabaja en tech, diseño o servicios profesionales. Arrancamos con alquiler porque el ciclo de decisión es más corto que compra, hay más volumen de búsquedas activas, y los red flags son más evidentes.

### Input del usuario

Un prompt en lenguaje natural. Ejemplos:

> *"Busco monoambiente o 2 ambientes en Palermo o Villa Crespo, hasta 400 USD, con buena luz y cerca del subte. No quiero expensas altas."*

> *"Quiero algo para vivir solo, tranquilo, que pueda ir caminando a trabajar a Microcentro, máximo 500 USD todo incluido."*

### Output del sistema

Una respuesta conversacional que incluye:

- **Top 5–10 propiedades rankeadas:** ordenadas por score de compatibilidad, no por fecha ni precio.
- **Score de compatibilidad:** de 0 a 100 para cada propiedad, con explicación breve de por qué.
- **Costo total estimado:** alquiler + expensas + estimación de servicios.
- **Red flags:** alertas visibles si el aviso tiene señales sospechosas.
- **Link al aviso original:** para que el usuario pueda verificar.

### Qué debe funcionar sí o sí en la v1

- Interpretación de un prompt en lenguaje natural y extracción de filtros estructurados.
- Búsqueda sobre una base de propiedades scrapeadas y normalizadas de CABA.
- Ranking por compatibilidad real, no por orden del portal.
- Cálculo y visualización del costo total estimado.
- Detección y display de red flags básicos.
- Interfaz conversacional mínima funcional.

### Qué queda explícitamente fuera del MVP

- Búsqueda por estilo de vida ("zona tranquila pero no muerta"). Requiere datos de contexto urbano que no tenemos.
- Historial de precios y trazabilidad del mercado. Requiere meses de scraping histórico.
- Workflow post-búsqueda (shortlist, agendar visitas, compartir). Es feature, no core.
- Motor de decisión avanzado (simulaciones, comparaciones automáticas).
- Deduplicación cross-portal. Es valiosa pero compleja; v1 opera sobre un portal principal.
- Autenticación de usuarios. En v1 es anónimo o con auth básico para guardar búsquedas.
- App móvil nativa. La web responsive es suficiente.

---

## 2. Propuesta de Stack Inicial

Cada decisión está tomada considerando tu perfil: frontend avanzado en React/Next.js, experiencia con Supabase, cero backend clásico, cero IA. La prioridad es velocidad de ejecución, no elegancia arquitectónica.

| Capa | Tecnología | Por qué | Riesgo / Limitación |
|------|-----------|---------|---------------------|
| **Frontend** | Next.js 14+ (App Router) + Tailwind | Ya lo dominás. App Router te da server components y API routes en el mismo repo. No pierdas tiempo aprendiendo otro framework. | Ninguno relevante para el MVP. |
| **Backend / API** | Next.js API Routes + Route Handlers | No necesitás un backend separado. Los API routes de Next manejan la lógica de negocio: recibir el prompt, llamar a OpenAI, consultar Supabase, calcular scores, devolver respuesta. Es suficiente para el MVP. | Si escalás mucho, vas a querer separar el backend. Pero para validar, sobra. |
| **Base de datos** | Supabase (PostgreSQL) | Ya lo conocés. PostgreSQL es ideal para queries complejos de filtrado y ranking. Supabase te da auth, storage, realtime y edge functions gratis en el free tier. | Free tier tiene límite de 500MB de DB. Suficiente para 50K propiedades de CABA. |
| **Auth** | Supabase Auth (magic link) | Gratis, integrado, sin fricción. Magic link elimina passwords. Pero en v1 podés arrancar sin auth y agregarlo cuando necesites guardar búsquedas. | Ninguno. |
| **Scraping** | Python + Playwright + Supabase | Python es el estándar para scraping. Playwright maneja SPAs con JS rendering. Guardás directo en Supabase. Correlo como un script local o un cron job. | Los portales pueden bloquear scraping. Rotá user agents y usá delays. Es el riesgo más grande del proyecto. |
| **LLM** | OpenAI API (GPT-4o-mini) | Más barato que GPT-4o, suficientemente bueno para extraer filtros de un prompt. Para v1 no necesitás más. Costo estimado: menos de 5 USD/mes con uso moderado. | Dependencia de tercero. Si OpenAI cae, tu producto cae. Aceptable para MVP. |
| **Hosting** | Vercel (free tier) | Ya conocés Next.js en Vercel. Deploy automático desde GitHub. Free tier alcanza para MVP. | Límite de 10s en serverless functions en free tier. Si el LLM tarda más, necesitás Vercel Pro (20 USD/mes) o usar streaming. |
| **Observabilidad** | Supabase logs + Vercel logs + console.log | En v1, no necesitás Datadog ni Sentry. Los logs nativos de Supabase y Vercel alcanzan. Logueá cada query del usuario y cada respuesta del LLM en una tabla de Supabase. | No tenés alertas automáticas. Revisá logs manualmente los primeros meses. |

### Costo mensual estimado del stack

| Servicio | Plan | Costo |
|----------|------|-------|
| Vercel | Free / Pro si necesitás más timeout | 0–20 USD |
| Supabase | Free tier | 0 USD |
| OpenAI API | GPT-4o-mini, uso moderado | 3–5 USD |
| Dominio | .com o .ar | 10–15 USD/año |
| Scraping (infra) | Script local o GitHub Actions | 0 USD |
| **TOTAL ESTIMADO** | | **3–40 USD/mes** |

---

## 3. Arquitectura Inicial del Sistema

El flujo completo tiene dos procesos independientes: la ingesta de datos (scraping) que corre offline, y el flujo de búsqueda que corre en tiempo real cuando el usuario hace un query.

### Proceso 1: Ingesta de datos (offline)

Este proceso corre una o dos veces por día como un cron job. No depende del usuario.

1. El scraper en Python navega las páginas de listados de ZonaProp (portal principal para v1). Extrae: título, precio, expensas, m2, ambientes, dirección, barrio, descripción, fotos (URLs), fecha de publicación, URL del aviso.
2. El normalizador limpia y estructura los datos: convierte precios a USD si están en pesos, parsea expensas, extrae m2 totales y cubiertos, categoriza el barrio, calcula precio/m2.
3. El detector de red flags corre reglas básicas sobre cada propiedad: pocas fotos, precio outlier para la zona, expensas faltantes, descripción corta, etc. Guarda un array de flags en la DB.
4. Los datos limpios se insertan o actualizan en Supabase (tabla "properties"). Si la propiedad ya existe (match por URL), se actualiza; si no, se crea.

### Proceso 2: Flujo de búsqueda (real-time)

1. El usuario escribe su prompt en la interfaz conversacional.
2. El frontend envía el prompt al API route de Next.js (`/api/search`).
3. El API route envía el prompt a OpenAI (GPT-4o-mini) con un system prompt que le pide extraer filtros estructurados en JSON: barrios, precio máximo, ambientes, requisitos especiales, prioridades del usuario. **El LLM NO busca propiedades; solo interpreta la intención.**
4. Con los filtros estructurados, el backend arma una query SQL a Supabase: filtra por barrio, rango de precio, ambientes mínimos. Esto devuelve un pool de candidatos (20-50 propiedades).
5. El backend calcula el **score de compatibilidad** para cada candidato usando lógica determinística (no LLM): match de presupuesto, match de ubicación, calidad del aviso, red flags, costo total estimado. Cada factor tiene un peso. El resultado es un score de 0 a 100.
6. El backend ordena por score y toma las top 10.
7. El backend envía las top 10 propiedades con sus scores al LLM con un segundo prompt: "Explicale al usuario por qué estas propiedades son las mejores para lo que pidió. Sé conciso y útil." El LLM genera una respuesta conversacional.
8. El frontend muestra la respuesta del copilot + las cards de propiedades con scores, costos y red flags.

> **Principio clave: el LLM interpreta y comunica. La lógica de búsqueda, scoring y red flags es software tradicional. Esto hace el sistema predecible, debuggeable y barato.**

---

## 4. Diseño del Sistema de Datos

### Tabla: `properties`

Entidad principal. Una fila por cada aviso scrapeado.

| Campo | Tipo | Notas |
|-------|------|-------|
| `id` | uuid (PK) | Generado automáticamente |
| `source_url` | text (unique) | URL del aviso original. Clave para dedup. |
| `source` | text | "zonaprop", "argenprop", etc. |
| `title` | text | Título del aviso |
| `price_usd` | numeric | Precio normalizado a USD |
| `price_original` | numeric | Precio tal cual aparece en el aviso |
| `currency` | text | "USD" o "ARS" |
| `expensas_ars` | numeric | Expensas en pesos (nullable) |
| `rooms` | integer | Cantidad de ambientes |
| `sqm_total` | numeric | M2 totales (nullable) |
| `sqm_covered` | numeric | M2 cubiertos (nullable) |
| `neighborhood` | text | Barrio normalizado |
| `address` | text | Dirección (nullable) |
| `lat` | numeric | Latitud (nullable, para futuro) |
| `lng` | numeric | Longitud (nullable, para futuro) |
| `description` | text | Descripción completa del aviso |
| `photo_count` | integer | Cantidad de fotos |
| `photo_urls` | jsonb | Array de URLs de fotos |
| `amenities` | jsonb | Array: balcón, parrilla, pileta, etc. |
| `property_type` | text | depto, PH, casa, monoambiente |
| `operation` | text | alquiler, venta |
| `price_per_sqm` | numeric | Calculado: price_usd / sqm_total |
| `red_flags` | jsonb | Array de flags detectados |
| `red_flag_count` | integer | Cantidad de red flags |
| `listing_date` | date | Fecha de publicación estimada |
| `scraped_at` | timestamp | Último scraping |
| `is_active` | boolean | Si sigue activo en el portal |
| `raw_data` | jsonb | Dump del HTML/JSON crudo para reprocesar |

### Tabla: `search_logs`

Cada búsqueda del usuario. Crucial para aprender y mejorar.

| Campo | Tipo | Notas |
|-------|------|-------|
| `id` | uuid (PK) | |
| `user_prompt` | text | El prompt original del usuario |
| `extracted_filters` | jsonb | Lo que el LLM extrajo |
| `results_count` | integer | Cuántas propiedades se encontraron |
| `top_results` | jsonb | IDs y scores de las top 10 |
| `llm_response` | text | La respuesta generada |
| `llm_cost_usd` | numeric | Costo del LLM en esta query |
| `duration_ms` | integer | Tiempo total de respuesta |
| `created_at` | timestamp | |

### Tabla: `neighborhood_stats`

Estadísticas por barrio para calcular outliers y scores contextuales.

| Campo | Tipo | Notas |
|-------|------|-------|
| `neighborhood` | text (PK) | Barrio normalizado |
| `median_price_usd` | numeric | Mediana de precio |
| `median_expensas` | numeric | Mediana de expensas |
| `avg_price_per_sqm` | numeric | Precio/m2 promedio |
| `listing_count` | integer | Cantidad de avisos activos |
| `updated_at` | timestamp | |

### Datos estructurados vs calculados

- **Estructurados (se guardan del scraping):** precio, expensas, m2, ambientes, barrio, fotos, descripción, URL. Son datos crudos que vienen del portal.
- **Calculados (se derivan y persisten):** price_per_sqm, red_flags, red_flag_count, neighborhood_stats. Se recalculan con cada corrida de scraping.
- **On-demand (se calculan en cada query):** score de compatibilidad, costo total estimado, respuesta del copilot. Dependen del perfil del usuario y no tiene sentido persistirlos.

---

## 5. Diseño del Agente Copilot

### Qué hace el LLM

En el MVP, el LLM tiene exactamente dos trabajos:

**Trabajo 1 — Extracción de filtros:** Recibe el prompt del usuario y devuelve un JSON estructurado con los filtros extraídos. Ejemplo: `{"neighborhoods": ["Palermo", "Villa Crespo"], "max_price_usd": 400, "min_rooms": 1, "max_rooms": 2, "priorities": ["buena luz", "cerca subte"], "deal_breakers": ["expensas altas"]}`.

**Trabajo 2 — Generación de respuesta:** Recibe las top 10 propiedades ya rankeadas con sus scores y genera una explicación conversacional de por qué son las mejores opciones.

### Qué NO debe hacer el LLM

- NO busca en la base de datos. Las queries SQL las arma el backend con lógica determinística.
- NO calcula scores. El scoring es una función matemática en tu código.
- NO decide qué propiedades mostrar. El ranking es software.
- NO genera datos que no existen. Si no hay precio, el backend lo marca como dato faltante; el LLM no inventa.
- NO evalúa red flags. Las reglas de red flags son determinísticas.

> **Regla de oro: si se puede resolver con un IF o una fórmula, no usarás el LLM. El LLM es caro, lento e impredecible. Reservalo para lo que realmente necesita entender lenguaje natural.**

### System prompt para extracción de filtros (ejemplo)

```
Sos un asistente que extrae filtros de búsqueda inmobiliaria de un texto en lenguaje natural.
Respondé SOLO con un JSON válido, sin explicación.
Los campos posibles son:
- neighborhoods (array de barrios de CABA)
- min_price_usd, max_price_usd
- min_rooms, max_rooms
- property_type (depto/ph/casa/monoambiente)
- priorities (array de cosas importantes para el usuario)
- deal_breakers (array de cosas que no quiere)
Si un campo no se menciona, no lo incluyas. No inventes datos.
```

### System prompt para respuesta del copilot (ejemplo)

```
Sos un copiloto inmobiliario que ayuda a encontrar departamentos en Buenos Aires.
Te voy a pasar una lista de propiedades ya rankeadas con sus scores.
Tu trabajo es explicarle al usuario de forma clara y útil por qué estas opciones
son buenas para lo que busca. Sé directo. Mencioná los puntos fuertes y las alertas
de cada opción. No inventes información que no esté en los datos.
Si una propiedad tiene red flags, mencionalos honestamente.
```

### Cómo evitar alucinaciones

- El LLM nunca recibe la query SQL ni accede a la DB directamente. Solo recibe datos curados.
- Pedile JSON estricto en la extracción de filtros y validalo con un schema en el backend.
- En la generación de respuesta, pasale solo los datos que querés que use, formateados explícitamente.
- Si el LLM genera algo que contradice los datos, el frontend prioriza los datos estructurados que muestra en las cards.

---

## 6. Score de Compatibilidad

El score es un número de 0 a 100 que mide qué tan bien una propiedad se ajusta a lo que el usuario pidió. No es un "puntaje de calidad" genérico; es específico al query del usuario.

### Variables que entran al score

| Variable | Fuente | Peso v1 | Cómo se calcula |
|----------|--------|---------|-----------------|
| Match de presupuesto | Prompt + DB | 25% | 100 si está dentro del rango. Decrece linealmente si excede (0 a +30% = penalidad gradual, +30% = 0 puntos). |
| Match de ubicación | Prompt + DB | 20% | 100 si el barrio está en los pedidos. 50 si es barrio adyacente. 0 si no. |
| Match de tamaño/ambientes | Prompt + DB | 15% | 100 si los ambientes están en el rango pedido. 50 si difiere en 1. 0 si difiere en más. |
| Calidad del aviso | DB (calculado) | 15% | Basado en: cantidad de fotos (más = mejor), largo de descripción, datos completos (m2, expensas informadas). |
| Red flags (penalización) | DB | 15% | Empieza en 100. Cada red flag resta puntos según severidad. Precio sospechoso: -30. Pocas fotos: -15. Expensas faltantes: -10. |
| Precio/m2 vs zona | DB + stats | 10% | 100 si está en la mediana. Bonus si está por debajo. Penalidad si está muy arriba. |

### Fórmula v1

```
score = (budget_score * 0.25) + (location_score * 0.20) + (size_score * 0.15)
      + (quality_score * 0.15) + (redflag_score * 0.15) + (value_score * 0.10)
```

Cada sub-score va de 0 a 100. El resultado final también. Simple, transparente y fácil de debuggear.

### Cómo iterar después

- Usar los search_logs para ver si los usuarios hacen clic en las propiedades top-ranked o bajan en la lista.
- Si bajan, los pesos están mal. Ajustar manualmente primero; después considerar optimización automática.
- Agregar variables nuevas como prioridades específicas del prompt: "buena luz" podría mapear a orientación norte + piso alto + fotos luminosas.
- Eventualmente, incorporar feedback explícito del usuario: "esta me gustó" / "esta no" para personalizar pesos.

---

## 7. Costo Total Estimado

El costo total es uno de los diferenciales más fuertes del MVP. Ningún portal muestra esto de forma clara.

### Componentes del costo total

| Componente | Fuente | Manejo en v1 |
|-----------|--------|--------------|
| Alquiler mensual | Scraping directo | Dato primario. Normalizado a USD. |
| Expensas | Scraping directo | Si están informadas, se suman. Si no, se estima con la mediana del barrio + tipo de edificio y se marca como "estimado". |
| Servicios básicos | Estimación por tabla | Usarás una tabla fija: monoambiente ~25K ARS, 2 amb ~35K ARS, 3 amb ~45K ARS (luz + gas + agua + internet). Actualizarla mensualmente. |
| ABL / impuestos | Estimación por zona | Opcional en v1. Si lo incluís, usá rangos por barrio. |
| Costo de ingreso (una vez) | Regla estándar | Comisión inmobiliaria + depósito + primer mes. Podrías mostrarlo como dato separado. |

### Cómo manejar datos faltantes

Regla simple: mostrá lo que tenés y marcá lo que estimás. Nunca presentés una estimación como dato real.

En la UI: *"Costo total estimado: ~520 USD/mes (alquiler 400 + expensas 80 + servicios ~40 estimado)"*. El usuario entiende qué es dato y qué es estimación. Eso genera confianza.

---

## 8. Red Flags Iniciales

Cada red flag es una regla simple que corre sobre los datos scrapeados. No se necesita IA para esto en v1.

| Red Flag | Cómo detectar en v1 | Regla fija vs IA | Confianza |
|----------|---------------------|------------------|-----------|
| Precio sospechosamente bajo | Comparar price_per_sqm contra avg del barrio. Si está 40%+ abajo de la mediana, flag. | Regla fija (estadística) | Alta |
| Pocas fotos | `photo_count < 3` | Regla fija | Alta |
| Descripción vaga/corta | `len(description) < 100` caracteres | Regla fija | Media |
| Expensas no informadas | `expensas_ars IS NULL` | Regla fija | Alta |
| M2 inconsistentes | `sqm_covered > sqm_total`, o `sqm_total < 15` para depto | Regla fija | Alta |
| Publicación vieja | listing_date > 90 días atrás, o scraping sin cambios por 60+ días | Regla fija | Media |
| Precio/m2 outlier alto | `price_per_sqm > 1.5x` mediana del barrio | Regla fija (estadística) | Media |
| Datos contradictorios | Título dice "3 amb" pero rooms = 2. O descripción menciona "sin expensas" pero expensas > 0. | Regla fija + regex simple | Media-Baja |

### Visualización en la UI

Cada propiedad muestra sus red flags como badges: un chip rojo con el texto del flag. Si tiene 0 red flags, mostrá un chip verde de "aviso completo". El red_flag_count también afecta el score de compatibilidad.

---

## 9. Roadmap Técnico por Fases

### Fase 0: Preparación (Semana 1)

**Objetivo:** Tener el entorno listo y las decisiones tomadas.

- Setup del repo (Next.js + Tailwind + TypeScript).
- Setup de Supabase: crear proyecto, definir tablas, configurar Row Level Security básico.
- Primer script de scraping funcional: extraer 10 propiedades de ZonaProp manualmente.
- Primer llamada a OpenAI API funcionando: enviar un prompt, recibir JSON.

**No hacer:** no diseñar UI, no pensar en auth, no pensar en deploy, no pensar en múltiples portales.

**Criterio para avanzar:** tenés 10 propiedades en Supabase y un script que le manda un prompt a OpenAI y recibe filtros en JSON.

### Fase 1: MVP Funcional (Semanas 2–4)

**Objetivo:** Un flujo end-to-end donde alguien escribe un prompt y recibe propiedades rankeadas.

- Scraper completo de ZonaProp CABA: alquileres, departamentos. Corrida manual.
- Normalizador: limpiar precios, parsear expensas, normalizar barrios.
- Red flags básicos: al menos 5 de los 8 definidos arriba.
- API route `/api/search`: recibe prompt, llama a OpenAI para filtros, busca en Supabase, calcula scores, llama a OpenAI para respuesta, devuelve todo.
- UI mínima: input de texto + lista de resultados con cards (score, precio, costo total, red flags, link).
- Deploy en Vercel.

**No hacer:** no perfeccionar UI, no agregar auth, no deduplicar entre portales, no historial.

**Criterio para avanzar:** 5 personas reales lo usan y te dan feedback sobre si los resultados son útiles.

### Fase 2: Mejora de Calidad (Semanas 5–8)

**Objetivo:** Que los resultados sean realmente buenos y la experiencia sea usable.

- Mejorar scraper: más datos, manejo de errores, dedup básica, correr como cron.
- Refinar scoring basado en feedback real de usuarios.
- Mejorar UI: diseño pulido, responsive, loading states, error handling.
- Agregar auth con Supabase para guardar búsquedas.
- Agregar neighborhood_stats para contextualizar mejor los scores.
- Analytics básicos: cuántas búsquedas/día, qué barrios más buscados, retention.

### Fase 3: Features Diferenciales (Semanas 9–16)

**Objetivo:** Agregar features que realmente diferencien del portal básico.

- Agregar segundo portal (Argenprop). Deduplicación cross-portal.
- Historial básico: mostrar si una propiedad bajó de precio o lleva mucho publicada.
- Búsqueda por estilo de vida (requiere datos de POIs y transporte público).
- Comparación side-by-side de 2–3 propiedades.
- Shortlist: guardar favoritos y compartir.

**No hacer todavía:** no app nativa, no monetización, no workflow completo post-búsqueda.

---

## 10. Orden de Aprendizaje Recomendado

Organizado por urgencia. Lo que necesitás ESTA SEMANA primero.

### Semana 1: Lo crítico para arrancar

#### AI Engineering (prioridad máxima)

- **Cómo funciona la API de OpenAI:** messages, system prompt, temperatura, max_tokens. Es una API REST normal. Leé la documentación oficial, hacé 10 llamadas de prueba.
- **Structured outputs:** cómo forzar al LLM a devolver JSON válido. OpenAI tiene `response_format: { type: "json_object" }`. Aprendelo bien porque es el corazón de tu extractor de filtros.
- **Prompt engineering básico:** cómo escribir system prompts claros, cómo dar ejemplos (few-shot), cómo pedir formato específico. No necesitás un curso; necesitás practicar con 20 prompts distintos.

#### Scraping (prioridad alta)

- **Python básico** si no lo sabés: variables, funciones, loops, requests, JSON. Podés aprenderlo en 2 días.
- **Playwright o BeautifulSoup:** Playwright si el portal tiene JS rendering; BeautifulSoup si es HTML estático. Empezá con BeautifulSoup que es más simple.
- **Cómo inspeccionar una página web** con DevTools del browser para encontrar selectores CSS.

#### Supabase (refuerzo)

- Revisá cómo hacer queries con filtros desde JavaScript: `supabase.from('properties').select().gte('price_usd', x).in('neighborhood', [...])`.
- Row Level Security: entendé cómo funciona aunque en v1 probablemente sea público.

### Semanas 2–4: Lo necesario para el MVP

#### Backend / API design

- Cómo estructurar API routes en Next.js App Router. Son archivos `route.ts` en la carpeta `app/api/`.
- Validación de datos: usá Zod para validar el JSON que devuelve el LLM y los parámetros de entrada.
- Manejo de errores: qué hacer si OpenAI falla, si Supabase está lento, si el LLM devuelve basura.

#### Ranking y search

- Entendé qué es un scoring function: una función que toma una propiedad + un query y devuelve un número.
- Entendé normalización de scores: cómo llevar todo a una escala de 0 a 100.
- Entendé weighted average: es multiplicar cada score parcial por su peso y sumar. Literal aritmética básica.

### Semanas 5+: Lo que podés postergar

#### Observabilidad

- Loggear todo en search_logs es suficiente para v1. Después podés aprender sobre Sentry para errores, PostHog para analytics de producto, y Langfuse para monitoreo de LLM.

#### Data engineering

- Cron jobs, pipelines de datos, ETL. Lo necesitás cuando el scraper tenga que correr automáticamente. GitHub Actions puede ser tu primer cron.

#### Producto

- Leé sobre product-led growth y cómo medir si la experiencia conversacional realmente mejora la búsqueda. Pero primero construí; después optimizá.

---

## 11. Riesgos Reales

| Riesgo | Por qué es riesgo | Mitigación v1 |
|--------|-------------------|---------------|
| **Scraping bloqueado** | ZonaProp puede bloquear tu IP, cambiar su HTML, o meter captchas. Tu producto depende 100% de sus datos. | Rotá user-agents. Usá delays aleatorios (2-5s entre requests). Scrapeá de noche. Tené un fallback manual para cargar datos si falla. Evaluá si Argenprop es más fácil de scrapear como alternativa. |
| **Datos sucios o incompletos** | Precios en pesos sin aclarar, expensas no informadas, m2 inventados. Si tus datos son malos, tu scoring es inútil. | Normalización agresiva. Si un dato es sospechoso, marcarlo como no confiable en vez de usarlo. Las red flags mitigan esto parcialmente. Priorizá calidad sobre cantidad: mejor 2000 propiedades limpias que 10000 sucias. |
| **LLM devuelve basura** | GPT puede malinterpretar el prompt, devolver JSON inválido, inventar barrios, o alucinar filtros. | Validación estricta con Zod del JSON de respuesta. Si falla validación, reintentar una vez. Si falla dos veces, devolver error al usuario. Nunca confiar ciegamente en el output del LLM. |
| **Costo del LLM escala** | Si tenés muchos usuarios, 2 llamadas a GPT-4o-mini por búsqueda puede sumar. | GPT-4o-mini es muy barato (~0.15 USD/M tokens input). Con 1000 búsquedas/día serían ~2 USD/día. Si llegás a ese problema, es un buen problema. Cacheá extracciones de filtros para prompts similares. |
| **UX inferior a portales** | Si la experiencia conversacional es más lenta o menos precisa que poner filtros en ZonaProp, nadie lo va a usar. | El valor no es ser más rápido; es ser más inteligente. Si mostrás mejores resultados con scores claros y red flags, el usuario acepta esperar 5 segundos más. Pero si los resultados son malos, perdiste. |
| **Competencia de portales grandes** | ZonaProp o MeLi podrían agregar IA a sus búsquedas mañana. | Ellos tienen datos pero son lentos para innovar. Tu ventaja es velocidad de iteración y foco en UX. Además, vos podés ser cross-portal; ellos no. |
| **No hay product-market fit** | Puede que el matching inteligente no resuelva un dolor real, o que la gente prefiera scrollear. | Por eso el MVP es chico. Validá con 20-30 usuarios reales antes de invertir más de 4 semanas. Si el feedback es tibio, pivoteá o matalo rápido. |

---

## 12. Recomendación Final como CTO

### Por dónde empezar ESTA semana

No empieces por el frontend. No empieces por la UI. Empezá por los datos y la inteligencia. Sin datos limpios y un scoring que funcione, tu interfaz bonita no vale nada.

### Qué construir primero

1. Scraper funcional que mete 500+ propiedades en Supabase.
2. Script de normalización que limpia esos datos.
3. Función de scoring que toma un query manual y rankea propiedades.
4. Integración con OpenAI para extraer filtros de un prompt.
5. API route que conecta todo el flujo.
6. UI mínima para probar el flujo end-to-end.

### Qué validar primero

Una sola pregunta: cuando le mostrás a un usuario las 10 propiedades que el sistema eligió, ¿son mejores que las 10 primeras de ZonaProp con los mismos filtros? Si sí, tenés algo. Si no, ajustá scoring y datos antes de tocar cualquier otra cosa.

### Qué evitar

- No construyas UI polished antes de tener datos confiables.
- No agregues auth, onboarding, o features sociales antes de validar el core.
- No intentes scrapear 5 portales. Empezá con uno solo.
- No uses GPT-4o para todo; GPT-4o-mini alcanza y es 20x más barato.
- No construyas un chat con memoria/historial. Un input, una respuesta. Iteralo después.
- No te quedes semanas perfeccionando el scraper. "Suficientemente bueno" es suficiente para validar.

### Stack final elegido

Next.js 14 (App Router) + Tailwind + TypeScript para frontend y API. Supabase para DB, auth y storage. Python + BeautifulSoup/Playwright para scraping. OpenAI GPT-4o-mini para extracción de filtros y generación de respuestas. Vercel para deploy. GitHub para repo y CI.

---

## Plan de Acción: 30 Días

40 horas/semana. Cada día marca la prioridad principal. El objetivo es llegar al día 30 con un MVP funcional que puedas poner delante de usuarios reales.

### Semana 1: Cimientos (datos + AI básica)

**Meta:** tener datos en la DB y poder hablar con OpenAI.

| Día | Foco | Entregable |
|-----|------|-----------|
| 1 (Lun) | Setup del entorno | Repo Next.js + TypeScript + Tailwind creado. Proyecto Supabase creado. Tablas properties y search_logs definidas con el schema de la sección 4. |
| 2 (Mar) | Aprender Python básico + scraping | Python instalado. Primer script que hace request a una página de ZonaProp y extrae título y precio de 1 aviso. |
| 3 (Mié) | Scraper v0.1 | Script que recorre una página de listados y extrae datos de 20 propiedades. Guardarlos en un JSON local. |
| 4 (Jue) | Normalización + carga en Supabase | Script que limpia los datos (normaliza precios a USD, parsea expensas, normaliza barrios) y los inserta en Supabase. |
| 5 (Vie) | OpenAI API | Script Node.js que envía un prompt de búsqueda a GPT-4o-mini y recibe filtros en JSON. Probar 10 prompts distintos y verificar que el JSON sea consistente. |
| 6-7 (Fin de semana) | Scraper v0.5 | Ampliar scraper a 5-10 páginas de resultados. Tener 200-500 propiedades en Supabase. Correr normalización sobre todas. |

### Semana 2: Inteligencia (scoring + red flags + API)

**Meta:** el flujo de búsqueda funciona end-to-end sin UI.

| Día | Foco | Entregable |
|-----|------|-----------|
| 8 (Lun) | Función de scoring | Función TypeScript que toma un set de filtros + una propiedad y devuelve un score 0-100 usando los 6 factores definidos en la sección 6. Testearlo con datos reales. |
| 9 (Mar) | Red flags | Script Python que corre sobre todas las propiedades y llena red_flags y red_flag_count. Al menos 5 reglas implementadas. |
| 10 (Mié) | Neighborhood stats | Script que calcula medianas de precio, expensas y precio/m2 por barrio. Llenar tabla neighborhood_stats. |
| 11 (Jue) | API route `/api/search` | Route handler completo: recibe prompt → llama OpenAI → extrae filtros → busca en Supabase → calcula scores → ordena → devuelve top 10 como JSON. Testearlo con curl o Postman. |
| 12 (Vie) | Respuesta del copilot | Agregar segunda llamada a OpenAI: pasarle las top 10 y que genere la respuesta conversacional. El endpoint ahora devuelve: propiedades + scores + respuesta del copilot. |
| 13-14 (Fin de semana) | Testing y refinamiento | Probar 20 queries distintos. Revisar si los scores tienen sentido. Ajustar pesos y prompts. Fixear bugs obvios. |

### Semana 3: Interfaz + integración

**Meta:** un producto usable que alguien puede probar en su browser.

| Día | Foco | Entregable |
|-----|------|-----------|
| 15 (Lun) | UI: página principal | Input de búsqueda conversacional + botón. Layout limpio y responsive. Pantalla de loading mientras procesa. |
| 16 (Mar) | UI: resultados | Cards de propiedades con: título, precio, costo total, score (visual), barrio, red flags (badges). Respuesta del copilot arriba de los resultados. |
| 17 (Mié) | UI: detalle y links | Click en card muestra más info. Link al aviso original. Mostrar desglose del costo total. Mostrar explicación del score. |
| 18 (Jue) | Streaming de respuesta | Implementar streaming de la respuesta del LLM para que aparezca progresivamente (useEffect + SSE o Vercel AI SDK). Mejora mucho la percepción de velocidad. |
| 19 (Vie) | Deploy en Vercel | Deploy funcional. Dominio temporal. Probar que todo funcione en producción. Fixear issues de timeout o CORS. |
| 20-21 (Fin de semana) | Polishing | Error handling en UI. Empty states. Mobile responsive. Un About o landing mínimo que explique qué es el producto. |

### Semana 4: Validación + iteración

**Meta:** feedback real de usuarios y primer ciclo de mejora.

| Día | Foco | Entregable |
|-----|------|-----------|
| 22 (Lun) | Preparar validación | Definir 5-10 personas para testear (amigos, compañeros, gente en grupos de mudanzas). Preparar un guión simple: "Probá buscar un depto como si estuvieras buscando posta. Después contame qué te pareció." |
| 23-24 (Mar-Mié) | User testing round 1 | 5 personas usan el producto. Observar (screen share si es posible). Anotar: qué prompts escriben, si entienden los resultados, si los scores tienen sentido para ellos, qué les frustra. |
| 25-26 (Jue-Vie) | Iteración basada en feedback | Fixear los 3 problemas más mencionados. Puede ser: scoring malo, prompts mal interpretados, UI confusa, datos viejos. Priorizar impacto. |
| 27-28 (Fin de semana) | Mejorar datos | Correr scraper actualizado. Ampliar cobertura si faltan barrios. Limpiar datos que generaron malos resultados en testing. |
| 29 (Lun) | User testing round 2 | 5 personas más (o las mismas + nuevas). Verificar que las mejoras resolvieron los problemas. |
| 30 (Mar) | Retrospectiva + decisión | Sentarte y responder honestamente: ¿los resultados del copilot son mejores que ZonaProp? ¿Los usuarios dijeron "esto me sirve"? Si sí, seguir construyendo. Si no, analizar si el problema es datos, scoring, o concepto. |

### Después del día 30

Si la validación es positiva, tu siguiente mes debería enfocarse en: automatizar el scraping con un cron, agregar auth para guardar búsquedas, refinar el scoring con datos de uso real, y empezar a pensar en adquisición de usuarios. Si la validación es tibia, dedicale dos semanas más a mejorar datos y scoring antes de agregar cualquier feature nueva. Si la validación es negativa, hablá con los usuarios que lo probaron para entender si el problema es ejecución (arreglable) o concepto (pivot o kill).

---

*Este documento es tu mapa. No lo sigas ciegamente: adaptá las decisiones cuando la realidad te muestre algo que no anticipé. Pero no cambies de stack, no agregues features, y no te distraigas hasta que tengas el flujo end-to-end funcionando. La velocidad de aprendizaje es tu mayor ventaja competitiva. Usála.*