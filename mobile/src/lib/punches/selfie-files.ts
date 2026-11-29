import { Directory, File, Paths } from 'expo-file-system';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';

/** Wide enough to recognise a face, small enough to upload on a slow connection. */
const SELFIE_WIDTH_PX = 640;
const SELFIE_JPEG_QUALITY = 0.6;

/**
 * Selfies wait in the app's documents folder until they are uploaded. The
 * camera's own files live in a cache the phone may clear at any time, so a
 * selfie for a queued punch must be copied somewhere that is kept.
 */
function selfieFolder(): Directory {
  const folder = new Directory(Paths.document, 'selfies');
  if (!folder.exists) {
    folder.create();
  }
  return folder;
}

/**
 * Shrinks a camera photo and stores it for the given punch.
 * Returns the location of the stored file.
 */
export async function saveCompressedSelfie(photoUri: string, clientEventId: string): Promise<string> {
  const resized = await ImageManipulator.manipulate(photoUri).resize({ width: SELFIE_WIDTH_PX }).renderAsync();
  const compressed = await resized.saveAsync({ compress: SELFIE_JPEG_QUALITY, format: SaveFormat.JPEG });

  const storedFile = new File(selfieFolder(), `${clientEventId}.jpg`);
  new File(compressed.uri).copy(storedFile);
  return storedFile.uri;
}

/** Called after a successful upload. A file that is already gone is not an error. */
export function deleteSelfie(selfieUri: string): void {
  const file = new File(selfieUri);
  if (file.exists) {
    file.delete();
  }
}
