import 'server-only';
import { locationSelect } from './db';

export const MEDICINE_SQL = `
  SELECT m.id, m.owner_id, m.name, m.form, m.quantity, m.expiry, m.ingredient, m.supplier, m.notes, m.status, m.created_at,
         u.name AS owner_name, u.role AS owner_role, u.address AS owner_address, u.hospital,
         ${locationSelect('h.location')}
  FROM medicines m
  JOIN users u ON u.id = m.owner_id
  LEFT JOIN hospitals h ON lower(h.name) = lower(u.hospital)
`;

export const MEDICINE_STATUSES = ['available', 'pending', 'reserved'];
