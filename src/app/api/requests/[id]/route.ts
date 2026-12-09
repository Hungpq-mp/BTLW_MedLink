import { NextResponse } from 'next/server';
import { authed } from '@/server/auth';
import { HttpError, readBody } from '@/server/http';
import { findRequest, transitionRequest } from '@/server/shareRequests';
import type { RequestStatus } from '@/types';

const STATUSES: RequestStatus[] = ['accepted', 'declined', 'pending', 'picked_up', 'expired', 'cancelled'];

export const PATCH = authed<{ id: string }>(['staff', 'admin', 'patient'], async (req, { user, params }) => {
  const { status } = await readBody(req);
  if (!STATUSES.includes(status)) throw new HttpError(400, 'Trạng thái không hợp lệ.');

  await transitionRequest(params.id, status, {
    onlyOwnerId: user.role === 'admin' || user.role === 'super_admin' ? undefined : user.id,
    stockErrorMessage: 'Kho không còn đủ số lượng.',
  });
  return NextResponse.json(await findRequest(params.id));
});
