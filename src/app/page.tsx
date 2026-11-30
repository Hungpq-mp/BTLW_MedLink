'use client';

import LandingPage from '@/views/LandingPage';
import { useAuth } from '@/context/AuthContext';

export default function Page() {
  const { goAuth } = useAuth();
  return <LandingPage goAuth={goAuth} />;
}
