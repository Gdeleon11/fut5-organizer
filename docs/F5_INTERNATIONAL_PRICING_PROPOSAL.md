# F5 Manager — Propuesta de Catálogo Internacional (v1)

**Estado:** Propuesta — NO activada. Sin cambios de moneda, precios ni cobros hasta aprobación del propietario.
**Dominio principal:** f5manager.lat (sin redirecciones geográficas obligatorias)
**Idioma predeterminado:** Español neutro
**Mercado inicial:** Centroamérica (GT, SV, HN, CR, PA) + MX

---

## 1. Verificación con Recurrente (documentación oficial)

Fuentes consultadas:
- https://docs.recurrente.com/ — API: checkouts, subscriptions, webhooks (Svix)
- https://ayuda.recurrente.com/es/p/como-funciona-cobrar-a-clientes-fuera-de-guatemala
- https://ayuda.recurrente.com/es/p/cual-es-el-costo-de-usar-mi-cuenta-comercial-en-recurrente

Hallazgos clave:

| Característica | Detalle |
|---|---|
| Monedas soportadas | GTQ (quetzales) y USD (dólares) |
| Configuración por checkout | Se elige la moneda al crear el checkout (GTQ o USD) |
| Tarjetas internacionales | Visa/Mastercard de cualquier país sin configuración especial |
| Comisión cuenta comercial (GTQ) | 4.5% + Q2 por transacción exitosa |
| Comisión cuenta comercial (USD) | 4.5% + $0.25 por transacción exitosa |
| Monto mínimo | GTQ 500 (Q5) / USD 100 ($1) por checkout |
| Suscripciones recurrentes | Soportadas vía API y webhooks |
| Transferencias internacionales | US ACH/Wire, MX SPEI, EU SEPA — acreditadas en USD, sin comisión por recibir |
| Webhooks | Svix firmado, idempotencia por svix-id |

Conclusión: **Recurrente soporta nativamente suscripciones en GTQ y USD**, incluidas tarjetas emitidas fuera de Guatemala. No se requiere activación especial para cobros internacionales con tarjeta.

---

## 2. Precios vigentes en Guatemala (conservar sin cambios)

Catálogo actual (servidor, `api/_lib/recurrente.js`):

| Plan | Período | GTQ | Descripción |
|---|---|---|---|
| BASIC | 1 mes | Q10 | Organizador, jugadores gratis |
| BASIC | 3 meses | Q30 | Equivale a Q10/mes |
| BASIC | 6 meses | Q55 | Ahorro vs mensual |
| BASIC | 12 meses | Q100 | Paga 10, disfruta 12 |
| PLUS | 1 mes | Q50 | Sin publicidad (próximamente, no en vivo) |
| PLUS | 3 meses | Q150 | — |
| PLUS | 6 meses | Q275 | — |
| PLUS | 12 meses | Q500 | — |

**Regla:** No alterar suscripciones existentes. Los grupos con plan vigente mantienen su plan y precio hasta el vencimiento.

---

## 3. Propuesta de catálogo internacional (pendiente de aprobación)

### 3.1 Catálogo en GTQ (Centroamérica)

Mantener los mismos precios GTQ para GT, SV, HN, CR, PA. La moneda GTQ es válida en todos estos mercados mediante Recurrente.

| Plan | Período | GTQ | Notas |
|---|---|---|---|
| BASIC | 1 mes | Q10 | Igual que GT |
| BASIC | 3 meses | Q30 | Igual que GT |
| BASIC | 6 meses | Q55 | Igual que GT |
| BASIC | 12 meses | Q100 | Igual que GT |

### 3.2 Catálogo en USD (otros mercados / internacional)

Precios propuestos en USD, equivalentes aproximados a los GTQ vigentes (tipo de cambio referencial Q7.70 = USD 1.00, sujeto a ajuste por Recurrente):

| Plan | Período | USD | Equivalencia GTQ referencial |
|---|---|---|---|
| BASIC | 1 mes | $1.50 | ~Q11.55 |
| BASIC | 3 meses | $4.00 | ~Q30.80 |
| BASIC | 6 meses | $7.00 | ~Q53.90 |
| BASIC | 12 meses | $13.00 | ~Q100.10 |
| PLUS | 1 mes | $6.50 | ~Q50.05 |
| PLUS | 3 meses | $19.50 | ~Q150.15 |
| PLUS | 6 meses | $35.00 | ~Q269.50 |
| PLUS | 12 meses | $65.00 | ~Q500.50 |

**Notas:**
- Los precios USD son una propuesta inicial. Recurrente procesa el monto configurado exactamente; el banco del cliente hace la conversión si su tarjeta es en otra moneda.
- PLUS no se activa en vivo hasta verificar el beneficio "sin publicidad" en producción (`PLUS_LIVE_ENABLED = false` actualmente).
- El mínimo de Recurrente para USD es $1.00; todos los precios propuestos superan el mínimo.

### 3.3 Selección de moneda por país (propuesta)

| País | Moneda predeterminada | Expresión local |
|---|---|---|
| GT | GTQ | chamusca |
| SV | GTQ (o USD) | mascón |
| HN | GTQ (o USD) | potra |
| CR | GTQ (o USD) | mejenga |
| PA | GTQ (o USD) | birria |
| MX | USD | cascarita |
| Otros | USD | partido |

La moneda se selecciona por país detectado o preferencia manual del usuario. El cambio de moneda no se activa hasta aprobación.

---

## 4. Cambios técnicos requeridos (no activados aún)

Cuando se apruebe, los cambios serían:

### Backend (`api/_lib/recurrente.js`)
1. Añadir `USD` como moneda soportada en `PLANS` junto a `GTQ`.
2. Añadir precios USD por plan y período.
3. Actualizar `priceFor()` para devolver `currency` según plan/período seleccionado.
4. Actualizar webhook (`api/subscriptions/webhook.js`): eliminar el hardcode `intent.currency !== "GTQ"` y aceptar la moneda del checkout local.
5. Agregar validación de monto mínimo por moneda (Q5 / $1).

### Frontend (`frontend/src/billing/pricing.js`)
1. Añadir precios USD en `PRICES`.
2. Añadir `formatUSD()` o hacer `formatQ` parametrizable por moneda.
3. Actualizar `LandingPage` y `GroupBillingPanel` para seleccionar moneda según país.

### Configuración de Vercel
1. Añadir variables `RECURRENTE_SECRET_KEY` y `RECURRENTE_WEBHOOK_SECRET` para el entorno LIVE (si no existen ya).
2. Mantener `PLUS_LIVE_ENABLED = false` hasta verificar el beneficio ad-free.

---

## 5. Restricciones respetadas

- ✅ No se modifican grupos, partidos, estadísticas ni datos financieros existentes.
- ✅ No se crean nuevas aplicaciones.
- ✅ No se activa publicidad ni cobros.
- ✅ No se alteran suscripciones existentes.
- ✅ Se preserva el trabajo de códigos promocionales (F5-AMIGO30, branch `feat/f5-promotional-codes-v1`).
- ✅ Se trabaja sobre el commit activo en Production (rama `feat/f5-promotional-codes-v1`).
- ✅ Los precios vigentes de Guatemala se conservan sin cambios.

---

## 6. Próximos pasos (tras aprobación)

1. Revisar y ajustar precios USD propuestos según tipo de cambio actual y estrategia comercial.
2. Implementar cambios en backend y frontend (moneda USD, catálogo internacional).
3. Activar en Preview/Staging con Sandbox de Recurrente (modo test).
4. QA: checkout en USD, webhook, activación de suscripción.
5. Desplegar en Production con `BILLING_PILOT_GROUP_IDS` restringido (fail-closed).
6. Abrir progresivamente por país según aceptación.
