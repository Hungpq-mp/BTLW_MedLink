import 'server-only';
import type pg from 'pg';
import bcrypt from 'bcryptjs';

const DEMO_USER_IDS = [
  '20000000-0000-4000-8000-000000000001',
  '20000000-0000-4000-8000-000000000002',
] as const;

function fixedId(prefix: string, value: number) {
  return `${prefix}-0000-4000-8000-${String(value).padStart(12, '0')}`;
}

function dateOffset(days: number) {
  const date = new Date();
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

async function insertRows<T extends object>(
  client: pg.PoolClient,
  statement: string,
  rows: T[],
) {
  if (rows.length === 0) return;
  await client.query(statement, [JSON.stringify(rows)]);
}

const PROVINCES = [
  { id: '10000000-0000-4000-8000-000000000010', code: 'DEMO-VN-HCM', name: 'Thành phố Hồ Chí Minh' },
  { id: '10000000-0000-4000-8000-000000000011', code: 'DEMO-VN-DN', name: 'Thành phố Đà Nẵng' },
  { id: '10000000-0000-4000-8000-000000000012', code: 'DEMO-VN-HP', name: 'Thành phố Hải Phòng' },
  { id: '10000000-0000-4000-8000-000000000013', code: 'DEMO-VN-CT', name: 'Thành phố Cần Thơ' },
  { id: '10000000-0000-4000-8000-000000000014', code: 'DEMO-VN-ND', name: 'Tỉnh Nam Định' },
  { id: '10000000-0000-4000-8000-000000000015', code: 'DEMO-VN-NB', name: 'Tỉnh Ninh Bình' },
  { id: '10000000-0000-4000-8000-000000000016', code: 'DEMO-VN-NA', name: 'Tỉnh Nghệ An' },
  { id: '10000000-0000-4000-8000-000000000017', code: 'DEMO-VN-HUE', name: 'Thành phố Huế' },
  { id: '10000000-0000-4000-8000-000000000018', code: 'DEMO-VN-QN', name: 'Tỉnh Quảng Ninh' },
] as const;

const REGION_IDS = {
  hanoi: '10000000-0000-4000-8000-000000000002',
  hcm: PROVINCES[0].id,
  danang: PROVINCES[1].id,
  haiphong: PROVINCES[2].id,
  cantho: PROVINCES[3].id,
  namdinh: PROVINCES[4].id,
  ninhbinh: PROVINCES[5].id,
  nghean: PROVINCES[6].id,
  hue: PROVINCES[7].id,
  quangninh: PROVINCES[8].id,
} as const;

const SITES = [
  { area: 'Hoàn Kiếm', city: 'Hà Nội', regionId: REGION_IDS.hanoi, lat: 21.0278, lng: 105.8542 },
  { area: 'Cầu Giấy', city: 'Hà Nội', regionId: REGION_IDS.hanoi, lat: 21.0285, lng: 105.8002 },
  { area: 'Quận 1', city: 'Thành phố Hồ Chí Minh', regionId: REGION_IDS.hcm, lat: 10.7769, lng: 106.7009 },
  { area: 'Gò Vấp', city: 'Thành phố Hồ Chí Minh', regionId: REGION_IDS.hcm, lat: 10.8387, lng: 106.6653 },
  { area: 'Hải Châu', city: 'Đà Nẵng', regionId: REGION_IDS.danang, lat: 16.0544, lng: 108.2022 },
  { area: 'Thanh Khê', city: 'Đà Nẵng', regionId: REGION_IDS.danang, lat: 16.0678, lng: 108.1917 },
  { area: 'Lê Chân', city: 'Hải Phòng', regionId: REGION_IDS.haiphong, lat: 20.8449, lng: 106.6881 },
  { area: 'Ngô Quyền', city: 'Hải Phòng', regionId: REGION_IDS.haiphong, lat: 20.8614, lng: 106.6838 },
  { area: 'Ninh Kiều', city: 'Cần Thơ', regionId: REGION_IDS.cantho, lat: 10.0452, lng: 105.7469 },
  { area: 'Bình Thủy', city: 'Cần Thơ', regionId: REGION_IDS.cantho, lat: 10.0733, lng: 105.7217 },
  { area: 'Thành phố Nam Định', city: 'Nam Định', regionId: REGION_IDS.namdinh, lat: 20.4388, lng: 106.1621 },
  { area: 'Thành phố Ninh Bình', city: 'Ninh Bình', regionId: REGION_IDS.ninhbinh, lat: 20.2506, lng: 105.9745 },
  { area: 'Thành phố Vinh', city: 'Nghệ An', regionId: REGION_IDS.nghean, lat: 18.6796, lng: 105.6813 },
  { area: 'Thành phố Huế', city: 'Huế', regionId: REGION_IDS.hue, lat: 16.4637, lng: 107.5909 },
  { area: 'Thành phố Hạ Long', city: 'Quảng Ninh', regionId: REGION_IDS.quangninh, lat: 20.9500, lng: 107.0730 },
] as const;

const HOSPITAL_PREFIXES = [
  'Bệnh viện Đa khoa',
  'Bệnh viện Chuyên khoa',
  'Bệnh viện Đa khoa',
  'Bệnh viện Phục hồi chức năng',
  'Bệnh viện Đa khoa',
  'Bệnh viện Y học',
  'Bệnh viện Đa khoa',
  'Bệnh viện Chuyên khoa',
  'Bệnh viện Đa khoa',
  'Bệnh viện Sản Nhi',
  'Bệnh viện Đa khoa',
  'Bệnh viện Đa khoa',
  'Bệnh viện Đa khoa',
  'Bệnh viện Chuyên khoa',
  'Bệnh viện Đa khoa',
] as const;

const DRUGS = [
  { name: 'Paracetamol', strength: '500 mg', form: 'Viên nén', route: 'Đường uống', unit: 'vien', rx: 'otc', loose: true },
  { name: 'Ibuprofen', strength: '200 mg', form: 'Viên nén', route: 'Đường uống', unit: 'vien', rx: 'otc', loose: true },
  { name: 'Cetirizine', strength: '10 mg', form: 'Viên nén', route: 'Đường uống', unit: 'vien', rx: 'otc', loose: true },
  { name: 'Omeprazole', strength: '20 mg', form: 'Viên nang', route: 'Đường uống', unit: 'vien', rx: 'rx', loose: false },
  { name: 'Amlodipine', strength: '5 mg', form: 'Viên nén', route: 'Đường uống', unit: 'vien', rx: 'rx', loose: false },
  { name: 'Losartan', strength: '50 mg', form: 'Viên nén', route: 'Đường uống', unit: 'vien', rx: 'rx', loose: false },
  { name: 'Metformin', strength: '500 mg', form: 'Viên nén', route: 'Đường uống', unit: 'vien', rx: 'rx', loose: false },
  { name: 'Amoxicillin', strength: '500 mg', form: 'Viên nang', route: 'Đường uống', unit: 'vien', rx: 'rx', loose: false },
  { name: 'Oresol', strength: 'Gói bù nước', form: 'Bột pha uống', route: 'Đường uống', unit: 'goi', rx: 'otc', loose: false },
  { name: 'Vitamin C', strength: '500 mg', form: 'Viên nén', route: 'Đường uống', unit: 'vien', rx: 'otc', loose: true },
  { name: 'Dung dịch sát khuẩn miệng', strength: '0,12%', form: 'Dung dịch', route: 'Dùng ngoài', unit: 'ml', rx: 'otc', loose: false },
  { name: 'Natri clorid', strength: '0,9% · 500 ml', form: 'Dung dịch', route: 'Dùng ngoài', unit: 'ml', rx: 'otc', loose: false },
  { name: 'Povidone iodine', strength: '10%', form: 'Dung dịch', route: 'Dùng ngoài', unit: 'ml', rx: 'otc', loose: false },
  { name: 'Gạc y tế tiệt trùng', strength: '10 miếng', form: 'Gạc', route: 'Dùng ngoài', unit: 'mieng', rx: 'otc', loose: false },
  { name: 'Kẽm gluconate', strength: '10 mg', form: 'Viên nén', route: 'Đường uống', unit: 'vien', rx: 'otc', loose: true },
] as const;

const MANUFACTURERS = [
  { name: 'Nhà sản xuất mô phỏng An Tâm', country: 'Việt Nam' },
  { name: 'Nhà sản xuất mô phỏng Sức Khỏe', country: 'Việt Nam' },
  { name: 'Nhà sản xuất mô phỏng MedLink A', country: 'Việt Nam' },
  { name: 'Nhà sản xuất mô phỏng MedLink B', country: 'Việt Nam' },
  { name: 'Nhà sản xuất mô phỏng Dược Việt', country: 'Việt Nam' },
] as const;

const BASE_UNIT_NAMES: Record<string, string> = {
  vien: 'Viên',
  goi: 'Gói',
  ml: 'ml',
  mieng: 'Miếng',
};

export async function seedHealthcareDemoData(client: pg.PoolClient) {
  const hospitals = SITES.map((site, index) => {
    const number = index + 1;
    const orgId = fixedId('30000000', 200 + number);
    const userId = DEMO_USER_IDS[index % DEMO_USER_IDS.length];
    return {
      orgId,
      facilityId: fixedId('90000000', 200 + number),
      userId,
      name: `${HOSPITAL_PREFIXES[index]} MedLink Demo ${String(number).padStart(2, '0')}`,
      address: `Số ${String(number).padStart(2, '0')} Đường MedLink Demo, ${site.area}, ${site.city} (địa điểm mô phỏng)`,
      phone: `000-000-${String(200 + number)}`,
      regionId: site.regionId,
      lat: site.lat + 0.001,
      lng: site.lng - 0.001,
    };
  });
  const pharmacies = SITES.map((site, index) => {
    const number = index + 1;
    return {
      orgId: fixedId('30000000', 220 + number),
      pharmacyId: fixedId('40000000', 200 + number),
      memberId: fixedId('31000000', 200 + number),
      userId: DEMO_USER_IDS[index % DEMO_USER_IDS.length],
      name: `Nhà thuốc MedLink Demo ${String(number).padStart(2, '0')}`,
      address: `Số ${String(number).padStart(2, '0')} Đường MedLink Demo, ${site.area}, ${site.city} (địa điểm mô phỏng)`,
      phone: `000-000-${String(300 + number)}`,
      regionId: site.regionId,
      lat: site.lat,
      lng: site.lng,
      licenseNo: `DEMO-GPP-${String(200 + number)}`,
      responsibleName: `Dược sĩ demo phụ trách ${String(number).padStart(2, '0')}`,
      responsibleLicenseNo: `DEMO-LIC-${String(200 + number)}`,
      drugDbCode: `HCD-PHARM-${String(200 + number)}`,
    };
  });

  const demoPassword =
    process.env.DEMO_ACCOUNT_PASSWORD?.trim()
    || process.env.HOSPITAL_INITIAL_PASSWORD?.trim()
    || 'MedLink@2026';
  if (demoPassword.length < 8) {
    throw new Error('DEMO_ACCOUNT_PASSWORD or HOSPITAL_INITIAL_PASSWORD must contain at least 8 characters.');
  }
  const demoPasswordHash = await bcrypt.hash(demoPassword, 10);
  const hospitalAccounts = hospitals.map((hospital, index) => ({
    id: fixedId('20000000', 104 + index),
    username: `hospital_${String(index + 1).padStart(2, '0')}`,
    name: `Quản trị ${hospital.name}`,
    email: `hospital${String(index + 1).padStart(2, '0')}@demo.medlink.vn`,
    org_id: hospital.orgId,
  }));
  const pharmacyAccounts = pharmacies.map((pharmacy, index) => ({
    id: fixedId('20000000', 119 + index),
    username: `pharmacy_${String(index + 1).padStart(2, '0')}`,
    name: `Quản trị ${pharmacy.name}`,
    email: `pharmacy${String(index + 1).padStart(2, '0')}@demo.medlink.vn`,
    org_id: pharmacy.orgId,
  }));
  const organizationAccounts = [...hospitalAccounts, ...pharmacyAccounts];

  await insertRows(client, `
    INSERT INTO core.app_user (
      id, display_name, email, status, must_change_password
    )
    SELECT id, name, email, 'active', true
    FROM jsonb_to_recordset($1::jsonb) AS account(
      id uuid, username text, name text, email text, org_id uuid
    )
    ON CONFLICT (id) DO UPDATE SET
      display_name = EXCLUDED.display_name,
      email = EXCLUDED.email,
      status = 'active'
  `, organizationAccounts);

  await insertRows(client, `
    INSERT INTO core.auth_identity (user_id, username, password_hash)
    SELECT id, username, password_hash
    FROM jsonb_to_recordset($1::jsonb) AS account(
      id uuid, username text, name text, email text, org_id uuid, password_hash text
    )
    ON CONFLICT (user_id) DO NOTHING
  `, organizationAccounts.map((account) => ({ ...account, password_hash: demoPasswordHash })));

  await insertRows(client, `
    INSERT INTO core.region (id, code, name, level, parent_id)
    SELECT id, code, name, 'province', NULL
    FROM jsonb_to_recordset($1::jsonb) AS row_data(id uuid, code text, name text)
    ON CONFLICT (id) DO UPDATE SET
      code = EXCLUDED.code, name = EXCLUDED.name, level = EXCLUDED.level, parent_id = EXCLUDED.parent_id
  `, [...PROVINCES]);

  const organizations = [
    ...hospitals.map((hospital) => ({
      id: hospital.orgId,
      name: hospital.name,
      type: 'hospital',
      address_text: hospital.address,
      region_id: hospital.regionId,
      phone: hospital.phone,
      verified_by: hospital.userId,
    })),
    ...pharmacies.map((pharmacy) => ({
      id: pharmacy.orgId,
      name: pharmacy.name,
      type: 'pharmacy_owner',
      address_text: pharmacy.address,
      region_id: pharmacy.regionId,
      phone: pharmacy.phone,
      verified_by: pharmacy.userId,
    })),
  ];
  await insertRows(client, `
    INSERT INTO core.organization (
      id, name, type, address_text, region_id, phone, status, verified_at, verified_by
    )
    SELECT id, name, type, address_text, region_id, phone, 'active', now(), verified_by
    FROM jsonb_to_recordset($1::jsonb) AS row_data(
      id uuid, name text, type text, address_text text, region_id uuid, phone text, verified_by uuid
    )
    ON CONFLICT (id) DO UPDATE SET
      name = EXCLUDED.name, type = EXCLUDED.type, address_text = EXCLUDED.address_text,
      region_id = EXCLUDED.region_id, phone = EXCLUDED.phone, status = EXCLUDED.status,
      verified_at = EXCLUDED.verified_at, verified_by = EXCLUDED.verified_by
  `, organizations);

  await insertRows(client, `
    INSERT INTO core.org_member (
      id, org_id, user_id, role, active, status
    )
    SELECT id, org_id, user_id, role, true, 'active'
    FROM jsonb_to_recordset($1::jsonb) AS account(
      id uuid, org_id uuid, user_id uuid, role text
    )
    ON CONFLICT (org_id, user_id, role) DO UPDATE SET
      active = true, status = 'active', revoked_at = NULL
  `, [
    ...hospitalAccounts.map((account, index) => ({
      id: fixedId('31000000', 220 + index),
      org_id: account.org_id,
      user_id: account.id,
      role: 'hospital_admin',
    })),
    ...pharmacyAccounts.map((account, index) => ({
      id: fixedId('31000000', 235 + index),
      org_id: account.org_id,
      user_id: account.id,
      role: 'owner',
    })),
  ]);

  await insertRows(client, `
    INSERT INTO core.user_role (user_id, role_code)
    SELECT user_id, role_code
    FROM jsonb_to_recordset($1::jsonb) AS account(
      user_id uuid, role_code text
    )
    ON CONFLICT (user_id, role_code) DO UPDATE SET
      revoked_at = NULL, expires_at = NULL
  `, [
    ...hospitalAccounts.map((account) => ({
      user_id: account.id,
      role_code: 'hospital_admin',
    })),
    ...pharmacyAccounts.map((account) => ({
      user_id: account.id,
      role_code: 'pharmacist',
    })),
  ]);

  const departments = hospitals.flatMap((hospital, hospitalIndex) => [
    { id: fixedId('32000000', 201 + hospitalIndex * 3), hospital_id: hospital.orgId, name: 'Khoa Cấp cứu (demo)', code: 'DEMO-ER', description: 'Khoa mẫu dùng cho dữ liệu trình diễn.' },
    { id: fixedId('32000000', 202 + hospitalIndex * 3), hospital_id: hospital.orgId, name: 'Khoa Khám bệnh (demo)', code: 'DEMO-OPD', description: 'Khoa mẫu dùng cho dữ liệu trình diễn.' },
    { id: fixedId('32000000', 203 + hospitalIndex * 3), hospital_id: hospital.orgId, name: 'Khoa Dược (demo)', code: 'DEMO-PHARM', description: 'Khoa mẫu dùng cho dữ liệu trình diễn.' },
  ]);
  await insertRows(client, `
    INSERT INTO core.hospital_department (id, hospital_id, name, code, description)
    SELECT id, hospital_id, name, code, description
    FROM jsonb_to_recordset($1::jsonb) AS row_data(
      id uuid, hospital_id uuid, name text, code text, description text
    )
    ON CONFLICT (id) DO UPDATE SET
      hospital_id = EXCLUDED.hospital_id, name = EXCLUDED.name,
      code = EXCLUDED.code, description = EXCLUDED.description, active = true
  `, departments);

  await insertRows(client, `
    INSERT INTO core.org_member (id, org_id, user_id, role, license_no, license_verified_at)
    SELECT member_id, org_id, user_id, 'owner', license_no, now()
    FROM jsonb_to_recordset($1::jsonb) AS row_data(
      member_id uuid, org_id uuid, user_id uuid, license_no text
    )
    ON CONFLICT (org_id, user_id, role) DO UPDATE SET
      license_no = EXCLUDED.license_no, license_verified_at = EXCLUDED.license_verified_at, active = true
  `, pharmacies.map((pharmacy) => ({
    member_id: pharmacy.memberId,
    org_id: pharmacy.orgId,
    user_id: pharmacy.userId,
    license_no: pharmacy.responsibleLicenseNo,
  })));

  await insertRows(client, `
    INSERT INTO pharmacy.pharmacy (
      id, org_id, name, license_no, license_issued_at, gpp_certified,
      responsible_person_name, responsible_license_no, address_text, region_id,
      location, opening_hours, phone, status, verified_at, verified_by, drug_db_code
    )
    SELECT id, org_id, name, license_no, current_date - 365, true,
      responsible_person_name, responsible_license_no, address_text, region_id,
      ST_SetSRID(ST_MakePoint(lng, lat), 4326)::geography,
      '{"mon_sun":"07:00-22:00"}'::jsonb, phone, 'active', now(), verified_by, drug_db_code
    FROM jsonb_to_recordset($1::jsonb) AS row_data(
      id uuid, org_id uuid, name text, license_no text, responsible_person_name text,
      responsible_license_no text, address_text text, region_id uuid,
      lat double precision, lng double precision, phone text, verified_by uuid, drug_db_code text
    )
    ON CONFLICT (id) DO UPDATE SET
      org_id = EXCLUDED.org_id, name = EXCLUDED.name, license_no = EXCLUDED.license_no,
      license_issued_at = EXCLUDED.license_issued_at, gpp_certified = EXCLUDED.gpp_certified,
      responsible_person_name = EXCLUDED.responsible_person_name,
      responsible_license_no = EXCLUDED.responsible_license_no, address_text = EXCLUDED.address_text,
      region_id = EXCLUDED.region_id, location = EXCLUDED.location, opening_hours = EXCLUDED.opening_hours,
      phone = EXCLUDED.phone, status = EXCLUDED.status, verified_at = EXCLUDED.verified_at,
      verified_by = EXCLUDED.verified_by, drug_db_code = EXCLUDED.drug_db_code
  `, pharmacies.map((pharmacy) => ({
    id: pharmacy.pharmacyId,
    org_id: pharmacy.orgId,
    name: pharmacy.name,
    license_no: pharmacy.licenseNo,
    responsible_person_name: pharmacy.responsibleName,
    responsible_license_no: pharmacy.responsibleLicenseNo,
    address_text: pharmacy.address,
    region_id: pharmacy.regionId,
    lat: pharmacy.lat,
    lng: pharmacy.lng,
    phone: pharmacy.phone,
    verified_by: pharmacy.userId,
    drug_db_code: pharmacy.drugDbCode,
  })));

  await insertRows(client, `
    INSERT INTO emergency.facility (
      id, org_id, name, level, address_text, region_id, location, phone,
      emergency_24h, source, verified_at, verified_by, active
    )
    SELECT id, org_id, name, 'hospital', address_text, region_id,
      ST_SetSRID(ST_MakePoint(lng, lat), 4326)::geography, phone,
      true, 'healthcare_demo_seed', now(), verified_by, true
    FROM jsonb_to_recordset($1::jsonb) AS row_data(
      id uuid, org_id uuid, name text, address_text text, region_id uuid,
      lat double precision, lng double precision, phone text, verified_by uuid
    )
    ON CONFLICT (id) DO UPDATE SET
      org_id = EXCLUDED.org_id, name = EXCLUDED.name, level = EXCLUDED.level,
      address_text = EXCLUDED.address_text, region_id = EXCLUDED.region_id,
      location = EXCLUDED.location, phone = EXCLUDED.phone, emergency_24h = EXCLUDED.emergency_24h,
      source = EXCLUDED.source, verified_at = EXCLUDED.verified_at,
      verified_by = EXCLUDED.verified_by, active = EXCLUDED.active
  `, hospitals.map((hospital) => ({
    id: hospital.facilityId,
    org_id: hospital.orgId,
    name: hospital.name,
    address_text: hospital.address,
    region_id: hospital.regionId,
    lat: hospital.lat,
    lng: hospital.lng,
    phone: hospital.phone,
    verified_by: hospital.userId,
  })));

  const manufacturers = MANUFACTURERS.map((manufacturer, index) => ({
    id: fixedId('50000000', 201 + index),
    ...manufacturer,
  }));
  await insertRows(client, `
    INSERT INTO pharmacy.manufacturer (id, name, country)
    SELECT id, name, country
    FROM jsonb_to_recordset($1::jsonb) AS row_data(id uuid, name text, country text)
    ON CONFLICT (id) DO UPDATE SET name = EXCLUDED.name, country = EXCLUDED.country
  `, manufacturers);

  const drugs = DRUGS.map((drug, index) => ({
    id: fixedId('60000000', 201 + index),
    registration_no: `HCD-REG-${String(index + 1).padStart(3, '0')}`,
    name: drug.name,
    strength: drug.strength,
    dosage_form: drug.form,
    route: drug.route,
    manufacturer_id: manufacturers[index % manufacturers.length].id,
    rx_class: drug.rx,
    base_unit: drug.unit,
    allow_loose_sale: drug.loose,
    storage_condition: 'Bảo quản theo hướng dẫn trên nhãn; dữ liệu mẫu.',
  }));
  await insertRows(client, `
    INSERT INTO pharmacy.drug (
      id, registration_no, name, strength, dosage_form, route, manufacturer_id,
      rx_class, base_unit, allow_loose_sale, storage_condition
    )
    SELECT id, registration_no, name, strength, dosage_form, route, manufacturer_id,
      rx_class, base_unit, allow_loose_sale, storage_condition
    FROM jsonb_to_recordset($1::jsonb) AS row_data(
      id uuid, registration_no text, name text, strength text, dosage_form text, route text,
      manufacturer_id uuid, rx_class text, base_unit text, allow_loose_sale boolean, storage_condition text
    )
    ON CONFLICT (id) DO UPDATE SET
      registration_no = EXCLUDED.registration_no, name = EXCLUDED.name, strength = EXCLUDED.strength,
      dosage_form = EXCLUDED.dosage_form, route = EXCLUDED.route,
      manufacturer_id = EXCLUDED.manufacturer_id, rx_class = EXCLUDED.rx_class,
      base_unit = EXCLUDED.base_unit, allow_loose_sale = EXCLUDED.allow_loose_sale,
      storage_condition = EXCLUDED.storage_condition
  `, drugs);

  const products: Array<Record<string, string | number | boolean>> = [];
  const units: Array<Record<string, string | number | boolean>> = [];
  const batches: Array<Record<string, string | number>> = [];
  const prices: Array<Record<string, string | number>> = [];
  const suppliers = pharmacies.map((pharmacy, index) => ({
    id: fixedId('51000000', 201 + index),
    pharmacy_id: pharmacy.pharmacyId,
    name: `Nhà cung cấp mô phỏng ${String(index + 1).padStart(2, '0')}`,
    tax_code: `HCD-TAX-${String(201 + index)}`,
    phone: `000-100-${String(201 + index)}`,
    address_text: `Địa chỉ nhà cung cấp mô phỏng tại ${SITES[index].city}`,
  }));
  const receipts: Array<Record<string, string | number>> = [];
  const receiptItems: Array<Record<string, string | number>> = [];
  const stockMovements: Array<Record<string, string | number>> = [];
  const stockLocations: Array<Record<string, string>> = [];
  const receiptTotals = new Map<string, number>();

  pharmacies.forEach((pharmacy, pharmacyIndex) => {
    const receiptId = fixedId('52000000', 201 + pharmacyIndex);
    for (let slot = 0; slot < 3; slot += 1) {
      const drugIndex = (pharmacyIndex * 3 + slot) % drugs.length;
      const drug = DRUGS[drugIndex];
      const drugRecord = drugs[drugIndex];
      const productIndex = products.length;
      const productId = fixedId('70000000', 201 + productIndex);
      const baseUnitId = fixedId('71000000', 201 + productIndex * 2);
      const packageUnitId = fixedId('71000000', 202 + productIndex * 2);
      const batchId = fixedId('80000000', 201 + productIndex);
      const receiptItemId = fixedId('53000000', 201 + productIndex);
      const isLiquid = drug.unit === 'ml';
      const packageCode = drug.unit === 'mieng' ? 'goi' : isLiquid ? 'chai' : 'hop';
      const packageName = isLiquid ? 'Chai 100 ml' : drug.unit === 'mieng' ? 'Gói 10 miếng' : 'Hộp 10 đơn vị';
      const packageQuantity = isLiquid ? 100 : 10;
      const enteredQuantity = 10;
      const quantityBase = enteredQuantity * packageQuantity;
      const priceVnd = isLiquid ? 30 + drugIndex * 2 : 900 + drugIndex * 175;
      const unitCostVnd = Math.round(priceVnd * packageQuantity * 0.7);
      const unitCostPerBase = unitCostVnd / packageQuantity;
      const locationCode = `HCD-${String(pharmacyIndex + 1).padStart(2, '0')}-${String.fromCharCode(65 + slot)}01`;

      products.push({
        id: productId,
        pharmacy_id: pharmacy.pharmacyId,
        drug_id: drugRecord.id,
        sku: `HCD-PH-${String(201 + pharmacyIndex)}-D${String(drugIndex + 1).padStart(3, '0')}`,
        name: `${drug.name} ${drug.strength}`,
        category: 'drug',
        base_unit: drug.unit,
        allow_loose_sale: drug.loose,
        min_stock_base: isLiquid ? 100 : 20,
      });
      units.push(
        {
          id: baseUnitId,
          product_id: productId,
          code: drug.unit,
          name: BASE_UNIT_NAMES[drug.unit],
          to_base_qty: 1,
          is_base: true,
          sort_order: 0,
        },
        {
          id: packageUnitId,
          product_id: productId,
          code: packageCode,
          name: packageName,
          to_base_qty: packageQuantity,
          is_base: false,
          sort_order: 1,
        },
      );
      batches.push({
        id: batchId,
        product_id: productId,
        batch_no: `HCD-LOT-${String(201 + productIndex)}`,
        manufacture_date: dateOffset(-90 - (productIndex % 30)),
        expiry_date: dateOffset(730 + (productIndex % 180)),
      });
      prices.push({
        product_id: productId,
        unit_id: baseUnitId,
        price_vnd: priceVnd,
        valid_from: '2026-01-01T00:00:00.000Z',
        created_by: pharmacy.userId,
      });
      receiptItems.push({
        id: receiptItemId,
        receipt_id: receiptId,
        product_id: productId,
        unit_id: packageUnitId,
        batch_id: batchId,
        qty_entered: enteredQuantity,
        qty_base: quantityBase,
        unit_cost_vnd: unitCostVnd,
        cost_per_base_vnd: unitCostPerBase,
      });
      stockMovements.push({
        pharmacy_id: pharmacy.pharmacyId,
        product_id: productId,
        batch_id: batchId,
        qty_base: quantityBase,
        created_by: pharmacy.userId,
      });
      stockLocations.push({ batch_id: batchId, location_code: locationCode });
      receiptTotals.set(
        pharmacy.pharmacyId,
        (receiptTotals.get(pharmacy.pharmacyId) || 0) + enteredQuantity * unitCostVnd,
      );
    }

    receipts.push({
      id: receiptId,
      pharmacy_id: pharmacy.pharmacyId,
      supplier_id: suppliers[pharmacyIndex].id,
      receipt_no: `HCD-GR-${String(201 + pharmacyIndex)}`,
      total_cost_vnd: receiptTotals.get(pharmacy.pharmacyId) || 0,
      created_by: pharmacy.userId,
    });
  });

  await insertRows(client, `
    INSERT INTO pharmacy.product (
      id, pharmacy_id, drug_id, sku, name, category, base_unit, metadata,
      allow_loose_sale, min_stock_base, active
    )
    SELECT id, pharmacy_id, drug_id, sku, name, category, base_unit, '{}'::jsonb,
      allow_loose_sale, min_stock_base, true
    FROM jsonb_to_recordset($1::jsonb) AS row_data(
      id uuid, pharmacy_id uuid, drug_id uuid, sku text, name text,
      category text, base_unit text, allow_loose_sale boolean, min_stock_base integer
    )
    ON CONFLICT (id) DO UPDATE SET
      pharmacy_id = EXCLUDED.pharmacy_id, drug_id = EXCLUDED.drug_id, sku = EXCLUDED.sku,
      name = EXCLUDED.name, category = EXCLUDED.category, base_unit = EXCLUDED.base_unit,
      allow_loose_sale = EXCLUDED.allow_loose_sale, min_stock_base = EXCLUDED.min_stock_base,
      active = EXCLUDED.active
  `, products);

  await insertRows(client, `
    INSERT INTO pharmacy.product_unit (id, product_id, code, name, to_base_qty, is_base, sort_order)
    SELECT id, product_id, code, name, to_base_qty, is_base, sort_order
    FROM jsonb_to_recordset($1::jsonb) AS row_data(
      id uuid, product_id uuid, code text, name text, to_base_qty integer,
      is_base boolean, sort_order smallint
    )
    ON CONFLICT (id) DO UPDATE SET
      product_id = EXCLUDED.product_id, code = EXCLUDED.code, name = EXCLUDED.name,
      to_base_qty = EXCLUDED.to_base_qty, is_base = EXCLUDED.is_base, sort_order = EXCLUDED.sort_order
  `, units);

  await insertRows(client, `
    INSERT INTO pharmacy.batch (id, product_id, batch_no, manufacture_date, expiry_date)
    SELECT id, product_id, batch_no, manufacture_date::date, expiry_date::date
    FROM jsonb_to_recordset($1::jsonb) AS row_data(
      id uuid, product_id uuid, batch_no text, manufacture_date text, expiry_date text
    )
    ON CONFLICT (id) DO UPDATE SET
      product_id = EXCLUDED.product_id, batch_no = EXCLUDED.batch_no,
      manufacture_date = EXCLUDED.manufacture_date, expiry_date = EXCLUDED.expiry_date
  `, batches);

  await insertRows(client, `
    INSERT INTO pharmacy.price (product_id, unit_id, price_vnd, valid_from, created_by)
    SELECT product_id, unit_id, price_vnd, valid_from::timestamptz, created_by
    FROM jsonb_to_recordset($1::jsonb) AS row_data(
      product_id uuid, unit_id uuid, price_vnd bigint, valid_from text, created_by uuid
    )
    ON CONFLICT (unit_id, valid_from) DO UPDATE SET
      product_id = EXCLUDED.product_id, price_vnd = EXCLUDED.price_vnd, created_by = EXCLUDED.created_by
  `, prices);

  await insertRows(client, `
    INSERT INTO pharmacy.supplier (id, pharmacy_id, name, tax_code, phone, address_text, active)
    SELECT id, pharmacy_id, name, tax_code, phone, address_text, true
    FROM jsonb_to_recordset($1::jsonb) AS row_data(
      id uuid, pharmacy_id uuid, name text, tax_code text, phone text, address_text text
    )
    ON CONFLICT (id) DO UPDATE SET
      pharmacy_id = EXCLUDED.pharmacy_id, name = EXCLUDED.name, tax_code = EXCLUDED.tax_code,
      phone = EXCLUDED.phone, address_text = EXCLUDED.address_text, active = true
  `, suppliers);

  await insertRows(client, `
    INSERT INTO pharmacy.goods_receipt (
      id, pharmacy_id, supplier_id, receipt_no, received_at,
      total_cost_vnd, status, note, created_by
    )
    SELECT id, pharmacy_id, supplier_id, receipt_no, now(),
      total_cost_vnd, 'posted', 'Phiếu nhập kho dữ liệu mô phỏng.', created_by
    FROM jsonb_to_recordset($1::jsonb) AS row_data(
      id uuid, pharmacy_id uuid, supplier_id uuid, receipt_no text,
      total_cost_vnd bigint, created_by uuid
    )
    ON CONFLICT (id) DO UPDATE SET
      pharmacy_id = EXCLUDED.pharmacy_id, supplier_id = EXCLUDED.supplier_id,
      receipt_no = EXCLUDED.receipt_no, total_cost_vnd = EXCLUDED.total_cost_vnd,
      status = EXCLUDED.status, note = EXCLUDED.note, created_by = EXCLUDED.created_by
  `, receipts);

  await insertRows(client, `
    INSERT INTO pharmacy.goods_receipt_item (
      id, receipt_id, product_id, unit_id, batch_id, qty_entered,
      qty_base, unit_cost_vnd, cost_per_base_vnd
    )
    SELECT id, receipt_id, product_id, unit_id, batch_id, qty_entered,
      qty_base, unit_cost_vnd, cost_per_base_vnd
    FROM jsonb_to_recordset($1::jsonb) AS row_data(
      id uuid, receipt_id uuid, product_id uuid, unit_id uuid, batch_id uuid,
      qty_entered integer, qty_base integer, unit_cost_vnd bigint, cost_per_base_vnd numeric(14,4)
    )
    ON CONFLICT (id) DO UPDATE SET
      receipt_id = EXCLUDED.receipt_id, product_id = EXCLUDED.product_id,
      unit_id = EXCLUDED.unit_id, batch_id = EXCLUDED.batch_id,
      qty_entered = EXCLUDED.qty_entered, qty_base = EXCLUDED.qty_base,
      unit_cost_vnd = EXCLUDED.unit_cost_vnd, cost_per_base_vnd = EXCLUDED.cost_per_base_vnd
  `, receiptItems);

  await insertRows(client, `
    INSERT INTO pharmacy.stock_movement (
      pharmacy_id, product_id, batch_id, movement_type, qty_base_delta,
      ref_type, ref_id, reason, created_by
    )
    SELECT incoming.pharmacy_id, incoming.product_id, incoming.batch_id, 'receipt',
      incoming.qty_base, 'healthcare_demo_seed', incoming.batch_id,
      'Nhập tồn kho demo qua phiếu nhập.', incoming.created_by
    FROM jsonb_to_recordset($1::jsonb) AS incoming(
      pharmacy_id uuid, product_id uuid, batch_id uuid, qty_base integer, created_by uuid
    )
    WHERE NOT EXISTS (
      SELECT 1 FROM pharmacy.stock_movement existing
      WHERE existing.ref_type = 'healthcare_demo_seed' AND existing.ref_id = incoming.batch_id
    )
  `, stockMovements);

  await insertRows(client, `
    UPDATE pharmacy.stock AS stock
    SET location_code = locations.location_code
    FROM jsonb_to_recordset($1::jsonb) AS locations(batch_id uuid, location_code text)
    WHERE stock.batch_id = locations.batch_id
  `, stockLocations);

  return {
    hospitals: hospitals.length,
    pharmacies: pharmacies.length,
    hospitalAccounts: hospitalAccounts.length,
    pharmacyAccounts: pharmacyAccounts.length,
    drugs: drugs.length,
    products: products.length,
    batches: batches.length,
    stockRows: stockMovements.length,
  };
}
