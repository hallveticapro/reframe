FROM node:24-bookworm-slim AS build
WORKDIR /build
COPY package*.json ./
RUN npm ci
COPY src src
COPY public public
COPY index.html tsconfig.json ./
RUN npm run build
FROM python:3.13-slim-trixie
RUN apt-get update && apt-get install -y --no-install-recommends libimage-exiftool-perl ca-certificates && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt && python -m pip uninstall -y pip && rm -rf /usr/local/lib/python3.13/ensurepip
COPY server.py capture.py .
COPY LICENSE THIRD_PARTY_NOTICES.md ./
COPY --from=build /build/dist dist
ARG REVISION=local
ENV REVISION=$REVISION PORT=8080 TMPDIR=/tmp HOME=/tmp PYTHONDONTWRITEBYTECODE=1
USER 10001:10001
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=5s --start-period=8s CMD python -c "import os,urllib.request; urllib.request.urlopen('http://127.0.0.1:'+os.environ['PORT']+'/api/health',timeout=3)"
CMD ["sh","-c","exec uvicorn server:app --host 0.0.0.0 --port \"$PORT\" --no-access-log --no-proxy-headers --timeout-graceful-shutdown 125"]
