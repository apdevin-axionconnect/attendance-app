"""Chooses the face-match threshold from real data (Exercise 9, step 5).

Collect photos from people who have agreed, in this layout:

    photos/
        asha/   selfie1.jpg  selfie2.jpg ...
        bilal/  selfie1.jpg  selfie2.jpg ...

Then run:  python measure_threshold.py photos

Every pair of photos of the SAME person is a "genuine" pair, and every pair
across two DIFFERENT people is an "impostor" pair. For each candidate
threshold the script reports:

    false accepts  impostor pairs scoring at or above the threshold
                   (someone else would be let through)
    false rejects  genuine pairs scoring below the threshold
                   (the right person would be flagged)

Pick the threshold with the balance you want and set FACE_MATCH_THRESHOLD in
server/.env. The exercise asks for at least 20 genuine and 20 impostor pairs.
"""

import sys
from itertools import combinations
from pathlib import Path

import numpy as np

from face_engine import FaceEngine, NoFaceFound

IMAGE_SUFFIXES = {".jpg", ".jpeg", ".png"}
CANDIDATE_THRESHOLDS = [round(0.20 + step * 0.05, 2) for step in range(11)]  # 0.20 to 0.70


def load_embeddings(photos_folder: Path, engine: FaceEngine) -> dict[str, list[np.ndarray]]:
    """Returns the embeddings of each person's photos, keyed by the person's folder name."""
    embeddings_by_person: dict[str, list[np.ndarray]] = {}
    for person_folder in sorted(folder for folder in photos_folder.iterdir() if folder.is_dir()):
        embeddings = []
        for photo in sorted(person_folder.iterdir()):
            if photo.suffix.lower() not in IMAGE_SUFFIXES:
                continue
            try:
                embeddings.append(np.array(engine.embed(photo.read_bytes())))
            except NoFaceFound:
                print(f"  skipped {photo}: no face found")
        embeddings_by_person[person_folder.name] = embeddings
    return embeddings_by_person


def pair_scores(embeddings_by_person: dict[str, list[np.ndarray]]) -> tuple[list[float], list[float]]:
    """Cosine similarity of every genuine pair and every impostor pair."""
    genuine_scores = []
    impostor_scores = []

    for embeddings in embeddings_by_person.values():
        for first, second in combinations(embeddings, 2):
            genuine_scores.append(float(np.dot(first, second)))

    for person_a, person_b in combinations(embeddings_by_person, 2):
        for first in embeddings_by_person[person_a]:
            for second in embeddings_by_person[person_b]:
                impostor_scores.append(float(np.dot(first, second)))

    return genuine_scores, impostor_scores


def main() -> None:
    if len(sys.argv) != 2:
        print("Usage: python measure_threshold.py <photos folder>")
        sys.exit(1)

    embeddings_by_person = load_embeddings(Path(sys.argv[1]), FaceEngine())
    genuine_scores, impostor_scores = pair_scores(embeddings_by_person)
    print(f"\n{len(genuine_scores)} genuine pairs, {len(impostor_scores)} impostor pairs\n")
    if not genuine_scores or not impostor_scores:
        print("Need at least two photos of one person and photos of two different people.")
        sys.exit(1)

    print("threshold   false accepts   false rejects")
    for threshold in CANDIDATE_THRESHOLDS:
        false_accepts = sum(score >= threshold for score in impostor_scores)
        false_rejects = sum(score < threshold for score in genuine_scores)
        print(
            f"   {threshold:.2f}      "
            f"{false_accepts:3d} ({false_accepts / len(impostor_scores):6.1%})    "
            f"{false_rejects:3d} ({false_rejects / len(genuine_scores):6.1%})"
        )


if __name__ == "__main__":
    main()
