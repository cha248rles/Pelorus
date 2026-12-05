# Production build of the frontend, served by nginx. nginx also forwards
# /api to the FastAPI container and the Firebase emulator's paths to the
# emulator container, so the browser only needs this one port.

FROM node:24-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
# Firebase settings are baked into the JavaScript at build time.
# The defaults use the Firebase Auth emulator through nginx ("same-origin").
ARG VITE_FIREBASE_API_KEY=demo-api-key
ARG VITE_FIREBASE_AUTH_DOMAIN=
ARG VITE_FIREBASE_PROJECT_ID=demo-application-tracker
ARG VITE_FIREBASE_APP_ID=
ARG VITE_FIREBASE_AUTH_EMULATOR_URL=same-origin
ENV VITE_API_MODE=http \
    VITE_FIREBASE_API_KEY=$VITE_FIREBASE_API_KEY \
    VITE_FIREBASE_AUTH_DOMAIN=$VITE_FIREBASE_AUTH_DOMAIN \
    VITE_FIREBASE_PROJECT_ID=$VITE_FIREBASE_PROJECT_ID \
    VITE_FIREBASE_APP_ID=$VITE_FIREBASE_APP_ID \
    VITE_FIREBASE_AUTH_EMULATOR_URL=$VITE_FIREBASE_AUTH_EMULATOR_URL
RUN npm run build

FROM nginx:1.29-alpine
COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/dist /usr/share/nginx/html
EXPOSE 80
