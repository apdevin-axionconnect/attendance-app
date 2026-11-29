"""Turns a photo of a face into a list of numbers (an "embedding").

Two photos of the same person give embeddings that point in almost the same
direction; photos of different people do not. The attendance server compares
embeddings; this file only produces them.

Both models are open source, from the OpenCV model zoo:
  - YuNet  finds the face in the photo and its eyes, nose and mouth corners
  - SFace  turns the aligned face into 128 numbers
"""

import os
import threading
from pathlib import Path

# Refuse to decode an image with more than 40 million pixels. A tiny file can
# claim enormous dimensions and exhaust the server's memory when opened (a
# "decompression bomb"). This must be set before OpenCV is imported.
os.environ.setdefault("OPENCV_IO_MAX_IMAGE_PIXELS", str(40_000_000))

import cv2  # noqa: E402  (imported after the setting above on purpose)
import numpy as np  # noqa: E402

MODELS_FOLDER = Path(__file__).parent / "models"
DETECTOR_FILE = MODELS_FOLDER / "face_detection_yunet_2023mar.onnx"
RECOGNISER_FILE = MODELS_FOLDER / "face_recognition_sface_2021dec.onnx"

# Stored with every embedding. Embeddings from different models cannot be
# compared, so a change of model means everyone enrols again.
MODEL_VERSION = "opencv-sface-2021dec"
# Must match the vector(128) column face_enrolments.embedding in the database.
EMBEDDING_SIZE = 128

# A detection below this confidence is treated as "no face".
MIN_FACE_CONFIDENCE = 0.8
# Photos are shrunk so that their longer side is at most this, to keep detection fast.
MAX_IMAGE_SIDE = 640


class NoFaceFound(Exception):
    """The photo does not contain a face the detector is confident about."""


class FaceEngine:
    """Loads the two models once and reuses them for every photo."""

    def __init__(self) -> None:
        for model_file in (DETECTOR_FILE, RECOGNISER_FILE):
            if not model_file.exists():
                raise FileNotFoundError(
                    f"Missing model file {model_file.name}. Run: python download_models.py"
                )
        self._detector = cv2.FaceDetectorYN.create(
            str(DETECTOR_FILE), "", (MAX_IMAGE_SIDE, MAX_IMAGE_SIDE), MIN_FACE_CONFIDENCE
        )
        self._recogniser = cv2.FaceRecognizerSF.create(str(RECOGNISER_FILE), "")
        # The detector keeps the size of the current image inside itself, so two
        # requests must not use it at the same moment.
        self._lock = threading.Lock()

    def embed(self, image_bytes: bytes) -> list[float]:
        """Returns the embedding of the largest face in a JPEG or PNG image."""
        image = self._decode(image_bytes)

        with self._lock:
            face = self._find_largest_face(image)
            # alignCrop rotates and crops the face so the eyes are always in the
            # same place, which is what the recogniser was trained on.
            aligned_face = self._recogniser.alignCrop(image, face)
            embedding = self._recogniser.feature(aligned_face).flatten()

        # Scaled to length 1, so comparing two embeddings is a simple dot product.
        unit_embedding = embedding / np.linalg.norm(embedding)
        return unit_embedding.astype(float).tolist()

    def _decode(self, image_bytes: bytes) -> np.ndarray:
        pixels = np.frombuffer(image_bytes, dtype=np.uint8)
        try:
            image = cv2.imdecode(pixels, cv2.IMREAD_COLOR)
        except cv2.error:
            # Raised for images over the pixel limit set at the top of this file.
            image = None
        if image is None:
            raise ValueError("The file is not a readable image.")

        height, width = image.shape[:2]
        scale = MAX_IMAGE_SIDE / max(height, width)
        if scale < 1:
            image = cv2.resize(image, (round(width * scale), round(height * scale)))
        return image

    def _find_largest_face(self, image: np.ndarray) -> np.ndarray:
        height, width = image.shape[:2]
        self._detector.setInputSize((width, height))
        _, faces = self._detector.detect(image)
        if faces is None or len(faces) == 0:
            raise NoFaceFound()

        # Each face row starts with x, y, width, height. A selfie may catch
        # someone in the background; the person clocking in is the largest face.
        return max(faces, key=lambda face: face[2] * face[3])
