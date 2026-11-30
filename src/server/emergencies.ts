import 'server-only';
import { locationSelect } from './db';

/** SQL chọn ca cấp cứu; $1, $2 = lng, lat khi có điểm tham chiếu để tính khoảng cách. */
export function emergencySelect(hasReference: boolean): string {
  const distance = hasReference
    ? `, ST_Distance(e.location, ST_SetSRID(ST_MakePoint($1, $2), 4326)::geography) AS distance_m`
    : ', NULL::float AS distance_m';
  return `
    SELECT e.id, e.patient_id, e.patient_name, e.patient_phone, e.note, e.status,
           e.assignee_id, e.called_doctor, e.called_ambulance, e.hospital_id,
           e.created_at, e.updated_at,
           h.name AS hospital_name,
           ${locationSelect('e.location')}
           ${distance}
    FROM emergencies e
    LEFT JOIN hospitals h ON h.id = e.hospital_id
  `;
}
