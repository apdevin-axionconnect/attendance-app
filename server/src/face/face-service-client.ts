import { config } from '../config.ts';

const REQUEST_TIMEOUT_MS = 10_000;
const HTTP_UNPROCESSABLE = 422;
const HTTP_BAD_REQUEST = 400;

/** The photo was readable, but the model found no face in it. */
export class NoFaceFoundError extends Error {
  constructor() {
    super('No face was found in the photo.');
  }
}

/** The face service could not read the file as an image at all. */
export class UnreadableImageError extends Error {
  constructor() {
    super('The photo could not be read as an image.');
  }
}

/** The face service is not configured, not reachable, or answered with an error. */
export class FaceServiceUnavailableError extends Error {
  constructor() {
    super('Face verification is not available right now.');
  }
}

export type FaceEmbedding = {
  /** The face as 128 numbers, written the way pgvector reads it: "[0.1,0.2,...]". */
  vector: string;
  modelVersion: string;
};

/** True when a face service address has been set in server/.env. */
export function isFaceServiceConfigured(): boolean {
  return config.faceServiceUrl !== null;
}

/**
 * Sends a photo to the face service (face-service/main.py) and returns the
 * embedding of the face in it. This is the only place the server talks to
 * that service.
 */
export async function embedFace(image: Buffer): Promise<FaceEmbedding> {
  if (config.faceServiceUrl === null) {
    throw new FaceServiceUnavailableError();
  }

  let response: Response;
  try {
    response = await fetch(`${config.faceServiceUrl}/embed`, {
      method: 'POST',
      headers: { 'Content-Type': 'image/jpeg', 'X-Service-Key': config.faceServiceKey },
      body: new Uint8Array(image),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
  } catch {
    throw new FaceServiceUnavailableError();
  }

  if (response.status === HTTP_UNPROCESSABLE) {
    throw new NoFaceFoundError();
  }
  if (response.status === HTTP_BAD_REQUEST) {
    // The service is up and has given its verdict on this file. Treating it
    // as an outage would leave the punch waiting, unchecked, for ever.
    throw new UnreadableImageError();
  }
  if (!response.ok) {
    throw new FaceServiceUnavailableError();
  }

  const answer = (await response.json()) as { embedding: number[]; model_version: string };
  return { vector: `[${answer.embedding.join(',')}]`, modelVersion: answer.model_version };
}
