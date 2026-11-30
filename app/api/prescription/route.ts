import { headers } from 'next/headers'
import { auth } from '@/lib/auth'
import { pool } from '@/lib/db'
import { parsePrescriptionMedicines } from '@/lib/prescription'

const noStoreHeaders = { 'Cache-Control': 'no-store' }

function errorResponse(message: string, status: number) {
  return Response.json({ error: message }, { status, headers: noStoreHeaders })
}

function medicinesFromPayload(payload: unknown) {
  if (typeof payload !== 'object' || payload === null || Array.isArray(payload) || !('medicines' in payload)) {
    return null
  }
  return parsePrescriptionMedicines(payload.medicines)
}

async function getAuthenticatedUserId() {
  const session = await auth.api.getSession({ headers: await headers() })
  return session?.user.id ?? null
}

export async function GET() {
  try {
    const userId = await getAuthenticatedUserId()
    if (!userId) return errorResponse('Đăng nhập để xem đơn thuốc.', 401)

    const result = await pool.query<{ medicines: unknown }>(
      `SELECT medicines
       FROM core.user_prescription
       WHERE auth_user_id = $1`,
      [userId],
    )
    const medicines = result.rows.length
      ? parsePrescriptionMedicines(result.rows[0].medicines)
      : []

    if (!medicines) {
      console.error('Stored prescription data is invalid.')
      return errorResponse('Dữ liệu đơn thuốc không hợp lệ.', 500)
    }

    return Response.json({ medicines }, { headers: noStoreHeaders })
  } catch (error) {
    console.error('Failed to load account prescription.', error)
    return errorResponse('Không thể tải đơn thuốc. Vui lòng thử lại.', 500)
  }
}

export async function PUT(request: Request) {
  try {
    const userId = await getAuthenticatedUserId()
    if (!userId) return errorResponse('Đăng nhập để lưu đơn thuốc theo tài khoản.', 401)

    let payload: unknown
    try {
      payload = await request.json()
    } catch {
      return errorResponse('Dữ liệu gửi lên không hợp lệ.', 400)
    }

    const medicines = medicinesFromPayload(payload)
    if (!medicines) {
      return errorResponse('Tên thuốc, số lượng hoặc danh sách thuốc không hợp lệ.', 400)
    }

    const result = await pool.query<{ medicines: unknown }>(
      `INSERT INTO core.user_prescription (auth_user_id, medicines)
       VALUES ($1, $2::jsonb)
       ON CONFLICT (auth_user_id)
       DO UPDATE SET medicines = EXCLUDED.medicines, updated_at = now()
       RETURNING medicines`,
      [userId, JSON.stringify(medicines)],
    )
    const savedMedicines = parsePrescriptionMedicines(result.rows[0]?.medicines)
    if (!savedMedicines) {
      console.error('Saved prescription data could not be validated.')
      return errorResponse('Không thể xác nhận đơn thuốc đã lưu.', 500)
    }

    return Response.json({ medicines: savedMedicines }, { headers: noStoreHeaders })
  } catch (error) {
    console.error('Failed to save account prescription.', error)
    return errorResponse('Không thể lưu đơn thuốc. Vui lòng thử lại.', 500)
  }
}
