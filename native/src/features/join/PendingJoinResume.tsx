/** After sign-in, reopen the join link the golfer came from. Mounted once in the root layout. */
import { useEffect } from 'react';
import { useRouter } from 'expo-router';
import { useAuth } from '../../data';
import { takePendingJoin } from './pendingJoin';

export function PendingJoinResume() {
  const { status } = useAuth();
  const router = useRouter();
  useEffect(() => {
    if (status !== 'signed_in') return;
    takePendingJoin().then(code => { if (code) router.push({ pathname: '/join', params: { code } }); });
  }, [status, router]);
  return null;
}
