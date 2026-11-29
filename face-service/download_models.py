"""Downloads the two open-source face models into the models folder.

Run once after cloning:  python download_models.py

The models are not kept in Git because one of them is 37 MB.

Each download is checked against a known SHA-256 fingerprint. A model file
is code that runs on our server, so a file that does not match exactly
(corrupted, or replaced by someone) is deleted and the script stops.
"""

import hashlib
import sys
import urllib.request
from pathlib import Path

MODELS_FOLDER = Path(__file__).parent / "models"
ZOO = "https://github.com/opencv/opencv_zoo/raw/main/models"

# file name -> (where to download it, the SHA-256 it must have)
MODELS = {
    "face_detection_yunet_2023mar.onnx": (
        f"{ZOO}/face_detection_yunet/face_detection_yunet_2023mar.onnx",
        "8f2383e4dd3cfbb4553ea8718107fc0423210dc964f9f4280604804ed2552fa4",
    ),
    "face_recognition_sface_2021dec.onnx": (
        f"{ZOO}/face_recognition_sface/face_recognition_sface_2021dec.onnx",
        "0ba9fbfa01b5270c96627c4ef784da859931e02f04419c829e83484087c34e79",
    ),
}


def sha256_of(file: Path) -> str:
    digest = hashlib.sha256()
    with file.open("rb") as stream:
        for chunk in iter(lambda: stream.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def main() -> None:
    MODELS_FOLDER.mkdir(exist_ok=True)

    for file_name, (url, expected_sha256) in MODELS.items():
        destination = MODELS_FOLDER / file_name
        if not destination.exists():
            print(f"Downloading {file_name} ...")
            urllib.request.urlretrieve(url, destination)

        if sha256_of(destination) != expected_sha256:
            destination.unlink()
            print(f"{file_name} does not match its expected fingerprint and was deleted. Run this script again.")
            sys.exit(1)
        print(f"{file_name} is present and verified.")

    print("Models are ready.")


if __name__ == "__main__":
    main()
