'use client';

import { useRouter } from 'next/navigation';
import ContactAdminPage from '@/views/ContactAdminPage';

export default function Page() {
  const router = useRouter();
  return (
    <ContactAdminPage
      back={() => router.push('/auth')}
      registerHospital={() => router.push('/hospital-registration')}
      registerPharmacy={() => router.push('/pharmacy-registration')}
    />
  );
}
