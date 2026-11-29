"""Downloads the two open-source face models into the models folder.

Run once after cloning:  python download_models.py

The models are not kept in Git because one of them is 37 MB.
"""

import urllib.request
from pathlib import Path

MODELS_FOLDER = Path(__file__).parent / "models"
ZOO = "https://github.com/opencv/opencv_zoo/raw/main/models"

MODEL_URLS = {
    "face_detection_yunet_2023mar.onnx": f"{ZOO}/face_detection_yunet/face_detection_yunet_2023mar.onnx",
    "face_recognition_sface_2021dec.onnx": f"{ZOO}/face_recognition_sface/face_recognition_sface_2021dec.onnx",
}


def main() -> None:
    MODELS_FOLDER.mkdir(exist_ok=True)
    for file_name, url in MODEL_URLS.items():
        destination = MODELS_FOLDER / file_name
        if destination.exists():
            print(f"Already have {file_name}")
            continue
        print(f"Downloading {file_name} ...")
        urllib.request.urlretrieve(url, destination)
    print("Models are ready.")


if __name__ == "__main__":
    main()
