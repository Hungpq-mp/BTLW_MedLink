import { NextResponse } from 'next/server';
import { query } from '@/server/db';
import { handler, HttpError } from '@/server/http';

export const GET = handler(async (req) => {
  const params = req.nextUrl.searchParams;
  const type = params.get('type');
  const search = params.get('q')?.trim() || '';
  if (type !== 'drug' && type !== 'organization') {
    throw new HttpError(400, 'Loại danh mục gợi ý không hợp lệ.');
  }
  if (search.length < 2) return NextResponse.json([]);
  if (search.length > 80) throw new HttpError(400, 'Từ khóa gợi ý quá dài.');

  const rows = type === 'drug'
    ? await query<{ name: string }>(
        `SELECT suggestion AS name
         FROM (
           SELECT DISTINCT concat_ws(' ', drug.name, drug.strength) AS suggestion
           FROM pharmacy.drug drug
           WHERE drug.status = 'active'
           UNION
           SELECT DISTINCT ingredient.name_vi AS suggestion
           FROM pharmacy.active_ingredient ingredient
         ) catalog
         WHERE strpos(
           lower(core.f_unaccent(catalog.suggestion)),
           lower(core.f_unaccent($1))
         ) = 1
         ORDER BY suggestion
         LIMIT 10`,
        [search],
      )
    : await query<{ name: string }>(
        `SELECT DISTINCT organization.name
         FROM core.organization organization
         WHERE organization.status = 'active'
           AND strpos(
             lower(core.f_unaccent(organization.name)),
             lower(core.f_unaccent($1))
           ) = 1
         ORDER BY organization.name
         LIMIT 10`,
        [search],
      );

  return NextResponse.json(rows.rows.map((row) => row.name));
});
