import { useEffect } from 'react';
import AdminDashboard from '@/components/admin/AdminDashboard';
import SwitchTheme from '@/components/SwitchTheme';

export default function AdminPage() {
  useEffect(() => {
    document.title = 'Dashboard';
    const robotsMeta = document.querySelector<HTMLMetaElement>('meta[name="robots"]');
    if (robotsMeta) robotsMeta.content = 'noindex, nofollow';
  }, []);

  return (
    <div className="min-h-screen bg-background text-foreground antialiased">
      <AdminDashboard />
      <SwitchTheme />
    </div>
  );
}
