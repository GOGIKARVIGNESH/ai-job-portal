FROM python:3.12.14-slim-bookworm
WORKDIR /app
RUN pip install --no-cache-dir uv==0.13.4 && useradd --uid 1000 --create-home worker
COPY services/ai-worker/pyproject.toml services/ai-worker/uv.lock ./
COPY services/ai-worker/src ./src
RUN uv sync --frozen --no-dev && chown -R worker:worker /app
ENV PATH="/app/.venv/bin:$PATH" PYTHONUNBUFFERED=1
RUN mkdir -p /private/resumes && chown worker:worker /private/resumes && chmod 700 /private/resumes
ENV EMBEDDING_MODEL_ROOT=/opt/job-portal/model HF_HUB_DISABLE_TELEMETRY=1
RUN python -m job_portal_worker.semantic --download
USER worker
CMD ["python", "-m", "job_portal_worker"]
