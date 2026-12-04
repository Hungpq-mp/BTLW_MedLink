-- Counts for records created by healthcareSeed.ts.
SELECT 'hospitals' AS record_type, count(*) AS record_count
FROM emergency.facility
WHERE source = 'healthcare_demo_seed'
UNION ALL
SELECT 'pharmacies', count(*)
FROM pharmacy.pharmacy
WHERE drug_db_code LIKE 'HCD-PHARM-%'
UNION ALL
SELECT 'hospital accounts', count(*)
FROM core.auth_identity identity
JOIN core.app_user app_user ON app_user.id = identity.user_id
WHERE substr(identity.username, 1, 9) = 'hospital_'
UNION ALL
SELECT 'pharmacy accounts', count(*)
FROM core.auth_identity identity
JOIN core.app_user app_user ON app_user.id = identity.user_id
WHERE substr(identity.username, 1, 9) = 'pharmacy_'
UNION ALL
SELECT 'drugs', count(*)
FROM pharmacy.drug
WHERE registration_no LIKE 'HCD-REG-%'
UNION ALL
SELECT 'products', count(*)
FROM pharmacy.product
WHERE sku LIKE 'HCD-PH-%'
UNION ALL
SELECT 'batches', count(*)
FROM pharmacy.batch
WHERE batch_no LIKE 'HCD-LOT-%'
UNION ALL
SELECT 'stock rows', count(*)
FROM pharmacy.stock stock
JOIN pharmacy.batch batch ON batch.id = stock.batch_id
WHERE batch.batch_no LIKE 'HCD-LOT-%';

-- Product, batch and stock totals per seeded pharmacy.
SELECT ph.name,
       count(DISTINCT product.id) AS products,
       count(DISTINCT batch.id) AS batches,
       coalesce(sum(stock.qty_base), 0) AS stock_base_units
FROM pharmacy.pharmacy ph
LEFT JOIN pharmacy.product product
  ON product.pharmacy_id = ph.id AND product.sku LIKE 'HCD-PH-%'
LEFT JOIN pharmacy.batch batch
  ON batch.product_id = product.id AND batch.batch_no LIKE 'HCD-LOT-%'
LEFT JOIN pharmacy.stock stock ON stock.batch_id = batch.id
WHERE ph.drug_db_code LIKE 'HCD-PHARM-%'
GROUP BY ph.id, ph.name
ORDER BY ph.name;

-- Seeded products at or below their configured minimum stock.
SELECT ph.name AS pharmacy, product.name AS product,
       product.min_stock_base, coalesce(sum(stock.qty_base), 0) AS stock_base_units
FROM pharmacy.product product
JOIN pharmacy.pharmacy ph ON ph.id = product.pharmacy_id
LEFT JOIN pharmacy.batch batch ON batch.product_id = product.id
LEFT JOIN pharmacy.stock stock ON stock.batch_id = batch.id
WHERE product.sku LIKE 'HCD-PH-%'
GROUP BY ph.name, product.id, product.name, product.min_stock_base
HAVING coalesce(sum(stock.qty_base), 0) <= product.min_stock_base
ORDER BY ph.name, product.name;

-- Seeded lots expiring in the next 90 days.
SELECT ph.name AS pharmacy, product.name AS product, batch.batch_no, batch.expiry_date,
       coalesce(stock.qty_base, 0) AS stock_base_units
FROM pharmacy.batch batch
JOIN pharmacy.product product ON product.id = batch.product_id
JOIN pharmacy.pharmacy ph ON ph.id = product.pharmacy_id
LEFT JOIN pharmacy.stock stock ON stock.batch_id = batch.id
WHERE batch.batch_no LIKE 'HCD-LOT-%'
  AND batch.expiry_date BETWEEN current_date AND current_date + 90
ORDER BY batch.expiry_date, ph.name;

-- These checks should return no rows.
SELECT product.id, product.name
FROM pharmacy.product product
WHERE product.sku LIKE 'HCD-PH-%'
  AND NOT EXISTS (
    SELECT 1 FROM pharmacy.batch batch WHERE batch.product_id = product.id
  );

SELECT batch.id, batch.batch_no
FROM pharmacy.batch batch
WHERE batch.batch_no LIKE 'HCD-LOT-%'
  AND NOT EXISTS (
    SELECT 1 FROM pharmacy.stock stock WHERE stock.batch_id = batch.id
  );

SELECT 'hospital' AS record_type, facility.id, facility.name
FROM emergency.facility facility
LEFT JOIN core.organization org ON org.id = facility.org_id AND org.type = 'hospital'
WHERE facility.source = 'healthcare_demo_seed'
  AND (
    org.id IS NULL
    OR facility.location IS NULL
    OR ST_X(facility.location::geometry) NOT BETWEEN -180 AND 180
    OR ST_Y(facility.location::geometry) NOT BETWEEN -90 AND 90
  )
UNION ALL
SELECT 'pharmacy', ph.id, ph.name
FROM pharmacy.pharmacy ph
LEFT JOIN core.organization org ON org.id = ph.org_id AND org.type = 'pharmacy_owner'
WHERE ph.drug_db_code LIKE 'HCD-PHARM-%'
  AND (
    org.id IS NULL
    OR ph.location IS NULL
    OR ST_X(ph.location::geometry) NOT BETWEEN -180 AND 180
    OR ST_Y(ph.location::geometry) NOT BETWEEN -90 AND 90
  );
