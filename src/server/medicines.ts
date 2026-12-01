import 'server-only';
import { locationSelect } from './db';

export const MEDICINE_SQL = `
  SELECT *
  FROM (
    SELECT
      p.id,
      ph.id AS pharmacy_id,
      ph.name AS pharmacy_name,
      ph.opening_hours,
      p.name,
      COALESCE(d.dosage_form, p.metadata->>'form', base_unit.name) AS form,
      base_unit.name AS base_unit,
      inventory.quantity,
      inventory.expiry,
      current_price.unit_price_vnd,
      inventory.updated_at AS stock_updated_at,
      COALESCE(ingredients.names, p.metadata->>'ingredient') AS ingredient,
      p.metadata->>'supplier' AS supplier,
      p.metadata->>'notes' AS notes,
      CASE
        WHEN NOT p.active THEN 'pending'
        WHEN inventory.quantity > 0 THEN 'available'
        ELSE 'reserved'
      END AS status,
      COALESCE(pharmacy_owner.user_id, ph.verified_by) AS owner_id,
      COALESCE(pharmacy_owner.display_name, ph.name) AS owner_name,
      'staff'::text AS owner_role,
      org.name AS hospital,
      ph.address_text AS owner_address,
      ${locationSelect('ph.location')},
      p.created_at
    FROM pharmacy.product p
    JOIN pharmacy.pharmacy ph ON ph.id = p.pharmacy_id
    JOIN core.organization org ON org.id = ph.org_id
    LEFT JOIN pharmacy.drug d ON d.id = p.drug_id
    LEFT JOIN LATERAL (
      SELECT u.id, u.name
      FROM pharmacy.product_unit u
      WHERE u.product_id = p.id AND u.is_base
      LIMIT 1
    ) base_unit ON true
    LEFT JOIN LATERAL (
      SELECT price.price_vnd::double precision AS unit_price_vnd
      FROM pharmacy.price price
      WHERE price.product_id = p.id
        AND price.unit_id = base_unit.id
        AND price.valid_from <= now()
        AND (price.valid_to IS NULL OR price.valid_to > now())
      ORDER BY price.valid_from DESC
      LIMIT 1
    ) current_price ON true
    LEFT JOIN LATERAL (
      SELECT       GREATEST(
        COALESCE(SUM(s.qty_base) FILTER (WHERE b.expiry_date >= current_date), 0)
        - COALESCE((
          SELECT SUM(r.qty_base)
          FROM pharmacy.reservation r
          WHERE r.product_id = p.id AND r.pharmacy_id = ph.id
            AND r.status IN ('pending','confirmed') AND r.expires_at > now()
        ), 0),
        0
      )::integer AS quantity,
             MIN(b.expiry_date) FILTER (WHERE s.qty_base > 0 AND b.expiry_date >= current_date) AS expiry,
             MAX(s.updated_at) AS updated_at
      FROM pharmacy.stock s
      JOIN pharmacy.batch b ON b.id = s.batch_id
      WHERE s.product_id = p.id AND s.pharmacy_id = ph.id
    ) inventory ON true
    LEFT JOIN LATERAL (
      SELECT string_agg(i.name_vi, ', ' ORDER BY i.name_vi) AS names
      FROM pharmacy.drug_ingredient di
      JOIN pharmacy.active_ingredient i ON i.id = di.ingredient_id
      WHERE di.drug_id = p.drug_id
    ) ingredients ON true
    LEFT JOIN LATERAL (
      SELECT m.user_id, owner_user.display_name
      FROM core.org_member m
      JOIN core.app_user owner_user ON owner_user.id = m.user_id
      WHERE m.org_id = org.id AND m.active
      ORDER BY (m.role = 'owner') DESC, m.created_at
      LIMIT 1
    ) pharmacy_owner ON true
    WHERE ph.status = 'active' AND org.status = 'active'

    UNION ALL

    SELECT
      l.id,
      NULL::uuid AS pharmacy_id,
      NULL::text AS pharmacy_name,
      NULL::jsonb AS opening_hours,
      concat_ws(' ', l.drug_name, l.strength) AS name,
      l.dosage_form AS form,
      NULL::text AS base_unit,
      l.quantity_base AS quantity,
      l.expiry_date AS expiry,
      NULL::double precision AS unit_price_vnd,
      NULL::timestamptz AS stock_updated_at,
      NULL::text AS ingredient,
      NULL::text AS supplier,
      l.notes,
      CASE
        WHEN l.status = 'approved' THEN 'available'
        WHEN l.status = 'reserved' THEN 'reserved'
        WHEN l.status = 'completed' THEN 'reserved'
        ELSE 'pending'
      END AS status,
      l.owner_user_id AS owner_id,
      u.display_name AS owner_name,
      'patient'::text AS owner_role,
      u.workplace AS hospital,
      NULL::text AS owner_address,
      ${locationSelect('l.approx_location')},
      l.created_at
    FROM sharing.listing l
    JOIN core.app_user u ON u.id = l.owner_user_id
    WHERE u.status = 'active'
      AND l.status NOT IN ('rejected','withdrawn')
  ) AS m
`;

export const MEDICINE_STATUSES = ['available', 'pending', 'reserved'];

export const AVAILABLE_MEDICINES_FILTER = `WHERE m.status = 'available'
  AND m.quantity > 0
  AND (m.expiry IS NULL OR m.expiry >= current_date)`;

export const PHARMACY_PRODUCT_OWNERSHIP = `
  EXISTS (
    SELECT 1
    FROM pharmacy.product owned_product
    JOIN pharmacy.pharmacy owned_pharmacy ON owned_pharmacy.id = owned_product.pharmacy_id
    JOIN core.org_member owned_member ON owned_member.org_id = owned_pharmacy.org_id
    WHERE owned_product.id = m.id
      AND owned_member.user_id = $1
      AND owned_member.active
  )
`;
