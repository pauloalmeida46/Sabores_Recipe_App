import { Platform } from 'react-native';
import { apiPostForm } from './client';

export interface UploadImageInput {
  uri: string;
  mimeType?: string | null;
  fileName?: string | null;
}

/** Uploads a picked image (expo-image-picker asset) and returns its relative URL, e.g. "/uploads/<id>.jpg". */
export async function uploadImage(image: UploadImageInput): Promise<string> {
  const type = image.mimeType || 'image/jpeg';
  const name = image.fileName || `receita.${type.split('/')[1] ?? 'jpg'}`;

  const form = new FormData();
  if (Platform.OS === 'web') {
    // On web the picker returns a blob:/data: URI — send the actual Blob.
    const blob = await (await fetch(image.uri)).blob();
    form.append('image', blob, name);
  } else {
    // React Native's FormData reads the file from disk given { uri, name, type }.
    form.append('image', { uri: image.uri, name, type } as unknown as Blob);
  }

  const result = await apiPostForm<{ url: string }>('/uploads/images', form);
  return result.url;
}
