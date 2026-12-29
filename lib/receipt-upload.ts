import { getStorage, ref, uploadBytes, getDownloadURL } from 'firebase/storage';
import { app, auth } from '@/src/lib/firebase';

const MAX_RECEIPT_BYTES = 5 * 1024 * 1024; // 5 MB
const MAX_DIMENSION = 1600;

/**
 * Validate that the selected file is an image <= 5MB.
 */
export function validateReceiptFile(file: File): string | null {
  if (!file.type.startsWith('image/')) {
    return 'Please select an image file (JPG, PNG, or WebP).';
  }
  if (file.size > MAX_RECEIPT_BYTES) {
    return 'Image must be 5 MB or smaller.';
  }
  return null;
}

/**
 * Compress an image file client-side using a canvas element before upload.
 * Keeps receipt uploads fast and storage usage small on mobile connections.
 */
export async function compressReceiptImage(file: File): Promise<Blob> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    const objectUrl = URL.createObjectURL(file);

    img.onload = () => {
      URL.revokeObjectURL(objectUrl);
      let { width, height } = img;
      if (width > MAX_DIMENSION || height > MAX_DIMENSION) {
        const scale = MAX_DIMENSION / Math.max(width, height);
        width = Math.round(width * scale);
        height = Math.round(height * scale);
      }

      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        resolve(file);
        return;
      }
      ctx.drawImage(img, 0, 0, width, height);
      canvas.toBlob(
        (blob) => {
          if (blob) resolve(blob);
          else reject(new Error('Could not compress image'));
        },
        'image/jpeg',
        0.78
      );
    };

    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error('Could not read image file'));
    };

    img.src = objectUrl;
  });
}

/**
 * Compress and upload a receipt image to Firebase Storage under receipts/<tripId>/.
 * Requires an authenticated Firebase user.
 */
export async function uploadReceiptImage(tripId: number, file: File): Promise<string> {
  if (!auth.currentUser) {
    throw new Error('You must be signed in to upload a receipt.');
  }

  const validationError = validateReceiptFile(file);
  if (validationError) {
    throw new Error(validationError);
  }

  const compressed = await compressReceiptImage(file);
  const storage = getStorage(app);
  const fileName = `${Date.now()}-${Math.random().toString(36).slice(2, 10)}.jpg`;
  const storageRef = ref(storage, `receipts/${tripId}/${fileName}`);

  await uploadBytes(storageRef, compressed, { contentType: 'image/jpeg' });
  return getDownloadURL(storageRef);
}
