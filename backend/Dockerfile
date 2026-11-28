FROM python:3.12-slim

ARG APP_VERSION=dev
ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    APP_VERSION=${APP_VERSION}

WORKDIR /app

# 1. Install pinned dependencies first to maximise Docker layer cache reuse
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

# 2. Copy application source code after dependencies
COPY app.py .

# 3. Run as a non-root user for container security
RUN useradd --create-home appuser
USER appuser

EXPOSE 5000

CMD ["gunicorn", "--bind", "0.0.0.0:5000", "--workers", "2", "app:app"]
