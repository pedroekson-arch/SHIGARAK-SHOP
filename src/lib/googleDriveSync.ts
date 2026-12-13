import { initializeApp, getApps, getApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import firebaseConfig from '../../firebase-applet-config.json';

export const SCOPES = [
  'https://www.googleapis.com/auth/drive.file',
  'https://www.googleapis.com/auth/gmail.send',
];
export const DRIVE_BACKUP_FILENAME = 'SHIGARAK-SHOP-Backup.json';

const app = getApps().length > 0 ? getApp() : initializeApp(firebaseConfig);
export const firebaseAuth = getAuth(app);

// Access token kept strictly in memory (never in localStorage or sessionStorage)
let cachedDriveAccessToken: string | null = null;
let isSigningIn = false;

export interface GoogleSessionResult {
  user: User;
  idToken: string;
  accessToken: string | null;
}

export function initGoogleAuthListener(
  onSignedIn?: (user: User, accessToken: string | null) => void,
  onSignedOut?: () => void
): () => void {
  return onAuthStateChanged(firebaseAuth, (user) => {
    if (user) {
      if (!isSigningIn && onSignedIn) {
        onSignedIn(user, cachedDriveAccessToken);
      }
    } else {
      cachedDriveAccessToken = null;
      if (onSignedOut) onSignedOut();
    }
  });
}

export function getMemoryDriveAccessToken(): string | null {
  return cachedDriveAccessToken;
}

export async function signInWithGoogleClient(): Promise<GoogleSessionResult> {
  isSigningIn = true;
  try {
    const provider = new GoogleAuthProvider();
    provider.setCustomParameters({ prompt: 'select_account' });
    const result = await signInWithPopup(firebaseAuth, provider);
    const idToken = await result.user.getIdToken();
    const credential = GoogleAuthProvider.credentialFromResult(result);
    return {
      user: result.user,
      idToken,
      accessToken: credential?.accessToken || null,
    };
  } finally {
    isSigningIn = false;
  }
}

export async function signInWithGoogleForDrive(
  loginHintEmail?: string
): Promise<GoogleSessionResult> {
  isSigningIn = true;
  try {
    try {
      await signOut(firebaseAuth);
    } catch {
      // ignore
    }
    const provider = new GoogleAuthProvider();
    for (const scope of SCOPES) {
      provider.addScope(scope);
    }
    const params: Record<string, string> = { prompt: 'select_account consent' };
    if (loginHintEmail) {
      params.login_hint = loginHintEmail;
    }
    provider.setCustomParameters(params);

    const result = await signInWithPopup(firebaseAuth, provider);
    const credential = GoogleAuthProvider.credentialFromResult(result);
    const accessToken = credential?.accessToken || null;
    if (!accessToken) {
      throw new Error('Não foi possível obter permissão do Google Drive. Tenta novamente.');
    }
    cachedDriveAccessToken = accessToken;
    const idToken = await result.user.getIdToken();
    return {
      user: result.user,
      idToken,
      accessToken,
    };
  } finally {
    isSigningIn = false;
  }
}

export async function signOutGoogle(): Promise<void> {
  cachedDriveAccessToken = null;
  try {
    await signOut(firebaseAuth);
  } catch {
    // ignore
  }
}

export interface DriveFileMeta {
  id: string;
  name: string;
  modifiedTime?: string;
}

export async function findDriveBackupFile(
  accessToken: string,
  fileName = DRIVE_BACKUP_FILENAME
): Promise<DriveFileMeta | null> {
  const safeName = fileName.replace(/'/g, "\\'");
  const q = encodeURIComponent(`name='${safeName}' and trashed=false`);
  const url = `https://www.googleapis.com/drive/v3/files?q=${q}&spaces=drive&orderBy=modifiedTime desc&pageSize=1&fields=files(id,name,modifiedTime)`;
  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (res.status === 401) {
    cachedDriveAccessToken = null;
    throw new Error('DRIVE_TOKEN_EXPIRED');
  }
  if (!res.ok) {
    throw new Error('Erro ao consultar o Google Drive.');
  }
  const data = await res.json();
  const first = Array.isArray(data.files) ? data.files[0] : null;
  return first ? (first as DriveFileMeta) : null;
}

export async function readDriveBackupFile<T = Record<string, unknown>>(
  accessToken: string,
  fileName = DRIVE_BACKUP_FILENAME
): Promise<{ file: DriveFileMeta; data: T } | null> {
  const file = await findDriveBackupFile(accessToken, fileName);
  if (!file) return null;

  const res = await fetch(
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(file.id)}?alt=media`,
    {
      headers: { Authorization: `Bearer ${accessToken}` },
    }
  );
  if (res.status === 401) {
    cachedDriveAccessToken = null;
    throw new Error('DRIVE_TOKEN_EXPIRED');
  }
  if (!res.ok) {
    throw new Error('Erro ao descarregar o backup do Google Drive.');
  }
  const data = (await res.json()) as T;
  return { file, data };
}

export async function writeDriveBackupFile(
  accessToken: string,
  payload: unknown,
  fileName = DRIVE_BACKUP_FILENAME
): Promise<DriveFileMeta> {
  const existing = await findDriveBackupFile(accessToken, fileName);
  const jsonContent = JSON.stringify(payload, null, 2);

  if (existing) {
    const res = await fetch(
      `https://www.googleapis.com/upload/drive/v3/files/${encodeURIComponent(existing.id)}?uploadType=media&fields=id,name,modifiedTime`,
      {
        method: 'PATCH',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
        body: jsonContent,
      }
    );
    if (res.status === 401) {
      cachedDriveAccessToken = null;
      throw new Error('DRIVE_TOKEN_EXPIRED');
    }
    if (!res.ok) {
      throw new Error('Erro ao atualizar o backup no Google Drive.');
    }
    return (await res.json()) as DriveFileMeta;
  }

  const boundary = `shigarak_${Date.now()}`;
  const metadata = JSON.stringify({
    name: fileName,
    mimeType: 'application/json',
  });
  const multipartBody = [
    `--${boundary}`,
    'Content-Type: application/json; charset=UTF-8',
    '',
    metadata,
    `--${boundary}`,
    'Content-Type: application/json; charset=UTF-8',
    '',
    jsonContent,
    `--${boundary}--`,
  ].join('\r\n');

  const res = await fetch(
    'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name,modifiedTime',
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': `multipart/related; boundary=${boundary}`,
      },
      body: multipartBody,
    }
  );
  if (res.status === 401) {
    cachedDriveAccessToken = null;
    throw new Error('DRIVE_TOKEN_EXPIRED');
  }
  if (!res.ok) {
    throw new Error('Erro ao guardar o backup no Google Drive.');
  }
  return (await res.json()) as DriveFileMeta;
}
