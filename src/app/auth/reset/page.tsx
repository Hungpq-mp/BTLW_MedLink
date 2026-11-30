import ResetPasswordPage from '@/views/ResetPasswordPage';

export default async function Page({ searchParams }: { searchParams: Promise<{ token?: string | string[] }> }) {
  const { token } = await searchParams;
  return <ResetPasswordPage token={(Array.isArray(token) ? token[0] : token) ?? ''} />;
}
