"""Face embedding service for the attendance app (Exercise 9).

A small web API with one job: POST a photo to /embed, get back the face
embedding. It stores nothing. Photos exist only in memory while a request
is being answered.

Run it with:  uvicorn main:app --host 0.0.0.0 --port 8000
"""

import hmac
import os

from fastapi import FastAPI, Header, HTTPException, Request
from fastapi.concurrency import run_in_threadpool

from face_engine import EMBEDDING_SIZE, MODEL_VERSION, FaceEngine, NoFaceFound

# A selfie from the app is about 50 KB. Anything much larger is refused unread.
MAX_IMAGE_BYTES = 2 * 1024 * 1024

# Only the attendance server knows this key. Without it, anyone who found the
# service's address could use it. Set the same value in server/.env.
SERVICE_KEY = os.environ.get("FACE_SERVICE_KEY", "")

# The automatic documentation pages are switched off: this service has one
# caller, the attendance server, and should tell strangers nothing.
app = FastAPI(title="Attendance face service", docs_url=None, redoc_url=None, openapi_url=None)
engine = FaceEngine()


def check_service_key(sent_key: str | None) -> None:
    if not SERVICE_KEY:
        raise HTTPException(status_code=500, detail="FACE_SERVICE_KEY is not set on the face service.")
    # compare_digest takes the same time whether or not the key is right,
    # so the key cannot be guessed by timing the answers.
    if sent_key is None or not hmac.compare_digest(sent_key, SERVICE_KEY):
        raise HTTPException(status_code=401, detail="Wrong or missing service key.")


@app.get("/health")
def health() -> dict:
    """Lets the hosting platform and the attendance server see the service is up."""
    return {"status": "ok", "model_version": MODEL_VERSION, "embedding_size": EMBEDDING_SIZE}


@app.post("/embed")
async def embed(request: Request, x_service_key: str | None = Header(default=None)) -> dict:
    """Body: the JPEG or PNG image itself. Answer: the embedding of the face in it."""
    check_service_key(x_service_key)

    image_bytes = await request.body()
    if len(image_bytes) == 0:
        raise HTTPException(status_code=400, detail="Send the image as the request body.")
    if len(image_bytes) > MAX_IMAGE_BYTES:
        raise HTTPException(status_code=413, detail="The image is too large.")

    try:
        # Run on a worker thread, so one slow photo does not block /health or
        # other requests while the model is busy.
        embedding = await run_in_threadpool(engine.embed, image_bytes)
    except NoFaceFound:
        # 422: the request was understood, but this photo cannot be used.
        raise HTTPException(status_code=422, detail="No face was found in the photo.")
    except ValueError as error:
        raise HTTPException(status_code=400, detail=str(error))

    return {"embedding": embedding, "model_version": MODEL_VERSION}
