import { NextResponse } from 'next/server';
import { authed } from '@/server/auth';
import { HttpError, readBody } from '@/server/http';
import { transitionRequest } from '@/server/shareRequests';
import type { RequestStatus } from '@/types';

const STATUSES: RequestStatus[] = ['pending', 'accepted', 'declined'];

export const PATCH = authed<{ id: string }>(['admin'], async (req, { params }) => {
  const { status } = await readBody(req);
  if (!STATUSES.includes(status)) throw new HttpError(400, 'Trạng thái yêu cầu không hợp lệ.');

  const saved = await transitionRequest(params.id, status, {
    stockErrorMessage: 'Kho không còn đủ số lượng để duyệt.',
  });
  return NextResponse.json(saved);
});
