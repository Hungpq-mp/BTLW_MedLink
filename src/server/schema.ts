import 'server-only';

// Nguồn sự thật duy nhất của schema (trước đây là backend/sql/schema.sql).
export const SCHEMA_SQL = `
-- =====================================================================
-- Cơ sở dữ liệu: Nền tảng quản lý nhà thuốc, tìm thuốc, SOS cấp cứu,
-- bản đồ AED và chia sẻ thuốc (không kê đơn).
-- PostgreSQL 15 trở lên, có PostGIS. Phiên bản lược đồ: 1.3
--
-- Quy ước:
--   * Khóa chính uuid (gen_random_uuid) trừ các bảng nhật ký dùng bigint.
--   * Tiền: bigint, đơn vị đồng (VND không có phần lẻ).
--   * Số lượng thuốc: integer, tính theo đơn vị cơ sở (viên, gói, ống, ml...).
--   * Thời gian: timestamptz. Vị trí: geography(Point, 4326).
--   * Giá trị liệt kê dùng CHECK để dễ thay đổi bằng migration.
--   * Dữ liệu sức khỏe và vị trí là dữ liệu nhạy cảm: xem ghi chú bảo mật
--     trong báo cáo (mục 16) trước khi đưa vào vận hành.
-- =====================================================================

BEGIN;

CREATE EXTENSION IF NOT EXISTS pgcrypto;
CREATE EXTENSION IF NOT EXISTS postgis;
CREATE EXTENSION IF NOT EXISTS pg_trgm;
CREATE EXTENSION IF NOT EXISTS unaccent;

CREATE SCHEMA IF NOT EXISTS core;
CREATE SCHEMA IF NOT EXISTS pharmacy;
CREATE SCHEMA IF NOT EXISTS emergency;
CREATE SCHEMA IF NOT EXISTS sharing;
CREATE SCHEMA IF NOT EXISTS ai;
CREATE SCHEMA IF NOT EXISTS integ;

-- ---------------------------------------------------------------------
-- Hàm dùng chung
-- ---------------------------------------------------------------------

-- Bỏ dấu tiếng Việt để tìm kiếm không dấu (dùng được trong chỉ mục).
CREATE OR REPLACE FUNCTION core.f_unaccent(text) RETURNS text
LANGUAGE sql IMMUTABLE PARALLEL SAFE STRICT AS
$$ SELECT translate(public.unaccent('public.unaccent', $1), 'đĐ', 'dD') $$;

CREATE OR REPLACE FUNCTION core.set_updated_at() RETURNS trigger
LANGUAGE plpgsql AS
$$ BEGIN NEW.updated_at := now(); RETURN NEW; END $$;

-- =====================================================================
-- 1. CORE: người dùng, tổ chức, quyền admin, đồng ý, tệp, thông báo, cờ tính năng
-- =====================================================================

CREATE TABLE IF NOT EXISTS core.region (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code text NOT NULL UNIQUE,
  name text NOT NULL,
  level text NOT NULL CHECK (level IN ('province','district','ward')),
  parent_id uuid REFERENCES core.region(id),
  -- Số liên lạc khẩn cấp theo địa phương, ví dụ {"medical":"113"}.
  -- Cấu hình từ xa vì quy định đầu số đang thay đổi; không viết cứng trong ứng dụng.
  emergency_numbers jsonb NOT NULL DEFAULT '{}',
  config jsonb NOT NULL DEFAULT '{}',
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS core.app_user (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  phone_e164 text UNIQUE CHECK (phone_e164 ~ '^[+][1-9][0-9]{7,14}$'),
  phone_verified_at timestamptz,
  display_name text,
  email text,
  auth_user_id text,
  locale text NOT NULL DEFAULT 'vi',
  birth_year smallint CHECK (birth_year BETWEEN 1900 AND 2100),
  address_text text,
  workplace text,
  bio text,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active','suspended','deleted')),
  must_change_password boolean NOT NULL DEFAULT false,
  last_seen_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz
);

ALTER TABLE core.app_user ALTER COLUMN phone_e164 DROP NOT NULL;
ALTER TABLE core.app_user ADD COLUMN IF NOT EXISTS auth_user_id text;
ALTER TABLE core.app_user ADD COLUMN IF NOT EXISTS address_text text;
ALTER TABLE core.app_user ADD COLUMN IF NOT EXISTS workplace text;
ALTER TABLE core.app_user ADD COLUMN IF NOT EXISTS bio text;
ALTER TABLE core.app_user ADD COLUMN IF NOT EXISTS must_change_password boolean NOT NULL DEFAULT false;
ALTER TABLE core.app_user DROP CONSTRAINT IF EXISTS app_user_status_check;
ALTER TABLE core.app_user
  ADD CONSTRAINT app_user_status_check CHECK (status IN ('active','pending','suspended','deleted'));
CREATE UNIQUE INDEX IF NOT EXISTS uq_app_user_auth_user
  ON core.app_user (auth_user_id);
CREATE UNIQUE INDEX IF NOT EXISTS uq_app_user_email_lower
  ON core.app_user (lower(email)) WHERE email IS NOT NULL;

CREATE TABLE IF NOT EXISTS core.auth_identity (
  user_id uuid PRIMARY KEY REFERENCES core.app_user(id) ON DELETE CASCADE,
  username text NOT NULL,
  password_hash text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_auth_identity_username_lower
  ON core.auth_identity (lower(username));

CREATE TABLE IF NOT EXISTS core.password_reset (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES core.app_user(id) ON DELETE CASCADE,
  token_hash text NOT NULL UNIQUE,
  expires_at timestamptz NOT NULL,
  used_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

DO $$
BEGIN
  IF to_regclass('public."user"') IS NOT NULL
     AND NOT EXISTS (
       SELECT 1
       FROM pg_constraint
       WHERE conname = 'fk_app_user_auth_user'
         AND conrelid = 'core.app_user'::regclass
     ) THEN
    ALTER TABLE core.app_user
      ADD CONSTRAINT fk_app_user_auth_user
      FOREIGN KEY (auth_user_id) REFERENCES public."user"(id) ON DELETE CASCADE;
  END IF;
END
$$;

CREATE TABLE IF NOT EXISTS core.user_prescription (
  auth_user_id text PRIMARY KEY
    REFERENCES core.app_user(auth_user_id) ON DELETE CASCADE,
  medicines jsonb NOT NULL DEFAULT '[]'::jsonb
    CHECK (jsonb_typeof(medicines) = 'array'),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS core.patient_prescription (
  user_id uuid PRIMARY KEY REFERENCES core.app_user(id) ON DELETE CASCADE,
  medicines jsonb NOT NULL DEFAULT '[]'::jsonb
    CHECK (jsonb_typeof(medicines) = 'array'),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS core.system_role (
  code text PRIMARY KEY,
  name_vi text NOT NULL,
  description text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS core.user_role (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES core.app_user(id) ON DELETE CASCADE,
  role_code text NOT NULL REFERENCES core.system_role(code) ON DELETE CASCADE,
  granted_by uuid REFERENCES core.app_user(id),
  granted_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz,
  revoked_at timestamptz,
  UNIQUE (user_id, role_code),
  CHECK (expires_at IS NULL OR expires_at > granted_at)
);

CREATE OR REPLACE FUNCTION core.has_system_role(p_user_id uuid, p_role_code text) RETURNS boolean
LANGUAGE sql STABLE AS
$$
  SELECT p_user_id IS NOT NULL AND EXISTS (
    SELECT 1
    FROM core.user_role ur
    WHERE ur.user_id = p_user_id
      AND ur.role_code = p_role_code
      AND ur.revoked_at IS NULL
      AND (ur.expires_at IS NULL OR ur.expires_at > now())
  );
$$;

CREATE OR REPLACE FUNCTION core.is_any_admin(p_user_id uuid) RETURNS boolean
LANGUAGE sql STABLE AS
$$
  SELECT p_user_id IS NOT NULL AND EXISTS (
    SELECT 1
    FROM core.user_role ur
    WHERE ur.user_id = p_user_id
      AND ur.role_code IN ('super_admin', 'ops_admin', 'medical_reviewer', 'content_moderator')
      AND ur.revoked_at IS NULL
      AND (ur.expires_at IS NULL OR ur.expires_at > now())
  );
$$;

CREATE TABLE IF NOT EXISTS core.device (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES core.app_user(id) ON DELETE CASCADE,
  platform text NOT NULL CHECK (platform IN ('ios','android','web')),
  push_token text,
  app_version text,
  last_active_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS core.organization (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  type text NOT NULL CHECK (type IN ('pharmacy_owner','hospital','clinic','training_org','aed_owner','other')),
  tax_code text,
  address_text text,
  region_id uuid REFERENCES core.region(id),
  phone text,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','active','suspended')),
  verified_at timestamptz,
  verified_by uuid REFERENCES core.app_user(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- Danh mục khoa/phòng nội bộ của tổ chức y tế.
CREATE TABLE IF NOT EXISTS core.hospital_department (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  hospital_id uuid NOT NULL REFERENCES core.organization(id) ON DELETE CASCADE,
  name text NOT NULL,
  code text,
  description text,
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (hospital_id, name),
  UNIQUE (hospital_id, code)
);

-- Yêu cầu đăng ký tổ chức; chưa tạo tài khoản hoạt động khi đang pending.
CREATE TABLE IF NOT EXISTS core.hospital_application (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  reference_code text NOT NULL UNIQUE,
  hospital_name text NOT NULL,
  license_no text,
  address_text text,
  phone text,
  contact_email text NOT NULL,
  representative_name text NOT NULL,
  representative_phone text,
  requested_username text NOT NULL,
  evidence jsonb NOT NULL DEFAULT '[]'::jsonb,
  status text NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending','approved','rejected','cancelled')),
  hospital_id uuid REFERENCES core.organization(id),
  representative_user_id uuid REFERENCES core.app_user(id),
  rejection_reason text,
  reviewed_by uuid REFERENCES core.app_user(id),
  reviewed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_hospital_application_username_lower
  ON core.hospital_application (lower(requested_username))
  WHERE status = 'pending';
CREATE INDEX IF NOT EXISTS ix_hospital_application_status
  ON core.hospital_application(status, created_at DESC);

-- Lời mời tham gia bệnh viện. Token thô không được lưu trong DB.
CREATE TABLE IF NOT EXISTS core.hospital_invitation (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  hospital_id uuid NOT NULL REFERENCES core.organization(id) ON DELETE CASCADE,
  email text NOT NULL,
  department_id uuid REFERENCES core.hospital_department(id),
  role_code text NOT NULL,
  token_hash text NOT NULL UNIQUE,
  expires_at timestamptz NOT NULL,
  used_at timestamptz,
  revoked_at timestamptz,
  invited_by uuid REFERENCES core.app_user(id),
  created_at timestamptz NOT NULL DEFAULT now()
);

-- Yêu cầu nhân viên tự tham gia một bệnh viện.
CREATE TABLE IF NOT EXISTS core.hospital_membership_application (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  hospital_id uuid NOT NULL REFERENCES core.organization(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES core.app_user(id) ON DELETE CASCADE,
  department_id uuid REFERENCES core.hospital_department(id),
  position text,
  license_no text,
  note text,
  status text NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending','approved','rejected','cancelled')),
  reviewed_by uuid REFERENCES core.app_user(id),
  rejection_reason text,
  reviewed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (hospital_id, user_id)
);

CREATE TABLE IF NOT EXISTS core.org_member (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id uuid NOT NULL REFERENCES core.organization(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES core.app_user(id),
  role text NOT NULL CHECK (role IN ('owner','pharmacist','sales','accountant','admin','hospital_staff','aed_manager','trainer')),
  license_no text,
  license_verified_at timestamptz,
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (org_id, user_id, role)
);

ALTER TABLE core.org_member ADD COLUMN IF NOT EXISTS department_id uuid REFERENCES core.hospital_department(id);
ALTER TABLE core.org_member ADD COLUMN IF NOT EXISTS position text;
ALTER TABLE core.org_member ADD COLUMN IF NOT EXISTS revoked_at timestamptz;
ALTER TABLE core.org_member ADD COLUMN IF NOT EXISTS status text;
ALTER TABLE core.org_member DROP CONSTRAINT IF EXISTS org_member_role_check;
ALTER TABLE core.org_member
  ADD CONSTRAINT org_member_role_check CHECK (role IN (
    'owner','pharmacist','sales','accountant','admin','hospital_staff','aed_manager','trainer',
    'hospital_admin','department_admin','doctor','nurse','staff'
  ));

CREATE TABLE IF NOT EXISTS core.consent (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES core.app_user(id) ON DELETE CASCADE,
  -- Mục đích xử lý, ví dụ: location_sharing, health_profile,
  -- handover_to_facility, helper_alerts, trusted_circle.
  purpose text NOT NULL,
  scope jsonb NOT NULL DEFAULT '{}',
  policy_version text NOT NULL,
  granted_at timestamptz NOT NULL DEFAULT now(),
  withdrawn_at timestamptz,
  evidence jsonb NOT NULL DEFAULT '{}'
);

CREATE TABLE IF NOT EXISTS core.file_object (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_user_id uuid REFERENCES core.app_user(id) ON DELETE SET NULL,
  org_id uuid REFERENCES core.organization(id) ON DELETE SET NULL,
  purpose text NOT NULL,
  storage_key text NOT NULL UNIQUE,
  mime_type text,
  size_bytes bigint CHECK (size_bytes >= 0),
  sha256 text,
  captured_in_app boolean NOT NULL DEFAULT false,
  exif jsonb,
  -- Ảnh nhạy cảm (đơn thuốc, hóa đơn) tự xóa sau thời hạn quy định.
  expires_at timestamptz,
  deleted_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS core.notification (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES core.app_user(id) ON DELETE CASCADE,
  channel text NOT NULL CHECK (channel IN ('push','sms','email','inapp')),
  template text NOT NULL,
  payload jsonb NOT NULL DEFAULT '{}',
  status text NOT NULL DEFAULT 'queued' CHECK (status IN ('queued','sent','delivered','failed')),
  error text,
  created_at timestamptz NOT NULL DEFAULT now(),
  sent_at timestamptz
);

-- Công tắc tắt khẩn cho tính năng rủi ro cao.
CREATE TABLE IF NOT EXISTS core.feature_flag (
  key text PRIMARY KEY,
  enabled boolean NOT NULL DEFAULT false,
  description text,
  updated_by uuid REFERENCES core.app_user(id),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE SEQUENCE IF NOT EXISTS core.audit_log_id_seq;

CREATE TABLE IF NOT EXISTS core.audit_log (
  id bigint NOT NULL DEFAULT nextval('core.audit_log_id_seq'),
  occurred_at timestamptz NOT NULL DEFAULT now(),
  actor_user_id uuid,
  actor_type text NOT NULL DEFAULT 'user' CHECK (actor_type IN ('user','system','integration')),
  action text NOT NULL,
  entity_type text NOT NULL,
  entity_id text,
  ip inet,
  details jsonb NOT NULL DEFAULT '{}',
  PRIMARY KEY (id, occurred_at)
) PARTITION BY RANGE (occurred_at);

CREATE TABLE IF NOT EXISTS core.audit_log_default PARTITION OF core.audit_log DEFAULT;

CREATE OR REPLACE FUNCTION core.audit_user_role() RETURNS trigger
LANGUAGE plpgsql AS
$$
BEGIN
  INSERT INTO core.audit_log (
    occurred_at, actor_user_id, actor_type, action, entity_type, entity_id, details
  )
  VALUES (
    now(),
    COALESCE(NEW.granted_by, NULLIF(current_setting('app.current_user_id', true), '')::uuid),
    'user',
    CASE
      WHEN TG_OP = 'INSERT' THEN 'grant_system_role'
      WHEN TG_OP = 'UPDATE' AND NEW.revoked_at IS NOT NULL AND OLD.revoked_at IS NULL THEN 'revoke_system_role'
      ELSE 'update_system_role'
    END,
    'user_role',
    COALESCE(NEW.id, OLD.id)::text,
    jsonb_build_object(
      'target_user_id', COALESCE(NEW.user_id, OLD.user_id),
      'role_code', COALESCE(NEW.role_code, OLD.role_code),
      'expires_at', NEW.expires_at,
      'revoked_at', NEW.revoked_at
    )
  );
  RETURN NEW;
END
$$;

DROP TRIGGER IF EXISTS trg_audit_user_role ON core.user_role;
CREATE TRIGGER trg_audit_user_role
  AFTER INSERT OR UPDATE ON core.user_role
  FOR EACH ROW EXECUTE FUNCTION core.audit_user_role();

-- =====================================================================
-- 2. PHARMACY: danh mục thuốc, kho theo lô, bán lẻ hộp/vỉ/viên
-- =====================================================================

CREATE TABLE IF NOT EXISTS pharmacy.pharmacy (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id uuid NOT NULL REFERENCES core.organization(id),
  name text NOT NULL,
  license_no text,
  license_issued_at date,
  gpp_certified boolean NOT NULL DEFAULT false,
  responsible_person_name text,
  responsible_license_no text,
  address_text text NOT NULL,
  region_id uuid REFERENCES core.region(id),
  location geography(Point, 4326),
  opening_hours jsonb NOT NULL DEFAULT '{}',
  phone text,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','active','suspended')),
  verified_at timestamptz,
  verified_by uuid REFERENCES core.app_user(id),
  -- Mã cơ sở trên Hệ thống Cơ sở dữ liệu về dược (nếu có).
  drug_db_code text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (status <> 'active' OR location IS NOT NULL)
);

CREATE TABLE IF NOT EXISTS core.pharmacy_application (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  reference_code text NOT NULL UNIQUE,
  pharmacy_name text NOT NULL,
  license_no text NOT NULL,
  address_text text NOT NULL,
  phone text,
  contact_email text NOT NULL,
  representative_name text NOT NULL,
  representative_phone text,
  responsible_license_no text NOT NULL,
  requested_username text NOT NULL,
  status text NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending','approved','rejected','cancelled')),
  pharmacy_id uuid REFERENCES pharmacy.pharmacy(id),
  representative_user_id uuid REFERENCES core.app_user(id),
  rejection_reason text,
  reviewed_by uuid REFERENCES core.app_user(id),
  reviewed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_pharmacy_application_username_lower
  ON core.pharmacy_application (lower(requested_username))
  WHERE status = 'pending';
CREATE UNIQUE INDEX IF NOT EXISTS uq_pharmacy_application_email_pending
  ON core.pharmacy_application (lower(contact_email))
  WHERE status = 'pending';
CREATE UNIQUE INDEX IF NOT EXISTS uq_pharmacy_application_phone_pending
  ON core.pharmacy_application (representative_phone)
  WHERE status = 'pending' AND representative_phone IS NOT NULL;
CREATE INDEX IF NOT EXISTS ix_pharmacy_application_status
  ON core.pharmacy_application(status, created_at DESC);

CREATE TABLE IF NOT EXISTS pharmacy.manufacturer (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  country text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS pharmacy.active_ingredient (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name_vi text NOT NULL,
  name_inn text UNIQUE
);

-- Danh mục thuốc chuẩn dùng chung (nguồn: số đăng ký lưu hành đã công bố).
CREATE TABLE IF NOT EXISTS pharmacy.drug (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  registration_no text UNIQUE,
  name text NOT NULL,
  strength text,
  dosage_form text,
  route text,
  manufacturer_id uuid REFERENCES pharmacy.manufacturer(id),
  atc_code text,
  rx_class text NOT NULL DEFAULT 'rx' CHECK (rx_class IN ('otc','rx','controlled','special_controlled')),
  base_unit text NOT NULL DEFAULT 'vien',
  -- Mặc định không cho bán lẻ; dược sĩ bật cho từng thuốc phù hợp.
  allow_loose_sale boolean NOT NULL DEFAULT false,
  storage_condition text,
  drug_db_ref text,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active','withdrawn')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS pharmacy.drug_ingredient (
  drug_id uuid NOT NULL REFERENCES pharmacy.drug(id) ON DELETE CASCADE,
  ingredient_id uuid NOT NULL REFERENCES pharmacy.active_ingredient(id),
  amount text,
  PRIMARY KEY (drug_id, ingredient_id)
);

-- Sản phẩm của từng nhà thuốc (gắn thuốc chuẩn hoặc hàng khác).
CREATE TABLE IF NOT EXISTS pharmacy.product (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  pharmacy_id uuid NOT NULL REFERENCES pharmacy.pharmacy(id),
  drug_id uuid REFERENCES pharmacy.drug(id),
  sku text NOT NULL,
  name text NOT NULL,
  category text NOT NULL DEFAULT 'drug' CHECK (category IN ('drug','supplement','device','cosmetic','other')),
  base_unit text NOT NULL DEFAULT 'vien',
  metadata jsonb NOT NULL DEFAULT '{}',
  allow_loose_sale boolean NOT NULL DEFAULT false,
  min_stock_base integer NOT NULL DEFAULT 0 CHECK (min_stock_base >= 0),
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (pharmacy_id, sku)
);

ALTER TABLE pharmacy.product
  ADD COLUMN IF NOT EXISTS metadata jsonb NOT NULL DEFAULT '{}';

-- Các mức đóng gói: hộp, vỉ, viên... Mọi quy đổi về đơn vị cơ sở (to_base_qty).
-- Ví dụ: viên (to_base_qty=1, is_base), vỉ (10), hộp (100).
CREATE TABLE IF NOT EXISTS pharmacy.product_unit (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id uuid NOT NULL REFERENCES pharmacy.product(id) ON DELETE CASCADE,
  code text NOT NULL,
  name text NOT NULL,
  to_base_qty integer NOT NULL CHECK (to_base_qty > 0),
  is_base boolean NOT NULL DEFAULT false,
  sellable boolean NOT NULL DEFAULT true,
  purchasable boolean NOT NULL DEFAULT true,
  sort_order smallint NOT NULL DEFAULT 0,
  UNIQUE (product_id, code),
  UNIQUE (id, product_id),
  CHECK (NOT is_base OR to_base_qty = 1)
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_product_unit_one_base
  ON pharmacy.product_unit (product_id) WHERE is_base;

CREATE TABLE IF NOT EXISTS pharmacy.product_barcode (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id uuid NOT NULL REFERENCES pharmacy.product(id) ON DELETE CASCADE,
  unit_id uuid NOT NULL,
  barcode text NOT NULL,
  FOREIGN KEY (unit_id, product_id) REFERENCES pharmacy.product_unit(id, product_id),
  UNIQUE (product_id, barcode)
);

-- Giá bán theo từng đơn vị, có lịch sử.
CREATE TABLE IF NOT EXISTS pharmacy.price (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id uuid NOT NULL,
  unit_id uuid NOT NULL,
  price_vnd bigint NOT NULL CHECK (price_vnd >= 0),
  valid_from timestamptz NOT NULL DEFAULT now(),
  valid_to timestamptz,
  created_by uuid REFERENCES core.app_user(id),
  FOREIGN KEY (unit_id, product_id) REFERENCES pharmacy.product_unit(id, product_id),
  UNIQUE (unit_id, valid_from),
  CHECK (valid_to IS NULL OR valid_to > valid_from)
);

CREATE TABLE IF NOT EXISTS pharmacy.supplier (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  pharmacy_id uuid NOT NULL REFERENCES pharmacy.pharmacy(id),
  name text NOT NULL,
  tax_code text,
  phone text,
  address_text text,
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- Lô thuốc: số lô và hạn dùng.
CREATE TABLE IF NOT EXISTS pharmacy.batch (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id uuid NOT NULL REFERENCES pharmacy.product(id),
  batch_no text NOT NULL,
  manufacture_date date,
  expiry_date date NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (product_id, batch_no, expiry_date),
  UNIQUE (id, product_id),
  CHECK (manufacture_date IS NULL OR manufacture_date < expiry_date)
);

CREATE TABLE IF NOT EXISTS pharmacy.goods_receipt (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  pharmacy_id uuid NOT NULL REFERENCES pharmacy.pharmacy(id),
  supplier_id uuid REFERENCES pharmacy.supplier(id),
  receipt_no text NOT NULL,
  supplier_invoice_no text,
  received_at timestamptz NOT NULL DEFAULT now(),
  total_cost_vnd bigint NOT NULL DEFAULT 0 CHECK (total_cost_vnd >= 0),
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','posted','void')),
  note text,
  created_by uuid REFERENCES core.app_user(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (pharmacy_id, receipt_no)
);

CREATE TABLE IF NOT EXISTS pharmacy.goods_receipt_item (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  receipt_id uuid NOT NULL REFERENCES pharmacy.goods_receipt(id) ON DELETE CASCADE,
  product_id uuid NOT NULL,
  unit_id uuid NOT NULL,
  batch_id uuid NOT NULL,
  qty_entered integer NOT NULL CHECK (qty_entered > 0),
  qty_base integer NOT NULL CHECK (qty_base > 0),
  unit_cost_vnd bigint NOT NULL CHECK (unit_cost_vnd >= 0),
  cost_per_base_vnd numeric(14,4) NOT NULL CHECK (cost_per_base_vnd >= 0),
  FOREIGN KEY (unit_id, product_id) REFERENCES pharmacy.product_unit(id, product_id),
  FOREIGN KEY (batch_id, product_id) REFERENCES pharmacy.batch(id, product_id)
);

-- Tồn kho hiện tại theo lô, tính bằng đơn vị cơ sở. Chỉ cập nhật qua sổ kho (stock_movement).
CREATE TABLE IF NOT EXISTS pharmacy.stock (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  pharmacy_id uuid NOT NULL REFERENCES pharmacy.pharmacy(id),
  product_id uuid NOT NULL,
  batch_id uuid NOT NULL,
  qty_base integer NOT NULL DEFAULT 0 CHECK (qty_base >= 0),
  location_code text,
  updated_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (batch_id, product_id) REFERENCES pharmacy.batch(id, product_id),
  UNIQUE (batch_id)
);

-- Hộp hoặc vỉ đã mở: giữ số lô, hạn dùng và số viên còn lại, có mã QR nội bộ.
CREATE TABLE IF NOT EXISTS pharmacy.open_pack (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  pharmacy_id uuid NOT NULL REFERENCES pharmacy.pharmacy(id),
  batch_id uuid NOT NULL REFERENCES pharmacy.batch(id),
  unit_id uuid NOT NULL REFERENCES pharmacy.product_unit(id),
  remaining_base integer NOT NULL CHECK (remaining_base > 0),
  internal_code text NOT NULL UNIQUE,
  opened_at timestamptz NOT NULL DEFAULT now(),
  opened_by uuid REFERENCES core.app_user(id),
  closed_at timestamptz
);

CREATE SEQUENCE IF NOT EXISTS pharmacy.stock_movement_id_seq;

-- Sổ kho: chỉ thêm, không sửa. Mọi thay đổi tồn đều đi qua bảng này.
CREATE TABLE IF NOT EXISTS pharmacy.stock_movement (
  id bigint PRIMARY KEY DEFAULT nextval('pharmacy.stock_movement_id_seq'),
  pharmacy_id uuid NOT NULL REFERENCES pharmacy.pharmacy(id),
  product_id uuid NOT NULL,
  batch_id uuid NOT NULL,
  movement_type text NOT NULL CHECK (movement_type IN
    ('receipt','sale','return_in','return_out','adjust','expire_write_off','transfer_in','transfer_out','stocktake')),
  qty_base_delta integer NOT NULL CHECK (qty_base_delta <> 0),
  balance_after integer,
  ref_type text,
  ref_id uuid,
  reason text,
  occurred_at timestamptz NOT NULL DEFAULT now(),
  created_by uuid REFERENCES core.app_user(id),
  FOREIGN KEY (batch_id, product_id) REFERENCES pharmacy.batch(id, product_id)
);

CREATE OR REPLACE FUNCTION pharmacy.apply_stock_movement() RETURNS trigger
LANGUAGE plpgsql AS
$$
DECLARE
  new_balance integer;
BEGIN
  LOOP
    UPDATE pharmacy.stock
       SET qty_base = qty_base + NEW.qty_base_delta,
           updated_at = now()
     WHERE batch_id = NEW.batch_id
    RETURNING qty_base INTO new_balance;
    IF FOUND THEN
      EXIT;
    END IF;
    BEGIN
      INSERT INTO pharmacy.stock (pharmacy_id, product_id, batch_id, qty_base)
      VALUES (NEW.pharmacy_id, NEW.product_id, NEW.batch_id, NEW.qty_base_delta)
      RETURNING qty_base INTO new_balance;
      EXIT;
    EXCEPTION WHEN unique_violation THEN
      NULL;
    END;
  END LOOP;
  NEW.balance_after := new_balance;
  RETURN NEW;
END
$$;

DROP TRIGGER IF EXISTS trg_apply_stock_movement ON pharmacy.stock_movement;
CREATE TRIGGER trg_apply_stock_movement
  BEFORE INSERT ON pharmacy.stock_movement
  FOR EACH ROW EXECUTE FUNCTION pharmacy.apply_stock_movement();

CREATE TABLE IF NOT EXISTS pharmacy.stocktake (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  pharmacy_id uuid NOT NULL REFERENCES pharmacy.pharmacy(id),
  started_at timestamptz NOT NULL DEFAULT now(),
  finished_at timestamptz,
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open','counted','posted')),
  created_by uuid REFERENCES core.app_user(id)
);

CREATE TABLE IF NOT EXISTS pharmacy.stocktake_item (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  stocktake_id uuid NOT NULL REFERENCES pharmacy.stocktake(id) ON DELETE CASCADE,
  batch_id uuid NOT NULL REFERENCES pharmacy.batch(id),
  counted_base integer NOT NULL CHECK (counted_base >= 0),
  system_base integer NOT NULL CHECK (system_base >= 0),
  diff_base integer GENERATED ALWAYS AS (counted_base - system_base) STORED,
  reason text
);

CREATE TABLE IF NOT EXISTS pharmacy.customer (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  pharmacy_id uuid NOT NULL REFERENCES pharmacy.pharmacy(id),
  name text,
  phone_e164 text,
  note text,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- Đơn thuốc (giấy hoặc điện tử). Thông tin bệnh nhân là dữ liệu sức khỏe nhạy cảm.
CREATE TABLE IF NOT EXISTS pharmacy.prescription (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  pharmacy_id uuid NOT NULL REFERENCES pharmacy.pharmacy(id),
  source text NOT NULL CHECK (source IN ('paper','electronic')),
  e_prescription_code text,
  prescriber_name text,
  prescriber_license_no text,
  facility_name text,
  issued_at date,
  patient_name text,
  patient_birth_year smallint,
  image_file_id uuid REFERENCES core.file_object(id) ON DELETE SET NULL,
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open','partially_dispensed','completed','void')),
  created_by uuid REFERENCES core.app_user(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_prescription_e_code
  ON pharmacy.prescription (pharmacy_id, e_prescription_code) WHERE e_prescription_code IS NOT NULL;

CREATE TABLE IF NOT EXISTS pharmacy.prescription_item (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  prescription_id uuid NOT NULL REFERENCES pharmacy.prescription(id) ON DELETE CASCADE,
  drug_id uuid REFERENCES pharmacy.drug(id),
  drug_name text NOT NULL,
  strength text,
  dose_per_time numeric(6,2),
  times_per_day smallint,
  days smallint,
  total_base_qty integer NOT NULL CHECK (total_base_qty > 0),
  dispensed_base_qty integer NOT NULL DEFAULT 0 CHECK (dispensed_base_qty >= 0),
  instructions text,
  CHECK (dispensed_base_qty <= total_base_qty)
);

CREATE TABLE IF NOT EXISTS pharmacy.cash_shift (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  pharmacy_id uuid NOT NULL REFERENCES pharmacy.pharmacy(id),
  opened_by uuid NOT NULL REFERENCES core.app_user(id),
  opened_at timestamptz NOT NULL DEFAULT now(),
  opening_cash_vnd bigint NOT NULL DEFAULT 0 CHECK (opening_cash_vnd >= 0),
  closed_by uuid REFERENCES core.app_user(id),
  closed_at timestamptz,
  closing_cash_vnd bigint CHECK (closing_cash_vnd >= 0),
  expected_cash_vnd bigint,
  note text
);

CREATE TABLE IF NOT EXISTS pharmacy.sale (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  pharmacy_id uuid NOT NULL REFERENCES pharmacy.pharmacy(id),
  sale_no text NOT NULL,
  sold_at timestamptz NOT NULL DEFAULT now(),
  cashier_id uuid REFERENCES core.app_user(id),
  shift_id uuid REFERENCES pharmacy.cash_shift(id),
  customer_id uuid REFERENCES pharmacy.customer(id),
  prescription_id uuid REFERENCES pharmacy.prescription(id),
  subtotal_vnd bigint NOT NULL DEFAULT 0 CHECK (subtotal_vnd >= 0),
  discount_vnd bigint NOT NULL DEFAULT 0 CHECK (discount_vnd >= 0),
  vat_vnd bigint NOT NULL DEFAULT 0 CHECK (vat_vnd >= 0),
  total_vnd bigint NOT NULL DEFAULT 0 CHECK (total_vnd >= 0),
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','paid','void','refunded','partially_refunded')),
  note text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (pharmacy_id, sale_no)
);

-- Mỗi dòng bán gắn một lô; bán vắt qua nhiều lô thì tách thành nhiều dòng (FEFO).
CREATE TABLE IF NOT EXISTS pharmacy.sale_item (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  sale_id uuid NOT NULL REFERENCES pharmacy.sale(id) ON DELETE CASCADE,
  product_id uuid NOT NULL,
  unit_id uuid NOT NULL,
  batch_id uuid NOT NULL,
  open_pack_id uuid REFERENCES pharmacy.open_pack(id),
  prescription_item_id uuid REFERENCES pharmacy.prescription_item(id),
  qty_entered numeric(12,3) NOT NULL CHECK (qty_entered > 0),
  qty_base integer NOT NULL CHECK (qty_base > 0),
  unit_price_vnd bigint NOT NULL CHECK (unit_price_vnd >= 0),
  line_total_vnd bigint NOT NULL CHECK (line_total_vnd >= 0),
  cost_per_base_vnd numeric(14,4),
  label_required boolean NOT NULL DEFAULT false,
  rx_checked boolean NOT NULL DEFAULT false,
  FOREIGN KEY (unit_id, product_id) REFERENCES pharmacy.product_unit(id, product_id),
  FOREIGN KEY (batch_id, product_id) REFERENCES pharmacy.batch(id, product_id)
);

CREATE TABLE IF NOT EXISTS pharmacy.payment (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  sale_id uuid NOT NULL REFERENCES pharmacy.sale(id),
  method text NOT NULL CHECK (method IN ('cash','vietqr','card','bank_transfer')),
  amount_vnd bigint NOT NULL CHECK (amount_vnd > 0),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','succeeded','failed','refunded','expired')),
  provider text,
  provider_txn_id text,
  qr_payload text,
  expires_at timestamptz,
  paid_at timestamptz,
  raw jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_payment_provider_txn
  ON pharmacy.payment (provider, provider_txn_id) WHERE provider_txn_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS pharmacy.e_invoice (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  sale_id uuid NOT NULL UNIQUE REFERENCES pharmacy.sale(id),
  provider text,
  invoice_series text,
  invoice_no text,
  lookup_code text,
  issued_at timestamptz,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','issued','cancelled','error')),
  error text,
  file_id uuid REFERENCES core.file_object(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- Nhãn in cho phần thuốc bán lẻ không còn bao bì ngoài (truy vết GPP).
CREATE TABLE IF NOT EXISTS pharmacy.label_print (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  sale_item_id uuid NOT NULL REFERENCES pharmacy.sale_item(id) ON DELETE CASCADE,
  content jsonb NOT NULL,
  printed_at timestamptz NOT NULL DEFAULT now(),
  printed_by uuid REFERENCES core.app_user(id)
);

CREATE TABLE IF NOT EXISTS pharmacy.sale_return (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  sale_id uuid NOT NULL REFERENCES pharmacy.sale(id),
  returned_at timestamptz NOT NULL DEFAULT now(),
  reason text,
  refund_vnd bigint NOT NULL DEFAULT 0 CHECK (refund_vnd >= 0),
  created_by uuid REFERENCES core.app_user(id)
);

CREATE TABLE IF NOT EXISTS pharmacy.sale_return_item (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  return_id uuid NOT NULL REFERENCES pharmacy.sale_return(id) ON DELETE CASCADE,
  sale_item_id uuid NOT NULL REFERENCES pharmacy.sale_item(id),
  qty_base integer NOT NULL CHECK (qty_base > 0),
  restock boolean NOT NULL DEFAULT false
);

CREATE SEQUENCE IF NOT EXISTS pharmacy.temp_humidity_log_id_seq;

CREATE TABLE IF NOT EXISTS pharmacy.temp_humidity_log (
  id bigint PRIMARY KEY DEFAULT nextval('pharmacy.temp_humidity_log_id_seq'),
  pharmacy_id uuid NOT NULL REFERENCES pharmacy.pharmacy(id),
  recorded_at timestamptz NOT NULL DEFAULT now(),
  temp_c numeric(4,1),
  humidity_pct numeric(4,1),
  source text NOT NULL DEFAULT 'manual' CHECK (source IN ('device','manual')),
  out_of_range boolean NOT NULL DEFAULT false,
  recorded_by uuid REFERENCES core.app_user(id)
);

CREATE SEQUENCE IF NOT EXISTS pharmacy.search_log_id_seq;

CREATE TABLE IF NOT EXISTS pharmacy.search_log (
  id bigint PRIMARY KEY DEFAULT nextval('pharmacy.search_log_id_seq'),
  user_id uuid REFERENCES core.app_user(id) ON DELETE SET NULL,
  query_text text,
  drug_id uuid REFERENCES pharmacy.drug(id),
  search_location geography(Point, 4326),
  result_count integer,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- Đặt giữ thuốc (sau MVP).
CREATE TABLE IF NOT EXISTS pharmacy.reservation (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES core.app_user(id),
  pharmacy_id uuid NOT NULL REFERENCES pharmacy.pharmacy(id),
  product_id uuid NOT NULL,
  unit_id uuid NOT NULL,
  qty_base integer NOT NULL CHECK (qty_base > 0),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','confirmed','picked_up','expired','cancelled')),
  expires_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (unit_id, product_id) REFERENCES pharmacy.product_unit(id, product_id)
);

CREATE OR REPLACE FUNCTION pharmacy.format_qty(p_product uuid, p_qty integer) RETURNS text
LANGUAGE plpgsql STABLE AS
$$
DECLARE
  u record;
  remaining integer := p_qty;
  q integer;
  parts text[] := ARRAY[]::text[];
BEGIN
  IF p_qty IS NULL OR p_qty <= 0 THEN
    RETURN '0';
  END IF;
  FOR u IN
    SELECT name, to_base_qty FROM pharmacy.product_unit
    WHERE product_id = p_product ORDER BY to_base_qty DESC
  LOOP
    q := remaining / u.to_base_qty;
    IF q > 0 THEN
      parts := parts || (q::text || ' ' || u.name);
      remaining := remaining - q * u.to_base_qty;
    END IF;
  END LOOP;
  RETURN array_to_string(parts, ' ');
END
$$;

CREATE OR REPLACE VIEW pharmacy.v_availability AS
SELECT
  ph.id AS pharmacy_id,
  p.id AS product_id,
  p.drug_id,
  p.name AS product_name,
  p.allow_loose_sale,
  ph.location,
  SUM(s.qty_base) FILTER (WHERE b.expiry_date > current_date) AS sellable_base_qty,
  MIN(b.expiry_date) FILTER (WHERE s.qty_base > 0 AND b.expiry_date > current_date) AS nearest_expiry
FROM pharmacy.pharmacy ph
JOIN pharmacy.product p ON p.pharmacy_id = ph.id AND p.active
JOIN pharmacy.batch b ON b.product_id = p.id
JOIN pharmacy.stock s ON s.batch_id = b.id
WHERE ph.status = 'active'
GROUP BY ph.id, p.id;

CREATE OR REPLACE VIEW pharmacy.v_expiring_soon AS
SELECT s.pharmacy_id, s.product_id, b.id AS batch_id, b.batch_no, b.expiry_date, s.qty_base
FROM pharmacy.stock s
JOIN pharmacy.batch b ON b.id = s.batch_id
WHERE s.qty_base > 0 AND b.expiry_date <= current_date + 90;

-- =====================================================================
-- 3. EMERGENCY: SOS, sơ cứu, phân luồng, AED, người trợ giúp
-- =====================================================================

CREATE TABLE IF NOT EXISTS emergency.contact (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES core.app_user(id) ON DELETE CASCADE,
  name text NOT NULL,
  phone_e164 text NOT NULL CHECK (phone_e164 ~ '^[+][1-9][0-9]{7,14}$'),
  relation text,
  priority smallint NOT NULL DEFAULT 1 CHECK (priority BETWEEN 1 AND 5),
  consent_status text NOT NULL DEFAULT 'pending' CHECK (consent_status IN ('pending','accepted','declined')),
  consented_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, phone_e164)
);

CREATE TABLE IF NOT EXISTS emergency.medical_profile (
  user_id uuid PRIMARY KEY REFERENCES core.app_user(id) ON DELETE CASCADE,
  blood_type text,
  allergies text[] NOT NULL DEFAULT '{}',
  conditions text[] NOT NULL DEFAULT '{}',
  carried_medications text,
  notes text,
  share_with_dispatch boolean NOT NULL DEFAULT false,
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE emergency.medical_profile ADD COLUMN IF NOT EXISTS blood_type text;

CREATE TABLE IF NOT EXISTS emergency.sos_case (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  reporter_user_id uuid REFERENCES core.app_user(id) ON DELETE SET NULL,
  patient_user_id uuid REFERENCES core.app_user(id) ON DELETE SET NULL,
  reported_for text NOT NULL DEFAULT 'self' CHECK (reported_for IN ('self','other')),
  started_via text NOT NULL CHECK (started_via IN ('app_button','fall_detect','power_button','circle_manual')),
  status text NOT NULL DEFAULT 'created' CHECK (status IN
    ('created','calling','sent','acknowledged','en_route','arrived','closed','cancelled','false_alarm')),
  region_id uuid REFERENCES core.region(id),
  initial_location geography(Point, 4326),
  location_accuracy_m numeric(8,1),
  address_text text,
  address_details jsonb NOT NULL DEFAULT '{}',
  age_group text CHECK (age_group IN ('child','adult','elderly')),
  patient_count smallint NOT NULL DEFAULT 1 CHECK (patient_count >= 1),
  conscious text CHECK (conscious IN ('yes','no','unknown')),
  breathing text CHECK (breathing IN ('yes','no','unknown')),
  heavy_bleeding text CHECK (heavy_bleeding IN ('yes','no','unknown')),
  reason_code text,
  risk_level text CHECK (risk_level IN ('red','yellow','green')),
  risk_source text CHECK (risk_source IN ('app','dispatcher','hospital')),
  dispatch_ref text,
  cancelled_reason text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  closed_at timestamptz
);

CREATE SEQUENCE IF NOT EXISTS emergency.sos_event_id_seq;

CREATE TABLE IF NOT EXISTS emergency.sos_event (
  id bigint PRIMARY KEY DEFAULT nextval('emergency.sos_event_id_seq'),
  case_id uuid NOT NULL REFERENCES emergency.sos_case(id) ON DELETE CASCADE,
  occurred_at timestamptz NOT NULL DEFAULT now(),
  event_type text NOT NULL,
  actor_type text NOT NULL DEFAULT 'user' CHECK (actor_type IN ('user','system','dispatcher','facility','helper')),
  actor_user_id uuid,
  payload jsonb NOT NULL DEFAULT '{}'
);

CREATE TABLE IF NOT EXISTS emergency.location_track (
  case_id uuid NOT NULL REFERENCES emergency.sos_case(id) ON DELETE CASCADE,
  recorded_at timestamptz NOT NULL,
  location geography(Point, 4326) NOT NULL,
  accuracy_m numeric(8,1),
  speed_mps numeric(6,2),
  PRIMARY KEY (case_id, recorded_at)
) PARTITION BY RANGE (recorded_at);

CREATE TABLE IF NOT EXISTS emergency.location_track_default PARTITION OF emergency.location_track DEFAULT;

CREATE TABLE IF NOT EXISTS emergency.circle_alert (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  case_id uuid NOT NULL REFERENCES emergency.sos_case(id) ON DELETE CASCADE,
  contact_id uuid NOT NULL REFERENCES emergency.contact(id),
  channel text NOT NULL CHECK (channel IN ('sms','push')),
  status text NOT NULL DEFAULT 'queued' CHECK (status IN ('queued','sent','delivered','failed')),
  provider_msg_id text,
  sent_at timestamptz,
  delivered_at timestamptz
);

CREATE TABLE IF NOT EXISTS emergency.dispatch_link (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  case_id uuid NOT NULL REFERENCES emergency.sos_case(id) ON DELETE CASCADE,
  channel text NOT NULL CHECK (channel IN ('phone_call','api','sms')),
  target text NOT NULL,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','sent','acknowledged','failed')),
  external_ref text,
  payload jsonb NOT NULL DEFAULT '{}',
  sent_at timestamptz,
  acknowledged_at timestamptz
);

CREATE TABLE IF NOT EXISTS emergency.facility (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id uuid REFERENCES core.organization(id),
  name text NOT NULL,
  level text,
  address_text text,
  region_id uuid REFERENCES core.region(id),
  location geography(Point, 4326) NOT NULL,
  phone text,
  emergency_24h boolean NOT NULL DEFAULT false,
  source text,
  verified_at timestamptz,
  verified_by uuid REFERENCES core.app_user(id),
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE emergency.sos_case
  ADD COLUMN IF NOT EXISTS patient_name text,
  ADD COLUMN IF NOT EXISTS patient_phone text,
  ADD COLUMN IF NOT EXISTS note text,
  ADD COLUMN IF NOT EXISTS called_doctor boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS called_ambulance boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS assignee_id uuid REFERENCES core.app_user(id),
  ADD COLUMN IF NOT EXISTS hospital_id uuid REFERENCES emergency.facility(id);

CREATE TABLE IF NOT EXISTS emergency.capability_type (
  code text PRIMARY KEY,
  name_vi text NOT NULL
);

CREATE TABLE IF NOT EXISTS emergency.facility_capability (
  facility_id uuid NOT NULL REFERENCES emergency.facility(id) ON DELETE CASCADE,
  capability_code text NOT NULL REFERENCES emergency.capability_type(code),
  verified_at timestamptz,
  source text,
  note text,
  PRIMARY KEY (facility_id, capability_code)
);

CREATE TABLE IF NOT EXISTS emergency.facility_status (
  facility_id uuid PRIMARY KEY REFERENCES emergency.facility(id) ON DELETE CASCADE,
  accepting text NOT NULL DEFAULT 'unknown' CHECK (accepting IN ('open','busy','diverted','unknown')),
  note text,
  updated_by uuid REFERENCES core.app_user(id),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE SEQUENCE IF NOT EXISTS emergency.facility_status_log_id_seq;

CREATE TABLE IF NOT EXISTS emergency.facility_status_log (
  id bigint PRIMARY KEY DEFAULT nextval('emergency.facility_status_log_id_seq'),
  facility_id uuid NOT NULL REFERENCES emergency.facility(id) ON DELETE CASCADE,
  accepting text NOT NULL CHECK (accepting IN ('open','busy','diverted','unknown')),
  changed_by uuid REFERENCES core.app_user(id),
  changed_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS emergency.trip (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  case_id uuid NOT NULL REFERENCES emergency.sos_case(id) ON DELETE CASCADE,
  transport text NOT NULL CHECK (transport IN ('ambulance','private_car','taxi','other')),
  vehicle_plate text,
  vehicle_desc text,
  destination_facility_id uuid REFERENCES emergency.facility(id),
  status text NOT NULL DEFAULT 'planned' CHECK (status IN ('planned','en_route','arrived','cancelled')),
  started_at timestamptz,
  eta_at timestamptz,
  arrived_at timestamptz,
  share_token_hash text,
  share_expires_at timestamptz
);

CREATE TABLE IF NOT EXISTS emergency.support_request (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  case_id uuid NOT NULL REFERENCES emergency.sos_case(id) ON DELETE CASCADE,
  trip_id uuid REFERENCES emergency.trip(id) ON DELETE SET NULL,
  type text NOT NULL CHECK (type IN ('escort','ambulance_rendezvous','traffic_assist','other')),
  via_dispatch_link_id uuid REFERENCES emergency.dispatch_link(id),
  status text NOT NULL DEFAULT 'sent' CHECK (status IN ('sent','acknowledged','declined','completed','no_response')),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS emergency.handover_packet (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  case_id uuid NOT NULL REFERENCES emergency.sos_case(id) ON DELETE CASCADE,
  facility_id uuid NOT NULL REFERENCES emergency.facility(id),
  trip_id uuid REFERENCES emergency.trip(id) ON DELETE SET NULL,
  risk_level text CHECK (risk_level IN ('red','yellow','green')),
  age_group text CHECK (age_group IN ('child','adult','elderly')),
  sex text CHECK (sex IN ('female','male','unknown')),
  main_symptoms text[] NOT NULL DEFAULT '{}',
  onset_at timestamptz,
  eta_at timestamptz,
  contact_phone text,
  consent_id uuid REFERENCES core.consent(id),
  sent_at timestamptz,
  facility_ack_at timestamptz,
  arrival_confirmed_at timestamptz,
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','sent','acknowledged','arrived','cancelled'))
);

CREATE TABLE IF NOT EXISTS emergency.protocol (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code text NOT NULL UNIQUE,
  title text NOT NULL,
  age_scope text NOT NULL DEFAULT 'all' CHECK (age_scope IN ('all','adult','child','infant')),
  call_emergency_rule text NOT NULL DEFAULT 'immediately',
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS emergency.protocol_version (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  protocol_id uuid NOT NULL REFERENCES emergency.protocol(id) ON DELETE CASCADE,
  version integer NOT NULL CHECK (version > 0),
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','in_review','approved','retired')),
  content jsonb NOT NULL,
  source_refs text[] NOT NULL DEFAULT '{}',
  approved_by_name text,
  approved_by_license_no text,
  approved_at timestamptz,
  review_due_at date,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (protocol_id, version),
  CHECK (status <> 'approved' OR (approved_by_name IS NOT NULL AND approved_at IS NOT NULL))
);

CREATE OR REPLACE VIEW emergency.v_active_protocol AS
SELECT DISTINCT ON (pv.protocol_id)
  pv.protocol_id, p.code, p.title, pv.id AS protocol_version_id, pv.version,
  pv.content, pv.approved_at, pv.review_due_at
FROM emergency.protocol_version pv
JOIN emergency.protocol p ON p.id = pv.protocol_id
WHERE pv.status = 'approved'
ORDER BY pv.protocol_id, pv.version DESC;

CREATE TABLE IF NOT EXISTS emergency.first_aid_session (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  case_id uuid REFERENCES emergency.sos_case(id) ON DELETE SET NULL,
  user_id uuid REFERENCES core.app_user(id) ON DELETE SET NULL,
  protocol_version_id uuid NOT NULL REFERENCES emergency.protocol_version(id),
  input_mode text CHECK (input_mode IN ('voice','text','icon')),
  red_flag_triggered boolean NOT NULL DEFAULT false,
  offline boolean NOT NULL DEFAULT false,
  started_at timestamptz NOT NULL DEFAULT now(),
  ended_at timestamptz,
  last_step integer,
  outcome text
);

CREATE TABLE IF NOT EXISTS emergency.first_aid_step_log (
  session_id uuid NOT NULL REFERENCES emergency.first_aid_session(id) ON DELETE CASCADE,
  step_no integer NOT NULL,
  shown_at timestamptz NOT NULL DEFAULT now(),
  completed_at timestamptz,
  user_action text CHECK (user_action IN ('done','cannot','skipped')),
  PRIMARY KEY (session_id, step_no)
);

CREATE TABLE IF NOT EXISTS emergency.aed_device (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_org_id uuid REFERENCES core.organization(id),
  place_name text NOT NULL,
  address_text text,
  indoor_note text,
  location geography(Point, 4326) NOT NULL,
  access_hours jsonb NOT NULL DEFAULT '{}',
  access_type text NOT NULL DEFAULT 'staff_assist' CHECK (access_type IN ('public_always','staff_assist','locked')),
  brand_model text,
  serial_no text,
  pads_expiry date,
  battery_expiry date,
  last_inspected_at timestamptz,
  status text NOT NULL DEFAULT 'pending_check' CHECK (status IN ('pending_check','ok','needs_service','missing','retired')),
  contact_phone text,
  registered_by uuid REFERENCES core.app_user(id),
  verified_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS emergency.aed_inspection (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  aed_id uuid NOT NULL REFERENCES emergency.aed_device(id) ON DELETE CASCADE,
  inspected_at timestamptz NOT NULL DEFAULT now(),
  inspected_by uuid REFERENCES core.app_user(id),
  pads_ok boolean,
  battery_ok boolean,
  notes text,
  photo_file_id uuid REFERENCES core.file_object(id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS emergency.helper_profile (
  user_id uuid PRIMARY KEY REFERENCES core.app_user(id) ON DELETE CASCADE,
  tier text NOT NULL CHECK (tier IN ('A','B','C')),
  verified_status text NOT NULL DEFAULT 'pending' CHECK (verified_status IN ('pending','verified','rejected','suspended')),
  license_no text,
  org_id uuid REFERENCES core.organization(id),
  certificate_file_id uuid REFERENCES core.file_object(id) ON DELETE SET NULL,
  certificate_issuer text,
  certificate_expires_at date,
  verified_at timestamptz,
  verified_by uuid REFERENCES core.app_user(id),
  available boolean NOT NULL DEFAULT false,
  radius_m integer NOT NULL DEFAULT 500 CHECK (radius_m BETWEEN 100 AND 3000),
  max_alerts_per_day smallint NOT NULL DEFAULT 3 CHECK (max_alerts_per_day BETWEEN 1 AND 20),
  last_location geography(Point, 4326),
  last_location_at timestamptz,
  insurance_ref text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS emergency.helper_alert (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  case_id uuid NOT NULL REFERENCES emergency.sos_case(id) ON DELETE CASCADE,
  helper_user_id uuid NOT NULL REFERENCES emergency.helper_profile(user_id),
  alerted_at timestamptz NOT NULL DEFAULT now(),
  distance_m integer,
  approx_location geography(Point, 4326),
  status text NOT NULL DEFAULT 'sent' CHECK (status IN ('sent','accepted','declined','expired','cancelled')),
  responded_at timestamptz,
  arrived_at timestamptz,
  handed_over_at timestamptz,
  closed_reason text,
  UNIQUE (case_id, helper_user_id)
);

-- =====================================================================
-- 4. SHARING: chia sẻ thuốc không kê đơn (sau MVP, cần ý kiến pháp lý)
-- =====================================================================

CREATE TABLE IF NOT EXISTS sharing.listing (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_user_id uuid NOT NULL REFERENCES core.app_user(id),
  drug_id uuid REFERENCES pharmacy.drug(id),
  drug_name text NOT NULL,
  strength text,
  dosage_form text,
  quantity_base integer NOT NULL CHECK (quantity_base > 0),
  unit text NOT NULL DEFAULT 'vien',
  batch_no text,
  expiry_date date NOT NULL,
  original_packaging boolean NOT NULL DEFAULT false,
  opened boolean NOT NULL DEFAULT false,
  notes text,
  approx_location geography(Point, 4326),
  handover_pharmacy_id uuid REFERENCES pharmacy.pharmacy(id),
  status text NOT NULL DEFAULT 'draft' CHECK (status IN
    ('draft','pending_review','approved','rejected','reserved','completed','withdrawn')),
  review_note text,
  reviewed_by uuid REFERENCES core.app_user(id),
  reviewed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE sharing.listing ADD COLUMN IF NOT EXISTS notes text;

CREATE TABLE IF NOT EXISTS sharing.listing_photo (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  listing_id uuid NOT NULL REFERENCES sharing.listing(id) ON DELETE CASCADE,
  file_id uuid NOT NULL REFERENCES core.file_object(id),
  kind text NOT NULL CHECK (kind IN ('box','blister','invoice','other')),
  captured_in_app boolean NOT NULL DEFAULT false
);

CREATE TABLE IF NOT EXISTS sharing.request (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  listing_id uuid NOT NULL REFERENCES sharing.listing(id) ON DELETE CASCADE,
  requester_user_id uuid NOT NULL REFERENCES core.app_user(id),
  quantity_base integer NOT NULL DEFAULT 1 CHECK (quantity_base > 0),
  message text,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','accepted','declined','cancelled')),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (listing_id, requester_user_id)
);

ALTER TABLE sharing.request
  ADD COLUMN IF NOT EXISTS quantity_base integer NOT NULL DEFAULT 1 CHECK (quantity_base > 0);

CREATE TABLE IF NOT EXISTS sharing.handover (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  listing_id uuid NOT NULL REFERENCES sharing.listing(id),
  request_id uuid REFERENCES sharing.request(id),
  point_pharmacy_id uuid REFERENCES pharmacy.pharmacy(id),
  checked_by uuid REFERENCES core.app_user(id),
  checked_at timestamptz,
  outcome text CHECK (outcome IN ('handed_over','rejected_by_pharmacist','no_show')),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS sharing.report (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  reporter_user_id uuid NOT NULL REFERENCES core.app_user(id),
  listing_id uuid NOT NULL REFERENCES sharing.listing(id) ON DELETE CASCADE,
  reason text NOT NULL,
  details text,
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open','reviewing','resolved','dismissed')),
  created_at timestamptz NOT NULL DEFAULT now()
);

-- =====================================================================
-- 5. AI: quét ảnh thuốc, đơn thuốc; nhật ký nhận biết tình huống
-- =====================================================================

CREATE TABLE IF NOT EXISTS ai.scan (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid REFERENCES core.app_user(id) ON DELETE SET NULL,
  pharmacy_id uuid REFERENCES pharmacy.pharmacy(id),
  kind text NOT NULL CHECK (kind IN ('drug_box','blister','invoice','prescription')),
  file_id uuid REFERENCES core.file_object(id) ON DELETE SET NULL,
  model_name text,
  model_version text,
  status text NOT NULL DEFAULT 'queued' CHECK (status IN ('queued','done','failed','needs_review')),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS ai.scan_field (
  scan_id uuid NOT NULL REFERENCES ai.scan(id) ON DELETE CASCADE,
  field text NOT NULL,
  value text,
  confidence numeric(4,3) CHECK (confidence BETWEEN 0 AND 1),
  user_value text,
  confirmed_at timestamptz,
  PRIMARY KEY (scan_id, field)
);

CREATE TABLE IF NOT EXISTS ai.review_task (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  scan_id uuid REFERENCES ai.scan(id) ON DELETE CASCADE,
  listing_id uuid REFERENCES sharing.listing(id) ON DELETE CASCADE,
  reason text NOT NULL,
  assigned_to uuid REFERENCES core.app_user(id),
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open','approved','rejected')),
  created_at timestamptz NOT NULL DEFAULT now(),
  decided_at timestamptz
);

CREATE SEQUENCE IF NOT EXISTS ai.intent_log_id_seq;

CREATE TABLE IF NOT EXISTS ai.intent_log (
  id bigint PRIMARY KEY DEFAULT nextval('ai.intent_log_id_seq'),
  session_id uuid REFERENCES emergency.first_aid_session(id) ON DELETE SET NULL,
  predicted_protocol_code text,
  confidence numeric(4,3) CHECK (confidence BETWEEN 0 AND 1),
  red_flag boolean NOT NULL DEFAULT false,
  out_of_scope boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- =====================================================================
-- 6. INTEG: tích hợp bên ngoài (dữ liệu dược, SMS, thanh toán)
-- =====================================================================

CREATE SEQUENCE IF NOT EXISTS integ.outbox_id_seq;

CREATE TABLE IF NOT EXISTS integ.outbox (
  id bigint PRIMARY KEY DEFAULT nextval('integ.outbox_id_seq'),
  target text NOT NULL CHECK (target IN ('drug_db','e_invoice','sms','dispatch','hospital','payment')),
  aggregate_type text NOT NULL,
  aggregate_id uuid NOT NULL,
  event_type text NOT NULL,
  payload jsonb NOT NULL,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','sent','failed','dead')),
  attempts integer NOT NULL DEFAULT 0,
  next_attempt_at timestamptz NOT NULL DEFAULT now(),
  last_error text,
  created_at timestamptz NOT NULL DEFAULT now(),
  sent_at timestamptz
);

CREATE TABLE IF NOT EXISTS integ.drug_db_account (
  pharmacy_id uuid PRIMARY KEY REFERENCES pharmacy.pharmacy(id) ON DELETE CASCADE,
  external_account_ref text,
  status text NOT NULL DEFAULT 'not_registered' CHECK (status IN ('not_registered','pending','active','suspended')),
  registered_at timestamptz,
  last_sync_at timestamptz
);

CREATE TABLE IF NOT EXISTS integ.drug_db_sync (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  pharmacy_id uuid NOT NULL REFERENCES pharmacy.pharmacy(id),
  entity_type text NOT NULL CHECK (entity_type IN ('receipt','sale','stock_adjust','return')),
  entity_id uuid NOT NULL,
  api_version text,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','sent','accepted','rejected','error')),
  external_ref text,
  response jsonb,
  submitted_at timestamptz,
  UNIQUE (entity_type, entity_id)
);

CREATE SEQUENCE IF NOT EXISTS integ.sms_log_id_seq;

CREATE TABLE IF NOT EXISTS integ.sms_log (
  id bigint PRIMARY KEY DEFAULT nextval('integ.sms_log_id_seq'),
  to_phone_hash text NOT NULL,
  template text NOT NULL,
  provider text,
  provider_msg_id text,
  case_id uuid REFERENCES emergency.sos_case(id) ON DELETE SET NULL,
  status text NOT NULL DEFAULT 'queued' CHECK (status IN ('queued','sent','delivered','failed')),
  cost_vnd integer,
  sent_at timestamptz,
  delivered_at timestamptz
);

CREATE SEQUENCE IF NOT EXISTS integ.webhook_event_id_seq;

CREATE TABLE IF NOT EXISTS integ.webhook_event (
  id bigint PRIMARY KEY DEFAULT nextval('integ.webhook_event_id_seq'),
  provider text NOT NULL,
  event_id text NOT NULL,
  payload jsonb NOT NULL,
  received_at timestamptz NOT NULL DEFAULT now(),
  processed_at timestamptz,
  UNIQUE (provider, event_id)
);

-- =====================================================================
-- 7. CHỈ MỤC
-- =====================================================================

CREATE INDEX IF NOT EXISTS ix_user_role_user ON core.user_role (user_id) WHERE revoked_at IS NULL;

CREATE INDEX IF NOT EXISTS ix_pharmacy_location ON pharmacy.pharmacy USING gist (location);
CREATE INDEX IF NOT EXISTS ix_facility_location ON emergency.facility USING gist (location);
CREATE INDEX IF NOT EXISTS ix_aed_location ON emergency.aed_device USING gist (location);
CREATE INDEX IF NOT EXISTS ix_sos_case_location ON emergency.sos_case USING gist (initial_location);
CREATE INDEX IF NOT EXISTS ix_helper_location ON emergency.helper_profile USING gist (last_location) WHERE available;
CREATE INDEX IF NOT EXISTS ix_listing_location ON sharing.listing USING gist (approx_location) WHERE status = 'approved';

CREATE INDEX IF NOT EXISTS ix_drug_name_trgm ON pharmacy.drug
  USING gin (lower(core.f_unaccent(name)) gin_trgm_ops);
CREATE INDEX IF NOT EXISTS ix_product_name_trgm ON pharmacy.product
  USING gin (lower(core.f_unaccent(name)) gin_trgm_ops);
CREATE INDEX IF NOT EXISTS ix_product_pharmacy ON pharmacy.product (pharmacy_id) WHERE active;
CREATE INDEX IF NOT EXISTS ix_product_drug ON pharmacy.product (drug_id) WHERE drug_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS ix_barcode_value ON pharmacy.product_barcode (barcode);

CREATE INDEX IF NOT EXISTS ix_batch_expiry ON pharmacy.batch (expiry_date);
CREATE INDEX IF NOT EXISTS ix_stock_pharmacy_product ON pharmacy.stock (pharmacy_id, product_id) WHERE qty_base > 0;
CREATE INDEX IF NOT EXISTS ix_open_pack_batch ON pharmacy.open_pack (batch_id) WHERE closed_at IS NULL;
CREATE INDEX IF NOT EXISTS ix_stock_movement_batch ON pharmacy.stock_movement (batch_id, occurred_at);
CREATE INDEX IF NOT EXISTS ix_stock_movement_pharmacy_time ON pharmacy.stock_movement (pharmacy_id, occurred_at);
CREATE INDEX IF NOT EXISTS ix_sale_pharmacy_time ON pharmacy.sale (pharmacy_id, sold_at DESC);
CREATE INDEX IF NOT EXISTS ix_sale_item_sale ON pharmacy.sale_item (sale_id);
CREATE INDEX IF NOT EXISTS ix_price_current ON pharmacy.price (unit_id, valid_from DESC);
CREATE INDEX IF NOT EXISTS ix_payment_sale ON pharmacy.payment (sale_id);
CREATE INDEX IF NOT EXISTS ix_temp_log_pharmacy_time ON pharmacy.temp_humidity_log (pharmacy_id, recorded_at DESC);

CREATE INDEX IF NOT EXISTS ix_sos_case_status ON emergency.sos_case (status, created_at DESC);
CREATE INDEX IF NOT EXISTS ix_sos_case_reporter ON emergency.sos_case (reporter_user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS ix_sos_event_case ON emergency.sos_event (case_id, occurred_at);
CREATE INDEX IF NOT EXISTS ix_helper_alert_helper ON emergency.helper_alert (helper_user_id, alerted_at DESC);
CREATE INDEX IF NOT EXISTS ix_handover_facility ON emergency.handover_packet (facility_id, status);
CREATE INDEX IF NOT EXISTS ix_contact_user ON emergency.contact (user_id);

CREATE INDEX IF NOT EXISTS ix_outbox_pending ON integ.outbox (next_attempt_at) WHERE status IN ('pending','failed');
CREATE INDEX IF NOT EXISTS ix_audit_entity ON core.audit_log (entity_type, entity_id, occurred_at DESC);
CREATE INDEX IF NOT EXISTS ix_file_expiry ON core.file_object (expires_at) WHERE deleted_at IS NULL AND expires_at IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS uq_device_token ON core.device (user_id, push_token) WHERE push_token IS NOT NULL;
CREATE INDEX IF NOT EXISTS ix_org_member_user ON core.org_member (user_id) WHERE active;

-- =====================================================================
-- 8. TRIGGER cập nhật updated_at
-- =====================================================================

DO $$
DECLARE
  r record;
BEGIN
  FOR r IN
    SELECT c.table_schema, c.table_name
    FROM information_schema.columns c
    JOIN information_schema.tables t
      ON t.table_schema = c.table_schema AND t.table_name = c.table_name AND t.table_type = 'BASE TABLE'
    WHERE c.column_name = 'updated_at'
      AND c.table_schema IN ('core','pharmacy','emergency','sharing','ai','integ')
  LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS trg_set_updated_at ON %I.%I', r.table_schema, r.table_name);
    EXECUTE format(
      'CREATE TRIGGER trg_set_updated_at BEFORE UPDATE ON %I.%I FOR EACH ROW EXECUTE FUNCTION core.set_updated_at()',
      r.table_schema, r.table_name);
  END LOOP;
END
$$;

-- =====================================================================
-- 9. PHÂN QUYỀN DÒNG (RLS) THEO NHÀ THUỐC & ADMIN HỆ THỐNG
-- Ứng dụng đặt:
--   SET LOCAL app.pharmacy_id = '<uuid nhà thuốc>';
--   SET LOCAL app.current_user_id = '<uuid người dùng hiện tại>';
-- =====================================================================

DO $$
DECLARE
  t text;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'product','supplier','goods_receipt','stock','open_pack','stock_movement',
    'stocktake','customer','prescription','sale','cash_shift','temp_humidity_log'
  ]
  LOOP
    EXECUTE format('ALTER TABLE pharmacy.%I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('DROP POLICY IF EXISTS p_tenant ON pharmacy.%I', t);
    EXECUTE format(
      'CREATE POLICY p_tenant ON pharmacy.%I USING (
        pharmacy_id = NULLIF(current_setting(''app.pharmacy_id'', true), '''')::uuid
        OR core.has_system_role(NULLIF(current_setting(''app.current_user_id'', true), '''')::uuid, ''super_admin'')
        OR core.has_system_role(NULLIF(current_setting(''app.current_user_id'', true), '''')::uuid, ''ops_admin'')
      )',
      t);
  END LOOP;
END
$$;

-- =====================================================================
-- 10. DỮ LIỆU KHỞI TẠO
-- =====================================================================

INSERT INTO core.system_role (code, name_vi, description) VALUES
  ('super_admin',       'Quản trị hệ thống tối cao',      'Toàn quyền cấu hình, quản lý người dùng, tổ chức, feature_flag và phân quyền'),
  ('hospital_admin',    'Quản trị bệnh viện',             'Quản lý nhân sự, khoa/phòng và phân quyền trong một bệnh viện'),
  ('department_admin',  'Quản trị khoa/phòng',            'Quản lý nhân sự và nghiệp vụ trong khoa/phòng được giao'),
  ('doctor',            'Bác sĩ',                         'Vai trò nghiệp vụ bác sĩ trong phạm vi tổ chức'),
  ('nurse',             'Điều dưỡng',                     'Vai trò nghiệp vụ điều dưỡng trong phạm vi tổ chức'),
  ('pharmacist',        'Dược sĩ',                        'Vai trò nghiệp vụ dược sĩ trong phạm vi tổ chức'),
  ('staff',             'Nhân viên',                      'Vai trò nhân viên thông thường trong phạm vi tổ chức'),
  ('patient',           'Bệnh nhân',                      'Vai trò người bệnh, độc lập với quản lý nhân sự'),
  ('ops_admin',         'Quản trị vận hành & đối tác',    'Duyệt tổ chức/nhà thuốc/AED, giám sát tích hợp outbox, xử lý sự cố vận hành'),
  ('medical_reviewer',  'Hội đồng chuyên môn y tế',       'Duyệt phiên bản kịch bản sơ cứu, xác minh người trợ giúp tầng A/B, cơ sở y tế'),
  ('content_moderator', 'Kiểm duyệt nội dung & chia sẻ',  'Duyệt tin chia sẻ thuốc không kê đơn, xử lý báo cáo vi phạm, tác vụ kiểm duyệt AI')
ON CONFLICT (code) DO NOTHING;

INSERT INTO emergency.capability_type (code, name_vi) VALUES
  ('er_24h',        'Khoa cấp cứu mở 24/24'),
  ('ct_24h',        'Chụp cắt lớp cấp cứu 24/24'),
  ('stroke_unit',   'Đơn vị hoặc đội đột quỵ'),
  ('pci',           'Can thiệp tim mạch'),
  ('trauma',        'Chấn thương, phòng mổ cấp cứu'),
  ('pediatric_er',  'Cấp cứu nhi'),
  ('obstetric_er',  'Cấp cứu sản khoa'),
  ('burn_unit',     'Đơn vị điều trị bỏng'),
  ('poison_center', 'Đơn vị chống độc'),
  ('icu',           'Hồi sức tích cực')
ON CONFLICT (code) DO NOTHING;

INSERT INTO core.feature_flag (key, enabled, description) VALUES
  ('sos_basic',           true,  'Nút SOS, gọi số cấp cứu, vòng tin cậy'),
  ('first_aid_scripted',  false, 'Kịch bản sơ cứu cố định (bật sau khi bác sĩ duyệt)'),
  ('first_aid_ai_intent', false, 'AI nhận biết tình huống sơ cứu'),
  ('facility_suggestion', false, 'Gợi ý cơ sở y tế phù hợp'),
  ('handover_to_facility',false, 'Báo trước cho bệnh viện'),
  ('helper_alerts',       false, 'Cảnh báo người trợ giúp đã xác minh (SOS tầng 2)'),
  ('aed_map',             false, 'Bản đồ AED'),
  ('drug_sharing',        false, 'Chia sẻ thuốc không kê đơn (cần ý kiến pháp lý)')
ON CONFLICT (key) DO NOTHING;

-- =====================================================================
-- Ghi chú mô tả bảng chính
-- =====================================================================
COMMENT ON TABLE core.system_role IS 'Danh mục vai trò quản trị toàn hệ thống (không phụ thuộc từng tổ chức).';
COMMENT ON TABLE core.user_role IS 'Gán vai trò hệ thống cho người dùng, có hỗ trợ hết hạn và thu hồi.';
COMMENT ON TABLE pharmacy.stock_movement IS 'Sổ kho chỉ thêm. Mọi thay đổi tồn đi qua bảng này; trigger cập nhật pharmacy.stock.';
COMMENT ON TABLE pharmacy.product_unit IS 'Các mức đóng gói (hộp, vỉ, viên) quy đổi về đơn vị cơ sở.';
COMMENT ON TABLE pharmacy.open_pack IS 'Hộp hoặc vỉ đã mở, giữ lô, hạn dùng và số viên còn lại; có mã QR nội bộ.';
COMMENT ON TABLE emergency.sos_case IS 'Hồ sơ ca SOS dùng chung cho gửi yêu cầu, sơ cứu và phân luồng.';
COMMENT ON TABLE emergency.protocol_version IS 'Kịch bản sơ cứu có phiên bản; chỉ phát bản approved có người duyệt.';
COMMENT ON TABLE emergency.helper_profile IS 'Người trợ giúp đã xác minh (SOS tầng 2); vị trí chỉ lưu khi người dùng bật chia sẻ.';

COMMIT;
`;
