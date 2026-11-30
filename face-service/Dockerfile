# The face service as a container image. Optional: the API runs without it
# when FACE_SERVICE_URL is left empty.
#
# Build from the REPOSITORY ROOT:
#
#   docker build -f face-service/Dockerfile -t attendance-face .
#
# The two face models are downloaded while the image is built (and checked
# against their fingerprints by download_models.py), so a running container
# never needs to fetch anything.

FROM python:3.12-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1
WORKDIR /app

COPY face-service/requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

COPY face-service/download_models.py face-service/face_engine.py face-service/main.py ./
RUN python download_models.py

# Run as an unprivileged user, not as root.
RUN useradd --create-home --uid 10001 face
USER face

EXPOSE 8000

HEALTHCHECK --interval=30s --timeout=5s --start-period=30s --retries=3 \
  CMD python -c "import os, urllib.request; urllib.request.urlopen('http://127.0.0.1:' + os.environ.get('PORT', '8000') + '/health', timeout=4)"

# FACE_SERVICE_KEY must be given when the container starts. Hosts that choose
# the port set PORT; otherwise 8000 is used.
CMD ["sh", "-c", "exec uvicorn main:app --host 0.0.0.0 --port ${PORT:-8000}"]
