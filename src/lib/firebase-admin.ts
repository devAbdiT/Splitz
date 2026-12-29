import { cert, initializeApp, getApps } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';

// Server-only Firebase Admin initialization.
// Supports Vercel / non-GCP hosts via explicit service account env vars.
// Falls back to Application Default Credentials when running on Google Cloud.
function initAdminApp() {
  if (getApps().length > 0) return;

  const projectId = process.env.FIREBASE_PROJECT_ID || process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID;
  const clientEmail = process.env.FIREBASE_CLIENT_EMAIL;
  // Hosting providers (like Vercel) store multiline keys with literal "\n" sequences;
  // convert them back to real newlines before passing to firebase-admin.
  const privateKey = process.env.FIREBASE_PRIVATE_KEY?.replace(/\\n/g, '\n');

  if (projectId && clientEmail && privateKey) {
    initializeApp({
      credential: cert({ projectId, clientEmail, privateKey }),
      projectId,
    });
    return;
  }

  // Fallback: Application Default Credentials (e.g. local gcloud auth or Cloud Run).
  initializeApp(projectId ? { projectId } : undefined);
}

initAdminApp();

export const adminAuth = getAuth();
