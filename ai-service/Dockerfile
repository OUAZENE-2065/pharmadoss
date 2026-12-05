FROM python:3.12-slim

RUN apt-get update && apt-get install -y --no-install-recommends poppler-utils \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app
COPY src/ ./src/
COPY gmp_datasets/ ./gmp_datasets/

RUN pip install --no-cache-dir python-docx pandas numpy

ENV PYTHONPATH=/app/src
ENV PORT=8000
EXPOSE 8000

CMD ["python3", "-m", "rag.api"]
