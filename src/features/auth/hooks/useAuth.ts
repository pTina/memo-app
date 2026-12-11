import { onAuthStateChanged, type User } from 'firebase/auth';
import { useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { finishGoogleRedirect, loginErrorMessage } from '../utils/googleLogin';
import { getFirebaseAuth, usesCloudStorage } from '@/shared/lib/firebase';

let bootstrap: Promise<User | null> | null = null;
let bootstrapError: unknown;

async function bootstrapAuth(): Promise<User | null> {
  const auth = getFirebaseAuth();
  try {
    const result = await finishGoogleRedirect();
    if (result?.user) return result.user;
  } catch (error) {
    bootstrapError = error;
  }
  await auth.authStateReady();
  return auth.currentUser;
}

function ensureBootstrap() {
  if (!bootstrap) bootstrap = bootstrapAuth();
  return bootstrap;
}

export function useAuth() {
  return useQuery({
    queryKey: ['auth'],
    queryFn: () => ensureBootstrap(),
    enabled: usesCloudStorage(),
    staleTime: Infinity,
  });
}

export function useAuthListener() {
  const queryClient = useQueryClient();
  const [ready, setReady] = useState(!usesCloudStorage());

  useEffect(() => {
    if (!usesCloudStorage()) {
      setReady(true);
      return undefined;
    }
    let cancelled = false;
    let settled = false;
    const auth = getFirebaseAuth();
    const stop = onAuthStateChanged(auth, (user) => {
      if (!settled && !user) return;
      queryClient.setQueryData(['auth'], user);
    });
    void ensureBootstrap()
      .then((user) => {
        if (cancelled) return;
        if (bootstrapError) queryClient.setQueryData(['authError'], loginErrorMessage(bootstrapError));
        queryClient.setQueryData(['auth'], user);
      })
      .finally(() => {
        settled = true;
        if (!cancelled) setReady(true);
      });
    return () => {
      cancelled = true;
      stop();
    };
  }, [queryClient]);

  return ready;
}
