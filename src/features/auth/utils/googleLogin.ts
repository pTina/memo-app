import { FirebaseError } from 'firebase/app';
import {
  GoogleAuthProvider,
  getRedirectResult,
  signInWithCredential,
  signInWithPopup,
  type UserCredential,
} from 'firebase/auth';
import { getFirebaseApp, getFirebaseAuth, usesAuthEmulator } from '@/shared/lib/firebase';

const STATE_KEY = 'memo-google-oauth-state';
const NONCE_KEY = 'memo-google-oauth-nonce';

let redirectResult: Promise<UserCredential | null> | null = null;

export function isInAppBrowser() {
  const ua = navigator.userAgent;
  if (/KAKAOTALK|NAVER|FBAN|FBAV|Instagram|Line\//i.test(ua)) return true;
  return /; wv\)|WebView/i.test(ua);
}

function isMobileAuth() {
  if (isInAppBrowser()) return true;
  if (/iPhone|iPod|Android/i.test(navigator.userAgent)) return true;
  if (/iPad/i.test(navigator.userAgent)) return true;
  return navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1;
}

export function loginRedirectUri() {
  const base = import.meta.env.BASE_URL.endsWith('/') ? import.meta.env.BASE_URL : `${import.meta.env.BASE_URL}/`;
  return `${window.location.origin}${base}`;
}

export function loginErrorMessage(error: unknown) {
  if (usesAuthEmulator()) {
    return '지금은 Auth 에뮬레이터에 연결되어 실제 Google 로그인을 쓸 수 없습니다. npm run dev 로 실행해 주세요.';
  }
  if (!(error instanceof FirebaseError)) {
    const text = error instanceof Error ? error.message : '';
    if (text.includes('CONFIGURATION_NOT_FOUND')) {
      return 'Firebase Authentication이 아직 설정되지 않았습니다. 콘솔에서 Authentication을 시작하고 Google 로그인을 켜 주세요.';
    }
    if (text.includes('redirect_uri_mismatch')) {
      return `Google Cloud 웹 클라이언트에 Redirect URI를 추가해 주세요: ${loginRedirectUri()}`;
    }
    return text || 'Google 로그인에 실패했습니다.';
  }
  if (error.code === 'auth/popup-closed-by-user' || error.code === 'auth/cancelled-popup-request') return '';
  if (error.code === 'auth/popup-blocked') return '팝업이 차단되었습니다. 브라우저에서 팝업을 허용해 주세요.';
  if (error.code === 'auth/unauthorized-domain') {
    return '이 도메인은 Firebase 승인된 도메인에 없습니다. Firebase 콘솔에 localhost와 ptina.github.io를 추가해 주세요.';
  }
  if (error.code === 'auth/operation-not-allowed' || error.code === 'auth/configuration-not-found' || error.message.includes('CONFIGURATION_NOT_FOUND')) {
    return 'Firebase Authentication이 아직 설정되지 않았습니다. 콘솔에서 Authentication을 시작하고 Google 로그인을 켜 주세요.';
  }
  if (error.code === 'auth/invalid-api-key' || error.code === 'auth/api-key-not-valid.-please-pass-a-valid-api-key.') {
    return 'Firebase API 키가 올바르지 않습니다. .env.local 값을 확인해 주세요.';
  }
  if (error.code === 'auth/network-request-failed') {
    return '로그인 서버에 연결하지 못했습니다. 네트워크를 확인하거나 Safari/Chrome에서 다시 시도해 주세요.';
  }
  if (error.code === 'auth/web-storage-unsupported') {
    return '이 브라우저가 로그인 저장소를 막았습니다. Safari에서 방문 기록 없이 탐색을 끄거나 Chrome으로 열어 주세요.';
  }
  if (error.code === 'auth/redirect-cancelled-by-user') return '';
  return 'Google 로그인에 실패했습니다.';
}

export function googleProvider() {
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: 'select_account' });
  return provider;
}

function randomValue() {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
}

function readHashParams() {
  const raw = window.location.hash.startsWith('#') ? window.location.hash.slice(1) : window.location.hash;
  return new URLSearchParams(raw);
}

function clearAuthHash() {
  const url = `${window.location.pathname}${window.location.search}`;
  window.history.replaceState(null, '', url);
}

async function googleClientId(): Promise<string> {
  const fromEnv = import.meta.env.VITE_GOOGLE_CLIENT_ID?.trim();
  if (fromEnv) return fromEnv;
  const apiKey = getFirebaseApp().options.apiKey;
  if (!apiKey) throw new Error('Firebase API 키가 없습니다.');
  const res = await fetch(`https://www.googleapis.com/identitytoolkit/v3/relyingparty/createAuthUri?key=${apiKey}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      providerId: 'google.com',
      continueUri: loginRedirectUri(),
    }),
  });
  const data = await res.json() as { authUri?: string; error?: { message?: string } };
  if (data.authUri) {
    const clientId = new URL(data.authUri).searchParams.get('client_id');
    if (clientId) return clientId;
  }
  throw new Error(data.error?.message || 'Google 로그인 설정을 불러오지 못했습니다.');
}

async function startGoogleIdTokenRedirect() {
  const clientId = await googleClientId();
  const state = randomValue();
  const nonce = randomValue();
  sessionStorage.setItem(STATE_KEY, state);
  sessionStorage.setItem(NONCE_KEY, nonce);
  const url = new URL('https://accounts.google.com/o/oauth2/v2/auth');
  url.searchParams.set('client_id', clientId);
  url.searchParams.set('redirect_uri', loginRedirectUri());
  url.searchParams.set('response_type', 'id_token');
  url.searchParams.set('scope', 'openid email profile');
  url.searchParams.set('prompt', 'select_account');
  url.searchParams.set('state', state);
  url.searchParams.set('nonce', nonce);
  window.location.assign(url.toString());
}

function jwtPayload(token: string): { nonce?: string } {
  const part = token.split('.')[1];
  if (!part) return {};
  const padded = part.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(part.length / 4) * 4, '=');
  return JSON.parse(atob(padded)) as { nonce?: string };
}

async function consumeGoogleIdToken(): Promise<UserCredential | null> {
  const params = readHashParams();
  const error = params.get('error');
  const idToken = params.get('id_token');
  const state = params.get('state');
  if (!error && !idToken) return null;
  clearAuthHash();
  if (error === 'access_denied') return null;
  if (error) throw new Error(error);
  const expectedState = sessionStorage.getItem(STATE_KEY);
  const expectedNonce = sessionStorage.getItem(NONCE_KEY);
  sessionStorage.removeItem(STATE_KEY);
  sessionStorage.removeItem(NONCE_KEY);
  if (!idToken || !expectedState || state !== expectedState) {
    throw new Error('로그인 결과를 확인하지 못했습니다. 다시 시도해 주세요.');
  }
  if (jwtPayload(idToken).nonce !== expectedNonce) {
    throw new Error('로그인 결과를 확인하지 못했습니다. 다시 시도해 주세요.');
  }
  const credential = GoogleAuthProvider.credential(idToken);
  return signInWithCredential(getFirebaseAuth(), credential);
}

export async function startGoogleLogin(): Promise<'popup' | 'redirect'> {
  if (isMobileAuth()) {
    await startGoogleIdTokenRedirect();
    return 'redirect';
  }
  try {
    await signInWithPopup(getFirebaseAuth(), googleProvider());
    return 'popup';
  } catch (error) {
    const fallback = error instanceof FirebaseError && (
      error.code === 'auth/popup-blocked'
      || error.code === 'auth/operation-not-supported-in-this-environment'
    );
    if (fallback) {
      await startGoogleIdTokenRedirect();
      return 'redirect';
    }
    throw error;
  }
}

export function finishGoogleRedirect() {
  if (!redirectResult) {
    redirectResult = consumeGoogleIdToken().then((fromHash) => {
      if (fromHash) return fromHash;
      return getRedirectResult(getFirebaseAuth());
    });
  }
  return redirectResult;
}
