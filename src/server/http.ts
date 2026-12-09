import 'server-only';
import { NextResponse, type NextRequest } from 'next/server';

export class HttpError extends Error {
  constructor(
    public readonly status: number,
    message: string,
  ) {
    super(message);
    this.name = 'HttpError';
  }
}

/** Body JSON không có schema cố định, giữ linh hoạt như bản Express gốc. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type Body = Record<string, any>;

export async function readBody(req: Request): Promise<Body> {
  try {
    const data: unknown = await req.json();
    return data && typeof data === 'object' ? (data as Body) : {};
  } catch {
    return {};
  }
}

export function isUniqueViolation(err: unknown): boolean {
  return typeof err === 'object' && err !== null && (err as { code?: string }).code === '23505';
}

type RouteContext<P> = { params: Promise<P> };

/** Bọc Route Handler: chuyển HttpError thành JSON { error } và log lỗi 5xx. */
export function handler<P = Record<string, never>>(
  fn: (req: NextRequest, ctx: RouteContext<P>) => Promise<Response>,
) {
  return async (req: NextRequest, ctx: RouteContext<P>): Promise<Response> => {
    try {
      return await fn(req, ctx);
    } catch (err) {
      if (err instanceof HttpError) {
        return NextResponse.json({ error: err.message }, { status: err.status });
      }
      console.error(err);
      return NextResponse.json({ error: 'Lỗi máy chủ' }, { status: 500 });
    }
  };
}
