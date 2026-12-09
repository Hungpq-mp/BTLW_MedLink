import 'server-only';
import { locationSelect } from './db';

/** SQL selecting SOS cases in the UI shape; $1, $2 are lng, lat when requested. */
export function emergencySelect(hasReference: boolean): string {
  const distance = hasReference
    ? `, ST_Distance(e.initial_location, ST_SetSRID(ST_MakePoint($1, $2), 4326)::geography) AS distance_m`
    : ', NULL::float AS distance_m';
  return `
    SELECT e.id,
           e.patient_user_id AS patient_id,
           COALESCE(e.patient_name, patient.display_name) AS patient_name,
           COALESCE(e.patient_phone, patient.phone_e164) AS patient_phone,
           e.note,
           CASE
             WHEN e.status IN ('created','calling','sent') THEN 'open'
             WHEN e.status IN ('acknowledged','en_route','arrived') THEN 'pending'
             ELSE 'completed'
           END AS status,
           e.assignee_id,
           e.called_doctor,
           e.called_ambulance,
           e.hospital_id,
           facility.name AS hospital_name,
           e.age_group,
           e.conscious,
           e.breathing,
           e.heavy_bleeding,
           e.reason_code,
           e.risk_level,
           e.location_accuracy_m,
           e.address_text,
           profile.blood_type AS blood_type,
           profile.conditions AS medical_conditions,
           profile.allergies,
           profile.carried_medications,
           profile.notes AS medical_notes,
           e.created_at,
           e.updated_at,
           ${locationSelect('e.initial_location')}
           ${distance}
    FROM emergency.sos_case e
    LEFT JOIN core.app_user patient ON patient.id = e.patient_user_id
    LEFT JOIN emergency.facility ON facility.id = e.hospital_id
    LEFT JOIN emergency.medical_profile profile
      ON profile.user_id = COALESCE(e.patient_user_id, e.reporter_user_id)
     AND profile.share_with_dispatch
  `;
}
