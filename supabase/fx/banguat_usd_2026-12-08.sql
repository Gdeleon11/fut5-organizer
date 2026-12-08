-- Tasa de cambio de referencia oficial Banguat (USD→GTQ) para revenue_consolidated_gtq.
-- Fuente: Banco de Guatemala, servicio web TipoCambioDia, fecha 08/12/2026, referencia 7.6518.
-- Aplicar en Production DESPUÉS de la migración 20261207000000_international_revenue_usd.sql.
-- Idempotente. Cada pago USD usa la última tasa con effective_date <= fecha del pago.
INSERT INTO public.fx_rates (currency, effective_date, gtq_per_unit, source)
VALUES ('USD', DATE '2026-12-08', 7.65180, 'Banguat TipoCambioDia referencia 08/12/2026')
ON CONFLICT (currency, effective_date)
DO UPDATE SET gtq_per_unit = EXCLUDED.gtq_per_unit, source = EXCLUDED.source;
