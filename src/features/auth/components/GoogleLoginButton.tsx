import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { isInAppBrowser, loginErrorMessage, startGoogleLogin } from '../utils/googleLogin';
import { getFirebaseAuth } from '@/shared/lib/firebase';
import { AlertDialog } from '@/shared/ui/AlertDialog';

export function GoogleLoginButton() {
  const queryClient = useQueryClient();
  const { data: redirectError } = useQuery({
    queryKey: ['authError'],
    queryFn: () => queryClient.getQueryData<string | null>(['authError']) ?? null,
    enabled: false,
    staleTime: Infinity,
    initialData: null,
  });
  const [pending, setPending] = useState(false);
  const [localError, setLocalError] = useState('');
  const inApp = isInAppBrowser();
  const error = localError || redirectError || '';

  async function signIn() {
    setPending(true);
    setLocalError('');
    queryClient.setQueryData(['authError'], null);
    let redirecting = false;
    try {
      const mode = await startGoogleLogin();
      if (mode === 'redirect') {
        redirecting = true;
        return;
      }
      const signedIn = getFirebaseAuth().currentUser;
      if (signedIn) queryClient.setQueryData(['auth'], signedIn);
      else setLocalError('로그인 결과를 확인하지 못했습니다. 다시 시도해 주세요.');
    } catch (caught) {
      setLocalError(loginErrorMessage(caught));
    } finally {
      if (!redirecting) setPending(false);
    }
  }

  return (
    <>
      <button
        type="button"
        disabled={pending}
        onClick={() => void signIn()}
        className="inline-flex items-center gap-3 rounded-lg border border-line-strong bg-paper px-4 py-2.5 text-sm text-ink disabled:opacity-40"
      >
        <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true">
          <path fill="#4285F4" d="M17.64 9.2c0-.637-.057-1.251-.164-1.84H9v3.481h4.844c-.209 1.125-.843 2.078-1.796 2.717v2.258h2.908c1.702-1.567 2.684-3.874 2.684-6.615z" />
          <path fill="#34A853" d="M9 18c2.43 0 4.467-.806 5.956-2.184l-2.908-2.258c-.806.54-1.837.86-3.048.86-2.344 0-4.328-1.584-5.036-3.711H.957v2.332C2.438 15.983 5.482 18 9 18z" />
          <path fill="#FBBC05" d="M3.964 10.707c-.18-.54-.282-1.117-.282-1.707s.102-1.167.282-1.707V4.961H.957C.348 6.175 0 7.55 0 9s.348 2.825.957 4.039l3.007-2.332z" />
          <path fill="#EA4335" d="M9 3.58c1.321 0 2.508.454 3.44 1.345l2.582-2.58C13.463.891 11.426 0 9 0 5.482 0 2.438 2.017.957 4.961L3.964 7.293C4.672 5.163 6.656 3.58 9 3.58z" />
        </svg>
        Google로 로그인
      </button>
      {inApp ? (
        <p className="mt-3 max-w-xs text-center text-sm text-muted">
          카카오톡·인스타그램 등 앱 안 브라우저에서는 Google 로그인이 막힐 수 있습니다. 오른쪽 위 메뉴에서 Safari 또는 Chrome으로 열어 주세요.
        </p>
      ) : null}
      {error ? <AlertDialog title="로그인" description={error} onClose={() => {
        setLocalError('');
        queryClient.setQueryData(['authError'], null);
      }} /> : null}
    </>
  );
}