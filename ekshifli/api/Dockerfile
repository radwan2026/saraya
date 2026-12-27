FROM python:3.13-slim
WORKDIR /app
ENV PYTHONUNBUFFERED=1 MEDIA_DIR=/data/media
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
COPY alembic.ini ./
COPY migrations ./migrations
COPY app ./app
RUN useradd --uid 10001 app && mkdir -p /data/media && chown -R app /data
USER app
EXPOSE 8000
# عملية واحدة: حدود الطلبات محفوظة في الذاكرة. المنفذ لا يصل إليه إلا Caddy داخل الشبكة
CMD ["sh", "-c", "alembic upgrade head && python -m app.cli seed && exec uvicorn app.main:app --host 0.0.0.0 --port 8000 --proxy-headers --forwarded-allow-ips='*'"]
