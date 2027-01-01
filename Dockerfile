# Build the website
FROM node:20-slim AS website
WORKDIR /app
COPY frontend/package.json frontend/yarn.lock ./
RUN yarn install --frozen-lockfile
COPY frontend/ ./
RUN CI=true yarn build

# Backend, which also serves the website
FROM python:3.9-slim
LABEL org.opencontainers.image.source="https://github.com/P0W/stock-strategies"
WORKDIR /app
COPY backend/requirements.txt /app/backend/
RUN pip install --no-cache-dir -r backend/requirements.txt
COPY backend/*.py /app/backend/
COPY --from=website /app/build /app/frontend/build
EXPOSE 8000
CMD ["python", "backend/app.py"]
